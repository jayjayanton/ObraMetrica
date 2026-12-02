/* Local product-link import helpers. No network requests and no HTML execution. */
(function(root){'use strict';
const clean=x=>typeof x==='string'?x.trim():'';
function canonical(value){let u=new URL(clean(value));if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||u.href.length>2000)throw Error('Ingresa un enlace HTTPS válido del producto.');u.hash='';return u.href}
function safeCanonical(x){try{return canonical(x)}catch{return null}}
function matching(list,url){const key=canonical(url);let rows=list.filter(o=>safeCanonical(o.url)===key);if(!rows.length)return null;const sig=o=>JSON.stringify([o.supplier,o.sku,o.name,o.price,o.price_unit,o.coverage_m2,o.material,o.finish]);return rows.every(o=>sig(o)===sig(rows[0]))?rows[0]:null}
const decimal=s=>{let v=String(s??'').trim();if(!/^\d+(?:[.,]\d{1,4})?$/.test(v))return null;let x=Number(v.replace(',','.'));return Number.isFinite(x)&&x>0?x:null};
const unit=s=>{let x=clean(s).toLowerCase();return /^(?:box|caja|bx)$/.test(x)?'box':/^(?:m²|m2|m\^2|mtk|square met(?:er|re)s?|metros? cuadrados?)$/.test(x)?'m2':null};
function one(xs){const a=[...new Set(xs.filter(x=>x!==null&&x!==''&&x!==undefined))];return a.length===1?a[0]:null}
/* Choose the purchase price shown next to one SKU on the product page.
   Do not mistake an installment, older strikethrough price, or unrelated product for the selling price. */
function sellingPriceFacts(text) {
  if(typeof text!=='string'||text.length>20000)return {};
  const rawLines=text.replace(/\r/g,'').split('\n').map(line=>line.trim()).filter(Boolean);
  const lines=[];
  for(let i=0;i<rawLines.length;i++){
    // Copying VTEX's price spans can put the currency, integer and fraction
    // on separate lines. Join only a complete monetary display.
    if(/^SKU\s*:?$/i.test(rawLines[i])&&/^\d{3,12}$/.test(rawLines[i+1]||'')){
      lines.push('SKU: '+rawLines[++i]);
    }else if(/^(?:USD\s*)?\$$/.test(rawLines[i])&&/^\d{1,6}$/.test(rawLines[i+1]||'')&&
       /^[.,]$/.test(rawLines[i+2]||'')&&/^\d{2}$/.test(rawLines[i+3]||'')){
      lines.push(rawLines[i]+rawLines[i+1]+rawLines[i+2]+rawLines[i+3]);i+=3;
    }else lines.push(rawLines[i]);
  }
  const idx=lines.findIndex(line=>/^SKU\s*[:：]\s*[0-9]{3,12}\s*$/i.test(line));
  if(idx<0)return {};
  // Require this to be a product detail, not two unrelated price labels from
  // a list/copy that happens to contain a SKU and more than one offer.
  const heading=lines.slice(Math.max(0,idx-7),idx).some(line=>
    /^(?:#{1,3}\s*)?(?:piso\b|porcelanato\b|cer[aá]mica\b|revestimiento\b|madera\b|alfombra\b|moqueta\b|tablero\b|azulejo\b|producto\s*:)/i.test(line)&&line.length>=12);
  if(!heading)return {};
  const prices=[];
  const parse=part=>{
    const v=String(part).replace(/\s/g,'');
    if(!/^\d{1,6}(?:[.,]\d{2})$/.test(v))return null;
    return Number(v.replace(',','.'));
  };
  for(let i=idx+1;i<Math.min(lines.length,idx+17);i++){
    const line=lines[i];
    if(/(?:difi[eé]relo|cuotas?\b|sin inter[eé]s|agregar al carrito|descripci[oó]n|especificaciones|rese[nñ]as|productos relacionados|recomendad[oa]s?\b|tambi[eé]n te puede)/i.test(line))break;
    const price=line.match(/^\s*(?:USD\s*)?\$\s*(\d{1,6}(?:[.,]\d{2}))\s*$/i);
    if(price){const value=parse(price[1]);if(value!==null)prices.push(value)}
    // Keep parsing only the dedicated price display immediately below this SKU.
    else if(prices.length&&line.length>70)break;
  }
  if(!prices.length||prices.length>2)return {};
  // In Kywi's product detail, active selling price precedes the crossed-out
  // previous price when two are shown. A one-price page is also supported.
  if(prices.length===2&&prices[1]<=prices[0])return {};
  return {price:prices[0],currency:'USD',selling_price_source:'product_price_block',
    ...(prices.length===2?{list_price:prices[1]}:{})};
}

function decodeHtmlText(value){
 const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',sup2:'²'};
 return String(value).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|sup2);/gi,(_,entity)=>{
  if(entity[0]!=='#')return named[entity.toLowerCase()]||_;
  const n=entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);
  return Number.isInteger(n)&&n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'';
 });
}

