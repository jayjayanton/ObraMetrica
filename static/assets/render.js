const taskIcons = {
  floor: 'grid', walls: 'wall', paint: 'roller',
  tile: 'tiles', walltile: 'panels', count: 'door'
};

const surfaceNumber = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 });
const scaleNumber = new Intl.NumberFormat('es-EC', { maximumSignificantDigits: 5 });

function renderTasks() {
  $('tasks').innerHTML = TASKS.map(option => {
    const active = task.id === option.id;
    return `<button type="button" class="task${active ? ' active' : ''}" data-task="${option.id}" aria-pressed="${active}">
      <span class="ico" aria-hidden="true">${icon(taskIcons[option.id])}</span>
      <span class="task-copy"><span class="task-label">${esc(option.title)}</span><small>${esc(option.sub)}</small></span>
    </button>`;
  }).join('');
  $('activeTaskName').textContent = task.title;
}

function renderSheets(view) {
  const count = project.sheets.length;
  $('sheetInfo').textContent = count === 1 ? '1 vista' : count + ' vistas';
  $('currentSheetName').textContent = view.name;
  $('tabs').innerHTML = project.sheets.map((entry, index) => {
    const active = index === sheetIndex;
    return `<button type="button" data-sheet="${index}" class="${active ? 'active' : ''}" aria-pressed="${active}">${esc(entry.name)}</button>`;
  }).join('');
}

// Imported shapes are immutable; manual measurements only add rooms.
const geometryLayerCounts = new WeakMap();
function renderLayers(view) {
  if (!geometryLayerCounts.has(view)) {
    const base = new Map(Object.keys(view.layerMeta || {}).map(name => [name, 0]));
    for (const shape of view.shapes) base.set(shape.layer, (base.get(shape.layer) || 0) + 1);
    geometryLayerCounts.set(view, base);
  }
  const counts = new Map(geometryLayerCounts.get(view));
  for (const room of view.rooms) counts.set(room.layer, (counts.get(room.layer) || 0) + 1);
  $('layers').innerHTML = counts.size ? [...counts].map(([name, count], index) => {
    const checked = !hiddenLayers.has(name);
    const label = esc(name);
    return `<label class="layer" title="${label} · ${esc(layerClass(name))}">
      <input type="checkbox" data-layer="${label}" ${checked ? 'checked' : ''}>
      <i aria-hidden="true" class="swatch" style="background:${layerColors[index % layerColors.length]}"></i>
      <span class="layer-name">${label}</span><small class="layer-count">${count}</small>
    </label>`;
  }).join('') : '<p class="muted">Esta vista no contiene capas.</p>';
  $('toggleLayers').disabled = !counts.size;
  $('toggleLayers').textContent = hiddenLayers.size ? 'Mostrar todas' : 'Ocultar todas';
}

let lastScaleView = null;

function renderScale(view, scale, thumbnail) {
  if (view !== lastScaleView) {
    lastScaleView = view;
    if (!scale && !thumbnail) $('scaleSettings').open = true;
  }
  const select = $('unit');
  const customOption = select.querySelector('[data-calibrated]');
  if (customOption) customOption.remove();
  if (scale && ![...select.options].some(option => Number(option.value) === scale)) {
    const option = new Option('Escala calibrada', String(scale));
    option.dataset.calibrated = '';
    select.add(option);
  }
  select.value = scale ? String(scale) : '';
  select.disabled = thumbnail;
  $('calBtn').disabled = thumbnail;
  $('regionBtn').disabled = thumbnail || !!view.image;
  if (thumbnail) {
    $('scaleNote').textContent = 'La miniatura solo permite una vista previa.';
  } else if (scale) {
    $('scaleNote').textContent = `1 unidad del plano = ${scaleNumber.format(scale)} m`;
  } else if (view.suggestedUnit) {
    $('scaleNote').textContent = `Unidad sugerida de ${scaleNumber.format(view.suggestedUnit)} m. Confírmala antes de medir.`;
  } else {
    $('scaleNote').textContent = 'Calibra con una distancia conocida antes de medir.';
  }
}

