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

  const activeRoom = () => typeof P !== 'undefined' && P && typeof selected !== 'undefined' &&
    selected.length === 1 ? room(selected[0]) : null;
  const approved = () => !!(activeRoom()?.reviewed && P?.scale_confirmed);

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
    roomButton.disabled = !ready;
  }

  roomButton.addEventListener('click', () => {
    if (!approved()) return;
    $('work-type').scrollIntoView({block: 'start', behavior: 'smooth'});
    $('qty-kind').focus({preventScroll: true});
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

  document.addEventListener('obra:project-opened', sync);
  document.addEventListener('obra:view-updated', sync);
  document.addEventListener('obra:budget-updated', sync);
  chooseShop('laminate', true);
  sync();
})();
