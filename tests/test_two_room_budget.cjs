'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const rooms=JSON.parse(fs.readFileSync(path.join(__dirname,'../static/own-plans/sample-two-rooms.json'),'utf8'));
globalThis.ObraQuantity=require('../static/own-plans/quantity.js');
const suppliers=require('../static/own-plans/suppliers.js');
const [r60,r50]=rooms.rooms.map(r=>({...r,reviewed:true}));
const wood={name:'Madera ejemplo A',supplier:'Prueba',url:'https://example.org/a',
 price:6,price_unit:'m2',price_m2:6,coverage_m2:null};
const alternate={name:'Madera ejemplo B',supplier:'Prueba',url:'https://example.org/b',
 price:24,price_unit:'box',price_m2:12,coverage_m2:2};

test('two independent geometries have expected measured room surfaces',()=>{
 assert.equal(globalThis.ObraQuantity.measure(r60.geometry).area,60);
 assert.equal(globalThis.ObraQuantity.measure(r50.geometry).area,50);
 assert.notEqual(r60.id,r50.id);
});

test('same hardwood can be priced separately for 60 m² and 50 m² rooms',()=>{
 const a=suppliers.quote(r60,true,wood,10,{kind:'floor'});
 const b=suppliers.quote(r50,true,wood,10,{kind:'floor'});
 assert.equal(a.room_id,r60.id);
 assert.equal(b.room_id,r50.id);
 assert.ok(Math.abs(a.cost-396)<1e-9);
 assert.ok(Math.abs(b.cost-330)<1e-9);
 assert.ok(Math.abs(a.cost+b.cost-726)<1e-9);
});

test('mix-and-match floors retain independent product costs and box rounding',()=>{
 const a=suppliers.quote(r60,true,wood,10,{kind:'floor'});
 const b=suppliers.quote(r50,true,alternate,10,{kind:'floor'});
 assert.equal(b.packages,28);
 assert.equal(b.cost,672);
 assert.equal(a.cost,396);
 assert.equal(a.cost+b.cost,1068);
});

test('unapproved rooms cannot be silently assigned a product',()=>{
 assert.throws(()=>suppliers.quote(rooms.rooms[0],true,wood,10,{kind:'floor'}),/Confirma escala/);
 assert.throws(()=>suppliers.quote(r60,false,wood,10,{kind:'floor'}),/Confirma escala/);
});

test('wall quantity requires verified room-specific length rather than applying floor area to all rooms',()=>{
 assert.throws(()=>suppliers.quote(r60,true,wood,10,{kind:'wall_tile',length:'',height:2.5,deduct:0}),/Ingresa/);
 const wall=suppliers.quote(r50,true,wood,10,{kind:'wall_tile',length:10,height:2.5,deduct:5});
 assert.equal(wall.net,20);
 assert.ok(Math.abs(wall.cost-132)<1e-8);
});