function renderRooms(rooms, scale, thumbnail) {
  const totalArea = rooms.reduce((sum, room) => sum + roomArea(room), 0);
  $('kArea').textContent = scale && rooms.length ? surfaceNumber.format(totalArea * scale ** 2) : '—';
  $('kRooms').textContent = thumbnail ? '—' : rooms.length;
  $('rooms').innerHTML = rooms.length ? rooms.map(room => {
    const active = selected.has(room.id);
    const area = scale ? `${surfaceNumber.format(roomArea(room) * scale ** 2)} m²` : '—';
    return `<button type="button" class="roomline${active ? ' active' : ''}" data-room="${esc(room.id)}" aria-pressed="${active}">
      <span class="room-check" aria-hidden="true">${active ? '✓' : ''}</span>
      <span class="room-name">${esc(room.name)}${room.reviewed ? '' : ' <small class="room-review">(por revisar)</small>'}</span>
      <span class="room-area">${area}</span>
    </button>`;
  }).join('') : `<p class="muted">${thumbnail ? 'La miniatura no contiene geometría medible.' :
    sheet().rooms.length ? 'Activa las capas de ambientes para ver la lista.' :
    'Dibuja un área en el plano para crear el primer ambiente.'}</p>`;

  syncRoomButtons();
}

function syncRoomButtons() {
  const buttons = $('rooms').querySelectorAll('[data-room]');
  let chosen = 0;
  for (const button of buttons) {
    const active = selected.has(button.dataset.room);
    if (active) chosen++;
    if (button.classList.contains('active') === active) continue;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.querySelector('.room-check').textContent = active ? '✓' : '';
  }
  const allSelected = chosen > 0 && chosen === buttons.length;
  $('allRooms').disabled = !buttons.length;
  $('allRooms').textContent = allSelected ? 'Ninguno' : 'Todos';
  $('allRooms').setAttribute('aria-label', allSelected ? 'Quitar la selección de ambientes' : 'Seleccionar todos los ambientes visibles');
  $('renameRoom').disabled = chosen !== 1;
}

function renderMeasurementTools(view, thumbnail) {
  const vertical = ['walls', 'paint', 'walltile'].includes(task.id);
  $('heightLabel').classList.toggle('hidden', !vertical);
  $('deductLabel').classList.toggle('hidden', !vertical);
  const notes = [...(view.warnings || [])];
  if (thumbnail) notes.push('La miniatura solo permite inspeccionar la portada. Importa la geometría para medir.');
  else if (view.kind === 'demo') notes.push('Geometría de ejemplo. Verifica las medidas de tu plano antes de presupuestar.');
  else notes.push('Verifica la escala y los límites de cada ambiente en esta vista 2D.');
  $('viewerNote').textContent = notes.join(' ');

  document.querySelectorAll('[data-mode]').forEach(button => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = thumbnail && !['select', 'pan'].includes(button.dataset.mode);
  });
  const measuring = ['area', 'length', 'count'].includes(mode);
  $('finishBtn').classList.toggle('hidden', !measuring);
  $('cancelBtn').classList.toggle('hidden', !(measuring || mode === 'calibrate' || mode === 'region'));
  const hints = {
    select: thumbnail ? 'Vista previa sin mediciones' : 'Selecciona uno o varios ambientes.',
    pan: 'Arrastra para mover el plano.',
    area: 'Marca el contorno y pulsa Terminar.',
    length: 'Marca los extremos de cada tramo y pulsa Terminar.',
    count: 'Marca cada elemento y pulsa Terminar.',
    calibrate: 'Marca dos puntos a una distancia conocida.',
    region: 'Marca dos esquinas opuestas de la zona.'
  };
  $('hint').textContent = hints[mode] || hints.select;
}

function render() {
  if (!box) resetView();
  const view = sheet();
  const scale = unit();
  const thumbnail = view.kind === 'thumbnail';
  const demo = project.source === 'demo';

  // Delegated lists are rebuilt below. Restore focus to the corresponding control.
  const active = document.activeElement;
  const key = ['data-task', 'data-room', 'data-sheet', 'data-layer'].find(key => active?.hasAttribute(key));
  const value = key && active.getAttribute(key);

  $('projectName').textContent = project.name;
  $('projectSub').textContent = project.city;
  $('sourceTitle').textContent = demo ? 'Plano de demostración' : thumbnail ? 'Portada del archivo DWG' : 'Plano importado';
  $('sourceNote').textContent = demo
    ? 'Ejemplo ficticio de dos plantas para probar mediciones y presupuestos.'
    : project.note || 'Revisa la geometría y la escala antes de presupuestar.';
  $('sourceStatus').textContent = demo ? 'Proyecto de ejemplo' : thumbnail ? 'Solo miniatura' : 'Proyecto importado';

  renderTasks();
  renderSheets(view);
  renderLayers(view);
  renderScale(view, scale, thumbnail);
  renderRooms(candidates(), scale, thumbnail);
  renderMeasurementTools(view, thumbnail);
  renderCanvas();
  renderCost();

  if (key) document.querySelector(`[${key}="${CSS.escape(value)}"]`)?.focus({preventScroll: true});
}

