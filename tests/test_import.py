import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
import ezdxf, fitz
from fastapi.testclient import TestClient
from server import app, import_dxf, import_pdf

def make_sample(path):
    d=ezdxf.new('R2000')
    d.header['$INSUNITS']=6
    for layer in ('A-ESPACIOS','A-MUROS','A-TEXTOS'):
        d.layers.new(layer)
    m=d.modelspace()
    m.add_lwpolyline([(0,0),(4,0),(4,3),(0,3)],close=True,dxfattribs={'layer':'A-ESPACIOS'})
    m.add_lwpolyline([(4,0),(8,0),(8,3),(4,3)],close=True,dxfattribs={'layer':'A-ESPACIOS'})
    m.add_text('Cocina',dxfattribs={'layer':'A-TEXTOS','insert':(1,1),'height':0.2})
    m.add_text('Sala',dxfattribs={'layer':'A-TEXTOS','insert':(5,1),'height':0.2})
    m.add_line((0,0),(8,0),dxfattribs={'layer':'A-MUROS'})
    d.layouts.new('Planta alta')
    d.saveas(path)

class TestImport(unittest.TestCase):
    def setUp(self):
        self.tmp=TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.sample=Path(self.tmp.name)/'sample.dxf'
        make_sample(self.sample)
    def test_dxf(self):
        d=ezdxf.readfile(self.sample);p=import_dxf(d,'Test','Quito','dxf');m=p['sheets'][0]
        self.assertEqual(m['suggestedUnit'],1);self.assertFalse(m['scaleConfirmed']);self.assertEqual({r['name'] for r in m['rooms']},{'Cocina','Sala'});self.assertIn('A-MUROS',m['layerMeta']);self.assertGreaterEqual(len(p['sheets']),2)
    def test_pdf(self):
        with TemporaryDirectory() as td:
            f=Path(td)/'two.pdf';d=fitz.open();d.new_page();d.new_page();d.save(f);d.close();p=import_pdf(f,'Test','Quito');self.assertEqual(len(p['sheets']),2);self.assertFalse(p['sheets'][0]['scaleConfirmed']);self.assertTrue(p['sheets'][0]['image'].startswith('data:image/png'))
    def test_endpoint(self):
        c=TestClient(app);self.assertEqual(c.get('/api/health').status_code,200)
        with open(self.sample,'rb') as f:r=c.post('/api/import',files={'file':('sample.dxf',f,'application/octet-stream')},data={'name':'Test','city':'Quito'})
        self.assertEqual(r.status_code,200);self.assertEqual(len(r.json()['sheets'][0]['rooms']),2)
        r=c.post('/api/import',files={'file':('bad.dwg',b'garbage','application/octet-stream')});self.assertEqual(r.status_code,422)
if __name__=='__main__':unittest.main()
