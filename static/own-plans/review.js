// Shared by the quantity and supplier panels. Project geometry is immutable after import.
let P = null;
let selected = [];
let roomsById = new Map();
const room = id => roomsById.get(id);
const byId = id => document.getElementById(id);
const plan = byId('plan');
const roomPaths = new Map();
const roomButtons = new Map();
const undoStack = [];
const format = (n, decimals = 2) => Number.isFinite(n) ? n.toFixed(decimals) : '—';
let view = null;
let fitView = null;
let pan = null;
let moveMode = false;
let loadVersion = 0;
const flagLabels = {
  merged_label_candidates: 'Contiene etiquetas de varios ambientes.',
  unlabelled: 'Carece de una etiqueta de origen.',
  inferred_boundary: 'Hay un límite inferido que requiere revisión.',
  area_annotation_difference_gt_5pct: 'El área difiere más del 5 % de la anotación.',
  user_edited: 'El contorno se editó manualmente.'
};

function notice(message, error = false) {
  const alert = byId('alert');
  alert.textContent = message;
  alert.classList.toggle('error', error);
  alert.hidden = !message;
}

function roomFeedback(message, error = false) {
  const box = byId('review-feedback');
  if (!box) return;
  box.textContent = message;
  box.classList.toggle('error', error);
}

function createSvg(name, attributes, parent) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.appendChild(node);
  return node;
}

function drawProject() {
  const fragment = document.createDocumentFragment();
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  roomPaths.clear();
  function line(points, close) {
    if (!Array.isArray(points)) return '';
    const commands = [];
    for (const point of points) {
      if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      const [x, y] = point;
      bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], -y);
      bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], -y);
      commands.push((commands.length ? 'L' : 'M') + x + ',' + -y);
    }
    return commands.length ? commands.join(' ') + (close ? 'Z' : '') : '';
  }
  function path(geometry) {
    if (!Array.isArray(geometry?.coordinates)) return '';
    switch (geometry.type) {
      case 'LineString': return line(geometry.coordinates, false);
      case 'Polygon': return geometry.coordinates.map(ring => line(ring, true)).join(' ');
      case 'MultiLineString': return geometry.coordinates.map(points => line(points, false)).join(' ');
      case 'MultiPolygon': return geometry.coordinates.flatMap(rings => rings.map(ring => line(ring, true))).join(' ');
      default: return '';
    }
  }
  function layer(geometries, attributes) {
    if (Array.isArray(geometries)) createSvg('path', {d: geometries.map(path).join(' '), ...attributes}, fragment);
  }
  const g = P.drawing;
  layer(g.walls, {fill: '#4e5c63', 'fill-rule': 'evenodd'});
  layer(g.wall_lines, {fill: 'none', stroke: '#536873', 'stroke-width': .025});
  layer(g.floor_lines, {fill: 'none', stroke: '#536873', 'stroke-width': .025});
  layer(g.opening_lines, {class: 'openings', fill: 'none', stroke: '#738ea5', 'stroke-width': .016});
  if (Array.isArray(g.thresholds)) layer(g.thresholds.map(t => t?.geometry),
    {class: 'openings', fill: 'none', stroke: '#ac7d45', 'stroke-width': .055, 'stroke-dasharray': '.08 .05'});
  layer(P.comparison_candidates?.cnn, {class: 'cnn-overlay', fill: 'none', stroke: '#8974a4',
    'stroke-width': .04, 'stroke-dasharray': '.10 .07', 'pointer-events': 'none'});
  for (const r of P.rooms) roomPaths.set(r.id, createSvg('path', {d: path(r.geometry), 'data-id': r.id}, fragment));
  // Give the sparse two-room example readable labels at its initial zoom.
  // Real drawings retain the original lettering density.
  const labelScale = P.metadata?.demo ? 3.4 : 1;
  for (const l of P.labels) {
    if (!Array.isArray(l?.point) || !l.point.slice(0, 2).every(Number.isFinite)) continue;
    for (const [text, dy, size] of [[l.name, -.05, .15], [l.printed_area_m2 == null ? '' : format(l.printed_area_m2) + ' m²', .13, .12]]) {
      if (text) createSvg('text', {x: l.point[0], y: -l.point[1] + dy * labelScale, 'font-size': size * labelScale, class: 'label'}, fragment).textContent = text;
    }
  }
  plan.replaceChildren(fragment);
  const [x, y, maxX, maxY] = bounds;
  const pad = Math.max(maxX - x, maxY - y) * .045 + .05;
  fitView = bounds.every(Number.isFinite) ? [x - pad, y - pad, maxX - x + 2 * pad, maxY - y + 2 * pad] : [0, 0, 1, 1];
  setView(fitView);
  toggleLayers();
}

