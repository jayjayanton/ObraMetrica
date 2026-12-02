import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import unittest,json,os,socket,gzip,io,copy
from unittest.mock import patch
import product_import as I
from supplier_feed import FeedUnavailable
URL='https://supplier.example/products/tile'
O=dict(name='Synthetic tile',supplier='Test',sku='T1',material='porcelain',finish='marble',currency='USD',price=17.6,price_unit='box',coverage_m2=1.44,url=URL,observed_at='2026-11-30')
P={'@type':'Product','name':'Synthetic tile','sku':'T1','offers':{'@type':'Offer','price':17.6,'priceCurrency':'USD','unitText':'box'},'additionalProperty':[{'name':'Coverage per box','value':'1.44 m²'}]}
def html(p):return '<html><script type="application/ld+json">'+json.dumps(p)+'</script></html>'
ENV={'OBRA_PRODUCT_IMPORT_AUTHORIZED':'1','OBRA_PRODUCT_IMPORT_ORIGIN':'https://supplier.example','OBRA_PRODUCT_IMPORT_PATH_PREFIX':'/products/'}
KYWI='https://www.kywi.com.ec/piso-laminado-de-madera-de-hdf-alta-resistencia-sutter-oak/p'
KYWI_ENV={'OBRA_PRODUCT_IMPORT_AUTHORIZED':'1','OBRA_PRODUCT_IMPORT_ORIGIN':'https://www.kywi.com.ec','OBRA_PRODUCT_IMPORT_PATH_POLICY':'kywi_product'}
TITLE='Piso flotante laminado Basic Sutter Oak con grosor de lámina de 6mm; Caja 2.92 m² - KRONOTEX'
KP={'@type':'Product','@id':KYWI,'name':TITLE,'description':TITLE,'mpn':'700262','sku':'00025601',
    'offers':{'@type':'AggregateOffer','lowPrice':45.45,'highPrice':45.45,'priceCurrency':'USD','offerCount':1,
              'offers':[{'@type':'Offer','price':45.45,'priceCurrency':'USD'}]}}

def price_block(amount='45,45',kind='sellingPrice',suffix='--pdp'):
 whole,separator,cents=amount[:-3],amount[-3],amount[-2:]
 return (f'<span class="vtex-product-price-1-x-{kind}{suffix}">'
         f'<span class="vtex-product-price-1-x-{kind}Value{suffix}">'
         '<span class="vtex-product-price-1-x-currencyContainer--pdp">'
         '<span class="vtex-product-price-1-x-currencyCode--pdp">$</span>'
         f'<span class="vtex-product-price-1-x-currencyInteger--pdp">{whole}</span>'
         f'<span class="vtex-product-price-1-x-currencyDecimal--pdp">{separator}</span>'
         f'<span class="vtex-product-price-1-x-currencyFraction--pdp">{cents}</span></span></span></span>')

def kywi_html(product=None,price=None,extra='',canonical=KYWI):
 product=KP if product is None else product
 price=price_block() if price is None else price
 # A small synthetic fragment reproduces the observed DOM shape. It is not a
 # bundled copy of the retailer's page or a live-price fixture in application code.
 return (html(product)+f'<link rel="canonical" href="{canonical}">'
         f'<h1 class="vtex-store-components-3-x-productNameContainer">{TITLE}</h1>'
         '<span class="vtex-product-identifier-0-x-product-identifier--skuReferenceId">'
         '<span class="label">SKU</span><span>: </span><span class="value">700262</span></span>'
         +price+extra)

class FakeResponse:
 def __init__(self,body,encoding='identity',status=200,headers=None):
  self.body=io.BytesIO(body);self.status=status
  self.headers={'Content-Type':'text/html; charset=utf-8','Content-Encoding':encoding,**(headers or {})}
 def getheader(self,name):return self.headers.get(name)
 def read1(self,n):return self.body.read(n)

class FakeConnection:
 def __init__(self,response):self.response=response;self.closed=False
 def request(self,*args,**kwargs):pass
 def getresponse(self):return self.response
 def close(self):self.closed=True