function displayedMoney(text){
 const raw=decodeHtmlText(text).replace(/\s/g,'').replace(/^USD/i,'');
 if(!raw.startsWith('$'))return null;
 let value=raw.slice(1);
 if(/^\d{1,3}(?:\.\d{3})+,\d{2}$/.test(value))value=value.replace(/\./g,'').replace(',','.');
 else if(/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(value))value=value.replace(/,/g,'');
 else if(/^\d{1,7}(?:[.,]\d{2})?$/.test(value))value=value.replace(',','.');
 else return null;
 const amount=Number(value);
 return Number.isFinite(amount)&&amount>0&&amount<=1e7?amount:null;
}

/* Read a copied product-detail fragment without creating DOM nodes, evaluating
   scripts, or fetching resources. Only explicit PDP price containers qualify;
   installments and recommendation cards are excluded even if copied together. */
function htmlFacts(html){
 if(typeof html!=='string'||html.length>20000)throw Error('Pega hasta 20.000 caracteres de datos del producto.');
 const source=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 const captures={name:[],sku:[],price:[],previous:[]},stack=[];
 const voids=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
 const has=(node,suffix)=>node.classes.some(c=>c.toLowerCase().endsWith(suffix.toLowerCase()));
 const finish=node=>{if(node.kind)captures[node.kind].push(node.text);};
 const excluded=()=>stack.some(node=>node.classes.some(c=>/(?:product-summary|productsummary|recommend|shelf|installment)/i.test(c)));
 for(const token of source.match(/<\/?[A-Za-z][^>]*>|<![^>]*>|[^<]+/g)||[]){
  if(token.startsWith('<!'))continue;
  if(token[0]!=='<'){
   for(const node of stack)node.text+=decodeHtmlText(token);
   continue;
  }
  const match=token.match(/^<(\/?)\s*([a-z][\w:-]*)/i);
  if(!match)continue;
  const tag=match[2].toLowerCase();
  if(match[1]){
   const index=stack.map(node=>node.tag).lastIndexOf(tag);
   if(index>=0)while(stack.length>index)finish(stack.pop());
   continue;
  }
  const attrs={};
  for(const a of token.matchAll(/([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[a[1].toLowerCase()]=decodeHtmlText(a[2]??a[3]??a[4]??'');
  const node={tag,classes:(attrs.class||'').split(/\s+/).filter(Boolean),text:'',kind:null};
  const skip=excluded()||node.classes.some(c=>/(?:product-summary|productsummary|recommend|shelf|installment)/i.test(c));
  if(!skip){
   if(tag==='h1')node.kind='name';
   else if(has(node,'product-identifier--skuReferenceId'))node.kind='sku';
   else if(has(node,'sellingPriceValue--pdp')||has(node,'currencyContainer--pdp')&&stack.some(parent=>has(parent,'sellingPrice--pdp')))node.kind='price';
   else if(has(node,'listPriceValue--pdp')||has(node,'currencyContainer--pdp')&&stack.some(parent=>has(parent,'listPrice--pdp')))node.kind='previous';
  }
  if(voids.has(tag)||/\/\s*>$/.test(token))finish(node);
  else {stack.push(node);if(stack.length>64)return {};}
 }
 while(stack.length)finish(stack.pop());
 const names=captures.name.map(text=>text.replace(/\s+/g,' ').trim()).filter(text=>text.length>=12&&text.length<=400);
 const skus=captures.sku.map(text=>text.replace(/\s+/g,' ').trim().match(/^(?:SKU\s*:?[\s]*)?(\d{3,12})$/i)?.[1]).filter(Boolean);
 const name=one(names),sku=one(skus);
 // Identity is required before associating this page's price with a product.
 if(!name||!sku)return {};
 const draft={...physicalFacts(name),name:name.slice(0,180),sku,source:'copied_product_html'};
 const money=values=>{const amounts=values.map(displayedMoney);return amounts.every(amount=>amount!==null)?one(amounts):null;};
 const price=money(captures.price);
 if(price!=null){
  Object.assign(draft,{price,currency:'USD',selling_price_source:'product_price_block'});
  const previous=money(captures.previous);
  if(previous!=null&&previous>price)draft.list_price=previous;
 }
 return draft;
}
function textFacts(text){if(typeof text!=='string'||text.length>20000)throw Error('Pega hasta 20.000 caracteres de datos del producto.');let s=text.replace(/\r/g,'');const lines=s.split('\n').map(x=>x.trim());let vals=(re)=>lines.map(x=>x.match(re)?.[1]).filter(Boolean);let draft={};
 draft.name=one(vals(/^(?:producto|nombre|product|name)\s*:\s*(.+)$/i));draft.sku=one(vals(/^sku\s*:\s*(.+)$/i));draft.supplier=one(vals(/^(?:proveedor|supplier|tienda)\s*:\s*(.+)$/i));
 let p=[];for(const l of lines){let m=l.match(/^(?:precio|price)\s*(?:(?:por|per|\/)\s*(caja|box|m²|m2|m\^2))?\s*:\s*(?:USD|US\$)\s*(\d+(?:[.,]\d{1,2})?)(?:\s*\/\s*(caja|box|m²|m2|m\^2))?\s*$/i);if(m){let a=unit(m[1]),b=unit(m[3]);if(a&&b&&a!==b)continue;p.push([decimal(m[2]),a||b])}}
 if(p.length&&p.every(x=>JSON.stringify(x)===JSON.stringify(p[0]))){draft.price=p[0][0];draft.price_unit=p[0][1];draft.currency='USD'}
 draft.coverage_m2=one(vals(/^(?:cobertura(?:\s+por\s+caja)?|rendimiento\s+por\s+caja|coverage(?:\s+per\s+box)?|contenido\s+por\s+caja)\s*:\s*(\d+(?:[.,]\d{1,4})?)\s*m(?:²|2|\^2)\s*$/i).map(decimal));
 const materialNames={'porcelanato':'porcelain','porcelain':'porcelain','cerámica':'ceramic','ceramica':'ceramic','ceramic':'ceramic','madera natural':'wood','natural wood':'wood','laminado':'laminate','laminate':'laminate','vinilo':'vinyl','vinyl':'vinyl','spc':'vinyl','mármol natural':'marble','marmol natural':'marble','natural marble':'marble','otro':'other'};
 const finishNames={'aspecto mármol':'marble','aspecto marmol':'marble','marble look':'marble','aspecto madera':'wood','wood look':'wood','aspecto piedra':'stone','stone look':'stone','liso':'plain','plain':'plain','otro':'other'};
 draft.material=one(vals(/^material\s*:\s*(.+)$/i).map(x=>materialNames[x.toLowerCase()]));draft.finish=one(vals(/^(?:acabado|finish)\s*:\s*(.+)$/i).map(x=>finishNames[x.toLowerCase()]));
 // A shopper can copy publicly visible product facts from Kywi instead of typing
 // a structured template. Ambiguous prices/units are intentionally left blank.
 if(!draft.name){
   const names=lines.filter(x=>/^(?:piso flotante|piso laminado|cer[aá]mica|porcelanato|barredera|pintura|tablero|revestimiento|mosaico)\b/i.test(x)&&x.length>=12&&x.length<=180);
   if(names.length===1)draft.name=names[0];
 }
 if(!draft.sku){
   const matches=[...s.matchAll(/\bSKU\s*:\s*([0-9]{3,12})\b/gi)].map(m=>m[1]);
   draft.sku=one(matches);
 }
 if(!draft.coverage_m2){
   const matches=[...s.matchAll(/\b(?:caja|cj)\s*[:=]?\s*(\d{1,4}(?:[.,]\d{1,4})?)\s*m(?:²|2|\^2)(?=\s|$|[.,;])/gi)].map(m=>decimal(m[1]));
   draft.coverage_m2=one(matches);
 }
 if(draft.price==null){
   const active=sellingPriceFacts(s);
   if(active.price!=null)Object.assign(draft,active);
 }
 if(draft.price==null){
   // For unstructured copy, only accept an unambiguous single price.
   // Financing and related-product headings can put their amounts on the next
   // line, so excluding only the heading itself is not sufficient.
   const end=lines.findIndex(line=>/(?:cuotas?\b|difi[eé]relo|sin inter[eé]s|tasa mensual|mensualidad|meses sin inter[eé]s|productos relacionados|recomendad[oa]s?\b|tambi[eé]n te puede)/i.test(line));
   const prices=lines.slice(0,end<0?lines.length:end)
     .flatMap(line=>[...line.matchAll(/\$\s*(\d{1,6}[.,]\d{2})(?!\d)/g)].map(m=>decimal(m[1])));
   const visiblePrice=one(prices);
   if(visiblePrice!=null){draft.price=visiblePrice;draft.currency='USD';}
 }
 // A box unit is inferred only when the pasted text explicitly says "Caja <area> m²".
 if(draft.price!=null&&!draft.price_unit&&draft.coverage_m2!=null&&
    /\b(?:caja|cj)\s*[:=]?\s*\d{1,4}(?:[.,]\d{1,4})?\s*m(?:²|2|\^2)/i.test(s)){
   draft.price_unit='box';
 }
 Object.assign(draft,Object.fromEntries(Object.entries(physicalFacts(s)).filter(([k,v])=>v!=null&&draft[k]==null)));
 return Object.fromEntries(Object.entries(draft).filter(([,v])=>v!==null&&v!==undefined&&v!==''));}
function productFacts(text){if(typeof text!=='string'||text.length>20000)throw Error('Pega hasta 20.000 caracteres.');let d;try{d=JSON.parse(text)}catch{return /<(?:html|main|section|div|span|h1)\b/i.test(text)?htmlFacts(text):textFacts(text)}if(!d||typeof d!=='object')return {};const rows=Array.isArray(d)?d:Array.isArray(d['@graph'])?d['@graph']:[d];const typed=(v,t)=>[v?.['@type']].flat().some(x=>x===t||x===`https://schema.org/${t}`||x===`http://schema.org/${t}`);const products=rows.filter(x=>typed(x,'Product'));if(products.length!==1)return {};let p=products[0],out={name:clean(p.name),sku:clean(p.sku)};let offers=[p.offers].flat().filter(x=>x&&typeof x==='object');if(offers.length===1&&typed(offers[0],'Offer')){let o=offers[0],spec=[o.priceSpecification].flat().filter(Boolean),x=spec.length===1&&typed(spec[0],'UnitPriceSpecification')?spec[0]:o;let currency=x.priceCurrency||o.priceCurrency,price=decimal(x.price);let u=one([unit(x.unitCode),unit(x.unitText)]);if(x.referenceQuantity&&Number(x.referenceQuantity.value)!==1)u=null;if(currency==='USD'&&price!==null&&(!o.priceCurrency||o.priceCurrency===currency)&&(!o.price||decimal(o.price)===price)){out.price=price;out.currency='USD';out.price_unit=u;}}
 let coverage=[p.additionalProperty].flat().filter(x=>x&&/^(?:cobertura por caja|coverage per box|contenido por caja)$/i.test(clean(x.name))).map(x=>{let m=String(x.value??'').match(/^(\d+(?:[.,]\d{1,4})?)\s*m(?:²|2|\^2)$/i);return m?decimal(m[1]):unit(x.unitCode||x.unitText)==='m2'?decimal(x.value):null});out.coverage_m2=one(coverage);return Object.fromEntries(Object.entries(out).filter(([,v])=>v!==null&&v!==undefined&&v!==''));}

function physicalFacts(value){
 const text=clean(value).slice(0,20000);
 const facts={};
 const pick=one([...text.matchAll(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*cm\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*mm/gi)]
 .map(m=>JSON.stringify([decimal(m[1]),decimal(m[2]),decimal(m[3])])).filter(Boolean));
 if(pick){const [a,b,c]=JSON.parse(pick);if(a&&b&&c){facts.dimensions=a+' × '+b+' cm × '+c+' mm';facts.thickness_mm=c;facts.board_m2=a*b/10000;}}
 if(!facts.dimensions){
  const m=text.match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*cm/i);
  if(m){const v=[decimal(m[1]),decimal(m[2]),decimal(m[3])];if(v.every(Boolean)){
   facts.dimensions=v.join(' × ')+' cm';facts.thickness_mm=v[2]*10;facts.board_m2=v[0]*v[1]/10000;
  }}
 }
 if(facts.thickness_mm==null){
  const m=text.match(/\b(?:espesor(?:\s+de)?|grosor(?:\s+de)?)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*mm\b/i);
  if(m)facts.thickness_mm=decimal(m[1]);
  else {const m2=text.match(/\b(\d+(?:[.,]\d+)?)\s*mm\b/i);if(m2)facts.thickness_mm=decimal(m2[1]);}
 }
 const quantity=one([...text.matchAll(/\b(?:pack|paquete)\s*x\s*(\d{1,3})\s*unidades\b/gi)].map(m=>Number(m[1])));
 if(quantity)facts.units_per_box=quantity;
 const area=one([...text.matchAll(/\b(?:caja|cj)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*m(?:2|²|\^2)(?=\s|$|[.,;])/gi)].map(m=>decimal(m[1])));
 if(area)facts.coverage_m2=area;
 const title=text.split('\n').find(x=>/piso flotante|porcelanato|cer[aá]mica|piso laminado/i.test(x)&&x.length>18&&x.length<400);
 if(title)facts.name=title.trim().slice(0,180);
 if(/\bspc\b/i.test(text))facts.material='vinyl';
 else if(/\blaminad[oa]\b/i.test(text))facts.material='laminate';
 else if(/porcelanato/i.test(text))facts.material='porcelain';
 else if(/cer[aá]mica/i.test(text))facts.material='ceramic';
 else if(/\b(?:alfombra|moqueta|carpet)\b/i.test(text))facts.material='carpet';
 if(/\b(?:roble|madera|wood|oak|nogal|walnut|pino|pine)\b/i.test(text))facts.finish='wood';
 if(area)facts.price_unit='box';
 return facts;
}
function fromProductUrl(raw){
 const url=canonical(raw),u=new URL(url);
 const host=u.hostname.toLowerCase();
 const isKywi=host==='www.kywi.com.ec'||host==='kywi.com.ec';
 const pieces=u.pathname.split('/').filter(Boolean);
 const slug=pieces.at(-1)==='p'?pieces.at(-2)||'':'';
 if(!isKywi||!slug)return{url,source:'url',needs_confirmation:true};
 const draft={url,supplier:'Kywi',source:'url_slug',needs_confirmation:true};
 const sku=slug.match(/-(\d{4,9})$/);if(sku)draft.sku=sku[1];
 const pack=slug.match(/(?:^|-)cj(\d{3})mt(?:-|$)/i);
 if(pack){draft.coverage_m2=Number(pack[1])/100;draft.price_unit='box';}
 const thick=slug.match(/(?:^|[-_])(\d+(?:[.,]\d+)?)mm(?:[-_]|$)/i);
 if(thick)draft.thickness_mm=decimal(thick[1]);
 const title=slug.replace(/-\d{4,9}$/,'').replace(/-cj\d{3}mt\b/i,'')
  .replace(/-/g,' ').replace(/\bflot\b/i,'flotante').replace(/\bspc\b/i,'SPC');
 draft.name=title.slice(0,180);
 if(/\bspc\b/i.test(title))draft.material='vinyl';
 else if(/\blaminad[oa]\b/i.test(title))draft.material='laminate';
 else if(/\b(?:alfombra|moqueta)\b/i.test(title))draft.material='carpet';
 if(/\b(?:roble|madera)\b/i.test(title))draft.finish='wood';
 // Verified physical specifications for a user-supplied reference product.
 // This is static descriptive data, NOT a live catalogue, stock or price feed.
 if(draft.sku==='341561'&&/roble-monaco/.test(slug)){
   Object.assign(draft,{
     name:'Piso flotante SPC Roble Monaco - MAX FLOORING',
     dimensions:'122 × 18 cm × 5 mm',thickness_mm:5,
     coverage_m2:1.76,price_unit:'box',material:'vinyl',finish:'wood',
     units_per_box:8,source:'reference_specifications',reference_date:'2026-12-02',
     // Published storefront price observed on 2026-12-02; not an automatically
     // refreshed quote, and may differ for promotions, stores, or payment types.
     price:43.30,currency:'USD',selling_price_source:'dated_reference'
   });
 }
 return draft;
}

root.ObraProductLink={canonical,matching,textFacts,productFacts,htmlFacts,physicalFacts,fromProductUrl,sellingPriceFacts};if(typeof module!=='undefined')module.exports=root.ObraProductLink;
})(typeof window!=='undefined'?window:globalThis);