function toggleLayers() {
  plan.classList.toggle('show-openings', byId('show-open').checked);
  plan.classList.remove('show-comparison');
}
function setView(next) {
  view = next;
  plan.setAttribute('viewBox', view.join(' '));
}
function zoom(factor, point) {
  if (!view) return;
  const [x, y, w, h] = view;
  const [cx, cy] = point ?? [x + w / 2, y + h / 2];
  const nextWidth = w * factor;
  if (nextWidth < fitView[2] / 100 || nextWidth > fitView[2] * 20) return;
  setView([cx + (x - cx) * factor, cy + (y - cy) * factor, nextWidth, h * factor]);
}
function setMoveMode(enabled) {
  moveMode = enabled;
  plan.classList.toggle('pan', enabled);
  document.querySelectorAll('[data-mode]').forEach(button =>
    button.setAttribute('aria-pressed', String((button.dataset.mode === 'pan') === enabled)));
}

function showRoomList() {
  const list = byId('rooms');
  const fragment = document.createDocumentFragment();
  roomButtons.clear();
  const orderedRooms = [...P.rooms].sort((a, b) => Number(!a.label_ids.length) - Number(!b.label_ids.length));
  for (const r of orderedRooms) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'room';
    button.dataset.id = r.id;
    const nameBox = document.createElement('span');
    const name = document.createElement('strong'), status = document.createElement('small'), area = document.createElement('span');
    nameBox.append(name, status);
    area.textContent = format(r.area_m2) + ' m²';
    button.append(nameBox, area);
    fragment.append(button);
    roomButtons.set(r.id, {button, name, status});
  }
  list.replaceChildren(fragment);
  if (!P.rooms.length) list.textContent = 'El proyecto no contiene ambientes. Revisa el plano en el analizador DXF.';
}

function displayAnnotations() {
  const unique = l => l?.candidate_ids?.length === 1 && room(l.candidate_ids[0])?.label_ids.length === 1;
  byId('m-single').textContent = P.labels.filter(unique).length;
  byId('m-label').textContent = P.labels.length;
  const fragment = document.createDocumentFragment();
  for (const l of P.labels) {
    if (!l) continue;
    const p = document.createElement('p');
    p.textContent = [l.name, l.printed_area_m2 == null ? '' : format(l.printed_area_m2) + ' m²', unique(l) ? 'Candidato único' : 'Sin resolver'].filter(Boolean).join(' · ');
    fragment.append(p);
  }
  byId('labels').replaceChildren(fragment);
  if (!P.labels.length) byId('labels').textContent = 'El plano no incluye anotaciones.';
}

function buttonVisualUpdate(id, bulk) {
  const node = roomButtons.get(id)?.button;
  if (node) node.classList.toggle('bulk-picked', !!bulk);
}

function updateRoom(id) {
  const r = room(id);
  if (!r) return;
  const active = selected[0] === id;
  const color = r.reviewed ? 'reviewed' : r.flags?.length ? 'inferred' : 'cad';
  const bulk = window.ObraRoomTargets?.isSelected?.(id) || false;
  roomPaths.get(id)?.setAttribute('class', 'candidate ' + color + (active ? ' selected' : '') + (bulk ? ' multi-picked' : ''));
  buttonVisualUpdate(id, bulk);
  const {button, name, status} = roomButtons.get(id);
  button.setAttribute('aria-pressed', String(active));
  name.textContent = r.name;
  status.textContent = r.reviewed ? 'Aprobado' : r.flags?.length ? 'Requiere revisión' : 'Pendiente de aprobación';
}

