/* Present the existing live CAD viewer, measured work, and vendor selection as a single workspace. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const layout = document.querySelector('#review-work .layout');
  const inspector = $('side');
  const wrap = document.createElement('div');
  wrap.className = 'work-sidebar';
  layout.insertBefore(wrap, inspector);
  // Keep a single working CAD canvas on screen while the right inspector holds quantities and suppliers.
  wrap.append(inspector, $('work-type'), $('qty-panel'), $('supplier-panel'));

  const ROOT = 'https://www.kywi.com.ec';
  const entries = Object.freeze({
    laminate: {
      label: 'Pisos de madera y laminados', url: ROOT + '/decoracion-y-acabados/pisos-y-revestimientos/pisos-flotantes',
      material: 'laminate', finish: 'wood', work: 'floor',
      note: 'Elige un piso flotante y comprueba cuántos m² cubre cada caja antes de registrar su precio.'
    },
    carpet: {
      label: 'Alfombras y protectores', url: ROOT + '/decoracion-y-acabados/pisos-y-revestimientos/alfombras-y-protectores',
      material: 'carpet', finish: 'plain', work: 'floor',
      note: 'Selecciona varias habitaciones y desmarca la que no llevará alfombra. IMPORTANTE: muchas moquetas de Kywi se venden por metro lineal o por pieza; solo usa esta cotización de m² si confirmaste el precio real por m² o caja y su cobertura.'
    },
    wood: {
      label: 'Tableros de madera para carpintería', url: ROOT + '/construccion/material-de-construccion/tableros-de-madera',
      material: 'wood', finish: 'wood', work: 'floor',
      note: 'Los tableros no siempre son adecuados como pavimento. Verifica su uso y la unidad de venta antes de cotizar.'
    },
    porcelain: {
      label: 'Porcelanato', url: ROOT + '/decoracion-y-acabados/pisos-y-revestimientos/porcelanato',
      material: 'porcelain', finish: 'marble', work: 'floor',
      note: 'Verifica el área por caja y el precio publicado. Puede utilizarse para pisos o paredes según especificaciones.'
    },
    ceramic: {
      label: 'Cerámica para pisos y paredes', url: ROOT + '/decoracion-y-acabados/pisos-y-revestimientos/ceramica-para-piso-y-pared',
      material: 'ceramic', finish: 'plain', work: 'wall_tile',
      note: 'Para revestimientos de pared necesitas verificar la longitud, altura y vanos antes de calcular las cajas.'
    },
    paint: {
      label: 'Pinturas y complementos', url: ROOT + '/decoracion-y-acabados/pinturas-y-complementos',
      work: 'paint',
      note: 'Copia la ficha del producto a Cantidades. Ingresa el precio por litro, las manos y el rendimiento indicado por el fabricante.'
    },
    skirting: {
      label: 'Barrederas y zócalos', url: ROOT + '/decoracion-y-acabados/pisos-y-revestimientos/barrederas-para-pisos',
      work: 'skirting',
      note: 'Copia la ficha del producto a Cantidades. Ingresa el precio por metro y deduce puertas y tramos no cubiertos.'
    }
  });
  let category = 'laminate';
  const choiceButtons = [...document.querySelectorAll('[data-supplier-category]')];
  const browse = $('sp-browse');
  const roomButton = $('room-cta-action');
  const targetsRoot = $('sp-target-list');
  const targetStatus = $('sp-target-note');
  let targetIds = new Set();
  let targetMode = 'auto';
  let lastActiveRoom = null;

  function targetRooms() {
    if (!P?.scale_confirmed) return [];
    return P.rooms.filter(r => r.reviewed && targetIds.has(r.id));
  }

  function syncTargets(reset = false) {
    if (reset) { targetIds = new Set(); targetMode = 'auto'; lastActiveRoom = null; }
    const active = activeRoom();
    const approvedIds = new Set(P?.scale_confirmed ? P.rooms.filter(r => r.reviewed).map(r => r.id) : []);
    targetIds = new Set([...targetIds].filter(id => approvedIds.has(id)));
    if (active?.id !== lastActiveRoom) {
      // Clicking another room means subsequent material choices apply to that
      // room by default; previously checked rooms are not silently overwritten.
      targetMode = 'auto';
      targetIds = active && approvedIds.has(active.id) ? new Set([active.id]) : new Set();
    } else if (targetMode === 'auto' && !targetIds.size) {
      targetIds = active && approvedIds.has(active.id) ? new Set([active.id]) : new Set();
    }
    lastActiveRoom = active?.id || null;
    targetsRoot.replaceChildren();
    if (!P) {
      targetStatus.textContent = 'Sube el plano para seleccionar habitaciones y asignar materiales.';
      return;
    }
    const items = document.createDocumentFragment();
    for (const r of P.rooms) {
      const label = document.createElement('label');
      label.className = 'target-room' + (r.reviewed && P.scale_confirmed ? '' : ' pending');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = r.id;
      input.checked = targetIds.has(r.id);
      input.disabled = !approvedIds.has(r.id);
      const content = document.createElement('span');
      const title = document.createElement('strong');
      const detail = document.createElement('small');
      title.textContent = r.name;
      detail.textContent = r.area_m2.toFixed(2) + ' m² · ' + (input.disabled ? 'pendiente de aprobar' : 'aprobado');
      content.append(title,detail);
      label.append(input,content);
      input.addEventListener('change', () => {
        targetMode = 'manual';
        if (input.checked) targetIds.add(r.id);
        else targetIds.delete(r.id);
        updateTargetsDescription();
      });
      items.append(label);
    }
    targetsRoot.append(items);
    updateTargetsDescription();
  }

  function paintSelectedRooms() {
    if(!P)return;
    for(const r of P.rooms){
      const picked=targetIds.has(r.id);
      roomPaths?.get(r.id)?.classList.toggle('multi-picked',picked);
      roomButtons?.get(r.id)?.button?.classList.toggle('bulk-picked',picked);
    }
  }
  function updateTargetsDescription() {
    paintSelectedRooms();
    const rooms = targetRooms();
    for (const box of targetsRoot.querySelectorAll('input[type=checkbox]')) box.checked = targetIds.has(box.value);
    const area = rooms.reduce((sum, item) => sum + item.area_m2, 0);
    targetStatus.textContent = !P?.scale_confirmed ?
      'Primero confirma la escala. Después aprueba los ambientes que quieras cotizar.' :
      !rooms.length ? 'Selecciona al menos un ambiente aprobado para asignar el material.' :
      rooms.length + (rooms.length === 1 ? ' ambiente seleccionado · ' : ' ambientes seleccionados · ') +
        area.toFixed(2) + ' m² netos entre todos. Cada habitación tendrá su propia partida y redondeo de cajas.';
  }

  function selectOnlyRoom(id) {
    const r = id && room(id);
    targetIds = r?.reviewed && P?.scale_confirmed ? new Set([id]) : new Set();
    targetMode = 'auto';
    syncTargets();
  }

  $('sp-target-all').addEventListener('click', () => {
    targetIds = new Set(P?.scale_confirmed ? P.rooms.filter(r => r.reviewed).map(r => r.id) : []);
    targetMode = 'manual';
    syncTargets();
  });
  $('sp-target-current').addEventListener('click', () => selectOnlyRoom(activeRoom()?.id));
  function toggleFromPlan(id) {
    const r=room(id);
    if(!P?.scale_confirmed||!r?.reviewed)return false;
    targetMode='manual';
    if(targetIds.has(id))targetIds.delete(id);else targetIds.add(id);
    lastActiveRoom=id; // review.js will make this the focused room immediately afterward.
    updateTargetsDescription();
    return true;
  }
  window.ObraRoomTargets = {getSelected:targetRooms,selectOnly:selectOnlyRoom,refresh:syncTargets,
    toggleFromPlan,isSelected:id=>targetIds.has(id)};

  const activeRoom = () => typeof P !== 'undefined' && P && typeof selected !== 'undefined' &&
    selected.length === 1 ? room(selected[0]) : null;
  const approved = () => !!(activeRoom()?.reviewed && P?.scale_confirmed);

  // User-directed navigation only. The normalized USD/m² budget stays local:
  // retailer list prices may be per box or piece rather than per m².
  const materialTerms={porcelain:'porcelanato',ceramic:'cerámica',wood:'madera natural',laminate:'piso laminado',carpet:'alfombra moqueta',vinyl:'piso SPC vinilo',marble:'mármol natural',other:''};
  const finishTerms={any:'',marble:'aspecto mármol',wood:'aspecto madera',stone:'aspecto piedra',plain:'liso',other:''};
  function searchContext(){
    const material=$('sp-material').value, finish=$('sp-finish').value;
    const min=Number($('sp-min').value), max=Number($('sp-max').value);
    const term=[materialTerms[material],finishTerms[finish]].filter(Boolean).join(' ');
    const valid=$('sp-min').value!==''&&$('sp-max').value!==''&&Number.isFinite(min)&&Number.isFinite(max)&&min>=0&&max>=min;
    $('sp-search-context').textContent=valid?'Búsqueda: '+(term||entries[category].label)+' · Presupuesto: 
    if (!Object.hasOwn(entries, next)) return;
    category = next;
    const entry = entries[next];
    choiceButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.supplierCategory === next)));
    $('sp-shop-title').textContent = entry.label + ' · Kywi';
    browse.href = entry.url;
    browse.textContent = 'Abrir categoría en Kywi';
    $('sp-shop-room').textContent = entry.note;
    const measured = entry.work === 'floor' || entry.work === 'wall_tile';
    $('sp-link-import').hidden = !measured;
    $('sp-advanced').hidden = !measured;
    $('sp-search-context').hidden = !measured;
    // One supplier workflow: use product-link import for measured floor/wall
    // offers; use the distinct per-litre/metre manual fields only for paint/trim.
    $('linked-source').hidden = measured;
    if (measured) {
      $('sp-material').value = entry.material;
      $('sp-finish').value = entry.finish;
      $('sp-offer-material').value = entry.material;
      $('sp-offer-finish').value = entry.finish;
      // Respect the selected task if ceramic/porcelain is applied to a floor rather than a wall.
      const desiredWork = next === 'ceramic' ? 'wall_tile' : $('qty-kind').value === 'wall_tile' && next === 'porcelain' ? 'wall_tile' : 'floor';
      $('sp-work').value = desiredWork;
      $('sp-controls').dispatchEvent(new Event('input', {bubbles: true}));
    }
    if(measured) searchContext();
    if (!fromWork) {
      const work = next === 'porcelain' && $('qty-kind').value === 'wall_tile' ? 'wall_tile' : entry.work;
      const button = document.querySelector('[data-work-kind="' + work + '"]');
      if (button && $('qty-kind').value !== work) button.click();
    }
    if (!measured) {
      $('sp-controls').dispatchEvent(new Event('input', {bubbles: true}));
      $('sp-selected').hidden = true;
      $('linked-source').open = true;
      $('sp-shop-room').textContent += ' Este material se incorpora desde Cantidades porque la unidad no es m².';
    }
  }

  choiceButtons.forEach(button => button.addEventListener('click', () => chooseShop(button.dataset.supplierCategory)));
  document.querySelectorAll('[data-work-kind]').forEach(button => button.addEventListener('click', () => {
    const kind = button.dataset.workKind;
    if (kind === 'paint' || kind === 'skirting') chooseShop(kind, true);
    else if (kind === 'wall_tile' && !['ceramic', 'porcelain'].includes(category)) chooseShop('ceramic', true);
    else if (kind === 'floor' && ['paint', 'skirting'].includes(category)) chooseShop('laminate', true);
    $('sp-work').value = kind === 'wall_tile' ? 'wall_tile' : 'floor';
  }));

  function sync() {
    document.body.classList.toggle('project-active', !!P);
    document.body.classList.toggle('demo-mode', !!P?.metadata?.demo);
    const r = activeRoom();
    const ready = approved();
    $('room-cta-name').textContent = r?.name || 'Selecciona un ambiente';
    $('room-cta-area').textContent = r ? r.area_m2.toFixed(2) + ' m²' : '— m²';
    $('room-cta-perimeter').textContent = r ? r.perimeter_m.toFixed(2) + ' m de perímetro' : '— m';
    $('room-cta-help').textContent = !P ? 'Sube un DXF para obtener cantidades de tu propio proyecto.' :
      !r ? 'Haz clic en un ambiente del plano o en la lista.' :
      !P.scale_confirmed ? 'Confirma la escala del plano antes de aprobar el ambiente.' :
      !r.reviewed ? 'Comprueba los límites del ambiente y pulsa «Aprobar ambiente».' :
      'Listo para cotizar. El presupuesto utilizará las medidas de este ambiente.';
    roomButton.disabled = !r;
    roomButton.textContent = !r ? 'Selecciona un ambiente' :
      !P.scale_confirmed ? 'Confirmar escala para continuar' :
      !r.reviewed ? 'Aprobar este ambiente para continuar' :
      'Elegir materiales para ' + r.name;
  }

  roomButton.addEventListener('click', () => {
    const r = activeRoom();
    if (!r) {
      $('room-cta-help').textContent = 'Selecciona una habitación del plano o de la lista.';
      return;
    }
    if (!P.scale_confirmed) {
      $('room-cta-help').textContent = 'Debes confirmar la escala del dibujo antes de aprobar este ambiente.';
      window.ObraNavigation?.navigate('#viewer');
      $('scale').focus({preventScroll:true});
      $('scale').scrollIntoView({block:'nearest',behavior:'smooth'});
      return;
    }
    if (!r.reviewed) {
      $('room-cta-help').textContent = 'Pulsa «Aprobar ambiente» después de comprobar su geometría.';
      $('reviewbtn')?.focus({preventScroll:true});
      $('reviewbtn')?.scrollIntoView({block:'nearest',behavior:'smooth'});
      return;
    }
    selectOnlyRoom(r.id);
    window.ObraNavigation?.navigate('#supplier-panel');
  });

  $('sp-paste-link').addEventListener('click', async () => {
    const input = $('sp-import-url');
    try {
      if (!navigator.clipboard?.readText) throw Error('Clipboard not available');
      const url = (await navigator.clipboard.readText()).trim();
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
          !parsed.hostname.includes('.')) throw Error('No valid HTTPS URL');
      input.value = parsed.href;
      input.dispatchEvent(new Event('input', {bubbles: true}));
      $('sp-import-link').click();
    } catch {
      input.focus();
      $('sp-import-status').textContent =
        'Tu navegador no permitió leer el portapapeles. Pega la dirección aquí con Ctrl+V y pulsa «Leer ficha del producto».';
    }
  });

  document.addEventListener('obra:project-opened', () => {syncTargets(true);sync();});
  document.addEventListener('obra:view-updated', () => {syncTargets();sync();});
  document.addEventListener('obra:budget-updated', sync);
  chooseShop('laminate', true);
  syncTargets(true);
  sync();
})();
+min+'–
    if (!Object.hasOwn(entries, next)) return;
    category = next;
    const entry = entries[next];
    choiceButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.supplierCategory === next)));
    $('sp-shop-title').textContent = entry.label + ' · Kywi';
    browse.href = entry.url;
    browse.textContent = 'Abrir ' + entry.label.toLowerCase() + ' en Kywi';
    $('sp-shop-room').textContent = entry.note;
    const measured = entry.work === 'floor' || entry.work === 'wall_tile';
    $('sp-link-import').hidden = !measured;
    $('sp-advanced').hidden = !measured;
    // One supplier workflow: use product-link import for measured floor/wall
    // offers; use the distinct per-litre/metre manual fields only for paint/trim.
    $('linked-source').hidden = measured;
    if (measured) {
      $('sp-material').value = entry.material;
      $('sp-finish').value = entry.finish;
      $('sp-offer-material').value = entry.material;
      $('sp-offer-finish').value = entry.finish;
      // Respect the selected task if ceramic/porcelain is applied to a floor rather than a wall.
      const desiredWork = next === 'ceramic' ? 'wall_tile' : $('qty-kind').value === 'wall_tile' && next === 'porcelain' ? 'wall_tile' : 'floor';
      $('sp-work').value = desiredWork;
      $('sp-controls').dispatchEvent(new Event('input', {bubbles: true}));
    }
    if (!fromWork) {
      const work = next === 'porcelain' && $('qty-kind').value === 'wall_tile' ? 'wall_tile' : entry.work;
      const button = document.querySelector('[data-work-kind="' + work + '"]');
      if (button && $('qty-kind').value !== work) button.click();
    }
    if (!measured) {
      $('sp-controls').dispatchEvent(new Event('input', {bubbles: true}));
      $('sp-selected').hidden = true;
      $('linked-source').open = true;
      $('sp-shop-room').textContent += ' Este material se incorpora desde Cantidades porque la unidad no es m².';
    }
  }

  choiceButtons.forEach(button => button.addEventListener('click', () => chooseShop(button.dataset.supplierCategory)));
  document.querySelectorAll('[data-work-kind]').forEach(button => button.addEventListener('click', () => {
    const kind = button.dataset.workKind;
    if (kind === 'paint' || kind === 'skirting') chooseShop(kind, true);
    else if (kind === 'wall_tile' && !['ceramic', 'porcelain'].includes(category)) chooseShop('ceramic', true);
    else if (kind === 'floor' && ['paint', 'skirting'].includes(category)) chooseShop('laminate', true);
    $('sp-work').value = kind === 'wall_tile' ? 'wall_tile' : 'floor';
  }));

  function sync() {
    document.body.classList.toggle('project-active', !!P);
    document.body.classList.toggle('demo-mode', !!P?.metadata?.demo);
    const r = activeRoom();
    const ready = approved();
    $('room-cta-name').textContent = r?.name || 'Selecciona un ambiente';
    $('room-cta-area').textContent = r ? r.area_m2.toFixed(2) + ' m²' : '— m²';
    $('room-cta-perimeter').textContent = r ? r.perimeter_m.toFixed(2) + ' m de perímetro' : '— m';
    $('room-cta-help').textContent = !P ? 'Sube un DXF para obtener cantidades de tu propio proyecto.' :
      !r ? 'Haz clic en un ambiente del plano o en la lista.' :
      !P.scale_confirmed ? 'Confirma la escala del plano antes de aprobar el ambiente.' :
      !r.reviewed ? 'Comprueba los límites del ambiente y pulsa «Aprobar ambiente».' :
      'Listo para cotizar. El presupuesto utilizará las medidas de este ambiente.';
    roomButton.disabled = !r;
    roomButton.textContent = !r ? 'Selecciona un ambiente' :
      !P.scale_confirmed ? 'Confirmar escala para continuar' :
      !r.reviewed ? 'Aprobar este ambiente para continuar' :
      'Elegir materiales para ' + r.name;
  }

  roomButton.addEventListener('click', () => {
    const r = activeRoom();
    if (!r) {
      $('room-cta-help').textContent = 'Selecciona una habitación del plano o de la lista.';
      return;
    }
    if (!P.scale_confirmed) {
      $('room-cta-help').textContent = 'Debes confirmar la escala del dibujo antes de aprobar este ambiente.';
      window.ObraNavigation?.navigate('#viewer');
      $('scale').focus({preventScroll:true});
      $('scale').scrollIntoView({block:'nearest',behavior:'smooth'});
      return;
    }
    if (!r.reviewed) {
      $('room-cta-help').textContent = 'Pulsa «Aprobar ambiente» después de comprobar su geometría.';
      $('reviewbtn')?.focus({preventScroll:true});
      $('reviewbtn')?.scrollIntoView({block:'nearest',behavior:'smooth'});
      return;
    }
    selectOnlyRoom(r.id);
    window.ObraNavigation?.navigate('#supplier-panel');
  });

  $('sp-paste-link').addEventListener('click', async () => {
    const input = $('sp-import-url');
    try {
      if (!navigator.clipboard?.readText) throw Error('Clipboard not available');
      const url = (await navigator.clipboard.readText()).trim();
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
          !parsed.hostname.includes('.')) throw Error('No valid HTTPS URL');
      input.value = parsed.href;
      input.dispatchEvent(new Event('input', {bubbles: true}));
      $('sp-import-link').click();
    } catch {
      input.focus();
      $('sp-import-status').textContent =
        'Tu navegador no permitió leer el portapapeles. Pega la dirección aquí con Ctrl+V y pulsa «Leer ficha del producto».';
    }
  });

  document.addEventListener('obra:project-opened', () => {syncTargets(true);sync();});
  document.addEventListener('obra:view-updated', () => {syncTargets();sync();});
  document.addEventListener('obra:budget-updated', sync);
  chooseShop('laminate', true);
  syncTargets(true);
  sync();
})();
+max+'/m² (verificación en ObraMétrica).':'Introduce un rango de precios válido.';
    return {term,valid};
  }
  $('sp-controls').addEventListener('input',searchContext);
  $('sp-search').addEventListener('click',()=>{
    if(!approved())return;
    const {term,valid}=searchContext();
    if(!valid){$('sp-max').focus();return;}
    const url=term?ROOT+'/'+encodeURIComponent(term)+'?map=ft':entries[category].url;
    window.open(url,'_blank','noopener,noreferrer');
  });
  function chooseShop(next, fromWork = false) {
    if (!Object.hasOwn(entries, next)) return;
    category = next;
    const entry = entries[next];
    choiceButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.supplierCategory === next)));
    $('sp-shop-title').textContent = entry.label + ' · Kywi';
    browse.href = entry.url;
    browse.textContent = 'Abrir ' + entry.label.toLowerCase() + ' en Kywi';
    $('sp-shop-room').textContent = entry.note;
    const measured = entry.work === 'floor' || entry.work === 'wall_tile';
    $('sp-link-import').hidden = !measured;
    $('sp-advanced').hidden = !measured;
    // One supplier workflow: use product-link import for measured floor/wall
    // offers; use the distinct per-litre/metre manual fields only for paint/trim.
    $('linked-source').hidden = measured;
    if (measured) {
      $('sp-material').value = entry.material;
      $('sp-finish').value = entry.finish;
      $('sp-offer-material').value = entry.material;
      $('sp-offer-finish').value = entry.finish;
      // Respect the selected task if ceramic/porcelain is applied to a floor rather than a wall.
      const desiredWork = next === 'ceramic' ? 'wall_tile' : $('qty-kind').value === 'wall_tile' && next === 'porcelain' ? 'wall_tile' : 'floor';
      $('sp-work').value = desiredWork;
      $('sp-controls').dispatchEvent(new Event('input', {bubbles: true}));
    }
    if (!fromWork) {
      const work = next === 'porcelain' && $('qty-kind').value === 'wall_tile' ? 'wall_tile' : entry.work;
      const button = document.querySelector('[data-work-kind="' + work + '"]');
      if (button && $('qty-kind').value !== work) button.click();
    }
    if (!measured) {
      $('sp-controls').dispatchEvent(new Event('input', {bubbles: true}));
      $('sp-selected').hidden = true;
      $('linked-source').open = true;
      $('sp-shop-room').textContent += ' Este material se incorpora desde Cantidades porque la unidad no es m².';
    }
  }

  choiceButtons.forEach(button => button.addEventListener('click', () => chooseShop(button.dataset.supplierCategory)));
  document.querySelectorAll('[data-work-kind]').forEach(button => button.addEventListener('click', () => {
    const kind = button.dataset.workKind;
    if (kind === 'paint' || kind === 'skirting') chooseShop(kind, true);
    else if (kind === 'wall_tile' && !['ceramic', 'porcelain'].includes(category)) chooseShop('ceramic', true);
    else if (kind === 'floor' && ['paint', 'skirting'].includes(category)) chooseShop('laminate', true);
    $('sp-work').value = kind === 'wall_tile' ? 'wall_tile' : 'floor';
  }));

  function sync() {
    document.body.classList.toggle('project-active', !!P);
    document.body.classList.toggle('demo-mode', !!P?.metadata?.demo);
    const r = activeRoom();
    const ready = approved();
    $('room-cta-name').textContent = r?.name || 'Selecciona un ambiente';
    $('room-cta-area').textContent = r ? r.area_m2.toFixed(2) + ' m²' : '— m²';
    $('room-cta-perimeter').textContent = r ? r.perimeter_m.toFixed(2) + ' m de perímetro' : '— m';
    $('room-cta-help').textContent = !P ? 'Sube un DXF para obtener cantidades de tu propio proyecto.' :
      !r ? 'Haz clic en un ambiente del plano o en la lista.' :
      !P.scale_confirmed ? 'Confirma la escala del plano antes de aprobar el ambiente.' :
      !r.reviewed ? 'Comprueba los límites del ambiente y pulsa «Aprobar ambiente».' :
      'Listo para cotizar. El presupuesto utilizará las medidas de este ambiente.';
    roomButton.disabled = !r;
    roomButton.textContent = !r ? 'Selecciona un ambiente' :
      !P.scale_confirmed ? 'Confirmar escala para continuar' :
      !r.reviewed ? 'Aprobar este ambiente para continuar' :
      'Elegir materiales para ' + r.name;
  }

  roomButton.addEventListener('click', () => {
    const r = activeRoom();
    if (!r) {
      $('room-cta-help').textContent = 'Selecciona una habitación del plano o de la lista.';
      return;
    }
    if (!P.scale_confirmed) {
      $('room-cta-help').textContent = 'Debes confirmar la escala del dibujo antes de aprobar este ambiente.';
      window.ObraNavigation?.navigate('#viewer');
      $('scale').focus({preventScroll:true});
      $('scale').scrollIntoView({block:'nearest',behavior:'smooth'});
      return;
    }
    if (!r.reviewed) {
      $('room-cta-help').textContent = 'Pulsa «Aprobar ambiente» después de comprobar su geometría.';
      $('reviewbtn')?.focus({preventScroll:true});
      $('reviewbtn')?.scrollIntoView({block:'nearest',behavior:'smooth'});
      return;
    }
    selectOnlyRoom(r.id);
    window.ObraNavigation?.navigate('#supplier-panel');
  });

  $('sp-paste-link').addEventListener('click', async () => {
    const input = $('sp-import-url');
    try {
      if (!navigator.clipboard?.readText) throw Error('Clipboard not available');
      const url = (await navigator.clipboard.readText()).trim();
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
          !parsed.hostname.includes('.')) throw Error('No valid HTTPS URL');
      input.value = parsed.href;
      input.dispatchEvent(new Event('input', {bubbles: true}));
      $('sp-import-link').click();
    } catch {
      input.focus();
      $('sp-import-status').textContent =
        'Tu navegador no permitió leer el portapapeles. Pega la dirección aquí con Ctrl+V y pulsa «Leer ficha del producto».';
    }
  });

  document.addEventListener('obra:project-opened', () => {syncTargets(true);sync();});
  document.addEventListener('obra:view-updated', () => {syncTargets();sync();});
  document.addEventListener('obra:budget-updated', sync);
  chooseShop('laminate', true);
  syncTargets(true);
  sync();
})();
