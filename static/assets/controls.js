'use strict';

const changedProjects = new WeakSet();
const traceModes = ['area', 'length', 'count'];
const costFields = ['itemName', 'mat', 'labor', 'equip', 'waste', 'height', 'deduct', 'override'];

function projectHasChanges() {
  return changedProjects.has(project);
}

function markProjectSaved() {
  changedProjects.delete(project);
}

function stopDrawing() {
  points = [];
  mode = 'select';
  render();
}

function setMode(nextMode) {
  if (sheet().kind === 'thumbnail' && !['pan', 'select'].includes(nextMode)) return;
  mode = nextMode;
  points = [];
  if (!['select', 'pan'].includes(mode)) {
    manual = null;
    selected.clear();
    $('override').value = '';
  }
  render();
}

function coord(event) {
  const svg = $('drawing');
  const transform = svg.getScreenCTM();
  if (!transform) return null;
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const local = point.matrixTransform(transform.inverse());
  return [local.x, local.y];
}

function zoom(factor, at) {
  const [x, y, width, height] = box;
  if (width * factor < fitBox[2] / 100 || width * factor > fitBox[2] * 20) return;
  const [cx, cy] = at || [x + width / 2, y + height / 2];
  box = [cx + (x - cx) * factor, cy + (y - cy) * factor, width * factor, height * factor];
  renderCanvas();
}

function intersects(vertices) {
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 2; j < vertices.length; j++) {
      if (i === 0 && j === vertices.length - 1) continue;
      const a = vertices[i];
      const b = vertices[(i + 1) % vertices.length];
      const c = vertices[j];
      const d = vertices[(j + 1) % vertices.length];
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true;
    }
  }
  return false;
}

function finish() {
  if (!traceModes.includes(mode)) return;
  const minimumPoints = { area: 3, length: 2, count: 1 };
  if (points.length < minimumPoints[mode]) {
    msg('Marca más puntos para completar la medición.');
    return;
  }
  if (mode === 'area') {
    if (polyArea(points) < 1e-12 || intersects(points)) {
      msg('Revisa el contorno. Debe encerrar un área y sus líneas no deben cruzarse.');
      return;
    }
    const name = prompt('Nombre del ambiente', 'Ambiente manual');
    if (name === null) return;
    const room = {
      id: uid(), name: name.trim() || 'Ambiente manual', points: [...points],
      layer: 'MEDICIÓN-MANUAL', source: 'Dibujo manual', reviewed: true
    };
    sheet().rooms.push(room);
    hiddenLayers.delete(room.layer);
    selected = new Set([room.id]);
    changedProjects.add(project);
    manual = null;
  } else {
    manual = { type: mode, points: [...points], name: mode === 'count' ? 'Conteo manual' : 'Longitud manual' };
  }
  stopDrawing();
}

function createRegion() {
  const [a, b] = points;
  const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
  const minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]);
  if (maxX - minX < 1e-8 || maxY - minY < 1e-8) {
    msg('Marca dos esquinas diferentes para delimitar la zona.');
    points = [];
    render();
    return;
  }
  const name = prompt('Nombre de la planta o zona', 'Planta ' + (project.sheets.length + 1));
  if (name && name.trim()) {
    const original = sheet();
    const isInside = ([x, y]) => x >= minX && x <= maxX && y >= minY && y <= maxY;
    const rooms = original.rooms.filter(room => room.points.every(isInside)).map(room => ({ ...room, id: uid() }));
    const shapes = original.shapes.filter(shape => shape.points.length && shape.points.every(isInside));
    project.sheets.push({
      ...original, id: uid(), name: name.trim(), kind: 'region', rooms, shapes,
      bounds: [minX, minY, maxX, maxY], sourceSheet: original.name,
      warnings: [`Zona derivada de ${original.name}. Incluye solo entidades completas dentro de sus límites. Verifica la escala y evita duplicar cantidades con la vista original.`]
    });
    sheetIndex = project.sheets.length - 1;
    hiddenLayers.clear();
    selected.clear();
    manual = null;
    resetView();
    changedProjects.add(project);
    msg('Zona creada.');
  }
  stopDrawing();
}