function showDetail() {
  const detail = byId('detail');
  const focusId = detail.contains(document.activeElement) && document.activeElement.id;
  const r = room(selected[0]);
  if (!r) {
    detail.textContent = 'Selecciona un ambiente para comprobar sus medidas.';
    return;
  }
  const label = document.createElement('label');
  label.textContent = 'Nombre del ambiente';
  const input = document.createElement('input');
  input.className = 'field'; input.id = 'rename'; input.maxLength = 120; input.value = r.name;
  label.append(input);
  const metrics = document.createElement('div');
  metrics.className = 'details';
  const difference = r.printed_area_m2 ? format(100 * (r.area_m2 - r.printed_area_m2) / r.printed_area_m2) + ' %' : '—';
  for (const [title, value] of [['Área calculada', format(r.area_m2) + ' m²'], ['Perímetro', format(r.perimeter_m) + ' m'],
    ['Área anotada', r.printed_area_m2 == null ? '—' : format(r.printed_area_m2) + ' m²'], ['Diferencia', difference]]) {
    const row = document.createElement('div'), key = document.createElement('small'), amount = document.createElement('b');
    key.textContent = title; amount.textContent = value; row.append(key, amount); metrics.append(row);
  }
  const flags = document.createElement('p');
  flags.className = 'flags';
  flags.textContent = (r.flags ?? []).map(flag => flagLabels[flag] || flag).join(' ');
  const actions = document.createElement('div');
  actions.className = 'row';
  const rename = document.createElement('button'), review = document.createElement('button');
  rename.id = 'renamebtn'; rename.textContent = 'Guardar nombre';
  review.id = 'reviewbtn'; review.className = 'primary'; review.disabled = false;
  review.textContent = r.reviewed ? 'Retirar aprobación' : 'Aprobar ambiente';
  actions.append(rename, review);
  const renameFeedback = document.createElement('p');
  renameFeedback.id = 'rename-inline-feedback';
  renameFeedback.className = 'rename-inline-feedback';
  renameFeedback.setAttribute('role', 'status');
  renameFeedback.hidden = true;
  detail.replaceChildren(label, metrics, flags, actions, renameFeedback);
  if (!P.scale_confirmed) {
    const hint = document.createElement('p');
    hint.className = 'qty-help';
    hint.textContent = 'Para aprobar este ambiente, primero marca la confirmación de escala que aparece arriba. El botón te llevará a ese paso.';
    detail.append(hint);
  }
  if (focusId) byId(focusId)?.focus({preventScroll: true});
}

function refresh() {
  roomsById = new Map(P.rooms.map(r => [r.id, r]));
  for (const r of P.rooms) updateRoom(r.id);
  const approved = P.rooms.filter(r => r.reviewed);
  byId('m-review').textContent = approved.length;
  byId('m-area').textContent = format(approved.reduce((sum, r) => sum + r.area_m2, 0));
  byId('scale').checked = P.scale_confirmed;
  byId('csv').disabled = !approved.length;
  byId('undo').disabled = !undoStack.length;
  showDetail();
  document.dispatchEvent(new Event('obra:view-updated'));
}

function focusRoom(id) {
  const space = room(id);
  if (!space || !Array.isArray(space.geometry?.coordinates)) return;
  const pts = space.geometry.coordinates.flat().filter(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite));
  if (!pts.length) return;
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>-p[1]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const pad=Math.max(maxX-minX,maxY-minY)*.18+.1;
  const w=Math.max(1,maxX-minX+2*pad),h=Math.max(1,maxY-minY+2*pad);
  setView([minX-pad,minY-pad,w,h]);
  roomButtons.get(id)?.button?.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function choose(id, opts={}) {
  if (!room(id)) return;
  const previous=selected[0];
  if(opts.multi){
    const marked=window.ObraRoomTargets?.toggleFromPlan?.(id);
    if(!marked) roomFeedback('Primero confirma la escala y aprueba este ambiente para incluirlo en la selección múltiple.',true);
  }
  selected=[id];
  if(previous&&previous!==id) updateRoom(previous);
  updateRoom(id);
  showDetail();
  focusRoom(id);
  if(!opts.multi) roomFeedback(room(id).reviewed?'Ambiente enfocado: elige su acabado o marca varios.' :
    'Espacio enfocado. Si su límite es incorrecto, usa «Corregir ambientes» antes de aprobarlo.');
  document.dispatchEvent(new Event('obra:view-updated'));
}

function commit(next) {
  const geometryChanged=next.rooms.length!==P.rooms.length ||
    next.rooms.some((r,i)=>r.geometry!==P.rooms[i]?.geometry);
  undoStack.push({project:P,selected:[...selected]});
  if(undoStack.length>30)undoStack.shift();
  P=next;
  roomsById=new Map(P.rooms.map(r=>[r.id,r]));
  if(geometryChanged){showRoomList();drawProject();}
  refresh();
  if(geometryChanged)displayAnnotations();
}
function replaceRoom(r, changes) {
  commit({...P, rooms: P.rooms.map(item => item.id === r.id ? {...item, ...changes} : item)});
}

