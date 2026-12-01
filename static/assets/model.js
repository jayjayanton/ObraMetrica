'use strict';

const $ = id => document.getElementById(id);
const fixedNumbers = new Map();
function fmt(value, digits = 2) {
  if (!fixedNumbers.has(digits)) {
    fixedNumbers.set(digits, new Intl.NumberFormat('es-EC', {
      minimumFractionDigits: digits, maximumFractionDigits: digits
    }));
  }
  return fixedNumbers.get(digits).format(value);
}
const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
const money = value => dollars.format(value);
const htmlEntities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => htmlEntities[char]);
const num = id => Math.max(0, Number($(id).value) || 0);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const uid = () => Math.random().toString(36).slice(2, 10);

function polyArea(vertices) {
  let twiceArea = 0;
  for (let index = 0; index < vertices.length; index++) {
    const [x, y] = vertices[index];
    const [nextX, nextY] = vertices[(index + 1) % vertices.length];
    twiceArea += x * nextY - nextX * y;
  }
  return Math.abs(twiceArea) / 2;
}

function pathLen(vertices, closed = false) {
  let length = 0;
  for (let index = 1; index < vertices.length; index++) length += dist(vertices[index - 1], vertices[index]);
  if (closed && vertices.length > 1) length += dist(vertices.at(-1), vertices[0]);
  return length;
}

// A completed room's vertices stay in drawing units. Reuse its area across scale
// changes and cost edits; the live, unfinished trace is calculated separately.
const roomAreas = new WeakMap();
function roomArea(room) {
  if (!roomAreas.has(room.points)) roomAreas.set(room.points, polyArea(room.points));
  return roomAreas.get(room.points);
}

const TASKS = [
  {id: 'floor', title: 'Pisos', sub: 'Superficie y materiales', name: 'Instalación de piso', unit: 'm²', rates: [22, 8, 0, 10]},
  {id: 'walls', title: 'Paredes', sub: 'Mampostería / longitud', name: 'Mampostería', unit: 'm²', rates: [13, 9, 1, 5]},
  {id: 'paint', title: 'Pintura', sub: 'Superficie de muros', name: 'Pintura interior', unit: 'm²', rates: [3.8, 3.5, 0, 5]},
  {id: 'tile', title: 'Cerámica', sub: 'Pisos y revestimientos', name: 'Colocación de cerámica', unit: 'm²', rates: [18, 9, 0, 10]},
  {id: 'walltile', title: 'Revestimiento vertical', sub: 'Cocinas y baños', name: 'Cerámica en pared', unit: 'm²', rates: [19, 11, 0, 10]},
  {id: 'count', title: 'Puertas y ventanas', sub: 'Conteo de unidades', name: 'Suministro e instalación', unit: 'u', rates: [100, 30, 0, 0]}
];

// Pastel fills on imported raster plans and legend swatches in the layer list.
const colors = ['#b8c7ae', '#ded0aa', '#ced3e6', '#d6b5a8', '#c9c4d7', '#e3d6bb', '#c0d0d1'];
const layerColors = ['#68765a', '#51464c', '#a54f39', '#af8a4c', '#79728b', '#738b90'];

let project = DEMO();
let sheetIndex = 0;
let selected = new Set(['pbr1']);
let task = TASKS[0];
let items = [];
let mode = 'select';
let points = [];
let manual = null;
let hiddenLayers = new Set();
let box = null;
let fitBox = null;
let dragging = null;
let selectedFile = null;
let toastTimer;

const layerPatterns = [
  [/muro|pared|wall|mampost/i, 'Muros'],
  [/puert|door/i, 'Puertas'],
  [/ventan|window|glaz/i, 'Ventanas'],
  [/piso|floor|ceram|tile|acabado/i, 'Pisos/acabados'],
  [/espacio|space|room|habit|ambiente|recinto/i, 'Ambientes'],
  [/mobili|furn/i, 'Mobiliario'],
  [/cota|dim|text|eje|grid/i, 'Anotaciones']
];

function layerClass(name) {
  return layerPatterns.find(([pattern]) => pattern.test(name))?.[1] || 'Sin clasificar';
}

