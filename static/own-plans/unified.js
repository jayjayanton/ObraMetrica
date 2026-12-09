/* Single-page coordinator for the existing CAD review, takeoff, and supplier modules. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const input = byId('upload-dxf');
  const status = byId('upload-status');
  const next = byId('studio-next');
  const cards = [...document.querySelectorAll('[data-work-kind]')];
  const api = 'https://obrametrica-review.onrender.com/api/analyze';
  let uploading = false;
  const instructions = {
    upload:'Sube un DWG o DXF, o abre un proyecto guardado. Las habitaciones y sus superficies aparecerán en el estudio.',
    work:'Para cada ambiente elige un acabado: madera, cerámica, pintura o zócalos. Puedes asignar distintos productos a habitaciones diferentes.',
    review:'Comprueba la escala real, selecciona un ambiente y aprueba su contorno. No se calcula ningún presupuesto sin revisar estas medidas.',
    budget:'Abre la categoría de Kywi pertinente, elige la ficha y confirma su precio y unidad. Añádelo a una o varias habitaciones aprobadas desde Materiales.'
  };
  document.querySelectorAll('[data-guide-step]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-guide-step]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    byId('guide-detail').textContent = instructions[button.dataset.guideStep];
  }));

  function showStatus(message, state = '') {
    status.textContent = message;
    status.classList.remove('busy', 'error');
    if (state) status.classList.add(state);
  }

  function workKind(kind, auto = false) {
    if (!['floor', 'wall_tile', 'paint', 'skirting'].includes(kind)) return;
    cards.forEach(card => card.setAttribute('aria-pressed', String(card.dataset.workKind === kind)));
    quantityPanel.setKind(kind);
    if (kind === 'floor' || kind === 'wall_tile') {
      byId('sp-work').value = kind;
      byId('sp-controls').dispatchEvent(new Event('input', {bubbles: true}));
    }
    const note = kind === 'wall_tile' ? 'Para revestimientos, confirma longitud y altura en Cantidades antes de comparar proveedores.' :
      kind === 'paint' || kind === 'skirting' ? 'Registra el precio y la ficha del proveedor en Cantidades; las ofertas importadas por m² son para pisos y revestimientos.' :
      'Selecciona un ambiente aprobado para usar su área verificada y comparar pisos por m².';
    if (P) {
      next.querySelector('span').textContent = note;
      if (!auto) window.ObraNavigation?.navigate(kind === 'paint' || kind === 'skirting' ?
        '#qty-panel' : '#supplier-panel');
    }
  }
  cards.forEach(card => card.addEventListener('click', () => workKind(card.dataset.workKind)));

  async function analyze(file) {
    if (!file || uploading) return;
    if (!/\.(dwg|dxf)$/i.test(file.name)) {
      showStatus('Selecciona un plano DWG o DXF.', 'error');
      return;
    }
    if (!file.size || file.size > 8 * 1024 * 1024) {
      showStatus('El plano debe tener contenido y pesar como máximo 8 MiB.', 'error');
      return;
    }
    uploading = true;
    input.disabled = true;
    const format = file.name.split('.').pop().toUpperCase();
    showStatus(format === 'DWG' ? 'Procesando el DWG y extrayendo la geometría de los ambientes…' :
      'Procesando el DXF y extrayendo la geometría de los ambientes…', 'busy');
    const payload = new FormData();
    payload.append('file', file, file.name);
    payload.append('metres_per_unit', byId('upload-units').value);
    payload.append('roles_json', '{}');
    try {
      const response = await fetch(api, {
        method: 'POST', body: payload, mode: 'cors', cache: 'no-store',
        signal: AbortSignal.timeout(120000)
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = typeof data?.detail === 'string' ? data.detail : 'El procesador no pudo analizar el plano.';
        if (format === 'DWG' && response.status === 400 && detail.includes('DXF only'))
          throw Error('Este analizador admite DXF. Exporta el plano DWG a DXF y vuelve a subirlo.');
        throw Error(response.status === 429 ? 'El analizador está ocupado. Vuelve a intentarlo.' : detail);
      }
      if (!data || !Array.isArray(data.rooms)) throw Error('La respuesta no contiene ambientes válidos.');
      init(data);
      showStatus(format + ' procesado: ' + data.rooms.length + ' ambientes candidatos. Confirma la escala y revisa sus límites.');
      if (window.ObraNavigation) window.ObraNavigation.navigate('#viewer');
      else byId('viewer').scrollIntoView({behavior:'smooth',block:'start'});
    } catch (error) {
      const message = error.name === 'TimeoutError' ? 'El análisis excedió el tiempo de espera. Prueba un plano más pequeño.' :
        error instanceof TypeError ? 'No se pudo conectar al procesador Render. Revisa el despliegue y la conexión; también puedes abrir un proyecto JSON.' :
        error.message;
      showStatus(message, 'error');
    } finally {
      uploading = false;
      input.disabled = false;
      input.value = '';
    }
  }

  async function loadDemo() {
    if (uploading) return;
    try {
      showStatus('Abriendo proyecto ficticio de dos habitaciones de 60 y 50 m²…', 'busy');
      const response = await fetch('sample-two-rooms.json', {cache:'no-store'});
      if (!response.ok) throw Error('No se pudo cargar el ejemplo de prueba.');
      const data = await response.json();
      init(data);
      showStatus('Ejemplo ficticio cargado: habitación de 60 m² y habitación de 50 m². Debes confirmar la escala y aprobar ambas para cotizar.');
      if (window.ObraNavigation) window.ObraNavigation.navigate('#viewer');
      else byId('viewer').scrollIntoView({behavior:'smooth',block:'start'});
    } catch (error) { showStatus(error.message || 'No se pudo abrir el ejemplo.', 'error'); }
  }
  window.ObraDemo = {load: loadDemo};
  byId('load-sample').addEventListener('click', loadDemo);
  input.addEventListener('change', event => analyze(event.target.files[0]));
  const dropArea = byId('json-entry');
  dropArea.addEventListener('dragover', event => {
    if (event.dataTransfer?.types?.includes('Files')) event.preventDefault();
  }, true);
  dropArea.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (!file || !/\.(dwg|dxf)$/i.test(file.name)) return;
    event.preventDefault();
    event.stopImmediatePropagation(); // The existing JSON drop listener must not parse CAD files as JSON.
    analyze(file);
  }, true);

  function progress() {
    const hasProject = !!P;
    const readyRoom = hasProject && P.scale_confirmed && selected.length === 1 && room(selected[0])?.reviewed;
    const count = hasProject ? P.rooms.filter(r => r.reviewed).length : 0;
    const priced = hasProject && quantityPanel?.entriesForReport?.().some(item => item.cost !== null);
    for (const [id, active, done] of [
      ['step-upload', !hasProject, hasProject],
      ['step-work', hasProject && !count, false],
      ['step-review', hasProject && !readyRoom, count > 0],
      ['step-budget', hasProject && readyRoom, !!priced]
    ]) {
      byId(id).classList.toggle('done', !!done);
    }
    if (!hasProject) return;
    const target = next.querySelector('span');
    if (!P.scale_confirmed) target.textContent = 'Comprueba la unidad de dibujo y marca «Verifiqué la escala del plano».';
    else if (!count) target.textContent = 'Selecciona un ambiente en el plano, revisa sus límites y pulsa «Aprobar ambiente».';
    else if (!readyRoom) target.textContent = count + ' ambientes aprobados. Selecciona uno para cotizar.';
    else if (!priced) target.textContent = 'Ambiente aprobado. Elige el acabado, revisa cantidades y añade el precio del proveedor.';
    else target.textContent = 'Tu presupuesto ya tiene materiales con precio. Continúa con otros ambientes o exporta el CSV.';
  }
  document.addEventListener('obra:project-opened', () => {
    showStatus('Proyecto abierto. Verifica la escala y aprueba los ambientes para evitar cantidades erróneas.');
    workKind('floor', true);
    progress();
  });
  document.addEventListener('obra:view-updated', progress);
  document.addEventListener('obra:budget-updated', progress);
  progress();
})();
