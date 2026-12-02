"""Single-product import; only explicitly authorized origins/prefixes may be fetched.
No redirects, cookies, credentials, arbitrary proxying or forwarding of room data.
"""
from __future__ import annotations
import os,re,json,ssl,socket,ipaddress,http.client,threading,time,zlib,unicodedata
from collections import deque
from html.parser import HTMLParser
from urllib.parse import urlsplit,urlunsplit
from datetime import datetime,timezone
from supplier_feed import FeedUnavailable, authorized_offers
MAX_HTML=1024*1024
MAX_COMPRESSED_HTML=1024*1024
MAX_URL=2000
_lock=threading.Lock()
_recent=deque(maxlen=12)

def canonical(url):
    if not isinstance(url,str) or not url.strip() or len(url)>MAX_URL or any(ord(c)<32 for c in url):raise ValueError('Invalid product URL')
    u=urlsplit(url.strip())
    if u.scheme!='https' or not u.hostname or not re.fullmatch(r'[a-z0-9.-]+',u.hostname) or '.' not in u.hostname or u.username or u.password or u.port not in (None,443):raise ValueError('HTTPS product URL required')
    return urlunsplit(('https',u.hostname,u.path or '/',u.query,''))

def allowed_target(url):
    if os.getenv('OBRA_PRODUCT_IMPORT_AUTHORIZED')!='1':return None
    origin=os.getenv('OBRA_PRODUCT_IMPORT_ORIGIN','');prefix=os.getenv('OBRA_PRODUCT_IMPORT_PATH_PREFIX','')
    if not origin:return None
    u=urlsplit(canonical(url)); origin_parts=urlsplit(canonical(origin))
    if origin_parts.path!='/' or origin_parts.query or u.netloc!=origin_parts.netloc:return None
    # Opt-in single-product routes. This is not a site-wide '/' allowlist:
    # category/search/API routes, variants, escaped paths and redirects stay blocked.
    if os.getenv('OBRA_PRODUCT_IMPORT_PATH_POLICY')=='kywi_product':
        if u.hostname not in ('www.kywi.com.ec','kywi.com.ec') or u.query:return None
        if not re.fullmatch(r'/[a-z0-9]+(?:-[a-z0-9]+)*/p',u.path):return None
        return u.hostname,u.path
    # Only simple paths beneath an explicitly approved product namespace; no query strings or encoded/traversal paths.
    if not prefix:return None
    if prefix=='/' or not prefix.startswith('/') or not prefix.endswith('/') or not re.fullmatch(r'/[A-Za-z0-9/_-]+/',prefix):return None
    if not u.path.startswith(prefix) or u.path==prefix or u.query or not re.fullmatch(r'/[A-Za-z0-9/_\-.]+',u.path) or any(x in ('.','..') for x in u.path.split('/')):return None
    return u.hostname,u.path

def public_ip(host):
    infos=socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)
    addresses=[ipaddress.ip_address(i[4][0]) for i in infos]
    if not addresses or any(not a.is_global or a.is_multicast or a.is_reserved or a.is_loopback or a.is_link_local for a in addresses):raise ValueError('Non-public destination')
    return str(addresses[0])

class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self,host,ip):
        super().__init__(host,443,timeout=5,context=ssl.create_default_context());self.ip=ip
    def connect(self):
        raw=socket.create_connection((self.ip,443),timeout=self.timeout)
        try:self.sock=self._context.wrap_socket(raw,server_hostname=self.host)
        except BaseException:raw.close();raise