function sheet() {
  return project.sheets[sheetIndex];
}

function unit(view = sheet()) {
  return view.scaleConfirmed && view.kind !== 'thumbnail' ? Number(view.unit) || 0 : 0;
}

function candidates() {
  return sheet().rooms.filter(room => !hiddenLayers.has(room.layer));
}

function currentRooms() {
  return sheet().rooms.filter(room => selected.has(room.id) && !hiddenLayers.has(room.layer));
}

function bounds() {
  return sheet().bounds;
}

function resetView() {
  const [left, top, right, bottom] = bounds();
  const width = Math.max(right - left, 0.01);
  const height = Math.max(bottom - top, 0.01);
  const padding = Math.max(width, height) * 0.11;
  fitBox = [left - padding, top - padding, width + padding * 2, height + padding * 2];
  box = [...fitBox];
}

function msg(text) {
  const toast = $('toast');
  toast.textContent = text;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
}

function setTask(id, reset = true) {
  task = TASKS.find(option => option.id === id) || TASKS[0];
  if (reset) {
    $('itemName').value = task.name;
    ['mat', 'labor', 'equip', 'waste'].forEach((field, index) => { $(field).value = task.rates[index]; });
    $('override').value = '';
    manual = null;
    points = [];
    mode = 'select';
  }
  render();
}

const nonnegative = value => Number.isFinite(value) && value >= 0;
const hasText = value => typeof value === 'string' && value.trim() !== '';
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validCoordinate = value => Number.isFinite(value) && Math.abs(value) < 1e13;

function validVertices(vertices) {
  return Array.isArray(vertices) && vertices.every(point =>
    Array.isArray(point) && point.length === 2 && point.every(validCoordinate));
}

function validateSheet(view) {
  if (!isRecord(view) || !hasText(view.name) || !hasText(view.kind) ||
      !Array.isArray(view.rooms) || !Array.isArray(view.shapes)) {
    throw Error('La vista debe incluir nombre, tipo, ambientes y geometría.');
  }
  const extent = view.bounds;
  if (!Array.isArray(extent) || extent.length !== 4 || !extent.every(Number.isFinite) ||
      extent[2] <= extent[0] || extent[3] <= extent[1] ||
      !Number.isFinite((extent[2] - extent[0]) * 2) || !Number.isFinite((extent[3] - extent[1]) * 2)) {
    throw Error('Los límites de la vista no son válidos.');
  }
  if ((view.scaleConfirmed !== undefined && typeof view.scaleConfirmed !== 'boolean') ||
      (view.unit != null && !nonnegative(view.unit)) || (view.scaleConfirmed && !(view.unit > 0)) ||
      (view.suggestedUnit != null && !nonnegative(view.suggestedUnit))) {
    throw Error('La escala de la vista no es válida.');
  }
  if (view.image != null && (typeof view.image !== 'string' ||
      !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(view.image))) {
    throw Error('La imagen de la vista no es válida.');
  }
  if ((view.warnings != null && (!Array.isArray(view.warnings) || !view.warnings.every(w => typeof w === 'string'))) ||
      (view.layerMeta != null && !isRecord(view.layerMeta))) {
    throw Error('Los datos de revisión o las capas de la vista no son válidos.');
  }
  const ids = new Set();
  for (const room of view.rooms) {
    if (!isRecord(room) || !hasText(room.id) || ids.has(room.id) || !hasText(room.name) ||
        !hasText(room.layer) || !validVertices(room.points) || room.points.length < 3 ||
        (room.reviewed !== undefined && typeof room.reviewed !== 'boolean')) {
      throw Error('El proyecto contiene un ambiente no válido.');
    }
    ids.add(room.id);
  }
  for (const shape of view.shapes) {
    if (!isRecord(shape) || !hasText(shape.kind) || !hasText(shape.layer) || !validVertices(shape.points) ||
        (shape.closed !== undefined && typeof shape.closed !== 'boolean') ||
        (shape.height !== undefined && !Number.isFinite(shape.height)) ||
        (shape.radius !== undefined && !nonnegative(shape.radius)) ||
        (shape.kind === 'circle' && (shape.points.length !== 1 || shape.radius === undefined)) ||
        (shape.kind === 'text' && (shape.points.length !== 1 || typeof shape.text !== 'string'))) {
      throw Error('El proyecto contiene una entidad geométrica no válida.');
    }
  }
}