function renderSelection() {
  syncRoomButtons();
  renderCanvasSelection();
  renderTrace();
  renderMeasurementTools(sheet(), sheet().kind === 'thumbnail');
  renderCost();
}

function renderCost() {
  const measurement = quantity();
  const amounts = cost(measurement.q);
  const missing = measurement.q === null;
  $('selName').textContent = measurement.desc;
  $('selQty').textContent = missing ? '—' : `${surfaceNumber.format(measurement.q)} ${measurement.unit}`;
  $('mobileSelection').textContent = missing ? measurement.desc : measurement.desc + ' · ' + $('selQty').textContent;
  $('selSource').textContent = missing && task.id === 'count'
    ? 'Usa Conteo y marca cada elemento.' : measurement.source;
  $('costMat').textContent = money(amounts.m);
  $('costLabor').textContent = money(amounts.l);
  $('costEquip').textContent = money(amounts.e);
  $('costTotal').textContent = money(amounts.total);
  $('addItem').disabled = missing || measurement.q <= 0 || !$('itemName').value.trim() || sheet().kind === 'thumbnail';

  let note = 'Los precios iniciales son ilustrativos. Puedes editarlos.';
  if (task.id === 'walls') note += ' Mide el eje de cada muro.';
  if (measurement.source.includes('Candidatos')) note += ' Verifica los límites del ambiente.';
  $('rateWarning').textContent = note;
}

function renderBudget() {
  const currentDelete = document.activeElement?.getAttribute('data-remove');
  $('items').innerHTML = items.map((item, index) => `<tr>
    <td><strong>${esc(item.name)}</strong><br><small>${esc(item.sheet)} · ${esc(item.location)} · ${esc(item.source)}</small></td>
    <td data-label="Cantidad">${fmt(item.qty)}</td><td data-label="Unidad">${esc(item.unit)}</td>
    <td data-label="Material (USD/u)">${money(item.mat)}</td><td data-label="Mano de obra (USD/u)">${money(item.labor)}</td><td data-label="Equipo (USD/u)">${money(item.equip)}</td>
    <td data-label="Desperdicio">${surfaceNumber.format(item.waste)}%</td><td data-label="Subtotal USD"><strong>${money(item.total)}</strong></td>
    <td class="no-print"><button type="button" class="remove-item" data-remove="${index}" aria-label="Eliminar ${esc(item.name)}" title="Eliminar rubro">×</button></td>
  </tr>`).join('');
  const empty = items.length === 0;
  $('empty').classList.toggle('hidden', !empty);
  $('clearBudget').disabled = empty;
  $('exportBtn').disabled = empty;
  $('exportBtn').title = empty ? 'Agrega un rubro para exportar el presupuesto' : 'Descargar presupuesto en CSV';
  $('kItems').textContent = items.length;
  $('navBudgetCount').textContent = items.length;
  $('navBudgetCount').hidden = empty;
  renderBudgetTotals();
  $('reportTitle').textContent = [project.name, project.city, new Date().toLocaleDateString('es-EC'), project.source].join(' · ');
  if (currentDelete != null) {
    const next = $('items').querySelector(`[data-remove="${Math.min(Number(currentDelete), items.length - 1)}"]`) || $('markup');
    next.focus({preventScroll: true});
  }
}

function renderBudgetTotals() {
  const direct = items.reduce((sum, item) => sum + item.total, 0);
  const surcharge = direct * num('markup') / 100;
  const estimated = money(direct + surcharge);
  $('kTotal').textContent = estimated;
  $('summaryTotal').textContent = estimated;
  $('directTotal').textContent = money(direct);
  $('markupTotal').textContent = money(surcharge);
  $('grandTotal').textContent = estimated;
}