function calibrate() {
  const answer = prompt('Distancia real entre los dos puntos, en metros', '1');
  const distance = dist(points[0], points[1]);
  const meters = Number(answer?.trim().replace(',', '.'));
  if (meters > 0 && Number.isFinite(meters) && distance > 0) {
    sheet().unit = meters / distance;
    sheet().scaleConfirmed = true;
    changedProjects.add(project);
    msg('Escala calibrada para esta vista.');
  } else {
    msg(answer === null ? 'Calibración cancelada.' : 'Introduce una distancia positiva entre dos puntos diferentes.');
  }
  stopDrawing();
}

function chooseRoom(id) {
  manual = null;
  points = [];
  mode = 'select';
  $('override').value = '';
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  render();
}

function switchSheet(index) {
  if (index === sheetIndex || !project.sheets[index]) return;
  sheetIndex = index;
  selected.clear();
  hiddenLayers.clear();
  manual = null;
  $('override').value = '';
  resetView();
  stopDrawing();
}

const drawingElement = $('drawing');
drawingElement.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  if (mode === 'pan') {
    const transform = drawingElement.getScreenCTM();
    if (!transform) return;
    dragging = { pointer: event.pointerId, x: event.clientX, y: event.clientY, box: [...box], scale: transform.a };
    drawingElement.setPointerCapture(event.pointerId);
    return;
  }
  if (mode === 'select') {
    const room = event.target.closest('[data-hit]');
    if (room) chooseRoom(room.dataset.hit);
    return;
  }
  const point = coord(event);
  if (!point) return;
  points.push(point);
  if (mode === 'region' && points.length === 2) createRegion();
  else if (mode === 'calibrate' && points.length === 2) calibrate();
  else renderCanvas();
});
drawingElement.addEventListener('pointermove', event => {
  if (!dragging || dragging.pointer !== event.pointerId) return;
  const [x, y, width, height] = dragging.box;
  box = [x - (event.clientX - dragging.x) / dragging.scale, y - (event.clientY - dragging.y) / dragging.scale, width, height];
  renderCanvas();
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  drawingElement.addEventListener(name, event => {
    if (dragging?.pointer === event.pointerId) dragging = null;
  });
}
drawingElement.addEventListener('wheel', event => {
  event.preventDefault();
  zoom(event.deltaY > 0 ? 1.15 : .87, coord(event));
}, { passive: false });

$('tasks').addEventListener('click', event => {
  const button = event.target.closest('[data-task]');
  if (button && button.dataset.task !== task.id) setTask(button.dataset.task);
});
$('tabs').addEventListener('click', event => {
  const button = event.target.closest('[data-sheet]');
  if (button) switchSheet(Number(button.dataset.sheet));
});
$('layers').addEventListener('change', event => {
  if (!event.target.matches('[data-layer]')) return;
  const layer = event.target.dataset.layer;
  if (event.target.checked) hiddenLayers.delete(layer);
  else hiddenLayers.add(layer);
  render();
});
$('toggleLayers').addEventListener('click', () => {
  const checkboxes = [...$('layers').querySelectorAll('[data-layer]')];
  if (checkboxes.every(input => input.checked)) {
    hiddenLayers = new Set(checkboxes.map(input => input.dataset.layer));
  } else {
    hiddenLayers.clear();
  }
  render();
});
$('rooms').addEventListener('click', event => {
  const button = event.target.closest('[data-room]');
  if (button) chooseRoom(button.dataset.room);
});
$('allRooms').addEventListener('click', () => {
  $('override').value = '';
  const ids = candidates().map(room => room.id);
  selected = ids.every(id => selected.has(id)) ? new Set() : new Set(ids);
  manual = null;
  stopDrawing();
});
$('unit').addEventListener('change', () => {
  const scale = Number($('unit').value);
  sheet().unit = scale;
  sheet().scaleConfirmed = scale > 0;
  changedProjects.add(project);
  render();
});
$('calBtn').addEventListener('click', () => setMode('calibrate'));
$('regionBtn').addEventListener('click', () => setMode('region'));
$('tools').addEventListener('click', event => {
  const button = event.target.closest('[data-mode]');
  if (button) setMode(button.dataset.mode);
});
$('finishBtn').addEventListener('click', finish);
$('cancelBtn').addEventListener('click', stopDrawing);
$('zoomIn').addEventListener('click', () => zoom(.8));
$('zoomOut').addEventListener('click', () => zoom(1.25));
$('fitBtn').addEventListener('click', () => {
  resetView();
  renderCanvas();
});
$('renameRoom').addEventListener('click', () => {
  const room = currentRooms()[0];
  if (!room) return;
  const name = prompt('Nombre confirmado del ambiente', room.name);
  if (!name?.trim()) return;
  room.name = name.trim();
  room.reviewed = true;
  changedProjects.add(project);
  render();
});

for (const id of costFields) $(id).addEventListener('input', renderCost);
$('markup').addEventListener('input', () => {
  changedProjects.add(project);
  renderBudget();
});
$('addItem').addEventListener('click', () => {
  const measure = quantity();
  const name = $('itemName').value.trim();
  if (!measure.q || !name || sheet().kind === 'thumbnail') return;
  if (currentRooms().some(room => !room.reviewed) && !$('override').value.trim() &&
      !confirm('¿Verificaste la geometría y la escala de los ambientes?')) return;
  items.push({
    name, qty: measure.q, unit: measure.unit, source: measure.source, sheet: sheet().name,
    location: measure.desc, mat: num('mat'), labor: num('labor'), equip: num('equip'),
    waste: num('waste'), height: num('height'), deduct: num('deduct'), total: cost().total
  });
  changedProjects.add(project);
  renderBudget();
  msg(`Se agregó «${name}» al presupuesto.`);
});
$('items').addEventListener('click', event => {
  const button = event.target.closest('[data-remove]');
  if (!button) return;
  const index = Number(button.dataset.remove);
  items.splice(index, 1);
  changedProjects.add(project);
  renderBudget();
  const remaining = $('items').querySelectorAll('[data-remove]');
  (remaining[Math.min(index, remaining.length - 1)] || $('emptyStudio')).focus();
  msg('Rubro eliminado.');
});
$('clearBudget').addEventListener('click', () => {
  if (!items.length || !confirm('¿Eliminar todos los rubros de este presupuesto?')) return;
  items = [];
  changedProjects.add(project);
  renderBudget();
  $('emptyStudio').focus();
});

function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function safeFilename() {
  return project.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 70) || 'proyecto';
}

