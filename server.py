"""ObraMétrica pilot import service. Local / trusted-user use only."""
from pathlib import Path
import base64, math, os, shutil, subprocess, tempfile
from collections import Counter
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import ezdxf
from ezdxf import path as ezpath
from ezdxf.addons import odafc
from shapely import STRtree
from shapely.errors import GEOSException
from shapely.geometry import Polygon, Point
import fitz

ROOT=Path(__file__).parent
app=FastAPI(title='ObraMétrica',version='0.1.0')
app.mount('/assets', StaticFiles(directory=ROOT/'static'/'assets'), name='assets')
app.mount('/own-plans', StaticFiles(directory=ROOT/'static'/'own-plans', html=True), name='own-plans')
MAX_BYTES=35*1024*1024
MAX_SHAPES=25000
MAX_ROOMS=500
UNIT_MAP={1:.0254,2:.3048,4:.001,5:.01,6:1,7:1000,10:.9144,14:.1}
ROOM_WORDS=('room','space','habit','ambiente','espacio','recinto','area','área','piso','floor','cocina','baño','dorm','sala','comedor','kitchen','bedroom','bath','living','circul','vestidor','estudio','lavander','patio')
NOT_ROOM=('muros','wall','puert','door','ventan','window','mobili','furn','cota','dim','hatch','achurado','ejes','grid','roof','cubierta','title','marco')

def xy(p): return [float(p[0]),-float(p[1])]
def bbox(shapes,rooms):
    pts=[p for s in shapes for p in s.get('points',[])]+[p for r in rooms for p in r['points']]
    for s in shapes:
        if s['kind']=='circle':
            x,y=s['points'][0];r=s['radius'];pts.extend([[x-r,y-r],[x+r,y+r]])
    if not pts: return [0,0,100,100]
    xs,ys=zip(*pts); a,b,c,d=min(xs),min(ys),max(xs),max(ys)
    if c==a:c=a+1
    if d==b:d=b+1
    return [a,b,c,d]

def finite_shape(s): return all(math.isfinite(float(v)) and abs(v)<1e13 for p in s.get('points',[]) for v in p)

def identify_rooms(shapes):
    """Conservative candidates: closed CAD paths with room-related layer OR interior label.
    Not a trained detector; no wall graph reconstruction or net/gross claims."""
    texts = [s for s in shapes if s['kind'] == 'text'
             and any(w in s.get('text', '').lower() for w in ROOM_WORDS)]
    label_index = STRtree([Point(s['points'][0]) for s in texts])
    rooms = []
    accepted = []
    for contour in shapes:
        if contour['kind'] != 'poly' or not contour.get('closed'):
            continue
        points = contour['points']
        if not 3 <= len(points) <= 1000:
            continue
        layer = contour['layer'].lower()
        if any(word in layer for word in NOT_ROOM):
            continue
        if points[0] == points[-1]:
            points = points[:-1]
        try:
            polygon = Polygon(points)
            area = polygon.area
            if not polygon.is_valid or area <= 1e-10:
                continue
            labels = label_index.query(polygon, predicate='covers')
            if len(labels) > 1:
                continue
            if len(labels) == 0 and not any(word in layer for word in ROOM_WORDS):
                continue

            bounds = polygon.bounds
            left, bottom, right, top = bounds
            # Boundary contact contributes zero overlap area. Use exact overlap
            # only for earlier rooms whose bounds have a positive intersection.
            if any(polygon.intersection(other).area > .1 * min(area, other_area)
                   for (x0, y0, x1, y1), other_area, other in accepted
                   if left < x1 and x0 < right and bottom < y1 and y0 < top):
                continue
        except (ValueError, TypeError, GEOSException):
            continue

        accepted.append((bounds, area, polygon))
        name = texts[labels[0]]['text'][:120] if len(labels) else f'Ambiente candidato {len(rooms)+1}'
        rooms.append({
            'id': f'r{len(rooms)}', 'name': name, 'points': points, 'layer': contour['layer'],
            'source': 'Contorno CAD y/o etiqueta', 'reviewed': False,
        })
        if len(rooms) >= MAX_ROOMS:
            break
    return rooms

