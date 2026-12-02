'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Product = require('../static/own-plans/product-link.js');
const Quantity = require('../static/own-plans/quantity.js');
globalThis.ObraQuantity = Quantity;
const Supplier = require('../static/own-plans/suppliers.js');
const root = path.join(__dirname, '../static/own-plans');

const url = 'https://www.kywi.com.ec/piso-laminado-de-madera-de-hdf-alta-resistencia-sutter-oak/p';
const referenceUrl = 'https://www.kywi.com.ec/piso-flot-spc-5mm-roble-monaco-cj176mt-341561/p';
const draft = {
  url, supplier: 'Kywi', sku: '700262',
  name: 'Piso flotante laminado Basic Sutter Oak con grosor de lámina de 6mm; Caja 2.92 m² - KRONOTEX',
  material: 'laminate', finish: 'wood', currency: 'USD', price: 45.45,
  price_unit: 'box', coverage_m2: 2.92, thickness_mm: 6,
  selling_price_source: 'product_price_block', observed_at: '2026-12-02T15:31:00Z'
};
const space = {id: 'salon', name: 'Salón', reviewed: true, geometry: {
  type: 'Polygon', coordinates: [[[0, 0], [24.634341061224468, 0], [24.634341061224468, 1], [0, 1], [0, 0]]]
}};

// Exercise the actual UI handlers and quote modules with only the DOM surface
// stubbed. No external fetch, browser, or supplier account is involved.
function panelFor(payload) {
  class Element {
    constructor(id = '') { this.id = id; this.value = ''; this.textContent = ''; this.dataset = {}; this.listeners = {}; this.children = []; }
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    async fire(type, event = {}) { for (const handler of this.listeners[type] || []) await handler({target: this, preventDefault() {}, ...event}); }
    click() { return this.fire('click'); }
    add(option) { this.children.push(option); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this[name] = value; }
    insertCell() { const cell = new Element(); this.append(cell); return cell; }
    focus() {}
    scrollIntoView() {}
  }
  const ids = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/id="(sp-[^"]+)"/g)].map(match => match[1]);
  const fields = Object.fromEntries(ids.map(id => [id.slice(3), new Element(id)]));
  fields.waste.value = '10'; fields.work.value = 'floor';
  const panel = new Element('supplier-panel');
  panel.dataset.importApi = 'https://import.example/api/materials/import';
  panel.querySelectorAll = () => Object.values(fields);
  const document = {
    getElementById: id => id === 'supplier-panel' ? panel : fields[id.replace(/^sp-/, '')],
    addEventListener() {}, createElement: () => new Element(), createDocumentFragment: () => new Element()
  };
  const assigned = [], requests = [], exports = [];
  const context = vm.createContext({
    document, window: {ObraProductLink: Product, ObraSuppliers: Supplier}, Option: class extends Element {
      constructor(label, value) { super(); this.textContent = label; this.value = value; }
    }, URL, URLSearchParams, AbortSignal, Intl, Date, ObraQuantity: Quantity,
    P: {scale_confirmed: true}, selected: [space.id], room: id => id === space.id ? space : null,
    quantityPanel: {addSupplierOffer(offer, quote, room) { assigned.push({offer, quote, room}); }},
    save: (...args) => exports.push(args), navigator: {},
    fetch: async (endpoint, options) => {
      requests.push({endpoint, ...JSON.parse(options.body)});
      return {ok: true, json: async () => payload};
    }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'suppliers-ui.js'), 'utf8'), context, {filename: 'suppliers-ui.js'});
  return {fields, assigned, requests, exports, async import(link = url) {
    fields['import-url'].value = link;
    await fields['import-link'].click();
  }};
}

test('link-only import fills the current product and costs the measured Salón using whole boxes', async () => {
  const ui = panelFor({status: 'ok', source: 'public_kywi_product', draft});
  await ui.import();
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.requests[0].url, url);
  for (const [field, expected] of Object.entries({
    product: draft.name, sku: '700262', name: 'Kywi', price: '45.45', unit: 'box', coverage: '2.92',
    'offer-material': 'laminate', 'offer-finish': 'wood', thickness: '6 mm'
  })) assert.equal(ui.fields[field].value, expected, field);
  assert.match(ui.fields['effective-price'].value, /15\.57\/m²/);
  assert.match(ui.fields['price-source'].textContent, /45\.45/);
  assert.match(ui.fields['price-source'].textContent, /2026-12-02/);
  assert.match(ui.fields['import-status'].textContent, /datos necesarios para calcular la compra/);
  assert.equal(ui.fields['copy-details'].open, false);
  await ui.fields.form.fire('submit');
  assert.equal(ui.assigned.length, 1);
  const {offer, quote, room} = ui.assigned[0];
  assert.equal(room.name, 'Salón');
  assert.equal(offer.observed_at, draft.observed_at);
  assert.equal(offer.price_source, 'product_price_block');
  assert.equal(offer.import_source, 'public_kywi_product');
  assert.ok(Math.abs(quote.net - 24.634341061224468) < 1e-10);
  assert.ok(Math.abs(quote.required - 27.097775167346916) < 1e-10);
  assert.ok(Math.abs(offer.price_m2 - 15.565068493150685) < 1e-10);
  assert.equal(quote.packages, 10);
  assert.ok(Math.abs(quote.purchase - 29.2) < 1e-10);
  assert.ok(Math.abs(quote.cost - 454.50) < 1e-10);
  await ui.fields.export.click();
  assert.equal(ui.exports.length, 1);
  assert.match(ui.exports[0][1], /product_price_block/);
  assert.match(ui.exports[0][1], /454\.50/);
});