$('saveBtn').addEventListener('click', () => {
  const data = { format: 'obrametrica-v1', project, items, markup: num('markup') };
  download(JSON.stringify(data, null, 2), safeFilename() + '.json', 'application/json');
  markProjectSaved();
  msg('Proyecto descargado. Puedes reabrir el JSON desde «Abrir plano».');
});

function csvcell(value) {
  let text = String(value ?? '');
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

$('exportBtn').addEventListener('click', () => {
  if (!items.length) {
    msg('Agrega al menos un rubro al presupuesto.');
    return;
  }
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const rows = [
    ['Proyecto', project.name], ['Ciudad', project.city], ['Origen', project.source],
    ['Rubro', 'Vista', 'Ubicación', 'Origen medición', 'Cantidad', 'Unidad', 'Material USD/u',
      'Mano de obra USD/u', 'Equipo USD/u', 'Desperdicio %', 'Altura m', 'Deducción m2', 'Subtotal USD'],
    ...items.map(item => [item.name, item.sheet, item.location, item.source, item.qty.toFixed(4), item.unit,
      item.mat, item.labor, item.equip, item.waste, item.height, item.deduct, item.total.toFixed(2)]),
    ['TOTAL DIRECTO', total.toFixed(2)], ['RECARGO %', num('markup')],
    ['TOTAL ESTIMADO', (total * (1 + num('markup') / 100)).toFixed(2)]
  ];
  const csv = rows.map(row => row.map(csvcell).join(',')).join('\r\n');
  download('\ufeff' + csv, safeFilename() + '.csv', 'text/csv;charset=utf-8');
  msg('Presupuesto descargado en CSV.');
});
$('printBtn').addEventListener('click', () => window.print());

const routes = { estudio: 'navWorkspace', presupuesto: 'navBudget', guia: 'navAbout' };
let currentRoute;

function routeFromLocation() {
  const route = location.hash.slice(1);
  return Object.hasOwn(routes, route) ? route : 'estudio';
}

function applyRoute(route, focusContent = false) {
  if (currentRoute === route) {
    if (focusContent) window.scrollTo(0, 0);
    return;
  }
  if (currentRoute === 'estudio') {
    if (viewerPanel.classList.contains('viewer-expanded')) expandViewer(false);
    if (document.fullscreenElement === viewerPanel) document.exitFullscreen().catch(() => {});
  }
  currentRoute = route;
  $('workspaceContext').textContent = route === 'presupuesto' ? 'Presupuesto del proyecto' : 'Estudio de cantidades';
  $('work').classList.toggle('hidden', route === 'guia');
  $('studio').classList.toggle('hidden', route !== 'estudio');
  $('budget').classList.toggle('hidden', route !== 'presupuesto');
  $('about').classList.toggle('hidden', route !== 'guia');
  for (const [key, id] of Object.entries(routes)) {
    const nav = $(id);
    nav.classList.toggle('active', key === route);
    if (key === route) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  }
  if (focusContent) {
    const panel = route === 'guia' ? $('about') : route === 'presupuesto' ? $('budget') : $('work');
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function navigate(route) {
  if (location.hash !== '#' + route) {
    // A native hash creates a history entry for both HTTP and a directly opened local file.
    location.hash = route;
  }
  applyRoute(route, true);
}

function showWork() {
  navigate('estudio');
}

for (const [route, id] of Object.entries(routes)) {
  $(id).addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    navigate(route);
  });
}
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  const panel = currentRoute === 'guia' ? $('about') : currentRoute === 'presupuesto' ? $('budget') : $('work');
  panel.tabIndex = -1;
  panel.focus();
});
for (const shortcut of document.querySelectorAll('[data-jump]')) {
  shortcut.addEventListener('click', () => {
    const panel = $(shortcut.dataset.jump);
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start' });
  });
}
for (const id of ['aboutDemo', 'emptyStudio']) $(id).addEventListener('click', showWork);
$('reviewBudget').addEventListener('click', () => navigate('presupuesto'));
$('demoBtn').addEventListener('click', () => {
  if (projectHasChanges() && !confirm('¿Abrir el ejemplo y descartar los cambios pendientes en este proyecto?')) return;
  openProject(DEMO());
  selected.add('pbr1');
  setTask('floor');
  showWork();
});
window.addEventListener('hashchange', () => applyRoute(routeFromLocation(), true));
applyRoute(routeFromLocation());

