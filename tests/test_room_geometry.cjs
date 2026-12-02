'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const geometry=require('../static/own-plans/room-geometry.js');
const quantity=require('../static/own-plans/quantity.js');
const room={type:'Polygon',coordinates:[[[0,0],[10,0],[10,6],[0,6],[0,0]]]};

test('two-point cutting line conserves 60 m2 across both new rooms',()=>{
 const result=geometry.split(room,[[5,-1],[5,7]]);
 assert.deepEqual(result.areas,[30,30]);
 assert.equal(quantity.measure(result.retained).area,30);
 assert.equal(quantity.measure(result.created).area,30);
});
test('polygon makes independently named new area and subtracts interior from old geometry',()=>{
 const result=geometry.carve(room,[[2,2],[4,2],[4,4],[2,4]]);
 assert.deepEqual(result.areas,[56,4]);
 assert.equal(quantity.measure(result.retained).area,56);
 assert.equal(quantity.measure(result.created).area,4);
 assert.equal(result.retained.coordinates.length,2);
});
test('redrawing outer boundary recalculates the complete area',()=>{
 const result=geometry.redraw(room,[[0,0],[12,0],[12,7],[0,7]]);
 assert.equal(result.areas[0],84);
 assert.equal(quantity.measure(result.retained).area,84);
});
test('geometry rejects self crossings, exterior carve, incomplete cuts and zero-area lines',()=>{
 assert.throws(()=>geometry.redraw(room,[[0,0],[5,5],[0,5],[5,0]]));
 assert.throws(()=>geometry.carve(room,[[1,1],[11,1],[1,3]]));
 assert.throws(()=>geometry.split(room,[[1,1],[2,2]]));
 assert.throws(()=>geometry.split(room,[[1,1],[1,1]]));
});
test('splitting polygons with existing holes is rejected rather than discarding exclusions',()=>{
 const result=geometry.carve(room,[[2,2],[4,2],[4,4],[2,4]]);
 assert.throws(()=>geometry.split(result.retained,[[5,-1],[5,7]]),/sin huecos/);
});
test('existing areas remain protected when invalid polygons are rejected',()=>{
 const original=JSON.stringify(room);
 assert.throws(()=>geometry.carve(room,[[0,0],[5,0],[5,5]]));
 assert.equal(JSON.stringify(room),original);
});
