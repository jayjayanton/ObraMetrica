'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const Product = require('../static/own-plans/product-link.js');
globalThis.ObraQuantity = require('../static/own-plans/quantity.js');
const Supplier = require('../static/own-plans/suppliers.js');

const room = {id:'live-cad-room',name:'Dormitorio',
  geometry:{type:'Polygon',coordinates:[[[0,0],[10,0],[10,5],[0,5],[0,0]]]}, reviewed:true};

test('user-copied Kywi product facts can identify an unambiguous box price and coverage', () => {
  const facts=Product.productFacts(
    'Piso flotante laminado Basic Sutter Oak; Caja 2.92 m² - KRONOTEX\nSKU: 700262\n$45,45');
  assert.equal(facts.sku,'700262');
  assert.equal(facts.price,45.45);
  assert.equal(facts.coverage_m2,2.92);
  assert.equal(facts.price_unit,'box');
});

test('multiple visible price values must never be guessed',()=>{
  const facts=Product.productFacts('SKU: 700262\n$45,45\n$49,99\nCaja 2.92 m²');
  assert.equal(facts.price,undefined);
});

test('confirmed supplier quote uses live CAD dimensions and rounds boxes before costing',()=>{
  const offered={price:24,price_unit:'box',price_m2:12,coverage_m2:2};
  const q=Supplier.quote(room,true,offered,10,{kind:'floor'});
  assert.equal(q.net,50);
  assert.equal(q.packages,28);
  assert.equal(q.cost,672);
});

test('wall finishes use verified wall dimensions, not an area estimate from the floor',()=>{
  const offered={price:6,price_unit:'m2',price_m2:6,coverage_m2:null};
  const q=Supplier.quote(room,true,offered,10,{kind:'wall_tile',length:10,height:2.5,deduct:5});
  assert.equal(q.net,20);
  assert.ok(Math.abs(q.cost-132)<1e-8);
});

test('unapproved or unscaled CAD rooms cannot be priced',()=>{
  const offer={price:6,price_unit:'m2',price_m2:6,coverage_m2:null};
  assert.throws(()=>Supplier.quote(room,false,offer,0),/Confirma escala/);
  assert.throws(()=>Supplier.quote({...room,reviewed:false},true,offer,0),/Confirma escala/);
});