const viewerPanel = $('viewerPanel');
const fullscreenButton = $('viewerFull');

function syncFullscreen() {
  const active = document.fullscreenElement === viewerPanel || viewerPanel.classList.contains('viewer-expanded');
  const label = active ? 'Salir de pantalla completa' : 'Ver plano a pantalla completa';
  fullscreenButton.setAttribute('aria-pressed', String(active));
  fullscreenButton.setAttribute('aria-label', label);
  fullscreenButton.title = label;
}

function expandViewer(expanded) {
  viewerPanel.classList.toggle('viewer-expanded', expanded);
  document.body.classList.toggle('viewer-expanded-open', expanded);
  syncFullscreen();
}

fullscreenButton.addEventListener('click', async () => {
  if (viewerPanel.classList.contains('viewer-expanded')) {
    expandViewer(false);
    return;
  }
  if (document.fullscreenElement === viewerPanel) {
    await document.exitFullscreen();
    return;
  }
  if (viewerPanel.requestFullscreen) {
    try {
      await viewerPanel.requestFullscreen();
      return;
    } catch {
      // Some embedded browsers disallow fullscreen. Expand within the available viewport.
    }
  }
  expandViewer(true);
});
document.addEventListener('fullscreenchange', syncFullscreen);
syncFullscreen();

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || $('importModal').open) return;
  if (viewerPanel.classList.contains('viewer-expanded')) {
    expandViewer(false);
    fullscreenButton.focus();
  } else if (mode !== 'select' && currentRoute === 'estudio') {
    stopDrawing();
  }
});