def import_dxf(doc,name,city,source):
    sheets=[];suggested=UNIT_MAP.get(int(doc.header.get('$INSUNITS',0) or 0))
    layer_meta={l.dxf.name:{'color':int(l.color),'off':l.is_off(),'frozen':l.is_frozen()} for l in doc.layers}
    for layout in doc.layouts:
        shapes=[]; skipped=Counter(); zs=[]; truncated=False
        def convert(e,depth=0,parent_layer=None):
            nonlocal truncated
            if len(shapes)>=MAX_SHAPES:truncated=True;return
            t=e.dxftype();layer=e.dxf.get('layer','0');layer=parent_layer if layer=='0' and parent_layer else layer
            if depth>7:skipped['INSERT_DEPTH']+=1;return
            try:
                if t=='INSERT':
                    if getattr(e,'mcount',1)>1:
                        for child in e.multi_insert():
                            if truncated:break
                            convert(child,depth+1,layer)
                    else:
                        for child in e.virtual_entities():
                            if truncated:break
                            convert(child,depth+1,layer)
                        for att in e.attribs:convert(att,depth+1,layer)
                    return
                if t=='LINE':
                    v=[e.dxf.start,e.dxf.end];zs.extend(float(p.z) for p in v);s={'kind':'line','points':[xy(p) for p in v]}
                elif t in ('CIRCLE','ARC','LWPOLYLINE','POLYLINE','SPLINE','ELLIPSE'):
                    if t=='POLYLINE' and (e.is_polygon_mesh or e.is_poly_face_mesh):skipped[t]+=1;return
                    p=ezpath.make_path(e);verts=list(p.flattening(max(0.0001,(1/(suggested or 1))*.005),segments=8));
                    if len(verts)<2:return
                    zs.extend(float(v.z) for v in verts);s={'kind':'poly','points':[xy(v) for v in verts],'closed':bool(p.is_closed)}
                elif t in ('TEXT','MTEXT','ATTRIB','ATTDEF'):
                    pos=e.dxf.insert;zs.append(float(pos.z));text=e.plain_text() if hasattr(e,'plain_text') else str(e.dxf.text);s={'kind':'text','points':[xy(pos)],'text':text[:300],'height':float(e.dxf.char_height if t=='MTEXT' else e.dxf.height)}
                elif t=='HATCH':
                    # Closed hatch boundaries may contain holes; display only, never infer net room area.
                    from ezdxf.path import from_hatch
                    for p in from_hatch(e):
                        if len(shapes)>=MAX_SHAPES:truncated=True;break
                        verts=list(p.flattening(max(.0001,(1/(suggested or 1))*.005),segments=8));sh={'kind':'poly','points':[xy(v) for v in verts],'closed':True,'layer':layer+' [HATCH]'}
                        if finite_shape(sh):shapes.append(sh)
                    return
                elif t in ('DIMENSION','LEADER','MLEADER','VIEWPORT','IMAGE','XREF','3DSOLID','MESH','SOLID','3DFACE','WIPEOUT'):
                    skipped[t]+=1;return
                else:skipped[t]+=1;return
                s['layer']=layer
                if finite_shape(s):shapes.append(s)
            except Exception:skipped[t]+=1
        for e in layout:
            if truncated:break
            convert(e)
        model=layout.name.lower()=='model';rooms=identify_rooms(shapes) if model else []
        warnings=[]
        if not model:warnings.append('Presentación en espacio papel; no equivale a una planta. Viewports no proyectados. Calibrar por vista antes de medir.')
        if skipped:warnings.append('Entidades omitidas/no compatibles: '+', '.join(f'{k} ({v})' for k,v in skipped.most_common(8))+'.')
        if truncated:warnings.append(f'Vista limitada a {MAX_SHAPES} entidades.')
        if zs and max(zs)-min(zs)>1e-7:warnings.append('Geometría con Z variable: proyección XY; no se reconstruyen pisos por altura ni se mide 3D.')
        if rooms:warnings.append('Ambientes candidatos por contorno y etiquetas; revisa posibles huecos, solapes y límites.')
        sheets.append({'id':str(len(sheets)),'name':'Modelo' if model else layout.name,'kind':'model' if model else 'layout','shapes':shapes,'rooms':rooms,'bounds':bbox(shapes,rooms),'unit':0,'suggestedUnit':suggested if model else None,'scaleConfirmed':False,'layerMeta':layer_meta,'zRange':[min(zs),max(zs)] if zs else None,'warnings':warnings})
    return {'name':name,'city':city,'source':source,'note':'Geometría CAD proyectada en 2D. Modelo y presentaciones separados. Confirma escala por vista; los candidatos requieren revisión.','sheets':sheets}