test('a fresh fetched draft supersedes a dated reference price and physical guesses', async () => {
  const fresh = {...draft, url: referenceUrl, sku: '341561',
    name: 'Piso flotante SPC Roble Monaco; Caja 1.80 m²', material: 'vinyl',
    price: 39.99, coverage_m2: 1.8, thickness_mm: 5, observed_at: '2026-12-03T15:31:00Z'};
  const ui = panelFor({status: 'ok', source: 'authorized_page', draft: fresh});
  await ui.import(referenceUrl);
  assert.equal(ui.fields.price.value, '39.99');
  assert.equal(ui.fields.coverage.value, '1.8');
  assert.equal(ui.fields.unit.value, 'box');
  assert.equal(ui.fields.dimensions.value, '');
  assert.equal(ui.fields['previous-price'].value, '');
  assert.doesNotMatch(ui.fields['price-source'].textContent, /Referencia fechada|43\.30/);
  await ui.fields.form.fire('submit');
  assert.equal(ui.assigned[0].offer.observed_at, fresh.observed_at);
  assert.equal(ui.assigned[0].offer.import_source, 'authorized_page');
});

test('an incomplete fresh draft clears stale reference price, coverage and classifications and describes missing data', async () => {
  const ui = panelFor({status: 'ok', source: 'authorized_page', draft: {
    url: referenceUrl, supplier: 'Kywi', name: 'Producto actualizado sin datos de venta'
  }});
  await ui.import(referenceUrl);
  for (const key of ['price', 'unit', 'coverage', 'sku', 'offer-material', 'offer-finish']) assert.equal(ui.fields[key].value, '', key);
  assert.match(ui.fields['import-status'].textContent, /recuperada parcialmente/);
  assert.match(ui.fields['import-status'].textContent, /precio de venta en USD/);
  assert.match(ui.fields['price-source'].textContent, /No se identificó un precio/);
  assert.equal(ui.fields['copy-details'].open, true);
  await ui.fields.form.fire('submit');
  assert.equal(ui.assigned.length, 0);
});

test('an unsupported returned currency never replaces a confirmed USD price with a foreign amount', async () => {
  const ui = panelFor({status: 'ok', source: 'authorized_page', draft: {...draft, currency: 'EUR'}});
  await ui.import();
  assert.equal(ui.fields.price.value, '');
  assert.match(ui.fields['import-status'].textContent, /precio de venta en USD/);
  assert.match(ui.fields['price-source'].textContent, /No se identificó un precio/);
});

test('reading a registered product link again consults the importer for a fresh selling price', async () => {
  const response = {status: 'ok', source: 'public_kywi_product', draft: {...draft}};
  const ui = panelFor(response);
  await ui.import();
  await ui.fields.form.fire('submit');
  response.draft = {...draft, price: 42.50, observed_at: '2026-12-03T15:31:00Z'};
  await ui.import();
  assert.equal(ui.requests.length, 2);
  assert.equal(ui.fields.price.value, '42.5');
  assert.match(ui.fields['price-source'].textContent, /42\.50/);
  await ui.fields.form.fire('submit');
  assert.equal(ui.assigned[1].offer.observed_at, response.draft.observed_at);
  assert.equal(ui.assigned[1].quote.cost, 425);
});

test('an optional missing SKU does not prevent a complete purchase calculation', async () => {
  const ui = panelFor({status: 'ok', source: 'public_kywi_product', draft: {...draft, sku: ''}});
  await ui.import();
  assert.equal(ui.fields.sku.value, '');
  assert.match(ui.fields['import-status'].textContent, /datos necesarios para calcular la compra/);
  assert.doesNotMatch(ui.fields['import-status'].textContent, /Faltan|SKU/);
  assert.equal(ui.fields['copy-details'].open, false);
  await ui.fields.form.fire('submit');
  assert.equal(ui.assigned.length, 1);
  assert.ok(Math.abs(ui.assigned[0].quote.cost - 454.50) < 1e-10);
});