class ImportTests(unittest.TestCase):
 def setUp(self):I._recent.clear()
 def test_disabled_default(self):
  with patch.dict(os.environ,{},clear=True),patch('product_import.fetch_html') as f:
   self.assertEqual(I.import_url(URL)['status'],'manual');f.assert_not_called()
 def test_exact_feed_match(self):
  with patch('product_import.authorized_offers',return_value=([O],0)),patch('product_import.fetch_html') as f:
   r=I.import_url(URL+'#details');self.assertEqual(r['source'],'authorized_feed');self.assertEqual(r['draft']['price'],17.6);f.assert_not_called()
 def test_variant_not_match(self):
  with patch.dict(os.environ,{},clear=True),patch('product_import.authorized_offers',return_value=([O],0)):
   self.assertEqual(I.import_url(URL+'?variant=2')['status'],'manual')
 def test_allowlist(self):
  with patch.dict(os.environ,ENV,clear=True):
   self.assertEqual(I.allowed_target(URL),('supplier.example','/products/tile'))
   for u in ['https://evil.example/products/tile','https://supplier.example/admin','https://supplier.example/products/../admin','https://supplier.example/products/%2e%2e/admin',URL+'?query=1','https://supplier.example.evil.example/products/tile']:
    self.assertIsNone(I.allowed_target(u))
 def test_private_ip(self):
  with patch('product_import.socket.getaddrinfo',return_value=[(socket.AF_INET,socket.SOCK_STREAM,6,'',('127.0.0.1',443))]):
   with self.assertRaises(ValueError):I.public_ip('supplier.example')
 def test_extract(self):
  r=I.extract(html(P),URL);self.assertEqual(r['price'],17.6);self.assertEqual(r['price_unit'],'box');self.assertEqual(r['coverage_m2'],1.44)
 def test_unambiguous_currency_and_unit(self):
  p={**P,'offers':{'@type':'Offer','price':12,'priceCurrency':'USD'}};r=I.extract(html(p),URL);self.assertNotIn('price_unit',r);self.assertEqual(r['price'],12)
  p['offers']['priceCurrency']='EUR';self.assertNotIn('price',I.extract(html(p),URL));self.assertIsNone(I.extract(html([P,P]),URL))
 def test_authorized_fetch(self):
  with patch.dict(os.environ,ENV,clear=True),patch('product_import.fetch_html',return_value=html(P)) as f:
   r=I.import_url(URL);self.assertEqual(r['source'],'authorized_page');self.assertEqual(r['draft']['price'],17.6);f.assert_called_once_with(('supplier.example','/products/tile'))
 def test_failed_fetch(self):
  with patch.dict(os.environ,ENV,clear=True),patch('product_import.fetch_html',side_effect=TimeoutError):self.assertEqual(I.import_url(URL)['status'],'manual')
 def test_invalid_url(self):
  for url in ('file:///etc/passwd','https://user:pass@supplier.example/products/tile','http://supplier.example/products/tile'):
   with self.assertRaises(ValueError):I.import_url(url)

