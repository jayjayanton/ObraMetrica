/* Geometry corrections are local, explicit, and require subsequent approval.
   No freehand prediction or unvalidated quantities are silently accepted. */
(function(root){
'use strict';
const EPS=1e-7;
const pEq=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<EPS;
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
function ringOf(geom){
 if(geom?.type!=='Polygon'||!Array.isArray(geom.coordinates?.[0]))throw Error('Se necesita un contorno poligonal.');
 const ring=geom.coordinates[0];
 if(ring.length<4||!pEq(ring[0],ring.at(-1)))throw Error('El contorno original debe estar cerrado.');
 return ring.slice(0,-1);
}
function measure(ring){let twice=0;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];twice+=cross(a,b)}return Math.abs(twice)/2}
function on(a,b,p){return Math.abs(cross(sub(b,a),sub(p,a)))<EPS &&
 p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&
 p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS}
function inside(p,ring){let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
 const a=ring[i],b=ring[j];if(on(a,b,p))return false;
 if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }return yes}
function intersection(a,b,c,d){const v=sub(b,a),w=sub(d,c),z=cross(v,w);if(Math.abs(z)<EPS)return null;
 const t=cross(sub(c,a),w)/z,u=cross(sub(c,a),v)/z;
 if(t< -EPS||t>1+EPS||u< -EPS||u>1+EPS)return null;
 return{t,u,point:[a[0]+t*v[0],a[1]+t*v[1]]};}
function checkSelf(ring){
 if(ring.length<3||ring.length>1500||measure(ring)<EPS)throw Error('El polígono nuevo debe tener al menos tres vértices y área positiva.');
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];if(pEq(a,b))throw Error('El polígono contiene puntos repetidos.');
  for(let j=i+1;j<ring.length;j++){if(j===i||j===(i+1)%ring.length||(j+1)%ring.length===i)continue;
   const c=ring[j],d=ring[(j+1)%ring.length];if(intersection(a,b,c,d))throw Error('El polígono se cruza consigo mismo.');
  }
 }
}
const polygon=ring=>({type:'Polygon',coordinates:[[...ring,ring[0]]]});
function split(source,stroke){
 if(!Array.isArray(stroke)||stroke.length!==2)throw Error('Traza una línea con dos puntos.');
 if(source?.coordinates?.length!==1)throw Error('Para dividir por línea, usa un ambiente sin huecos; también puedes trazar un polígono interior.');
 const ring=ringOf(source);if(ring.length>1500)throw Error('Contorno demasiado complejo para edición local.');
 const [a,b]=stroke;if(pEq(a,b))throw Error('La línea tiene longitud cero.');
 const crosses=[];
 for(let i=0;i<ring.length;i++){
  const h=intersection(a,b,ring[i],ring[(i+1)%ring.length]);
  if(h&&!crosses.some(o=>pEq(o.point,h.point)))crosses.push({...h,edge:i});
 }
 crosses.sort((x,y)=>x.t-y.t);
 if(crosses.length!==2||crosses[0].edge===crosses[1].edge)throw Error('La línea debe cruzar el contorno en exactamente dos lados diferentes. Dibuja desde fuera de una pared hasta fuera de la pared opuesta.');
 const [first,last]=crosses;
 if(!inside([(first.point[0]+last.point[0])/2,(first.point[1]+last.point[1])/2],ring))throw Error('La división debe atravesar el interior del ambiente.');
 const walk=(from,to)=>{
  const out=[from.point];let i=from.edge;let loops=0;
  while(i!==to.edge){i=(i+1)%ring.length;out.push(ring[i]);if(++loops>ring.length)throw Error('No se pudo dividir el contorno.')}
  out.push(to.point);
  return out;
 };
 const r1=walk(first,last),r2=walk(last,first);
 checkSelf(r1);checkSelf(r2);
 const expected=measure(ring),actual=measure(r1)+measure(r2);
 if(Math.abs(expected-actual)>Math.max(1e-6,expected*1e-5))throw Error('Las áreas resultantes no conservan la superficie original.');
 return{retained:polygon(r1),created:polygon(r2),original_area:expected,areas:[measure(r1),measure(r2)]};
}
function carve(source,points){
 if(!Array.isArray(points)||points.length<3)throw Error('Haz clic al menos tres veces para crear un espacio.');
 const outline=ringOf(source);const cut=points.slice();
 if(pEq(cut[0],cut.at(-1)))cut.pop();
 checkSelf(cut);
 for(let i=0;i<cut.length;i++){
  const p=cut[i],q=cut[(i+1)%cut.length];
  for(const t of [0,.25,.5,.75,1]){
   const at=[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])];
   if(!inside(at,outline))throw Error('El polígono nuevo debe quedar completamente dentro del ambiente sin tocar el perímetro.');
   for(const hole of source.coordinates.slice(1)){if(inside(at,hole)||hole.some((v,j)=>on(v,hole[(j+1)%hole.length],at)))throw Error('El polígono nuevo no puede superponerse con huecos existentes.');}
  }
 }
 const existingArea=measure(outline)-source.coordinates.slice(1).reduce((sum,h)=>sum+measure(h.slice(0,-1)),0);
 const innerArea=measure(cut);
 if(innerArea>=existingArea-EPS)throw Error('El polígono nuevo dejaría el espacio original sin superficie.');
 const hole=[...cut].reverse();const remaining={type:'Polygon',coordinates:[...source.coordinates,[...hole,hole[0]]]};
 return{retained:remaining,created:polygon(cut),original_area:existingArea,areas:[existingArea-innerArea,innerArea]};
}
function redraw(source,points){
 if(!Array.isArray(points)||points.length<3)throw Error('Dibuja al menos tres vértices para reemplazar el perímetro.');
 const ring=points.slice();if(pEq(ring[0],ring.at(-1)))ring.pop();
 checkSelf(ring);
 const geom=polygon(ring);
 return{retained:geom,created:null,original_area:measure(ringOf(source)),areas:[measure(ring)]};
}
root.ObraRoomGeometry={split,carve,redraw,inside,measure,ringOf};
if(typeof module!=='undefined')module.exports=root.ObraRoomGeometry;
})(typeof window!=='undefined'?window:globalThis);
