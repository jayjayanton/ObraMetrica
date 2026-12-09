import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin
from tempfile import TemporaryDirectory
import ezdxf, fitz
from fastapi.testclient import TestClient
from server import app, identify_rooms, import_dxf, import_pdf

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

class PageAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        source = attrs.get('href') if tag == 'link' else attrs.get('src')
        if source and tag in ('script', 'link', 'img'):
            self.paths.add(source)


class TestWorkspace(unittest.TestCase):
    def test_local_server_serves_assets_linked_from_home(self):
        client = TestClient(app)
        page = client.get('/')
        self.assertEqual(page.status_code, 200)
        assets = PageAssets()
        assets.feed(page.text)
        self.assertTrue(assets.paths)
        for path in assets.paths:
            with self.subTest(path=path):
                response = client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.content)
                self.assertNotIn('text/html', response.headers['content-type'])


    def test_review_workspace_assets_and_return_to_studio(self):
        client = TestClient(app)
        review_path = '/own-plans/index.html'
        response = client.get(review_path)
        self.assertEqual(response.status_code, 200)
        assets = PageAssets()
        assets.feed(response.text)
        for asset in assets.paths:
            with self.subTest(asset=asset):
                file = client.get(urljoin(review_path, asset))
                self.assertEqual(file.status_code, 200)
                self.assertNotIn('text/html', file.headers['content-type'])
        self.assertIn('../index.html#estudio', response.text)
        self.assertEqual(client.get('/index.html').content, client.get('/').content)


class TestImport(unittest.TestCase):
    def test_room_candidates_preserve_boundaries_ambiguity_and_overlap(self):
        def rectangle(x0, x1, layer='habitaciones'):
            return {'kind':'poly', 'closed':True, 'layer':layer,
                    'points':[(x0,0), (x1,0), (x1,4), (x0,4)]}

        def label(x, name):
            return {'kind':'text', 'text':name, 'points':[(x,0)]}

        shapes = [
            rectangle(0, 4, 'A'), rectangle(0, 4), rectangle(1, 3),
            rectangle(4, 8), rectangle(8, 12), rectangle(12, 16, 'A'),
            label(1, 'Sala'), label(9, 'Cocina'), label(11, 'Comedor'),
        ]
        rooms = identify_rooms(shapes)
        self.assertEqual([r['name'] for r in rooms], ['Sala', 'Ambiente candidato 2'])
        self.assertTrue(all(not r['reviewed'] for r in rooms))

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