def fetch_html(target):
    host,path=target;ip=public_ip(host);c=PinnedHTTPS(host,ip)
    deadline=time.monotonic()+12
    try:
        c.request('GET',path,headers={'Accept':'text/html,application/xhtml+xml','Accept-Encoding':'gzip, identity','User-Agent':'ObraMetrica-Authorized-Product/1.0','Connection':'close'})
        r=c.getresponse()
        if r.status!=200 or (r.getheader('Content-Type') or '').split(';')[0].strip().lower() not in ('text/html','application/xhtml+xml'):raise ValueError('Product page unavailable')
        encoding=(r.getheader('Content-Encoding') or 'identity').lower().strip()
        if encoding not in ('identity','gzip','x-gzip'):raise ValueError('Unsupported encoding')
        decoder=zlib.decompressobj(16+zlib.MAX_WBITS) if encoding!='identity' else None
        length=r.getheader('Content-Length')
        if length and int(length)>MAX_COMPRESSED_HTML:raise ValueError('Page too large')
        chunks=[];n=0;compressed_size=0
        while True:
            if time.monotonic()>deadline:raise TimeoutError('Product request timed out')
            b=r.read1(min(32768,MAX_COMPRESSED_HTML+1-compressed_size))
            if not b:break
            compressed_size+=len(b)
            if compressed_size>MAX_COMPRESSED_HTML:raise ValueError('Page too large')
            if decoder:
                # The max_length is essential: a small gzip body must never
                # allocate an unbounded decompressed page before the size check.
                b=decoder.decompress(b,MAX_HTML+1-n)
                if decoder.unused_data:raise ValueError('Trailing compressed data')
            n+=len(b)
            if n>MAX_HTML:raise ValueError('Page too large')
            chunks.append(b)
        if decoder and not decoder.eof:raise ValueError('Truncated compressed page')
        return b''.join(chunks).decode('utf-8','replace')
    finally:c.close()

class JsonLd(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=False);self.active=False;self.buf=[];self.rows=[]
    def handle_starttag(self,tag,attrs):
        if tag=='script' and dict(attrs).get('type','').lower().strip()=='application/ld+json':self.active=True;self.buf=[]
    def handle_data(self,data):
        if self.active:self.buf.append(data)
    def handle_endtag(self,tag):
        if tag=='script' and self.active:
            self.active=False
            try:self.rows.append(json.loads(''.join(self.buf)))
            except (ValueError,RecursionError):pass
            self.buf=[]

def arr(x):return x if isinstance(x,list) else [] if x is None else [x]
def typ(x,t):return isinstance(x,dict) and any(a in (t,'https://schema.org/'+t,'http://schema.org/'+t) for a in arr(x.get('@type')))
def strval(x,n):return x.strip()[:n] if isinstance(x,str) and x.strip() else None
def decimal(x):
    if isinstance(x,bool) or not isinstance(x,(int,float,str)):return None
    s=str(x)
    if not re.fullmatch(r'\d+(?:\.\d{1,4})?',s):return None
    v=float(s)
    return v if 0<v<=1e7 else None
def unit(x):
    if not isinstance(x,str):return None
    v=x.strip().lower()
    if v in ('box','caja','bx'):return 'box'
    if v in ('m2','m²','m^2','mtk','square meter','square metre','metros cuadrados'):return 'm2'
    return None

def unique(vals):
    s={x for x in vals if x is not None};return next(iter(s)) if len(s)==1 else None

def normalized_text(value):
    return re.sub(r'\s+',' ',value or '').strip()

