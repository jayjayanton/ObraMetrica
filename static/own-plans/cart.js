/* Project quotation cart; never initiates a supplier checkout or payment. */
(() => {
'use strict';
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(n);
const decimal=n=>new Intl.NumberFormat('es-EC',{maximumFractionDigits:2}).format(n);
const cart=$('cart-panel'),rows=$('cart-rows');
function create(tag,content,className){
 const n=document.createElement(tag);
 if(content!==undefined)n.textContent=content;
 if(className)n.className=className;
 return n;
}
function render(){
 const entries=quantityPanel.entriesForReport();
 $('cart-count').textContent=String(entries.length);
 rows.replaceChildren();
 let total=0,unpriced=0;
 for(const e of entries){
  const line=create('article',undefined,'cart-item');
  const head=create('div',undefined,'cart-item-head');
  const title=create('strong',e.room_name+' · '+({floor:'Piso',wall_tile:'Revestimiento',paint:'Pintura',skirting:'Zócalo'}[e.kind]||e.kind));
  const remove=create('button','Quitar','cart-remove');
  remove.type='button';remove.dataset.roomId=e.room_id;remove.dataset.kind=e.kind;
  head.append(title,remove);
  line.append(head);
  const product=e.source?.product||'Material sin producto vinculado';
  const meta=create('p',product+(e.source?.supplier?' · '+e.source.supplier:''),'cart-product');
  line.append(meta);
  if(e.source?.price_source==='dated_reference') {
    const date=e.source.observed_at?.slice(0,10)||'sin fecha';
    line.append(create('p','Precio de referencia observado el '+date+
      '. Verifica el precio actual y condiciones antes de comprar.','cart-price-warning'));
  }
  if(e.source?.url){
   const link=create('a','Ver ficha del producto ↗');
   link.href=e.source.url;link.target='_blank';link.rel='noopener noreferrer';
   line.append(link);
  }
  const quantity=decimal(e.required)+' '+e.unit+
    (e.packages!==null?' · '+e.packages+' cajas/envases':'')+
    (e.source?.dimensions?' · Pieza '+e.source.dimensions:'');
  line.append(create('p',quantity,'cart-quantity'));
  const bottom=create('div',undefined,'cart-item-bottom');
  bottom.append(create('span','Incluye '+decimal(e.waste)+' % de desperdicio'));
  if(Number.isFinite(e.cost)){total+=e.cost;bottom.append(create('strong',money(e.cost)));}
  else{unpriced++;bottom.append(create('strong','Sin precio'));}
  line.append(bottom);rows.append(line);
 }
 if(!entries.length)rows.append(create('p','Tu carrito está vacío. Confirma un producto para agregar una partida del ambiente seleccionado.','cart-empty'));
 $('cart-total').textContent=money(total);
 $('cart-context').textContent=entries.length+' partida(s) · Presupuesto material por ambiente; no es un pedido de Kywi.';
 $('cart-unpriced').textContent=(unpriced?unpriced+' partida(s) sin precio. ':'')+
  'No incluye mano de obra, transporte ni impuestos no especificados. Precios sujetos a confirmación.';
 $('cart-download').disabled=!entries.length;
 $('cart-save').disabled=!P;
}
function show(scroll=true){
 if(!P){window.ObraNavigation?.navigate('#supplier-panel');return}
 cart.hidden=false;
 render();
 window.ObraNavigation?.navigate('#supplier-panel');
 if(scroll)cart.scrollIntoView({behavior:'smooth',block:'nearest'});
}
$('cart-close').addEventListener('click',()=>{cart.hidden=true});
$('open-cart').addEventListener('click',()=>show());
$('cart-download').addEventListener('click',()=>$('qty-export').click());
$('cart-save').addEventListener('click',()=>$('save').click());
rows.addEventListener('click',e=>{
 const b=e.target.closest('button[data-room-id]');
 if(!b)return;
 quantityPanel.removeEntry(b.dataset.roomId,b.dataset.kind);
 render();
});
document.addEventListener('obra:project-opened',()=>{cart.hidden=true;render()});
document.addEventListener('obra:budget-updated',()=>show());
document.addEventListener('obra:view-updated',()=>{if(!cart.hidden)render()});
render();
window.ObraCart={show,render};
})();
