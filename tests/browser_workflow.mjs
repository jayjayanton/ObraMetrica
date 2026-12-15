import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const url='http://127.0.0.1:8765/static/own-plans/index.html';
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
async function clickButton(id){await page.locator('#'+id).click();}
async function loadSample(){
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await clickButton('load-sample');
 await page.locator('#review-work').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.getElementById('filename').textContent.includes('Dos habitaciones'));
 await page.locator('#scale').check();
}
async function svgClicks(coords){
 await page.evaluate(points=>{
  const svg=document.getElementById('plan'),matrix=svg.getScreenCTM();
  for(const [x,y] of points){
   const p=new DOMPoint(x,y).matrixTransform(matrix);
   svg.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:p.x,clientY:p.y}));
  }
 },coords);
}

try {
 // The public estimator is independent from the CAD project.
 for (const width of [1440, 390, 320]) {
  await page.setViewportSize({width,height:844});
  await page.goto(new URL('../../',url).href);
  await page.locator('#homeTitle').waitFor();
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.locator('[data-demo-room="habitacion"]').click();
  assert.equal(await page.locator('#om-demo-required').innerText(),'19,8');
  await page.locator('#demo-waste').press('ArrowRight');
  assert.equal(await page.locator('#om-demo-required').innerText(),'19,98');
  await page.locator('[data-plan-room="cocina"]').click();
  assert.equal(await page.locator('#om-demo-required').innerText(),'13,32');
  await page.locator('.entry-links a.primary').click();
  await page.locator('#load-sample').waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const nav=page.locator('.mast nav');
  assert.ok(await nav.evaluate(el=>el.scrollWidth<=el.clientWidth),'Cart fits on screen');
 }
 await page.setViewportSize({width:1440,height:900});
 console.log('PASS: public estimate, CAD entry and responsive navigation');

 // Normal CAD selection, scale, room approval, and multi-room cart.
 await loadSample();
 const before=await page.locator('#plan').getAttribute('viewBox');
 await page.locator('#rooms button[data-id="demo-room-50"]').click();
 const after=await page.locator('#plan').getAttribute('viewBox');
 assert.notEqual(before,after,'Selecting an ambiente should zoom to it');
 await page.locator('#reviewbtn').click();
 await page.locator('#rooms button[data-id="demo-room-60"]').click();
 await page.locator('#reviewbtn').click();
 await page.locator('#rooms button[data-id="demo-room-50"]').click();
 await page.locator('#bulk-pick').click();
 await page.locator('#rooms button[data-id="demo-room-60"]').click();
 assert.equal(await page.locator('#sp-target-list input:checked').count(),2,'Both selected approved rooms are marked');
 await page.locator('.mast nav a[href="#supplier-panel"]').click();
 await page.locator('#sp-target-all').click();
 await page.locator('#sp-target-list input').last().uncheck();
 assert.equal(await page.locator('#sp-target-list input:checked').count(),1,'One excluded room is not targeted');
 await page.locator('#sp-target-list input').last().check();
 assert.equal(await page.locator('#sp-target-list input:checked').count(),2);
 await page.locator('[data-supplier-category="carpet"]').click();
 assert.match(await page.locator('#sp-browse').getAttribute('href'),/alfombras-y-protectores/);
 await page.locator('[data-supplier-category="laminate"]').click();
 await page.locator('#sp-import-demo').click();
 await page.locator('#sp-form button[type=submit]').click();
 await page.locator('#cart-panel').waitFor({state:'visible'});
 assert.equal(await page.locator('#cart-rows article.cart-item').count(),2,'Budget must show separate room lines');
 assert.match(await page.locator('#cart-total').innerText(),/1[.,]496/);
 console.log('PASS: zoom, two-room selection, fictional product pricing and cart');

 // Kywi reference: published selling price is prefilled with its observation date.
 await page.route('**/api/materials/import',route=>route.fulfill({
  status:200,contentType:'application/json',body:JSON.stringify({status:'manual',reason:'not_authorized_or_unsupported'})
 }));
 await page.locator('#sp-import-url').fill('https://www.kywi.com.ec/piso-flot-spc-5mm-roble-monaco-cj176mt-341561/p');
 await clickButton('sp-import-link');
 assert.equal(await page.locator('#sp-sku').inputValue(),'341561');
 assert.equal(await page.locator('#sp-coverage').inputValue(),'1.76');
 assert.equal(await page.locator('#sp-price').inputValue(),'43.3');
 assert.match(await page.locator('#sp-price-source').innerText(),/observado.*2026-12-02/i);
 console.log('PASS: Kywi SKU/box and dated observed selling-price prefill; installment excluded');

 // User-copied product block has the active retail price, an old list price,
 // and financing terms: only the actual selling amount belongs in the quote.
 await page.locator('#sp-copy-details').evaluate(el=>el.open=true);
 await page.locator('#sp-copy-text').fill(
  'Piso flotante SPC ROBLE MONACO de 122 x 18 cm x 5 mm Caja 1.76 m2. - MAX FLOORING\n'+
  'SKU: 341561\n$33,77\n$43,30\nDifierelo a 3 cuotas de: $11,25 sin interés'
 );
 await page.locator('#sp-copy-parse').click();
 assert.equal(await page.locator('#sp-price').inputValue(),'33.77');
 assert.equal(await page.locator('#sp-previous-price').inputValue(),'$43.30');
 assert.match(await page.locator('#sp-price-source').innerText(),/cuotas no se usan/i);
 await page.locator('#sp-copy-text').fill(
  'Piso flotante SPC ROBLE MONACO de 122 x 18 cm x 5 mm Caja 1.76 m2. - MAX FLOORING\n'+
  'SKU: 341561\n$43,30\nDifierelo a 3 cuotas de: $14,43 sin interés'
 );
 await page.locator('#sp-copy-parse').click();
 assert.equal(await page.locator('#sp-price').inputValue(),'43.3');
 assert.equal(await page.locator('#sp-previous-price').inputValue(),'');
 console.log('PASS: copied selling price beats previous price and installment options');

 // Geometry split and named derived room are recalculated without approval.
 await loadSample();
 await clickButton('edit-split');
 await svgClicks([[5,0.5],[5,-6.5]]);
 await page.locator('#edit-room-name').fill('Nueva habitación 30');
 await clickButton('edit-finish');
 assert.equal(await page.locator('#rooms button[data-id]').count(),3);
 const splitStatus=await page.locator('#edit-room-status').innerText();
 const newArea=Number(splitStatus.match(/creado: ([0-9.]+) m²/)?.[1]);
 const remainingArea=Number(splitStatus.match(/»: ([0-9.]+) m²/)?.[1]);
 assert.ok(Math.abs(newArea-30)<.25,'new split area: '+splitStatus);
 assert.ok(Math.abs(newArea+remainingArea-60)<.05,'split must conserve original area: '+splitStatus);
 console.log('PASS: named line-split, area recalculation');

 // Free polygon carve within the original 60 square metre room.
 await loadSample();
 await clickButton('edit-polygon');
 await svgClicks([[2,-2],[4,-2],[4,-4],[2,-4]]);
 await page.locator('#edit-room-name').fill('Baño interior');
 await clickButton('edit-finish');
 assert.equal(await page.locator('#rooms button[data-id]').count(),3);
 const carveStatus=await page.locator('#edit-room-status').innerText();
 const carveArea=Number(carveStatus.match(/creado: ([0-9.]+) m²/)?.[1]);
 assert.ok(Math.abs(carveArea-4)<.25,'Polygon area should be about 4 m², got '+carveArea);
 console.log('PASS: named interior polygon, area subtraction');

 // Existing room outer boundary redrawn to 12m x 7m = 84 square metres.
 await loadSample();
 await clickButton('edit-replace');
 await svgClicks([[0,0],[12,0],[12,-7],[0,-7]]);
 await page.locator('#edit-room-name').fill('Sala corregida');
 await clickButton('edit-finish');
 assert.equal(await page.locator('#rooms button[data-id]').count(),2);
 const redrawStatus=await page.locator('#edit-room-status').innerText();
 const correctedArea=Number(redrawStatus.match(/: ([0-9.]+) m²/)?.[1]);
 assert.ok(Math.abs(correctedArea-84)<.5,'Redrawn area should be about 84 m², got '+correctedArea);
 console.log('PASS: redraw perimeter and recalculate');
 if(errors.length)throw Error('Browser JS errors: '+errors.join(' | '));
} finally {
 await browser.close();
}
