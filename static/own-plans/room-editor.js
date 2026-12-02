/* In-place room corrections: two-point boundary split and interior polygon carve.
   All derived rooms are unapproved until reviewed by a human. */
(() => {
'use strict';
const $=id=>document.getElementById(id);
const ns='http://www.w3.org/2000/svg';
let mode=null,coords=[],sourceId=null,overlay=null;
const status=(msg,error=false)=>{$('edit-room-status').textContent=msg;$('edit-room-status').classList.toggle('error',error)};
const sourceRoom=()=>sourceId?room(sourceId):null;
function readPoint(event){
 const ctm=plan.getScreenCTM();
 if(!ctm)throw Error('El visor no está disponible.');
 const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(ctm.inverse());
 if(!Number.isFinite(point.x)||!Number.isFinite(point.y))throw Error('No se pudo ubicar el punto en el plano.');
 return[point.x,-point.y];
}
function draw(){
 overlay?.remove();overlay=null;
 if(!coords.length)return;
 const points=coords.map(([x,y])=>x+','+-y).join(' ');
 overlay=document.createElementNS(ns,'polyline');
 overlay.setAttribute('points',points);
 overlay.setAttribute('class','room-edit-preview');
 overlay.setAttribute('fill','none');
 overlay.setAttribute('stroke-width','.07');
 overlay.setAttribute('pointer-events','none');
 plan.append(overlay);
}
function reset(quiet=false){
 mode=null;coords=[];sourceId=null;overlay?.remove();overlay=null;
 for(const id of ['edit-split','edit-polygon','edit-replace'])$(id).setAttribute('aria-pressed','false');
 $('edit-cancel').hidden=true;
 $('edit-confirm').hidden=true;
 plan.classList.remove('editing');
 if(!quiet)status('Trazo cancelado. Puedes seleccionar un ambiente o comenzar otra corrección.');
}
function begin(next){
 const space=selected.length===1?room(selected[0]):null;
 if(!space){status('Selecciona primero un ambiente del plano.',true);return}
 if(space.reviewed){status('Retira la aprobación de este espacio antes de cambiar su contorno.',true);return}
 if(!P?.scale_confirmed){status('Confirma las unidades y escala del dibujo para recalcular áreas en m².',true);$('scale').focus({preventScroll:true});return}
 reset(true);sourceId=space.id;mode=next;coords=[];
 setMoveMode(false);$('bulk-pick').setAttribute('aria-pressed','false');
 plan.classList.add('editing');
 $(next==='split'?'edit-split':'edit-polygon').setAttribute('aria-pressed','true');
 $('edit-cancel').hidden=false;
 $('edit-confirm').hidden=false;
 $('edit-room-name').value=next==='replace'?space.name:'Nuevo ambiente';
 status(next==='split'?'Haz clic en dos puntos: empieza ligeramente fuera de un borde y termina fuera del borde opuesto.':
  next==='replace'?'Redibuja el perímetro correcto con al menos 3 vértices, y guarda el nuevo nombre y área.':
  'Haz clic dentro del ambiente para colocar al menos tres vértices. Pulsa Guardar geometría al finalizar.');
}
$('edit-split').addEventListener('click',()=>begin('split'));
$('edit-polygon').addEventListener('click',()=>begin('polygon'));
$('edit-replace').addEventListener('click',()=>begin('replace'));
$('edit-cancel').addEventListener('click',()=>reset());
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&mode){e.preventDefault();reset()}
 if(e.key==='Backspace'&&mode&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)){
   e.preventDefault();coords.pop();draw();status(coords.length+' puntos del trazo.');
 }
});
plan.addEventListener('click',event=>{
 if(!mode)return;
 event.preventDefault();event.stopImmediatePropagation();
 try{
  if(!sourceRoom()){reset();return}
  if(mode==='split'&&coords.length>=2)return;
  if(mode==='polygon'&&coords.length>=1500)throw Error('Máximo 1500 vértices en el editor local.');
  coords.push(readPoint(event));
  draw();
  if(mode==='split'&&coords.length===2){
   const result=ObraRoomGeometry.split(sourceRoom().geometry,coords);
   status('División geométrica válida: '+result.areas.map(x=>x.toFixed(2)+' m²').join(' + ')+'. Escribe el nombre y guarda para crear el nuevo ambiente.');
  }else if(mode==='polygon'&&coords.length>=3){
   try{
    const result=mode==='replace'?ObraRoomGeometry.redraw(sourceRoom().geometry,coords):
      ObraRoomGeometry.carve(sourceRoom().geometry,coords);
    status('Área preliminar: '+(mode==='replace'?result.areas[0]:result.areas[1]).toFixed(2)+' m². Puedes seguir trazando o guardar.');
   }catch{status(coords.length+' vértices. Pulsa Guardar para validar el polígono.')}
  }else status(coords.length+' punto(s) añadidos. '+(mode==='split'?'Falta el segundo punto.':'Se necesitan al menos 3 puntos.'));
 }catch(e){status(e.message,true);if(mode==='split'&&coords.length>=2){coords=[];draw()}}
},true);
$('edit-finish').addEventListener('click',()=>{
 const source=sourceRoom();
 if(!source||!mode){status('Primero comienza una corrección.',true);return}
 const name=$('edit-room-name').value.trim();
 if(!name||name.length>100){status('Escribe un nombre de máximo 100 caracteres para el nuevo ambiente.',true);return}
 try{
  const result=mode==='split'?ObraRoomGeometry.split(source.geometry,coords):
    mode==='replace'?ObraRoomGeometry.redraw(source.geometry,coords):ObraRoomGeometry.carve(source.geometry,coords);
  localReview.validate(result.retained);
  if(mode==='replace'){
    for(const other of P.rooms){
      if(other.id!==source.id&&other.reviewed&&localReview.overlap(result.retained,other.geometry))
        throw Error('El nuevo contorno se superpone con otro ambiente aprobado.');
    }
    const stats=ObraQuantity.measure(result.retained);
    const id='redraw-'+Date.now().toString(36);
    const revised={...source,name,geometry:result.retained,area_m2:stats.area,
      perimeter_m:stats.perimeter,reviewed:false,printed_area_m2:null,
      flags:[...new Set([...(source.flags||[]),'user_edited'])],label_ids:[id]};
    const polygonRing=result.retained.coordinates[0];
    const center=[
      (Math.min(...polygonRing.map(x=>x[0]))+Math.max(...polygonRing.map(x=>x[0])))/2,
      (Math.min(...polygonRing.map(x=>x[1]))+Math.max(...polygonRing.map(x=>x[1])))/2
    ];
    const labels=P.labels.filter(l=>!(l.candidate_ids||[]).includes(source.id));
    labels.push({id,name,point:center,candidate_ids:[source.id],printed_area_m2:null});
    commit({...P,rooms:P.rooms.map(r=>r.id===source.id?revised:r),labels});
    selected=[source.id];refresh();focusRoom(source.id);reset(true);
    const msg='Perímetro corregido de «'+name+'»: '+stats.area.toFixed(2)+' m². Revisa y aprueba el ambiente antes de cotizar.';
    status(msg);roomFeedback(msg);notice(msg);
    return;
  }
  localReview.validate(result.created);
  for(const other of P.rooms){
   if(other.id===source.id)continue;
   if(other.reviewed&&localReview.overlap(result.created,other.geometry))throw Error('El nuevo espacio se superpone con otro aprobado. Corrige el polígono.');
  }
  const suffix=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
  const newId=source.id+'-manual-'+suffix;
  const retainLabel='label-retained-'+suffix,newLabel='label-new-'+suffix;
  const measure=a=>ObraQuantity.measure(a);
  const edits=['user_edited'];
  const retained={...source,geometry:result.retained,...{
    area_m2:measure(result.retained).area,perimeter_m:measure(result.retained).perimeter,
    reviewed:false,printed_area_m2:null,flags:[...new Set([...(source.flags||[]),...edits])],label_ids:[retainLabel]
  }};
  const created={...source,id:newId,name,geometry:result.created,
    area_m2:measure(result.created).area,perimeter_m:measure(result.created).perimeter,
    reviewed:false,printed_area_m2:null,flags:['user_edited'],label_ids:[newLabel],source:'manual_polygon'};
  const position=geom=>{
   const ring=geom.coordinates[0],xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
   return[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
  };
  const labels=P.labels.filter(label=>!(label.candidate_ids||[]).includes(source.id));
  labels.push(
   {id:retainLabel,name:retained.name,point:position(retained.geometry),candidate_ids:[retained.id],printed_area_m2:null},
   {id:newLabel,name,point:position(created.geometry),candidate_ids:[created.id],printed_area_m2:null}
  );
  const index=P.rooms.findIndex(r=>r.id===source.id);
  const rooms=[...P.rooms];rooms.splice(index,1,retained,created);
  commit({...P,rooms,labels});
  selected=[newId];refresh();focusRoom(newId);
  reset(true);
  const message='Ambiente «'+name+'» creado: '+created.area_m2.toFixed(2)+' m². '+
    'Área restante de «'+retained.name+'»: '+retained.area_m2.toFixed(2)+' m². '+
    'Ambos espacios deben aprobarse antes de cotizar.';
  status(message);roomFeedback(message);notice(message);
 }catch(e){status(e.message,true)}
});
document.addEventListener('obra:project-opened',()=>reset(true));
document.addEventListener('obra:view-updated',()=>{
 if(mode&&!sourceRoom())reset();
});
window.ObraRoomEditor={start:begin,cancel:reset};
})();