function init(project) {
  const prepared = localReview.prepare(project);
  P = prepared;
  roomsById = new Map(P.rooms.map(r => [r.id, r]));
  // Match the demo: opening a real CAD project shows a selected room immediately.
  selected = P.rooms.length ? [P.rooms[0].id] : [];
  undoStack.length = 0;
  byId('review-work').hidden = false;
  byId('filename').textContent = String(P.metadata.source || 'Proyecto revisado');
  byId('status').textContent = P.rooms.length === 1 ? '1 ambiente en el plano' : P.rooms.length + ' ambientes en el plano';
  byId('units').textContent = P.metadata.metres_per_unit != null ?
    'El archivo declara ' + P.metadata.metres_per_unit + ' m por unidad de dibujo.' : 'Comprueba la unidad del dibujo original.';
  showRoomList();
  drawProject();
  displayAnnotations();
  setMoveMode(false);
  document.dispatchEvent(new Event('obra:project-opened'));
  refresh();
  notice('');
  roomFeedback(P.rooms.length ? 'Plano cargado. 1) Confirma la escala. 2) Revisa y aprueba el ambiente seleccionado.' :
    'No se detectaron habitaciones. Revisa la geometría o abre otro DXF.', !P.rooms.length);
  byId('filename').focus();
}

async function openFile(file) {
  if (!file) return;
  const version = ++loadVersion;
  try {
    if (file.size > 20 * 1024 * 1024) throw Error('El archivo supera el límite de 20 MiB.');
    const source = await file.text();
    if (version !== loadVersion) return;
    let data;
    try { data = JSON.parse(source); }
    catch { throw Error('El archivo no es un JSON válido. Elige un proyecto guardado desde el analizador DXF.'); }
    if (data?.format === 'obrametrica-studio-v2') {
      if (!data.project || !Array.isArray(data.estimates)) throw Error('El proyecto guardado está incompleto.');
      init(data.project);
      quantityPanel.restoreSaved(data.estimates);
      notice('Proyecto y precios recuperados. Vuelve a confirmar escala y ambientes para recalcular el presupuesto.');
    } else init(data);
  } catch (error) {
    notice(error.message, true);
  }
}

byId('load').addEventListener('change', e => {
  openFile(e.target.files[0]);
  e.target.value = '';
});
const entry = byId('json-entry');
entry.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
entry.addEventListener('drop', e => {
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  openFile(e.dataTransfer.files[0]);
});
byId('rooms').addEventListener('click', e => {
  const button = e.target.closest('button[data-id]');
  if (button) choose(button.dataset.id,{multi:e.ctrlKey||e.metaKey||e.shiftKey||byId('bulk-pick').getAttribute('aria-pressed')==='true'});
});
byId('detail').addEventListener('input', e => {
  if (e.target.id === 'rename') {
    const btn = byId('renamebtn');
    if (btn) btn.textContent = 'Guardar nuevo nombre';
    const feedback = byId('rename-inline-feedback');
    if (feedback) feedback.hidden = true;
  }
});
byId('detail').addEventListener('click', e => {
  const r = room(selected[0]);
  if (!r) return;
  try {
    if (e.target.id === 'renamebtn') {
      const name = byId('rename').value.trim();
      if (!name || name.length > 120) throw Error('Escribe un nombre de entre 1 y 120 caracteres.');
      if (name === r.name) {
        const message = 'El nombre ya está guardado. Cambia el texto para renombrar este ambiente.';
        notice(message);
        roomFeedback(message);
        byId('renamebtn').textContent = 'Nombre ya guardado ✓';
        byId('rename-inline-feedback').textContent = message;
        byId('rename-inline-feedback').hidden = false;
        return;
      }
      replaceRoom(r, {name, reviewed: false});
      notice('Nombre guardado. Revisa el ambiente para aprobarlo.');
      roomFeedback('Nombre actualizado. Vuelve a aprobar este ambiente para cotizar.');
      byId('renamebtn').textContent = 'Nombre actualizado ✓';
      byId('rename-inline-feedback').textContent = 'El nuevo nombre quedó guardado en el proyecto. Vuelve a aprobar el ambiente.';
      byId('rename-inline-feedback').hidden = false;
    } else if (e.target.id === 'reviewbtn') {
      if (!P.scale_confirmed) {
        const message = 'Antes de aprobar: confirma la escala y las unidades del dibujo en el recuadro de arriba.';
        notice(message, true);
        roomFeedback(message, true);
        byId('scale').focus({preventScroll:true});
        byId('scale').scrollIntoView({block:'nearest', behavior:'smooth'});
        return;
      }
      if (!r.reviewed) {
        if (r.label_ids.length > 1 && !confirm('Este contorno reúne varias etiquetas. ¿Quieres aprobarlas como un solo ambiente?')) return;
        localReview.validate(r.geometry);
        if (P.rooms.some(other => other.reviewed && other.id !== r.id && localReview.overlap(r.geometry, other.geometry)))
          throw Error('Este ambiente se superpone con otro aprobado. Corrige sus límites en el analizador DXF.');
      }
      replaceRoom(r, {reviewed: !r.reviewed});
      const message = r.reviewed ? 'Aprobación retirada. La habitación ya no entra al presupuesto.' :
        'Ambiente aprobado. Selecciona uno o varios en Materiales para asignarles madera, cerámica u otro acabado.';
      notice(message);
      roomFeedback(message);
    }
  } catch (error) { notice(error.message, true); roomFeedback(error.message, true); }
});
byId('scale').addEventListener('change', e => {
  const confirmed = e.target.checked;
  commit({...P, scale_confirmed: confirmed, rooms: confirmed ? P.rooms : P.rooms.map(r => r.reviewed ? {...r, reviewed: false} : r)});
  const message = confirmed ? 'Escala confirmada. Selecciona un ambiente y pulsa «Aprobar ambiente» para habilitar materiales.' :
    'Escala sin confirmar: los ambientes y presupuestos quedan bloqueados hasta verificarla.';
  notice(message);
  roomFeedback(message, !confirmed);
});
byId('undo').addEventListener('click', () => {
  const previous = undoStack.pop();
  if (!previous) return;
  P = previous.project;
  selected = previous.selected;
  roomsById=new Map(P.rooms.map(r=>[r.id,r]));
  showRoomList();
  drawProject();
  refresh();
  displayAnnotations();
  notice('Se deshizo el último cambio y se restauró la geometría anterior.');
});