def import_pdf(path,name,city):
    sheets=[]
    with fitz.open(path) as doc:
        if doc.is_encrypted:raise ValueError('PDF protegido; exporta una copia autorizada sin contraseña.')
        if len(doc)>30:raise ValueError('Límite piloto: 30 páginas por PDF.')
        for i,page in enumerate(doc):
            r=page.rect
            if r.width<=0 or r.height<=0:continue
            scale=min(1.5,1500/max(r.width,r.height));pix=page.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False)
            image='data:image/png;base64,'+base64.b64encode(pix.tobytes('png')).decode()
            # PDF page coordinates are not physical building units. Calibrate from known dimension.
            sheets.append({'id':str(i),'name':f'Página {i+1}','kind':'pdf','image':image,'bounds':[0,0,r.width,r.height],'shapes':[],'rooms':[],'unit':0,'scaleConfirmed':False,'warnings':['Página renderizada, sin extracción vectorial ni detección automática. Calibra con una cota conocida; usa área, longitud o conteo manual.']})
    if not sheets:raise ValueError('PDF sin páginas legibles.')
    return {'name':name,'city':city,'source':'pdf','note':'Páginas PDF separadas. Medición manual calibrada; no son planos certificados.','sheets':sheets}

def read_dwg(path,tmp):
    if odafc.is_installed():return odafc.readfile(path,audit=True)
    executable=shutil.which('dwg2dxf')
    if executable:
        dst=tmp/'converted.dxf';result=subprocess.run([executable,'-o',str(dst),str(path)],cwd=tmp,capture_output=True,timeout=60)
        if dst.is_file():return ezdxf.readfile(dst)
        raise ValueError('El conversor DWG no generó un DXF utilizable.')
    raise ValueError('No hay conversor DWG local. Instala ODA File Converter (revisa su licencia) o un conversor LibreDWG compatible; alternativamente exporta el dibujo a DXF.')

@app.get('/index.html', include_in_schema=False)
@app.get('/')
def home():return FileResponse(ROOT/'static'/'index.html')

@app.get('/api/health')
def health():return {'status':'ok','version':'0.1.0','dwg_converter':bool(odafc.is_installed() or shutil.which('dwg2dxf')),'dxf':True,'pdf':True}

@app.post('/api/import')
async def ingest(file:UploadFile=File(...),name:str=Form('Proyecto'),city:str=Form('Ecuador')):
    ext=Path(file.filename or '').suffix.lower()
    if ext not in ('.dwg','.dxf','.pdf'):raise HTTPException(415,'Formato no soportado por el servidor.')
    data=await file.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES:raise HTTPException(413,'Límite piloto: 35 MB.')
    try:
        with tempfile.TemporaryDirectory(prefix='obrametrica-') as td:
            tmp=Path(td);path=tmp/('input'+ext);path.write_bytes(data)
            if ext=='.pdf':return import_pdf(path,name[:150],city[:120])
            if ext=='.dwg':
                if not data.startswith(b'AC10'):raise ValueError('Cabecera DWG no reconocida.')
                doc=read_dwg(path,tmp)
            else:doc=ezdxf.readfile(path)
            return import_dxf(doc,name[:150],city[:120],ext[1:])
    except Exception as exc:raise HTTPException(422,str(exc)[:500]) from exc
    finally:await file.close()
