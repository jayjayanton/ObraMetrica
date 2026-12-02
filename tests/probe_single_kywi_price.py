"""Read-only one-product public-site availability probe, no authentication or bypass.
Runs on PRs only while evaluating a consent-based price lookup adapter.
Does not retain content or crawl listings.
"""
import re
import ssl
import urllib.request
import urllib.error

URLS = [
    "https://www.kywi.com.ec/piso-flot-spc-5mm-roble-monaco-cj176mt-341561/p",
    "https://www.kywi.com.ec/api/catalog_system/pub/products/search/?ft=341561",
]
for u in URLS:
    try:
        request=urllib.request.Request(u,headers={
            "User-Agent":"ObraMetrica-UserSelectedPriceCheck/1.0",
            "Accept":"text/html,application/json",
            "Accept-Encoding":"identity"
        })
        with urllib.request.urlopen(request,timeout=9,context=ssl.create_default_context()) as res:
            data=res.read(1024*1024+1)
            value=data.decode("utf-8","replace")
            print("PAGE",u.split("/api/")[0].endswith("kywi.com.ec") and ("API" if "/api/" in u else "PRODUCT"),
                  "status",res.status,"length",len(data),"ctype",res.headers.get("Content-Type"),
                  "redirect",res.geturl()!=u,
                  "SKU",("341561" in value),
                  "contains_price",bool(re.search(r"43[,\.]30",value)),
                  "jsonld",value.lower().count('application/ld+json'),
                  "vtex_offer",("commertialOffer" in value),
                  flush=True)
    except (urllib.error.URLError,ValueError,TimeoutError) as err:
        print("SITE PROBE UNAVAILABLE:",str(err)[:120],flush=True)