document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => setMoveMode(button.dataset.mode === 'pan')));
byId('fit').addEventListener('click', () => setView(fitView));
byId('bulk-pick').addEventListener('click',e=>{
  const b=e.currentTarget;
  b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));
  roomFeedback(b.getAttribute('aria-pressed')==='true'?
    'Selección múltiple: haz clic en varios ambientes aprobados (en el plano o la lista). Excluye otros con un segundo clic.' :
    'Selección individual: haz clic en un ambiente para ampliar su contorno.');
});
byId('zin').addEventListener('click', () => zoom(.8));
byId('zout').addEventListener('click', () => zoom(1.25));
byId('show-open').addEventListener('change', toggleLayers);
byId('show-cnn').addEventListener('change', toggleLayers);

plan.addEventListener('click', e => {
  if (!moveMode&&!e.altKey&&e.target.hasAttribute('data-id'))
    choose(e.target.dataset.id,{multi:e.ctrlKey||e.metaKey||e.shiftKey||byId('bulk-pick').getAttribute('aria-pressed')==='true'});
});
plan.addEventListener('wheel', e => {
  if (!view) return;
  e.preventDefault();
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(plan.getScreenCTM().inverse());
  zoom(e.deltaY > 0 ? 1.12 : .89, [p.x, p.y]);
}, {passive: false});
plan.addEventListener('pointerdown', e => {
  if (!view || (!e.altKey && !moveMode)) return;
  pan = {x: e.clientX, y: e.clientY, view: [...view]};
  plan.setPointerCapture(e.pointerId);
});
plan.addEventListener('pointermove', e => {
  if (!pan) return;
  const [x, y, w, h] = pan.view;
  const k = Math.max(w / plan.clientWidth, h / plan.clientHeight);
  setView([x - (e.clientX - pan.x) * k, y - (e.clientY - pan.y) * k, w, h]);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) plan.addEventListener(name, () => { pan = null; });

function save(name, body, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([body], {type}));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
byId('save').addEventListener('click', () => {
  const bundle = {
    format: 'obrametrica-studio-v2', saved_at: new Date().toISOString(),
    project: P, estimates: quantityPanel.entriesForSave()
  };
  save('obrametrica_proyecto_y_presupuesto.json', JSON.stringify(bundle, null, 2), 'application/json');
});
byId('csv').addEventListener('click', () => {
  const rows = [['room', 'area_m2', 'perimeter_m', 'printed_area_m2', 'source', 'reviewed']];
  for (const r of P.rooms.filter(r => r.reviewed)) rows.push([r.name, format(r.area_m2, 4), format(r.perimeter_m, 4), r.printed_area_m2, r.source, 'true']);
  function csvCell(value) {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  save('reviewed_quantities.csv', rows.map(row => row.map(csvCell).join(',')).join('\n'), 'text/csv');
});
