'use strict';
// Regression tests for the hidden-anchor bug and nested scrolling inside the
// real CAD budget workspace. No external browser or network dependency.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function harness() {
  const source=fs.readFileSync(path.join(__dirname,'../static/own-plans/navigation-fix.js'),'utf8');
  const nodes=new Map(), winEvents=new Map(), docEvents=new Map();
  const calls={page:[],sidebar:[]};
  const element=id=>{
    if(!nodes.has(id)) {
      const e={
        id,hidden:id==='review-work'||id==='nav-preview',textContent:'',scrollTop:0,
        attrs:{}, events:{}, children:[], clientHeight:500, scrollHeight:1200,
        dataset:{},classList:{add(){},remove(){},toggle(){}},
        getBoundingClientRect(){return {top:100,left:0,width:320,height:50}},
        getAttribute(k){return this.attrs[k]??null},
        hasAttribute(k){return Object.hasOwn(this.attrs,k)},
        setAttribute(k,v){this.attrs[k]=String(v)},
        removeAttribute(k){delete this.attrs[k]},
        addEventListener(k,fn){this.events[k]=fn},
        append(...x){this.children.push(...x)},
        replaceChildren(...x){this.children=x},
        focus(opts){this.focusOpts=opts},
        scrollTo(opts){calls.sidebar.push({id,opts});this.scrollTop=opts.top},
        click(){this.clicked=true}
      };
      nodes.set(id,e);
    }
    return nodes.get(id);
  };
  const makeLink=(href,which)=>{
    const e=element(which+href);
    e.attrs.href=href;
    return e;
  };
  const mainNav=['#main','#viewer','#qty-panel','#supplier-panel'].map(x=>makeLink(x,'main'));
  const stages=['#json-entry','#work-type','#viewer','#supplier-panel'].map(x=>makeLink(x,'step'));
  const secondary=['#viewer','#side','#qty-panel','#supplier-panel'].map(x=>makeLink(x,'local'));
  const allLinks=[...mainNav,...stages,...secondary,makeLink('#json-entry','mast')];
  const sidebar=element('sidebar');
  const inner=new Set(['side','work-type','qty-panel','supplier-panel']);
  sidebar.contains=x=>inner.has(x.id);
  sidebar.getBoundingClientRect=()=>({top:125,left:550,height:500,width:400});
  const layout=element('layout');
  const header=element('mast');
  header.getBoundingClientRect=()=>({height:66,top:0});
  const document={
    body:element('body'),
    getElementById:element,
    querySelector(q){if(q==='#review-work .work-sidebar')return sidebar;if(q==='#review-work .layout')return layout;if(q==='.mast')return header;return q.startsWith('#')?element(q.slice(1)):null;},
    querySelectorAll(q) {
      if(q.startsWith('.mast nav a')&&q.includes('.local-nav'))return allLinks;
      if(q==='.mast nav a[href^="#"]')return mainNav;
      if(q==='.studio-steps a[href]')return stages;
      return [];
    },
    createElement(tag){return element('created-'+tag+'-'+nodes.size)},
    addEventListener(name,fn){docEvents.set(name,fn)}
  };
  const location={hash:''};
  const window={
    scrollY:0,
    scrollTo(x){calls.page.push(x)},
    history:{pushState(_,__,hash){location.hash=hash}},
    addEventListener(name,fn){winEvents.set(name,fn)}
  };
  const sandbox={document,window,location,getComputedStyle:()=>({overflowY:'auto'}),P:null};
  vm.runInNewContext(source,sandbox,{filename:'navigation-fix.js'});
  function click(href){
    const link=mainNav.find(x=>x.getAttribute('href')===href);
    assert.ok(link,'Navigation link exists');
    let prevented=false;
    link.events.click({preventDefault(){prevented=true}});
    assert.ok(prevented,'Default broken native anchor prevented');
  }
  return {click,element,location,calls,sandbox,mainNav,winEvents,docEvents};
}

test('Plano, Cantidades and Materiales show distinct visible content before upload',()=>{
  const h=harness();
  for(const [href,fragment] of [
    ['#viewer','Consulta y selecciona'],
    ['#qty-panel','cantidades de obra'],
    ['#supplier-panel','Vincula productos']
  ]) {
    h.click(href);
    assert.equal(h.location.hash,href);
    assert.equal(h.element('nav-preview').hidden,false);
    // Before upload, tabs show standalone previews rather than the project workspace.
    assert.notEqual(h.element('body').dataset.workspaceView, 'materials');
    assert.ok(h.element('nav-preview-title').textContent.includes(fragment));
    assert.ok(h.calls.page.length>0);
    assert.equal(h.mainNav.filter(x=>x.getAttribute('aria-current')==='page').length,1);
  }
});

test('loaded CAD uses the independent sidebar scroller for Cantidades and Materiales',()=>{
  const h=harness();
  h.sandbox.P={rooms:[]};
  h.element('review-work').hidden=false;
  for(const target of ['#qty-panel','#supplier-panel']){
    const prior=h.calls.sidebar.length;
    h.click(target);
    assert.equal(h.element('nav-preview').hidden,true);
    assert.equal(h.element('body').dataset.workspaceView,target==='#supplier-panel'?'materials':'quantities');
    assert.equal(h.calls.sidebar.length,prior+1);
    assert.equal(h.calls.sidebar.at(-1).id,'sidebar');
    assert.equal(h.mainNav.find(x=>x.getAttribute('href')===target).getAttribute('aria-current'),'page');
  }
  // Repeated click on the currently selected tab must still reveal its panel.
  const prior=h.calls.sidebar.length;
  h.click('#supplier-panel');
  assert.equal(h.calls.sidebar.length,prior+1);
});

test('guide buttons are independent from the top tabs and never change the URL',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../static/own-plans/index.html'),'utf8');
  const guide=html.match(/<div class="studio-steps"[\s\S]*?<\/div>/)?.[0]||'';
  assert.ok(guide.includes('data-guide-step="upload"'));
  assert.ok(guide.includes('data-guide-step="budget"'));
  assert.ok(!guide.includes('href="#viewer"'));
  assert.ok(!guide.includes('href="#supplier-panel"'));
});

test('back/forward and upload tab still have visible destinations',()=>{
  const h=harness();
  h.click('#supplier-panel');
  h.location.hash='#viewer';
  h.winEvents.get('popstate')();
  assert.ok(h.element('nav-preview-title').textContent.includes('Consulta y selecciona'));
  h.click('#main');
  assert.equal(h.element('nav-preview').hidden,true);
  assert.equal(h.mainNav[0].getAttribute('aria-current'),'page');
});