function openProject(next, loadedItems = [], markup = 0) {
  if (!isRecord(next) || ![next.name, next.city, next.source].every(hasText) ||
      (next.note != null && typeof next.note !== 'string')) {
    throw Error('El proyecto debe incluir nombre, ubicación y origen.');
  }
  if (!Array.isArray(next.sheets) || !next.sheets.length || next.sheets.length > 200) {
    throw Error('El proyecto no contiene vistas válidas.');
  }
  next.sheets.forEach(validateSheet);
  const amounts = ['qty', 'mat', 'labor', 'equip', 'waste', 'total'];
  const labels = ['name', 'sheet', 'location', 'source', 'unit'];
  if (!nonnegative(markup) || !Array.isArray(loadedItems) || loadedItems.some(item =>
    !isRecord(item) || !amounts.every(field => nonnegative(item[field])) ||
    !labels.every(field => hasText(item[field])) ||
    ['height', 'deduct'].some(field => item[field] != null && !nonnegative(item[field]))
  )) throw Error('El presupuesto contiene rubros o importes no válidos.');

  // Replace the active project only after the complete import has been validated.
  project = next;
  items = loadedItems;
  sheetIndex = 0;
  selected = new Set();
  manual = null;
  points = [];
  dragging = null;
  hiddenLayers = new Set();
  mode = 'select';
  $('markup').value = markup;
  $('override').value = '';
  resetView();
  render();
  renderBudget();
}

function quantity() {
  const scale = unit();
  const rooms = currentRooms();
  const horizontal = task.id === 'floor' || task.id === 'tile';
  const verticalFinish = task.id === 'paint' || task.id === 'walltile';
  let q = null;
  let desc = '';
  let source = '';

  if (manual) {
    desc = manual.name;
    source = 'Medición manual';
    if (manual.type === 'count' && task.id === 'count') q = manual.points.length;
    if (scale && manual.type === 'area' && horizontal) q = polyArea(manual.points) * scale ** 2;
    if (scale && manual.type === 'length' && (verticalFinish || task.id === 'walls')) {
      q = pathLen(manual.points) * scale * num('height') - num('deduct');
    }
  } else if (rooms.length && scale) {
    desc = rooms.length === 1 ? rooms[0].name : `${rooms.length} ambientes`;
    source = rooms.some(room => !room.reviewed) ? 'Candidatos geométricos · confirmar' : 'Ambientes seleccionados';
    if (horizontal) q = rooms.reduce((total, room) => total + roomArea(room), 0) * scale ** 2;
    if (verticalFinish) {
      const perimeter = rooms.reduce((total, room) => total + pathLen(room.points, true), 0);
      q = perimeter * scale * num('height') - num('deduct');
    }
    if (task.id === 'walls') {
      source = 'Traza los muros físicos con Longitud (evita duplicar caras).';
      desc = 'Mampostería · mide longitud';
    }
  }
  if (q !== null) q = Math.max(0, q);
  const override = $('override').value.trim();
  if (override !== '' && nonnegative(Number(override))) {
    q = Number(override);
    source = 'Cantidad ingresada manualmente';
    desc = desc || 'Partida manual';
  }
  return {
    q, desc: desc || 'Sin selección',
    source: source || (scale ? 'Selecciona un ambiente o dibuja.' : 'Escala pendiente o vista no medible'),
    unit: task.unit
  };
}

function cost(quantityValue = quantity().q) {
  const measured = quantityValue ?? 0;
  const materials = measured * num('mat') * (1 + num('waste') / 100);
  const labor = measured * num('labor');
  const equipment = measured * num('equip');
  return {m: materials, l: labor, e: equipment, total: materials + labor + equipment};
}

function budgetTotals() {
  const direct = items.reduce((sum, item) => sum + item.total, 0);
  const markup = num('markup');
  const surcharge = direct * markup / 100;
  return {direct, markup, surcharge, total: direct + surcharge};
}
