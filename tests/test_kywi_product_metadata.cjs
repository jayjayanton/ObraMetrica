'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const parser=require('../static/own-plans/product-link.js');
globalThis.ObraQuantity=require('../static/own-plans/quantity.js');
const supplier=require('../static/own-plans/suppliers.js');

const link='https://www.kywi.com.ec/piso-flot-spc-5mm-roble-monaco-cj176mt-341561/p';
const description='Piso flotante SPC ROBLE MONACO de 122 x 18 cm x 5 mm con textura de madera Caja 1.76 m2. - MAX FLOORING';

test('Kywi URL preloads SKU, dimensions, coverage and a dated observed selling price',()=>{
 const facts=parser.fromProductUrl(link);
 assert.equal(facts.sku,'341561');
 assert.equal(facts.coverage_m2,1.76);
 assert.equal(facts.thickness_mm,5);
 assert.equal(facts.price_unit,'box');
 assert.equal(facts.material,'vinyl');
 assert.equal(facts.dimensions,'122 × 18 cm × 5 mm');
 assert.equal(facts.units_per_box,8);
 assert.equal(facts.source,'reference_specifications');
 assert.equal(facts.price,43.30);
 assert.equal(facts.currency,'USD');
 assert.equal(facts.selling_price_source,'dated_reference');
 assert.equal(facts.reference_date,'2026-12-02');
 assert.ok(facts.needs_confirmation);
});
test('physical NLP extracts 122 × 18 cm, 5 mm and 1.76 m² box coverage',()=>{
 const facts=parser.physicalFacts(description);
 assert.equal(facts.dimensions,'122 × 18 cm × 5 mm');
 assert.equal(facts.board_m2,0.2196);
 assert.equal(facts.thickness_mm,5);
 assert.equal(facts.coverage_m2,1.76);
 assert.equal(facts.price_unit,'box');
});
test('Kywi price block chooses active promotional price before old price and excludes installments',()=>{
 const text=description+'\nSKU: 341561\n$33,77\n$43,30\nDifierelo a 3 cuotas de: $11,25';
 const facts=parser.productFacts(text);
 assert.equal(facts.sku,'341561');
 assert.equal(facts.coverage_m2,1.76);
 assert.equal(facts.price,33.77);
 assert.equal(facts.list_price,43.30);
 assert.equal(facts.selling_price_source,'product_price_block');
});
test('confirmed box price provides price per square metre and purchase total',()=>{
 const offer=supplier.normalize({name:description,supplier:'Kywi',
  sku:'341561',url:link,material:'vinyl',finish:'wood',currency:'USD',
  price:43.30,price_unit:'box',coverage_m2:1.76},'manual');
 assert.ok(Math.abs(offer.price_m2-43.30/1.76)<1e-8);
 const room={id:'50m',name:'Habitación 50',reviewed:true,geometry:{type:'Polygon',
  coordinates:[[[0,0],[10,0],[10,5],[0,5],[0,0]]]}};
 const q=supplier.quote(room,true,offer,10);
 assert.equal(q.packages,32);
 assert.ok(Math.abs(q.cost-1385.60)<1e-7);
});
test('a URL without product metadata never invents price or coverage',()=>{
 const facts=parser.fromProductUrl('https://www.kywi.com.ec/roble-madera/p');
 assert.equal(facts.price,undefined);
 assert.equal(facts.coverage_m2,undefined);
});

test('carpet/moqueta classification is supported without treating linear metres as square metres',()=>{
 const facts=parser.fromProductUrl('https://www.kywi.com.ec/moqueta-caucho-negro-123456/p');
 assert.equal(facts.material,'carpet');
 assert.equal(facts.price_unit,undefined);
 assert.equal(facts.coverage_m2,undefined);
 assert.ok(supplier.materials.carpet);
 assert.throws(()=>supplier.normalize({
  name:'Moqueta por metro lineal',supplier:'Kywi',sku:'123456',material:'carpet',
  finish:'plain',currency:'USD',price:12,price_unit:'m',coverage_m2:null,
  url:'https://www.kywi.com.ec/moqueta-caucho-negro-123456/p'
 }),/unidad de venta/);
});

test('single displayed selling price is used without confusing installment amount',()=>{
 const text=description+'\nSKU: 341561\n$43,30\nDifierelo a 3 cuotas de: $14,43 sin interés';
 const facts=parser.productFacts(text);
 assert.equal(facts.price,43.30);
 assert.equal(facts.list_price,undefined);
 assert.equal(facts.coverage_m2,1.76);
 assert.equal(facts.price_unit,'box');
});
test('an installment alone or a non-product price block never becomes selling price',()=>{
 assert.deepEqual(parser.sellingPriceFacts('SKU: 341561\nDifierelo a 3 cuotas de: $14,43'),{});
 assert.deepEqual(parser.sellingPriceFacts('SKU: 341561\n$43,30\n$20,00'),{});
 assert.deepEqual(parser.sellingPriceFacts('$43,30\nDifierelo a 3 cuotas de: $14,43'),{});
});
