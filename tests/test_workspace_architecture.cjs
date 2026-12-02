'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../static/own-plans/index.html'),'utf8');
const nav=fs.readFileSync(path.join(__dirname,'../static/own-plans/navigation-fix.js'),'utf8');

test('guide steps are explanatory buttons, not duplicate navigation anchors',()=>{
 const start=html.indexOf('<div class="studio-steps"');
 const guide=html.slice(start,html.indexOf('</div>',start)+6);
 assert.ok(start>=0);
 for (const key of ['upload','work','review','budget']) assert.ok(guide.includes('data-guide-step="'+key+'"'));
 assert.ok(!guide.includes('href='));
 assert.ok(html.includes('id="guide-detail"'));
});

test('top navigation uses distinct tool anchors and guide is independent',()=>{
 const start=html.indexOf('<nav aria-label="Navegación principal">');
 const header=html.slice(start,html.indexOf('</nav>',start)+6);
 for (const href of ['#main','#viewer','#qty-panel','#supplier-panel']) assert.ok(header.includes('href="'+href+'"'));
 assert.ok(!nav.includes('.studio-steps a[href'));
});

test('only supplier panel holds provider-link controls',()=>{
 const quantity=html.substring(html.indexOf('id="qty-panel"'),html.indexOf('id="supplier-panel"'));
 assert.ok(!quantity.includes('id="linked-source"'));
 const supplier=html.substring(html.indexOf('id="supplier-panel"'));
 for(const id of ['linked-source','sp-target-list','sp-browse']) assert.ok(supplier.includes('id="'+id+'"'));
});

test('room controls and fictional sample entry points exist',()=>{
 const review=fs.readFileSync(path.join(__dirname,'../static/own-plans/review.js'),'utf8');
 assert.ok(review.includes("review.id = 'reviewbtn'"));
 for(const id of ['room-cta-action','load-sample','review-feedback','sp-target-all','sp-target-current']) {
   assert.ok(html.includes('id="'+id+'"'),id);
 }
});

test('rename action renders local visible feedback for unchanged and updated names',()=>{
 const review=fs.readFileSync(path.join(__dirname,'../static/own-plans/review.js'),'utf8');
 assert.ok(review.includes("renameFeedback.id = 'rename-inline-feedback'"));
 assert.ok(review.includes("byId('renamebtn').textContent = 'Nombre ya guardado ✓'"));
 assert.ok(review.includes("byId('rename-inline-feedback').hidden = false"));
 assert.ok(review.includes("byId('detail').addEventListener('input'"));
});
