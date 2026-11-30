import os,unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from app import app,DEMO_URL,ORIGIN
import product_import as I
FIXTURE=Path(__file__).resolve().parents[1]/'static/own-plans/demo-products/marble-look.html'
ENV={'OBRA_PRODUCT_IMPORT_AUTHORIZED':'1','OBRA_PRODUCT_IMPORT_ORIGIN':ORIGIN,'OBRA_PRODUCT_IMPORT_PATH_PREFIX':'/ObraMetrica/static/own-plans/demo-products/'}
class ApiTest(unittest.TestCase):
 def setUp(self):
  self.client=TestClient(app);I._recent.clear()
 def test_extraction(self):
  with patch.dict(os.environ,ENV,clear=True),patch('product_import.fetch_html',return_value=FIXTURE.read_text()) as f:
   r=self.client.post('/api/materials/import',json={'url':DEMO_URL},headers={'Origin':ORIGIN});self.assertEqual(r.status_code,200);self.assertEqual(r.headers['access-control-allow-origin'],ORIGIN);d=r.json();self.assertEqual(d['source'],'demo_page');self.assertEqual(d['draft']['price'],17.6);self.assertEqual(d['draft']['coverage_m2'],1.44);self.assertEqual(d['draft']['price_unit'],'box');f.assert_called_once()
 def test_unsupported(self):
  with patch.dict(os.environ,ENV,clear=True),patch('product_import.fetch_html') as f:
   self.assertEqual(self.client.post('/api/materials/import',json={'url':'https://www.kywi.com.ec/example/p'}).json()['status'],'manual');f.assert_not_called()
 def test_other_origin(self):self.assertEqual(self.client.post('/api/materials/import',json={'url':DEMO_URL},headers={'Origin':'https://evil.example'}).status_code,403)
 def test_bounds(self):self.assertEqual(self.client.post('/api/materials/import',content=b'x'*4097,headers={'Content-Type':'application/json'}).status_code,413)
 def test_bad_request(self):self.assertEqual(self.client.post('/api/materials/import',json={'url':'file:///etc/passwd'}).status_code,400)
 def test_health(self):self.assertEqual(self.client.get('/api/health').json()['status'],'ok')
if __name__=='__main__':unittest.main()