class ProductPageTests(unittest.TestCase):
 def test_exact_pdp_price_split_decimal_spans_and_product_facts(self):
  r=I.extract(kywi_html(),KYWI)
  self.assertEqual(r['price'],45.45);self.assertEqual(r['currency'],'USD')
  self.assertEqual(r['selling_price_source'],'product_price_block')
  self.assertEqual(r['sku'],'700262');self.assertEqual(r['internal_sku'],'00025601')
  self.assertEqual(r['coverage_m2'],2.92);self.assertEqual(r['price_unit'],'box')
  self.assertEqual(r['material'],'laminate');self.assertEqual(r['finish'],'wood')
  self.assertEqual(r['thickness_mm'],6);self.assertIn('observed_at',r)

 def test_installments_and_recommended_cards_do_not_contaminate_current_product(self):
  extra=('<div class="vtex-product-price-1-x-installments">3 cuotas '+price_block('15,15')+'</div>'
         '<article class="vtex-product-summary-2-x-container">'
         '<h1 class="vtex-store-components-3-x-productNameContainer">Otro piso Caja 8.00 m²</h1>'
         '<span class="vtex-product-identifier-0-x-product-identifier--skuReferenceId">SKU: 999999</span>'
         +price_block('10,00')+'</article>')
  other={**KP,'@id':'https://www.kywi.com.ec/otro-producto/p','name':'Otro producto','sku':'999999'}
  r=I.extract(kywi_html(product=[other,KP],extra=extra),KYWI)
  self.assertEqual((r['price'],r['sku'],r['coverage_m2']),(45.45,'700262',2.92))

 def test_active_sale_price_wins_over_old_list_and_structured_price(self):
  r=I.extract(kywi_html(price=price_block('33,77')+price_block('45,45','listPrice')),KYWI)
  self.assertEqual(r['price'],33.77);self.assertEqual(r['list_price'],45.45)

 def test_price_parser_accepts_decimal_comma_and_grouped_usd_not_installments(self):
  for displayed,expected in [('$45,45',45.45),('$45.45',45.45),('$1.245,90',1245.9),('USD $ 1,245.90',1245.9)]:
   with self.subTest(displayed=displayed):self.assertEqual(I.displayed_usd(displayed),expected)
  for displayed in ('$15,15 en 3 cuotas','$45,45 $50,00','€45,45','$1,245,90'):
   self.assertIsNone(I.displayed_usd(displayed))

 def test_ambiguous_pdp_price_does_not_fall_back_to_stale_json(self):
  r=I.extract(kywi_html(price=price_block('45,45')+price_block('49,99')),KYWI)
  self.assertNotIn('price',r);self.assertIn('price_unavailable_reason',r)

 def test_installment_alone_is_not_a_price(self):
  product={k:v for k,v in KP.items() if k!='offers'}
  r=I.extract(kywi_html(product,price='',extra='<div class="installments">'+price_block('15,15')+'</div>'),KYWI)
  self.assertNotIn('price',r)

 def test_exact_single_aggregate_offer_is_supported_and_identified(self):
  r=I.extract(kywi_html(price=''),KYWI)
  self.assertEqual(r['price'],45.45);self.assertEqual(r['selling_price_source'],'structured_offer')
  product=copy.deepcopy(KP);product['offers']['offerCount']=2
  product['offers']['offers'].append({'@type':'Offer','price':49.99,'priceCurrency':'USD'})
  self.assertNotIn('price',I.extract(kywi_html(product,price=''),KYWI))

 def test_wrong_product_identity_and_ambiguous_main_title_are_rejected(self):
  self.assertIsNone(I.extract(kywi_html(canonical='https://www.kywi.com.ec/different-product/p'),KYWI))
  self.assertIsNone(I.extract(kywi_html(extra='<h1 class="productNameContainer">Different main product title</h1>'),KYWI))
  product={**KP,'@id':'https://www.kywi.com.ec/different-product/p'}
  self.assertIsNone(I.extract(kywi_html(product),KYWI))

 def test_explicit_m2_unit_and_conflicting_box_coverage(self):
  product=copy.deepcopy(KP)
  product['offers']={'@type':'Offer','price':45.45,'priceCurrency':'USD','unitText':'m2'}
  self.assertEqual(I.extract(kywi_html(product),KYWI)['price_unit'],'m2')
  product['description']='Caja 3.00 m²'
  r=I.extract(kywi_html(product),KYWI)
  self.assertNotIn('coverage_m2',r);self.assertIn('coverage_unavailable_reason',r)

 def test_non_usd_offer_does_not_become_usd_from_ambiguous_dollar_symbol(self):
  product=copy.deepcopy(KP)
  product['offers']={'@type':'Offer','price':45.45,'priceCurrency':'CAD'}
  self.assertNotIn('price',I.extract(kywi_html(product),KYWI))

 def test_unselectable_offers_retain_all_currency_conflicts(self):
  aggregate=copy.deepcopy(KP);aggregate['offers']['priceCurrency']='CAD'
  multiple=copy.deepcopy(KP);multiple['offers']=[{'@type':'Offer','price':45.45,'priceCurrency':'CAD'},
                                               {'@type':'Offer','price':45.45,'priceCurrency':'CAD'}]
  specification=copy.deepcopy(KP);specification['offers']['offers'][0]['priceSpecification']=[
      {'@type':'UnitPriceSpecification','price':45.45,'priceCurrency':'USD'},
      {'@type':'UnitPriceSpecification','price':45.45,'priceCurrency':'CAD'}]
  for product in (aggregate,multiple,specification):
   with self.subTest(offers=product['offers']):
    draft=I.extract(kywi_html(product=product),KYWI)
    self.assertNotIn('price',draft);self.assertNotIn('currency',draft)

 def test_visible_sku_conflict_rejects_same_title_product(self):
  conflicting=kywi_html().replace('<span class="value">700262</span>','<span class="value">999999</span>')
  self.assertIsNone(I.extract(conflicting,KYWI))

