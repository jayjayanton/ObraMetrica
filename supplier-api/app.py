"""Standalone product lookup for ObraMétrica. No drawings, model files or database."""
import json
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from product_import import import_url, canonical

ORIGIN='https://jayjayanton.github.io'
DEMO_URL=ORIGIN+'/ObraMetrica/static/own-plans/demo-products/marble-look.html'
app=FastAPI(title='ObraMétrica product import',docs_url=None,redoc_url=None,openapi_url=None)
app.add_middleware(CORSMiddleware,allow_origins=[ORIGIN],allow_methods=['POST','GET'],allow_headers=['Content-Type'],allow_credentials=False)

@app.get('/')
@app.get('/api/health')
def health():
    return {'status':'ok','service':'obrametrica-product-import','demo_url':DEMO_URL,'mode':'authorized_sources_only'}

@app.post('/api/materials/import')
async def import_product(request: Request):
    if request.headers.get('origin') not in (None,ORIGIN):
        raise HTTPException(403,'Origin not permitted')
    if request.headers.get('content-type','').split(';')[0].lower()!='application/json':
        raise HTTPException(415,'JSON required')
    body=bytearray()
    async for chunk in request.stream():
        if len(body)+len(chunk)>4096:raise HTTPException(413,'Request too large')
        body.extend(chunk)
    try:
        data=json.loads(body)
        if not isinstance(data,dict) or set(data)!={'url'}:raise ValueError()
        url=canonical(data['url'])
    except (ValueError,TypeError,RecursionError,KeyError):
        raise HTTPException(400,'Invalid product URL')
    out=await run_in_threadpool(import_url,url)
    # Explicitly mark the owner-controlled, synthetic product as non-commercial.
    if url==DEMO_URL and out.get('status')=='ok':
        out['source']='demo_page'
        out['draft'].update(supplier='ObraMétrica DEMO — no es una oferta comercial',material='porcelain',finish='marble')
    return JSONResponse(out,headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
