/* Local offer intake works independently of the selected review project. */
const supplierPanel = (() => {
  'use strict';
  const el = id => document.getElementById(id);
  const panel = el('supplier-panel');
  const catalog = window.ObraSuppliers;
  const links = window.ObraProductLink;
  if (!panel || !catalog || !links) return;

  const api = panel.dataset.api;
  const importApi = panel.dataset.importApi;
  const catalogUrl = 'https://www.kywi.com.ec/decoracion-y-acabados/pisos-y-revestimientos';
  const demoUrl = 'https://jayjayanton.github.io/ObraMetrica/static/own-plans/demo-products/marble-look.html';
  const demoSupplier = 'ObraMétrica DEMO — no es una oferta comercial';
  const fields = Object.fromEntries([...panel.querySelectorAll('[id^="sp-"]')].map(node => [node.id.slice(3), node]));
  const val = key => fields[key].value;
  const money = new Intl.NumberFormat('es-EC', {style: 'currency', currency: 'USD'}).format;
  const format = new Intl.NumberFormat('es-EC', {minimumFractionDigits: 2, maximumFractionDigits: 2}).format;
  const formatCoverage = new Intl.NumberFormat('es-EC', {maximumFractionDigits: 3}).format;
  const selectedRoom = () => selected.length === 1 ? room(selected[0]) : null;
  const approved = () => !!(selectedRoom()?.reviewed && P?.scale_confirmed);
  const message = text => { fields.status.textContent = text; };
  const importMessage = text => { fields['import-status'].textContent = text; };
  let manual = [];
  let imported = [];
  let remote = [];
  let offers = [];
  let results = [];
  let chosen = null;
  let lastSignature;
  let searchId = 0;
  let importToken = 0;
  let activeImportUrl = null;
  let activePriceMeta = null;

  function targetQuotes(offer) {
    if (!P?.scale_confirmed || !approved()) {
      throw Error('Confirma la escala y aprueba el ambiente antes de cotizar.');
    }
    const rooms = window.ObraRoomTargets?.getSelected?.() || [selectedRoom()];
    if (!rooms.length) throw Error('Selecciona al menos un ambiente aprobado en «¿En qué ambientes quieres instalarlo?».');
    const scope = quoteScope();
    if (scope.kind === 'wall_tile' && rooms.length > 1) {
      throw Error('Para revestir varias paredes, cotiza cada ambiente por separado: la longitud, altura y vanos deben confirmarse en cada habitación.');
    }
    // Validate every room and calculated quantity before changing the budget.
    return rooms.map(space => ({space, quote: catalog.quote(space, P.scale_confirmed, offer, val('waste'), scope)}));
  }

  function assignProduct(offer) {
    const quotes = targetQuotes(offer);
    for (const {space, quote} of quotes) quantityPanel.addSupplierOffer(offer, quote, space);
    const cost = quotes.reduce((sum, item) => sum + item.quote.cost, 0);
    const names = quotes.map(item => item.space.name);
    return quotes.length + (quotes.length===1 ? ' ambiente: ' : ' ambientes: ') + names.join(', ') +
      ' · Total material ' + money(cost) + '. Cada partida conserva sus propias medidas.';
  }

  function roomSignature(space) {
    return space ? JSON.stringify([space.id, space.name, space.geometry, space.reviewed, P.scale_confirmed]) : null;
  }

  for (const [value, label] of Object.entries(catalog.materials)) fields['offer-material'].add(new Option(label, value));
  for (const [value, label] of Object.entries(catalog.finishes)) {
    if (value !== 'any') fields['offer-finish'].add(new Option(label, value));
  }
  fields.unit.value = 'box';
  fields['offer-material'].value = 'porcelain';
  fields['offer-finish'].value = 'marble';

  function refreshOffers() {
    const previous = fields.supplier.value;
    const byKey = new Map();
    for (const offer of [...imported, ...remote, ...manual]) {
      byKey.set(JSON.stringify([offer.supplier, offer.sku || offer.url]), offer);
    }
    offers = [...byKey.values()];
    const suppliers = [...new Set(offers.map(offer => offer.supplier))].sort();
    fields.supplier.replaceChildren(new Option('Todos', ''), ...suppliers.map(name => new Option(name, name)));
    fields.supplier.value = suppliers.includes(previous) ? previous : '';
  }

  function resetResults() {
    searchId++;
    results = [];
    chosen = null;
    fields.rows.replaceChildren();
    fields.selected.hidden = true;
  }

  function sync() {
    fields.controls.hidden = !P;
    fields.controls.disabled = !approved();
    const space = selectedRoom();
    const signature = roomSignature(space);
    if (signature === lastSignature) return;
    lastSignature = signature;
    resetResults();
    fields.room.textContent = space ? space.name + ' · ' + format(ObraQuantity.measure(space.geometry).area) + ' m²' : 'Sin ambiente seleccionado';
    if (approved()) message('Elige el material y el rango de precio para comparar ofertas.');
    else if (P) message('Confirma la escala y aprueba un ambiente para comparar ofertas.');
    else message('Abre un proyecto revisado para cotizar productos por ambiente.');
  }

  function quoteScope() {
    const kind = val('work');
    return kind === 'wall_tile' ? {
      kind, length: el('qty-length').value, height: el('qty-height').value,
      deduct: el('qty-deduct').value
    } : {kind: 'floor'};
  }

  function criteria() {
    return {
      material: val('material'), finish: val('finish'), min: val('min'), max: val('max'),
      waste: val('waste'), supplier: val('supplier'), scope: quoteScope()
    };
  }

  function selectOffer(offer, quote) {
    if (!approved()) return;
    quote ??= catalog.quote(selectedRoom(), P.scale_confirmed, offer, val('waste'), quoteScope());
    chosen = {offer, quote, signature: roomSignature(selectedRoom())};
    fields.selected.hidden = false;
    fields['selected-name'].textContent = offer.name;
    const source = offer.price_source === 'dated_reference' ? 'Precio de referencia fechado' :
      offer.price_source === 'product_price_block' ? 'Precio de venta de la ficha' :
      offer.source === 'manual' ? 'Precio confirmado por el usuario' : 'Precio de catálogo';
    const meta = [offer.supplier, catalog.materials[offer.material], catalog.finishes[offer.finish], source];
    if (offer.observed_at) meta.push(offer.observed_at.slice(0, 10));
    fields['selected-meta'].textContent = meta.join(' · ');
    const lines = [
      ['Superficie neta', format(quote.net) + ' m²'],
      ['Precio por metro cuadrado', money(offer.price_m2) + '/m²'],
      ['Costo sobre superficie neta', money(quote.net_cost)],
      ['Superficie con desperdicio', format(quote.required) + ' m²'],
      ['Costo con desperdicio', money(quote.required_cost)]
    ];
    if (quote.packages !== null) {
      lines.push(
        ['Cobertura por caja', formatCoverage(offer.coverage_m2) + ' m²'],
        ['Precio por caja', money(offer.price_unit === 'box' ? offer.price : offer.price * offer.coverage_m2)],
        ['Cajas necesarias', String(quote.packages)], ['Superficie a comprar', format(quote.purchase) + ' m²']
      );
    }
    lines.push(['Total estimado de material', money(quote.cost)]);
    const breakdown = document.createDocumentFragment();
    for (const [label, value] of lines) {
      const term = document.createElement('dt');
      const cost = document.createElement('dd');
      term.textContent = label;
      cost.textContent = value;
      breakdown.append(term, cost);
    }
    fields.breakdown.replaceChildren(breakdown);
    fields['product-link'].href = offer.url;
  }

  function searchLocal(extra = '') {
    resetResults();
    if (!approved()) return;
    try {
      results = catalog.filter(offers, criteria(), selectedRoom(), P.scale_confirmed);
      const rows = document.createDocumentFragment();
      for (const [index, {offer, quote}] of results.entries()) {
        const row = document.createElement('tr');
        const link = document.createElement('a');
        link.textContent = offer.name;
        link.href = offer.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        const meta = document.createElement('small');
        meta.textContent = [offer.supplier, offer.sku, catalog.materials[offer.material], catalog.finishes[offer.finish]].filter(Boolean).join(' · ');
        row.insertCell().append(link, meta);
        row.insertCell().textContent = money(offer.price_m2);
        let purchase = format(quote.purchase) + ' m²';
        if (quote.packages !== null) purchase = quote.packages + (quote.packages === 1 ? ' caja · ' : ' cajas · ') + purchase;
        row.insertCell().textContent = purchase;
        row.insertCell().textContent = money(quote.cost);
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Cotizar';
        button.setAttribute('aria-label', 'Cotizar ' + offer.name);
        button.dataset.index = index;
        row.insertCell().append(button);
        rows.append(row);
      }
      fields.rows.replaceChildren(rows);
      const count = results.length === 1 ? '1 oferta coincide' : results.length + ' ofertas coinciden';
      message(count + ' con los filtros. ' + (extra || (offers.length ? 'Verifica los precios y la disponibilidad con el proveedor.' : 'Agrega una oferta o importa un catálogo.')));
      if (results.length === 1) selectOffer(results[0].offer, results[0].quote);
    } catch (error) {
      message(error.message + (val('work') === 'wall_tile' ? ' Para paredes, introduce primero longitud, altura y vanos en Cantidades.' : ''));
    }
  }

  fields.rows.addEventListener('click', event => {
    const index = event.target.closest('button[data-index]')?.dataset.index;
    const item = results[index];
    if (item) selectOffer(item.offer, item.quote);
  });

  async function search() {
    if (!approved()) return;
    if (!api) {
      searchLocal();
      return;
    }
    const token = ++searchId;
    const filters = criteria();
    message('Consultando el catálogo autorizado…');
    try {
      const params = new URLSearchParams({material: filters.material, finish: filters.finish, min_price_m2: filters.min, max_price_m2: filters.max});
      const response = await fetch(api + '?' + params, {cache: 'no-store', signal: AbortSignal.timeout(15000)});
      const data = await response.json();
      if (token !== searchId) return;
      if (!response.ok || data.status !== 'ok') throw Error();
      remote = catalog.feed(data.offers).offers;
      refreshOffers();
      searchLocal('Confirma la disponibilidad con el proveedor.');
    } catch {
      if (token !== searchId) return;
      remote = [];
      refreshOffers();
      searchLocal('El catálogo remoto no está disponible. Puedes agregar precios manualmente.');
    }
  }

  const draftFields = {
    supplier: 'name', name: 'product', sku: 'sku', material: 'offer-material', finish: 'offer-finish',
    price: 'price', price_unit: 'unit', coverage_m2: 'coverage'
  };
  function previewProduct() {
    const price=Number(val('price')), coverage=Number(val('coverage'));
    fields['coverage-preview'].value=coverage>0?coverage.toLocaleString('es-EC')+' m² por caja':'No indicada';
    fields['effective-price'].value=price>0 ?
      val('unit')==='box'&&coverage>0 ?
        '$'+(price/coverage).toFixed(2)+'/m² (caja ÷ cobertura)' :
        val('unit')==='m2'?'$'+price.toFixed(2)+'/m²':
          'Confirma unidad y cobertura' :
      'Precio sin confirmar';
  }
  function showPriceSource(draft) {
    const price=draft.currency!=='USD'||draft.price==null?null:Number(draft.price);
    const previous=draft.list_price==null?null:Number(draft.list_price);
    const validPrice=Number.isFinite(price)&&price>0;
    fields['previous-price'].value=validPrice&&previous&&previous>price?'$'+previous.toFixed(2):'';
    const priceSource=draft.selling_price_source||draft.price_source;
    const reference=priceSource==='dated_reference';
    const active=priceSource==='product_price_block';
    const fetched=['authorized_page','public_kywi_product','authorized_feed'].includes(draft.import_source||draft.source);
    const observed=draft.observed_at?' Consulta: '+String(draft.observed_at).slice(0,10)+'.':'';
    fields['price-source'].textContent=reference && validPrice?
      'Precio de venta observado el '+(draft.reference_date||'2026-12-02')+
      ': $'+price.toFixed(2)+' por caja. Referencia fechada, no cotización actualizada. Comprueba las condiciones de compra.' :
      active && validPrice?
      'Precio de venta detectado junto al SKU: $'+price.toFixed(2)+
      (previous&&previous>price?' (precio anterior $'+previous.toFixed(2)+').':'.')+
      ' Las cuotas no se usan como precio.'+observed :
      fetched && validPrice?
      'Precio publicado recuperado de la ficha: $'+price.toFixed(2)+'.'+observed+' Confirma variante, condiciones y disponibilidad.' :
      'No se identificó un precio de venta verificable. Copia el bloque de compra junto al SKU o escribe el importe que ves; las cuotas son informativas.';
  }

  function showInferred(draft, text) {
    const facts=links.physicalFacts(text||draft.name||'');
    fields.dimensions.value=draft.dimensions||facts.dimensions||'';
    const thickness=draft.thickness_mm||facts.thickness_mm;
    fields.thickness.value=thickness?thickness+' mm':'No identificable';
    fields['inference-note'].textContent=draft.source==='reference_specifications' ?
      'Referencia física documentada para SKU 341561 (2026-12-02). No es un precio en vivo: verifica las medidas y el costo actual en Kywi.' :
      draft.source==='url_slug' ?
      'SKU y cobertura sugeridos desde el enlace. Las medidas y el precio todavía deben confirmarse con la ficha de Kywi.' :
      'Descripción interpretada; comprueba la presentación, el precio, las medidas y la cobertura antes de agregar.';
    showPriceSource(draft);
    previewProduct();
  }
  function fillDraft(draft, replace = false) {
    // A fetched or copied product replaces earlier URL/reference guesses. Missing
    // fields must stay missing instead of silently borrowing another offer's facts.
    if (replace) for (const [key, field] of Object.entries(draftFields)) {
      if (key !== 'supplier') fields[field].value = '';
    }
    activePriceMeta=draft.currency==='USD'&&Number(draft.price)>0?{
      source:draft.selling_price_source || draft.price_source || draft.source || 'user_review',
      import_source:draft.import_source || draft.source || null,
      observed_at:draft.observed_at || draft.reference_date || new Date().toISOString(),
      previous_price:draft.list_price ?? null
    }:null;
    for (const [key, field] of Object.entries(draftFields)) {
      const value = draft[key];
      if (value != null && value !== '' && (key !== 'price' || draft.currency === 'USD')) fields[field].value = String(value);
    }
    if (activeImportUrl === demoUrl) fields.name.value = demoSupplier;
    fields.coverage.required = val('unit') === 'box';
    showInferred(draft);
    fields['offer-details'].open = true;
  }

  function missingProductFields() {
    const missing=[];
    if (!val('product').trim()) missing.push('nombre');
    if (!Object.hasOwn(catalog.materials,val('offer-material'))) missing.push('material');
    if (!Object.hasOwn(catalog.finishes,val('offer-finish')) || val('offer-finish')==='any') missing.push('acabado');
    if (!(Number(val('price'))>0)) missing.push('precio de venta en USD');
    if (!['box','m2'].includes(val('unit'))) missing.push('unidad de venta');
    if (val('unit')==='box' && !(Number(val('coverage'))>0)) missing.push('cobertura por caja');
    return missing;
  }

  function beginImport(url) {
    activeImportUrl = url;
    activePriceMeta = null;
    fields.url.value = url;
    const material = fields['offer-material'].value;
    const finish = fields['offer-finish'].value;
    for (const key of Object.values(draftFields)) fields[key].value = '';
    fields['previous-price'].value='';
    fields['price-source'].textContent='Buscando el precio de venta mostrado junto al SKU; no usamos cuotas como costo unitario.';
    fields['offer-material'].value = material || 'laminate';
    fields['offer-finish'].value = finish || 'wood';
    fields.coverage.required = false;
    const hostname = new URL(url).hostname;
    fields.name.value = url === demoUrl ? demoSupplier :
      hostname === 'kywi.com.ec' || hostname === 'www.kywi.com.ec' ? 'Kywi' : hostname;
    fields['import-open'].href = url;
    fields['import-open'].hidden = false;
    fields['copy-text'].value = '';
    fields['copy-details'].open = false;
    fields['offer-details'].open = true;
    resetResults();
    const suggestion=links.fromProductUrl(url);
    if(suggestion.source==='url_slug'||suggestion.source==='reference_specifications')fillDraft(suggestion);
    else showInferred({source:'url'},'');
    // Retain a dated price reference for this exact SKU, but never claim it
    // is refreshed from the store unless the authorized importer confirms it.
    if(suggestion.selling_price_source!=='dated_reference')fields.price.value='';
    previewProduct();
  }

  async function importLink() {
    const token = ++importToken;
    try {
      const url = links.canonical(val('import-url'));
      beginImport(url);
      const match = links.matching(offers, url);
      if (match && !importApi) {
        fillDraft(match, true);
        importMessage('Ficha recuperada de las ofertas de esta sesión. Revisa sus datos y confirma la oferta.');
        return;
      }
      if (!importApi) {
        importMessage('Datos del enlace precargados; el precio de referencia, cuando exista, está fechado y requiere confirmación. Para actualizarlo copia el bloque de compra junto al SKU.');
        fields['copy-details'].open = true;
        return;
      }
      importMessage('Buscando una ficha autorizada…');
      const response = await fetch(importApi, {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({url}),
        cache: 'no-store', signal: AbortSignal.timeout(60000)
      });
      const data = await response.json();
      if (token !== importToken || url !== activeImportUrl) return;
      if (!response.ok || data.status !== 'ok' || !data.draft || links.canonical(data.draft.url) !== url) {
        throw Error('No se pudo verificar una ficha para este enlace.');
      }
      const draft={...data.draft,source:data.draft.source||data.source};
      fillDraft(draft, true);
      const missing=missingProductFields();
      importMessage(data.source === 'demo_page' ? 'Precio simulado de un producto de ejemplo. Revisa sus datos en la oferta.' :
        missing.length ? 'Ficha recuperada parcialmente. Faltan: '+missing.join(', ')+'. Completa esos datos antes de agregar el producto.' :
        'Ficha recuperada con los datos necesarios para calcular la compra. Revisa el producto y agrégalo al ambiente.');
      fields['copy-details'].open=missing.length>0;
    } catch {
      if (token !== importToken) return;
      if (!activeImportUrl) {
        importMessage('Ingresa un enlace HTTPS válido del producto.');
        return;
      }
      importMessage(fields.price.value ?
        'El enlace contiene un precio de referencia fechado, pero no se recuperó una oferta nueva. Confírmalo en Kywi antes de presupuestar.' :
        'No se pudo leer un precio de venta actualizado desde esta URL. Copia el bloque visible del SKU para interpretarlo, o introduce el importe anunciado.');
      fields['copy-details'].open = true;
    }
  }

  fields['import-link'].addEventListener('click', importLink);
  fields['import-demo'].addEventListener('click', () => {
    // Fully synthetic, local fixture for testing the real room-to-budget UI.
    // Never mislabel these values as a commercial supplier offer.
    if (!P?.metadata?.demo) return;
    fields['import-url'].value = demoUrl;
    beginImport(demoUrl);
    fillDraft({
      url:demoUrl, supplier:demoSupplier, name:'DEMO — Porcelanato aspecto mármol 60 × 60 cm',
      sku:'OBRA-DEMO-001', material:'porcelain', finish:'marble',
      currency:'USD', price:17.60, price_unit:'box', coverage_m2:1.44
    });
    importMessage('PRODUCTO FICTICIO — $17,60 por caja de 1,44 m². Solo sirve para probar cálculos; no es una oferta de Kywi.');
  });
  fields['import-url'].addEventListener('input', () => {
    importToken++;
    activeImportUrl = null;
    fields['import-open'].hidden = true;
    importMessage('Pulsa Importar enlace para consultar la ficha.');
  });

  fields['copy-paste'].addEventListener('click', async () => {
    try {
      if (!navigator.clipboard?.readText) throw Error('Portapapeles no disponible.');
      const copied = await navigator.clipboard.readText();
      if (!copied || copied.length > 20000) throw Error('Los datos copiados deben tener entre 1 y 20.000 caracteres.');
      fields['copy-text'].value = copied;
      fields['copy-parse'].click();
    } catch {
      fields['copy-text'].focus();
      importMessage('No se pudo leer el portapapeles. Pega el nombre, SKU, precio y cobertura con Ctrl+V, y selecciona «Interpretar datos».');
    }
  });

  fields['copy-parse'].addEventListener('click', () => {
    try {
      if (!activeImportUrl || links.canonical(val('import-url')) !== activeImportUrl) throw Error('Importa primero el enlace del producto.');
      importToken++;
      const draft = links.productFacts(val('copy-text'));
      if (!Object.keys(draft).length) throw Error('Los datos copiados son insuficientes. Completa la oferta manualmente.');
      fillDraft(draft, true);
      // HTML fragments can include recommendation cards; only the parser's
      // selected product facts may contribute to its dimensions and thickness.
      showInferred(draft,draft.source==='copied_product_html'?draft.name:val('copy-text'));
      importMessage(draft.price!=null?
        'Precio de venta identificado: $'+Number(draft.price).toFixed(2)+
        (draft.list_price?' (anterior $'+Number(draft.list_price).toFixed(2)+').':'.')+
        ' No se confundió con las cuotas.' :
        'Descripción física interpretada. Copia el precio junto al SKU o introduce el precio de venta que aparece en la ficha.');
    } catch (error) {
      importMessage(error.message);
    }
  });

  fields.form.addEventListener('input', event => {
    importToken++;
    if(event.target?.id==='sp-price'){
      activePriceMeta={source:'user_verified',observed_at:new Date().toISOString(),previous_price:null};
      fields['price-source'].textContent='Precio de venta introducido o modificado por ti. Confirma que corresponde a la unidad de venta seleccionada.';
      fields['previous-price'].value='';
    }
    previewProduct();
  });
  fields.form.addEventListener('submit', event => {
    event.preventDefault();
    importToken++;
    try {
      const productUrl = links.canonical(val('url'));
      const hostname = new URL(productUrl).hostname.toLowerCase();
      const supplierName = productUrl === demoUrl ? demoSupplier :
        hostname === 'kywi.com.ec' || hostname === 'www.kywi.com.ec' ? 'Kywi' : hostname;
      fields.name.value = supplierName;
      const offer = {...catalog.normalize({
        name: val('product'), supplier: supplierName,
        sku: val('sku'), material: val('offer-material'), finish: val('offer-finish'), currency: 'USD',
        price: val('price'), price_unit: val('unit'), coverage_m2: val('coverage'), url: val('url'),
        observed_at: activePriceMeta?.observed_at || new Date().toISOString()
      }), dimensions:val('dimensions'), thickness:val('thickness'),
      price_source:activePriceMeta?.source || 'user_verified',
      import_source:activePriceMeta?.import_source || null,
      list_price:activePriceMeta?.previous_price ?? null};
      manual = manual.filter(item => item.supplier !== offer.supplier || (item.sku || item.url) !== (offer.sku || offer.url));
      manual.push(offer);
      refreshOffers();
      if (approved()) {
        const summary = assignProduct(offer);
        const quote = catalog.quote(selectedRoom(), P.scale_confirmed, offer, val('waste'), quoteScope());
        selectOffer(offer, quote);
        fields['offer-details'].open = false;
        message('✓ ' + offer.name + ' añadido a ' + summary);
        importMessage('Producto aplicado al presupuesto. Selecciona otra habitación o producto para combinar materiales.');
      } else {
        message('Producto registrado. Para presupuestarlo, confirma la escala y aprueba al menos un ambiente.');
      }
    } catch (error) {
      message(error.message);
    }
  });

  fields.unit.addEventListener('change', () => { fields.coverage.required = val('unit') === 'box'; previewProduct(); });
  fields['search-local'].addEventListener('click', search);
  fields.controls.addEventListener('input', () => {
    resetResults();
    if (approved()) message('Compara en Kywi o aplica los filtros a las ofertas registradas.');
  });

  fields.feed.addEventListener('change', async event => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw Error('El catálogo debe pesar como máximo 1 MiB.');
      const data = catalog.feed(JSON.parse(await file.text()));
      imported = data.offers;
      refreshOffers();
      fields['feed-count'].textContent = data.offers.length + ' válidas · ' + data.errors.length + ' descartadas';
      if (approved()) searchLocal();
      else message('Catálogo importado. Aprueba un ambiente para comparar ofertas.');
    } catch (error) {
      message(error instanceof SyntaxError ? 'Selecciona un catálogo en formato JSON válido.' : error.message);
    } finally {
      input.value = '';
    }
  });

  fields.template.addEventListener('click', event => {
    event.preventDefault();
    const template = {offers: [{
      name: 'REEMPLAZAR POR PRODUCTO AUTORIZADO', supplier: 'Proveedor', sku: '', material: 'porcelain', finish: 'marble',
      currency: 'USD', price: 0, price_unit: 'box', coverage_m2: 0, observed_at: 'YYYY-MM-DD', url: 'https://example.com/producto'
    }]};
    save('plantilla_ofertas.json', JSON.stringify(template, null, 2), 'application/json');
  });

  function currentQuote() {
    if (!approved() || !chosen || chosen.signature !== roomSignature(selectedRoom())) {
      throw Error('El ambiente cambió. Vuelve a cotizar el material.');
    }
    return chosen;
  }

  fields.use.addEventListener('click', () => {
    try {
      const {offer, quote} = currentQuote();
      const summary = assignProduct(offer);
      message('✓ ' + offer.name + ' aplicado a ' + summary);
      el('qty-panel').scrollIntoView({block: 'nearest', behavior: 'smooth'});
    } catch (error) {
      message(error.message);
    }
  });

  fields.export.addEventListener('click', () => {
    try {
      const {offer, quote} = currentQuote();
      const rows = [[
        'ambiente', 'proveedor', 'producto', 'SKU', 'material', 'acabado', 'url', 'fecha_precio', 'origen_precio',
        'USD_m2', 'area_neta_m2', 'desperdicio_pct', 'area_requerida_m2', 'cobertura_caja_m2', 'cajas', 'area_compra_m2',
        'precio_publicado', 'unidad_precio', 'total_USD'
      ], [
        quote.room_name, offer.supplier, offer.name, offer.sku, offer.material, offer.finish, offer.url,
        offer.observed_at, offer.price_source || offer.source, quote.price_m2, quote.net, quote.waste, quote.required, offer.coverage_m2,
        quote.packages, quote.purchase, offer.price, offer.price_unit, quote.cost.toFixed(2)
      ]];
      const csvCell = value => {
        let text = String(value ?? '');
        if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return '"' + text.replaceAll('"', '""') + '"';
      };
      save('obrametrica_cotizacion_material.csv', rows.map(row => row.map(csvCell).join(',')).join('\n'), 'text/csv');
    } catch (error) {
      message(error.message);
    }
  });

  document.addEventListener('obra:project-opened', () => { lastSignature = undefined; });
  document.addEventListener('obra:view-updated', sync);
  sync();
  return {quoteForReport() {
    if (!chosen || !approved() || chosen.signature !== roomSignature(selectedRoom())) return null;
    return chosen;
  }};
})();