class RetrievalTests(unittest.TestCase):
 def retrieve(self,response):
  connection=FakeConnection(response)
  with patch('product_import.public_ip',return_value='1.1.1.1'),patch('product_import.PinnedHTTPS',return_value=connection):
   try:return I.fetch_html(('www.kywi.com.ec','/product/p'))
   finally:self.assertTrue(connection.closed)

 def test_identity_and_bounded_gzip_response(self):
  content=kywi_html().encode()
  self.assertEqual(self.retrieve(FakeResponse(content)),content.decode())
  self.assertEqual(self.retrieve(FakeResponse(gzip.compress(content),'gzip')),content.decode())

 def test_gzip_bomb_truncation_trailing_stream_and_unsupported_encoding(self):
  payload=gzip.compress(b'x'*(I.MAX_HTML+1))
  for response in [FakeResponse(payload,'gzip'),FakeResponse(gzip.compress(b'hello')[:-4],'gzip'),
                   FakeResponse(gzip.compress(b'hello')+gzip.compress(b'world'),'gzip'),FakeResponse(b'hello','br')]:
   with self.subTest(encoding=response.headers['Content-Encoding']):
    with self.assertRaises(ValueError):self.retrieve(response)

 def test_compressed_and_plain_size_limits_and_redirects(self):
  for response in [FakeResponse(b'hello','gzip',headers={'Content-Length':str(I.MAX_COMPRESSED_HTML+1)}),
                   FakeResponse(b'x'*(I.MAX_HTML+1)),FakeResponse(b'',status=302)]:
   with self.assertRaises(ValueError):self.retrieve(response)

 def test_kywi_policy_is_explicit_and_allows_only_exact_product_routes(self):
  with patch.dict(os.environ,KYWI_ENV,clear=True):
   self.assertEqual(I.allowed_target(KYWI),('www.kywi.com.ec','/piso-laminado-de-madera-de-hdf-alta-resistencia-sutter-oak/p'))
   for target in [KYWI+'?variant=2','https://kywi.com.ec/product/p','https://www.kywi.com.ec.evil.example/product/p',
                  'https://www.kywi.com.ec/','https://www.kywi.com.ec/category','https://www.kywi.com.ec/api/product/p',
                  'https://www.kywi.com.ec/%2e%2e/p','https://www.kywi.com.ec/product/../p']:
    self.assertIsNone(I.allowed_target(target),target)
  for changes in [{'OBRA_PRODUCT_IMPORT_AUTHORIZED':'0'},{'OBRA_PRODUCT_IMPORT_ORIGIN':'https://other.example'},
                  {'OBRA_PRODUCT_IMPORT_PATH_POLICY':'unknown','OBRA_PRODUCT_IMPORT_PATH_PREFIX':'/'}]:
   with patch.dict(os.environ,{**KYWI_ENV,**changes},clear=True):self.assertIsNone(I.allowed_target(KYWI))
if __name__=='__main__':unittest.main()
