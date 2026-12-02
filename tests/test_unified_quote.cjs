'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
globalThis.ObraQuantity=require('../static/own-plans/quantity.js');
const Suppliers=require('../static/own-plans/suppliers.js');

const space={
 id:'room-1',name:'Ambiente de prueba',reviewed:true,
 geometry:{type:'Polygon',coordinates:[[[0,0],[10,0],[10,5],[0,5],[0,0]]]}
};
const wood={name:'Madera',supplier:'Prueba',price:6,price_unit:'m2',price_m2:6,coverage_m2:null};

test('50 m2 at USD 6/m2 is USD 300 before waste',()=>{
 const q=Suppliers.quote(space,true,wood,0);
 assert.equal(q.net,50);
 assert.equal(q.cost,300);
});

test('floor waste is applied to quantities, not silently ignored',()=>{
 const q=Suppliers.quote(space,true,wood,10);
 assert.ok(Math.abs(q.cost-330)<1e-7);
});

test('wall supplier quote uses wall length, height and deductions rather than floor area',()=>{
 const q=Suppliers.quote(space,true,wood,10,{kind:'wall_tile',length:10,height:2,deduct:2});
 assert.equal(q.net,18);
 assert.ok(Math.abs(q.cost-118.8)<1e-7);
});

test('whole boxes round up before multiplying the supplier box price',()=>{
 const box={name:'Ceramica en caja',supplier:'Prueba',price:24,price_unit:'box',price_m2:12,coverage_m2:2};
 const q=Suppliers.quote(space,true,box,10);
 assert.equal(q.packages,28);
 assert.equal(q.cost,672);
});

test('unapproved geometry cannot be used to create a supplier quote',()=>{
 assert.throws(()=>Suppliers.quote({...space,reviewed:false},true,wood,10),/Confirma escala/);
});

test('wall finishing requires checked dimensions',()=>{
 assert.throws(()=>Suppliers.quote(space,true,wood,10,{kind:'wall_tile',length:'',height:'',deduct:''}),/Ingresa/);
});