class ProductDocument(HTMLParser):
    """A bounded DOM sufficient for the exact product's visible price block.

    Scripts, recommendation cards and installment widgets never contribute
    product facts. JSON-LD is parsed separately and matched by canonical URL.
    """
    VOID={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root={'tag':'root','attrs':{},'classes':(), 'children':[], 'excluded':False}
        self.stack=[self.root];self.nodes=[]

    def handle_starttag(self,tag,attrs):
        if len(self.nodes)>=20000 or len(self.stack)>=200:raise ValueError('Product page structure too large')
        attrs=dict(attrs);classes=tuple((attrs.get('class') or '').split())
        excluded=self.stack[-1]['excluded'] or tag in ('script','style','template','noscript') or any(
            re.search(r'product-summary|recommendation|related-products|shelf|installment',cls,re.I)
            for cls in classes)
        node={'tag':tag,'attrs':attrs,'classes':classes,'children':[],'excluded':excluded}
        self.stack[-1]['children'].append(node);self.nodes.append(node)
        if tag not in self.VOID:self.stack.append(node)

    def handle_startendtag(self,tag,attrs):
        self.handle_starttag(tag,attrs)
        if tag not in self.VOID:self.handle_endtag(tag)

    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i]['tag']==tag:
                del self.stack[i:];break

    def handle_data(self,data):
        if not self.stack[-1]['excluded']:self.stack[-1]['children'].append(data)

    @staticmethod
    def text(node):
        out=[];pending=list(reversed(node['children']))
        while pending:
            item=pending.pop()
            if isinstance(item,str):out.append(item)
            elif not item['excluded']:pending.extend(reversed(item['children']))
        return normalized_text(''.join(out))

    @staticmethod
    def has_class(node,suffix):
        return any(cls.endswith(suffix) for cls in node['classes'])

    def facts(self):
        nodes=[n for n in self.nodes if not n['excluded']]
        headings=[n for n in nodes if n['tag']=='h1']
        named=[n for n in headings if any('productName' in c for c in n['classes'])]
        names={self.text(n) for n in (named or headings) if len(self.text(n))>=12}
        identifiers=[]
        for node in nodes:
            if self.has_class(node,'product-identifier--skuReferenceId'):
                match=re.fullmatch(r'SKU\s*:?\s*([A-Za-z0-9_-]{1,100})',self.text(node),re.I)
                if match:identifiers.append(match[1])
        result={'name':next(iter(names)) if len(names)==1 else None,
                'ambiguous_name':len(names)>1,'sku':unique(identifiers),
                'ambiguous_sku':len(set(identifiers))>1}
        for kind,key in (('sellingPrice','price'),('listPrice','list_price')):
            candidates=[n for n in nodes if self.has_class(n,kind+'Value--pdp')]
            if not candidates:candidates=[n for n in nodes if self.has_class(n,kind+'--pdp')]
            prices=[displayed_usd(self.text(n)) for n in candidates]
            result[key]=unique(prices) if prices and all(p is not None for p in prices) else None
            result[key+'_present']=bool(candidates)
        result['canonical_urls']=[n['attrs'].get('href') for n in nodes if n['tag']=='link'
            and 'canonical' in (n['attrs'].get('rel') or '').lower().split()]
        return result

def displayed_usd(text):
    """Read one dedicated USD price, including split spans and comma decimals."""
    match=re.fullmatch(r'(?:USD\s*\$?|US\$|\$)\s*([0-9][0-9.,]*)',normalized_text(text),re.I)
    if not match:return None
    number=match[1]
    if number.isdigit():return decimal(number)
    match=re.fullmatch(r'([0-9][0-9.,]*)([.,])(\d{2})',number)
    if not match:return None
    whole,separator,cents=match.groups();grouping=',' if separator=='.' else '.'
    if not whole.isdigit():
        if not re.fullmatch(r'\d{1,3}(?:'+re.escape(grouping)+r'\d{3})+',whole):return None
        whole=whole.replace(grouping,'')
    return decimal(whole+'.'+cents)

def product_physical_facts(text):
    """Infer only specifications stated in the exact product's own text."""
    text=normalized_text(text)
    plain=unicodedata.normalize('NFKD',text).encode('ascii','ignore').decode().lower()
    result={}
    coverages=[decimal(m.replace(',','.')) for m in re.findall(
        r'\b(?:caja|cj)\s*[:=]?\s*(\d+(?:[.,]\d{1,4})?)\s*m(?:²|2|\^2)(?=\s|$|[.,;])',text,re.I)]
    coverage=unique(coverages)
    if len(set(coverages))>1:result['_ambiguous_coverage']=True
    if coverage:result.update(coverage_m2=coverage,price_unit='box')
    thickness=unique([decimal(m.replace(',','.')) for m in re.findall(r'\b(\d+(?:[.,]\d+)?)\s*mm\b',text,re.I)])
    if thickness:result['thickness_mm']=thickness
    dimensions=re.search(r'(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*cm\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*mm',text,re.I)
    if dimensions:
        a,b,c=[decimal(x.replace(',','.')) for x in dimensions.groups()]
        if a and b and c:result.update(dimensions=f'{a:g} × {b:g} cm × {c:g} mm',thickness_mm=c)
    for material,pattern in (
        ('vinyl',r'\b(?:spc|vinil[oa]|vinyl)\b'),('laminate',r'\blaminad[oa]\b'),
        ('porcelain',r'\bporcelanato\b'),('ceramic',r'\bceramica\b'),
        ('carpet',r'\b(?:alfombra|moqueta|carpet)\b'),('marble',r'\bmarmol natural\b'),
        ('wood',r'\bmadera natural\b')):
        if re.search(pattern,plain):result['material']=material;break
    finishes=[]
    for finish,pattern in (
        ('wood',r'\b(?:madera|wood|oak|roble|nogal|walnut|acacia|haya|cedro|hickory|maple|fresno|cerezo|teca|bamboo|bambu)\b'),
        ('marble',r'\b(?:marmol|marble)\b'),('stone',r'\b(?:piedra|stone|cemento|concreto)\b'),
        ('plain',r'\b(?:liso|plain|unicolor)\b')):
        if re.search(pattern,plain):finishes.append(finish)
    finish=unique(finishes)
    if finish:result['finish']=finish
    return result

