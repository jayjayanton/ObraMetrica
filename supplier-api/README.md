# Standalone URL importer

This service isolates product metadata retrieval from the private CAD/CNN backend. It retrieves one explicitly chosen product URL using fixed, operator-authorized feed/page configuration. No external product site is enabled by default. The owner-controlled synthetic demo page is available for testing; demo quotes are labeled and are not commercial offers.

Render preview: `pip install -r supplier-api/requirements.txt`; start `uvicorn app:app --app-dir supplier-api --host 0.0.0.0 --port "$PORT" --workers 1 --limit-concurrency 8 --no-access-log`. Demo environment: `OBRA_PRODUCT_IMPORT_AUTHORIZED=1`, `OBRA_PRODUCT_IMPORT_ORIGIN=https://jayjayanton.github.io`, `OBRA_PRODUCT_IMPORT_PATH_PREFIX=/ObraMetrica/static/own-plans/demo-products/`. A supplier with a specific product namespace can use the same prefix policy. The root prefix `/` is rejected.

## Single Kywi product links

For an authorized workflow that imports the customer's chosen Kywi product, configure:

```text
OBRA_PRODUCT_IMPORT_AUTHORIZED=1
OBRA_PRODUCT_IMPORT_ORIGIN=https://www.kywi.com.ec
OBRA_PRODUCT_IMPORT_PATH_POLICY=kywi_product
```

This policy accepts only an exact configured host and an anchored `/product-slug/p` path. It does not allow category, search, API or query-string URLs, other hosts, encoded paths or traversal. An existing `PATH_PREFIX` is not used by this explicit policy. No inventory crawl or browser runtime is involved.

The importer reads Product JSON-LD for the requested canonical URL and the matching product detail page's visible `sellingPriceValue--pdp` block. It joins nested currency spans, accepts dot or comma cents and excludes installment widgets and recommendation cards. The displayed active sale price takes precedence over an old/list price or a stale structured price. A separate, higher list price is informational and never used to calculate the quote. A single AggregateOffer with one consistent child Offer is supported; multiple offers are not reduced to their cheapest price.

| Returned field | Product source |
| --- | --- |
| `name`, `sku` | Main product heading and visible SKU; the visible manufacturer reference is preferred to an internal JSON-LD ID. |
| `price`, `currency` | Exact product's active selling price; USD must be consistent with the product's structured currency. |
| `price_unit`, `coverage_m2` | Explicit selling unit or an unambiguous `Caja N m²` fact in that product's name/description. Conflicting coverage is omitted. |
| `material`, `finish`, `thickness_mm`, `dimensions` | Recognized facts from that product's own name/description, when stated. |
| `url`, `observed_at`, `selling_price_source` | Exact product URL, retrieval time and whether the price came from the visible product block or its structured Offer. |

The frontend replaces stale session/reference values with each fresh response. When all quote fields are present, the link alone prefills them for confirmation and quoting. Incomplete or ambiguous data is reported as missing; no cached reference, installment, recommendation price or guessed package coverage fills the gap. Site structure can change, and a page that only supplies facts after JavaScript execution is not rendered by this service.

## Retrieval and verification

No secret belongs in Git. CORS is limited to the existing Pages origin; CORS is not authentication. Retrieval keeps public DNS checks, TLS hostname validation, IP pinning, no redirects or cookies, a 5-second socket timeout, a 12-second body deadline, serialized requests and rate limits. Both compressed input and decompressed HTML are capped at 1 MiB; gzip decoding is incremental and bounded. Unsupported encodings, truncated gzip and trailing compressed streams are rejected. The public service never receives room geometry; quantity and cost calculations remain in the browser.

Tests: `cd supplier-api && python -m unittest test_product_import test_app`. Tests use small synthetic product fragments and mocked upstream retrieval, including split price spans, sale/list prices, installments, recommendations, identity/currency conflicts, gzip limits and exact-route restrictions. They do not fetch a retailer or certify a deployment. The large retailer HTML used for an offline verification is not stored in the repository; a separate hosted smoke test must verify the configured service and link-only browser flow.