def same_product_url(value,url):
    if not isinstance(value,str):return False
    try:return canonical(value).rstrip('/')==canonical(url).rstrip('/')
    except ValueError:return False

def primary_product(products,url):
    matches=[p for p in products if any(same_product_url(p.get(key),url) for key in ('url','@id'))]
    if len(matches)==1:return matches[0]
    if len(matches)>1:return None
    if len(products)!=1:return None
    product=products[0]
    # A declared different identity is never a fallback for the requested URL.
    return product if not any(product.get(key) for key in ('url','@id')) else None

def single_offer(product):
    offers=arr(product.get('offers'))
    if len(offers)!=1:return None
    offer=offers[0]
    if typ(offer,'Offer'):return offer
    if not typ(offer,'AggregateOffer'):return None
    children=arr(offer.get('offers'))
    if len(children)!=1 or not typ(children[0],'Offer') or offer.get('offerCount',1) not in (1,'1'):return None
    child=children[0];price=decimal(child.get('price'))
    if price is None or offer.get('priceCurrency') not in (None,child.get('priceCurrency')):return None
    for key in ('lowPrice','highPrice'):
        if key in offer and decimal(offer[key])!=price:return None
    return child

def offer_currencies(product):
    """Keep declared currency conflicts even when an offer is not selectable.

    Only the selected Product's Offer/AggregateOffer/priceSpecification tree
    contributes. A failed single_offer must not make an explicit foreign
    currency disappear before interpreting a visible dollar amount.
    """
    pending=list(arr(product.get('offers')));currencies=[]
    while pending:
        item=pending.pop()
        if not isinstance(item,dict):continue
        if item.get('priceCurrency') is not None:currencies.append(item['priceCurrency'])
        pending.extend(arr(item.get('offers')))
        pending.extend(arr(item.get('priceSpecification')))
    return currencies

def extract(html,url):
    parser=JsonLd();parser.feed(html);rows=[]
    for x in parser.rows:
        for r in arr(x):
            if isinstance(r,dict):rows.extend(arr(r.get('@graph')) if '@graph' in r else [r])
    products=[r for r in rows if typ(r,'Product')]
    p=primary_product(products,url)
    if p is None:return None
    host=urlsplit(url).hostname
    result={'url':url,'supplier':'Kywi' if host in ('www.kywi.com.ec','kywi.com.ec') else host,
            'name':strval(p.get('name'),180),'sku':strval(p.get('sku'),100),
            'observed_at':datetime.now(timezone.utc).isoformat()}
    o=single_offer(p)
    if o is not None:
        spec=arr(o.get('priceSpecification'))
        x=spec[0] if len(spec)==1 and typ(spec[0],'UnitPriceSpecification') else o
        currency=x.get('priceCurrency') or o.get('priceCurrency');price=decimal(x.get('price'))
        u=unique([unit(x.get('unitCode')),unit(x.get('unitText'))])
        ref=x.get('referenceQuantity')
        if ref is not None and (not isinstance(ref,dict) or decimal(ref.get('value'))!=1):u=None
        if currency=='USD' and price is not None and o.get('priceCurrency') in (None,'USD') and ('price' not in o or decimal(o['price'])==price):
            result.update(price=price,currency='USD',price_unit=u,selling_price_source='structured_offer')
    cover=[]
    for a in arr(p.get('additionalProperty')):
        if not isinstance(a,dict) or (strval(a.get('name'),100) or '').lower() not in ('cobertura por caja','coverage per box','contenido por caja'):continue
        val=a.get('value');m=re.fullmatch(r'(\d+(?:[.,]\d{1,4})?)\s*m(?:²|2|\^2)',str(val).strip(),re.I)
        cover.append(decimal(m[1].replace(',','.')) if m else decimal(val) if unit(a.get('unitCode') or a.get('unitText'))=='m2' else None)
    result['coverage_m2']=unique(cover)
    if host in ('www.kywi.com.ec','kywi.com.ec'):
        document=ProductDocument();document.feed(html);visible=document.facts()
        canonical_urls=visible['canonical_urls']
        if canonical_urls and not all(same_product_url(value,url) for value in canonical_urls):return None
        identity_known=any(same_product_url(p.get(key),url) for key in ('url','@id')) or bool(canonical_urls)
        if not identity_known or visible['ambiguous_name'] or visible['ambiguous_sku']:return None
        name_matches=visible['name'] and normalized_text(visible['name'])==normalized_text(p.get('name'))
        declared_skus=[strval(p.get(key),100) for key in ('mpn','sku') if strval(p.get(key),100)]
        sku_matches=visible['sku'] and visible['sku'] in declared_skus
        if visible['sku'] and declared_skus and not sku_matches:return None
        if visible['name'] and not name_matches and not sku_matches:return None
        if visible['name']:result['name']=strval(visible['name'],180)
        sku=visible['sku'] or strval(p.get('mpn'),100) or result.get('sku')
        if sku:
            if result.get('sku') and result['sku']!=sku:result['internal_sku']=result['sku']
            result['sku']=sku
        # Only product-bound text supplies coverage/material. Related products
        # elsewhere on the same page cannot contaminate these specifications.
        facts=product_physical_facts(' '.join(str(x or '') for x in (result.get('name'),p.get('description'))))
        structured_unit=result.get('price_unit');structured_coverage=result.get('coverage_m2')
        ambiguous_coverage=facts.pop('_ambiguous_coverage',False) or (
            structured_coverage is not None and facts.get('coverage_m2') is not None
            and structured_coverage!=facts['coverage_m2'])
        result.update(facts)
        if structured_unit in ('box','m2'):result['price_unit']=structured_unit
        if ambiguous_coverage:
            result.pop('coverage_m2',None)
            result['coverage_unavailable_reason']='conflicting_product_coverage'
        if visible['price_present']:
            # Ambiguous/invalid visible prices fail closed rather than silently
            # falling back to a potentially stale JSON-LD or recommendation price.
            for key in ('price','currency','selling_price_source'):result.pop(key,None)
            declared_currencies=offer_currencies(p)
            if visible['price'] is not None and (name_matches or sku_matches) and all(c in (None,'USD') for c in declared_currencies):
                result.update(price=visible['price'],currency='USD',selling_price_source='product_price_block')
                if visible['list_price'] and visible['list_price']>visible['price']:
                    result['list_price']=visible['list_price']
        if result.get('price') is None:result['price_unavailable_reason']='missing_or_ambiguous_product_price'
    return {k:v for k,v in result.items() if v is not None}

def import_url(url):
    key=canonical(url)
    if not _lock.acquire(blocking=False):return {'status':'busy'}
    try:
        now=time.monotonic()
        while _recent and now-_recent[0]>60:_recent.popleft()
        if len(_recent)>=8:return {'status':'busy'}
        _recent.append(now)
        try:
            authorized=authorized_offers()
            if authorized is not None:
                rows,_=authorized
                matches=[x for x in rows if canonical(x['url'])==key]
                if len(matches)==1:return {'status':'ok','source':'authorized_feed','draft':matches[0]}
                if len(matches)>1:return {'status':'manual','reason':'multiple_offers'}
        except (FeedUnavailable,ValueError):pass
        target=allowed_target(key)
        if target is None:return {'status':'manual','reason':'not_authorized_or_unsupported'}
        try:draft=extract(fetch_html(target),key)
        except Exception:return {'status':'manual','reason':'page_unavailable'}
        return {'status':'ok','source':'authorized_page','draft':draft} if draft else {'status':'manual','reason':'missing_or_ambiguous_metadata'}
    finally:_lock.release()
