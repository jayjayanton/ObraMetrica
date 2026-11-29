function path(points, closed = false) {
  return points.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ') + (closed ? ' Z' : '');
}

function drawingPatterns(step, ink, hatchStep) {
  return `<defs>
    <pattern id="draftGrid" width="${step}" height="${step}" patternUnits="userSpaceOnUse">
      <path d="M ${step} 0 H 0 V ${step}" stroke="${ink}" stroke-width="${step * 0.016}" fill="none"/>
    </pattern>
    <pattern id="draftGridMajor" width="${step * 5}" height="${step * 5}" patternUnits="userSpaceOnUse">
      <rect width="100%" height="100%" fill="url(#draftGrid)"/>
      <path d="M ${step * 5} 0 H 0 V ${step * 5}" stroke="${ink}" stroke-width="${step * 0.036}" fill="none"/>
    </pattern>
    <pattern id="selectedHatch" width="${hatchStep}" height="${hatchStep}" patternUnits="userSpaceOnUse">
      <path d="M0 ${hatchStep} L${hatchStep} 0" stroke="#f5b48a" stroke-opacity=".26"
        stroke-width="${hatchStep * 0.07}"/>
    </pattern>
  </defs>`;
}

// Place identifiers in the clear portion of the furnished demonstration rooms.
// The ID, rather than the room name, keeps the label in place after renaming.
const demoLabelOffsets = {
  pbr0: [0.08, 0.47], pbr1: [-0.08, 0.27], pbr2: [0.08, 0.44],
  pbr3: [0.05, 0.89], pbr4: [0.45, 0.19], pbr5: [0, 0.10], pbr6: [0.05, -0.65],
  par0: [0.02, 0.86], par1: [0.02, 0.15], par2: [0.02, 0.2],
  par3: [0, 0.85], par4: [0.04, 0.49], par5: [0.36, 0.11], par6: [0.04, 0.88]
};

function roomGraphic(room, index, context) {
  const {strokeUnit, hasImage, isDemo, fontSize} = context;
  if (hiddenLayers.has(room.layer) || !room.points.length) return {fill: '', label: ''};
  const chosen = selected.has(room.id);
  const d = path(room.points, true);
  const roomTones = ['#40555c', '#4d5e5a', '#414f54', '#4b5c5e', '#405459', '#485654', '#435658'];
  const fillColor = chosen ? '#bf754b' : hasImage ? colors[index % colors.length] : roomTones[index % roomTones.length];
  const outline = chosen ? (hasImage ? '#973b16' : '#f4a572') : hasImage ? '#5d6861' : '#667674';
  const fill = `<path class="room" data-hit="${esc(room.id)}" d="${d}" fill="${fillColor}"
    fill-opacity="${chosen ? (hasImage ? 0.27 : 0.51) : (hasImage ? 0.22 : 0.54)}"
    stroke="${outline}" stroke-width="${strokeUnit * (chosen ? 1.65 : 0.52)}"/>`
    + (chosen ? `<path pointer-events="none" d="${d}" fill="url(#selectedHatch)"/>` : '');
  if (!isDemo && !chosen) return {fill, label: ''};
  let minX = Infinity, maxX = -Infinity, centerX = 0, centerY = 0;
  for (const [x, y] of room.points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    centerX += x / room.points.length;
    centerY += y / room.points.length;
  }
  const offset = isDemo ? demoLabelOffsets[room.id] : null;
  const x = centerX + (offset?.[0] || 0), y = centerY + (offset?.[1] || 0);
  const roomName = String(room.name ?? '');
  const vertical = isDemo && room.id === 'pbr4';
  const maxWidth = vertical ? 3.45 : Math.max(maxX - minX - (offset ? Math.abs(offset[0]) * 2 : 0), fontSize);
  const fs = Math.min(fontSize, maxWidth / (Math.max(4, roomName.length) * 0.56));
  const color = hasImage ? '#261d17' : chosen ? '#ffe5cc' : '#edf0e6';
  const bg = hasImage ? '#fff' : chosen ? '#6d4b39' : '#334044';
  const qty = unit() ? fmt(polyArea(room.points) * unit() ** 2, 1) + ' m²' : '';
  const transform = vertical ? `rotate(-90 ${x} ${y})` : '';
  const label = `<g pointer-events="none" transform="${transform}" text-anchor="middle" font-family="system-ui,sans-serif"
      font-size="${fs}" fill="${color}" stroke="${bg}" stroke-width="${fs * .14}" stroke-linejoin="round"
      paint-order="stroke"><text x="${x}" y="${y}" font-weight="600">${esc(roomName)}</text>
      <text x="${x}" y="${y + fs * 1.08}" font-size="${fs * 0.76}" fill="${hasImage ? color : chosen ? '#ffceab' : '#c0ceca'}"
      font-family="ui-monospace,monospace">${qty}</text></g>`;
  return {fill, label};
}

function shapeGraphic(shape, context) {
  if (hiddenLayers.has(shape.layer)) return '';
  const {strokeUnit: sw, fontSize, hasImage, isDemo} = context;
  const points = shape.points || [];
  const category = layerClass(shape.layer);
  const highlight = (task.id === 'walls' && category === 'Muros')
    || (task.id === 'count' && ['Puertas', 'Ventanas'].includes(category));
  const palette = hasImage
    ? {Muros: '#353a37', Puertas: '#7d552f', Ventanas: '#366d75', Mobiliario: '#626e70'}
    : {Muros: '#e1e1ce', Puertas: '#d5ceb2', Ventanas: '#afc9c9', Mobiliario: '#9eb1b2'};
  const color = highlight ? (hasImage ? '#9c481d' : '#f4a273')
    : palette[category] || (hasImage ? '#464e4e' : '#c3ceca');
  if (shape.kind === 'text' && points[0]) {
    return `<text x="${points[0][0]}" y="${points[0][1]}" font-size="${Math.max(shape.height || fontSize * 0.72, fontSize * .35)}"
      fill="${color}" stroke="none">${esc(shape.text)}</text>`;
  }
  if (shape.kind === 'circle' && points[0]) {
    return `<circle cx="${points[0][0]}" cy="${points[0][1]}" r="${shape.radius}" stroke="${color}" stroke-width="${sw * .65}"/>`;
  }
  if (points.length < 2) return '';
  const d = path(points, shape.closed);
  if (isDemo && category === 'Muros') {
    return `<path d="${d}" stroke="${color}" stroke-width=".129" stroke-linecap="square"/>
      <path d="${d}" stroke="${highlight ? '#956a50' : '#85908d'}" stroke-width=".067" stroke-linecap="square"/>`;
  }
  const width = highlight ? sw * 1.65 : category === 'Muros' ? sw * 1.6 : sw * .68;
  return `<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"/>`;
}

function demoDimensions() {
  const meters = unit();
  if (!meters) return '';
  const distance = n => fmt(n * meters, 2);
  // Keep extension ticks anchored in drawing space when the confirmed scale changes.
  return `<g pointer-events="none" fill="#c3cec8" text-anchor="middle" font-size=".222" font-family="ui-monospace,monospace">
    <g stroke="#849797" stroke-width=".017" fill="none">
      <path d="M0 -.19 V-.86 M12 -.19 V-.86 M-.08 -.66 H12.08 M-.07 -.58 l.14 -.16 M11.93 -.58 l.14 -.16"/>
      <path d="M-.19 0 H-.86 M-.19 8 H-.86 M-.66 -.08 V8.08 M-.74 .07 l.16 -.14 M-.74 8.07 l.16 -.14"/>
      <path d="M0 8.18 V8.74 M4 8.18 V8.74 M8 8.18 V8.74 M12 8.18 V8.74 M-.08 8.53 H12.08
        M-.06 8.60 l.12 -.14 M3.94 8.60 l.12 -.14 M7.94 8.60 l.12 -.14 M11.94 8.60 l.12 -.14"/>
    </g>
    <text x="6" y="-.78">${distance(12)} m</text>
    <text transform="translate(-.80 4) rotate(-90)">${distance(8)} m</text>
    <g font-size=".19"><text x="2" y="8.43">${distance(4)}</text><text x="6" y="8.43">${distance(4)}</text><text x="10" y="8.43">${distance(4)}</text></g>
  </g>`;
}

function measurementGraphic(context) {
  const coords = points.length ? points : manual?.points || [];
  if (!coords.length) return '';
  const isArea = mode === 'area' || manual?.type === 'area';
  const stroke = context.hasImage ? '#a54d28' : '#ffb782';
  const sw = context.strokeUnit, fs = context.fontSize;
  return `<g pointer-events="none"><path d="${path(coords, isArea)}" fill="${isArea ? '#e18c5638' : 'none'}"
    stroke="${stroke}" stroke-width="${sw * 1.8}" stroke-dasharray="${sw * 3} ${sw * 2}"/>`
    + coords.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${sw * 2.3}" fill="${stroke}" stroke="#fff6eb" stroke-width="${sw * .6}"/>
      <text x="${x + sw * 3}" y="${y - sw * 3}" font-size="${fs * .8}" fill="${stroke}">${i + 1}</text>`).join('')
    + '</g>';
}

function renderCanvas() {
  if (!box) return;
  const view = sheet(), svg = $('drawing');
  svg.setAttribute('viewBox', box.join(' '));
  svg.setAttribute('class', mode === 'pan' ? 'pan' : mode === 'select' ? '' : 'draw');
  const span = Math.max(fitBox[2], fitBox[3]);
  const context = {strokeUnit: span * .00168, fontSize: span * .0214, isDemo: view.kind === 'demo', hasImage: Boolean(view.image)};
  const exponent = Math.floor(Math.log10(Math.max(box[2], box[3]) / 13));
  const step = (10 ** exponent) / 2;
  const content = [drawingPatterns(step, '#374548', span * .013)];
  // Fill beyond the viewBox to cover letterboxing on wide and tall viewports.
  content.push(`<rect x="${box[0] - box[2] * 3}" y="${box[1] - box[3] * 3}"
    width="${box[2] * 7}" height="${box[3] * 7}" fill="url(#draftGridMajor)"/>`);
  if (view.image) {
    const [a, b, c, d] = bounds();
    content.push(`<image href="${esc(view.image)}" x="${a}" y="${b}" width="${c - a}" height="${d - b}" preserveAspectRatio="none"/>`);
  }
  const rooms = (view.rooms || []).map((room, i) => roomGraphic(room, i, context));
  content.push(...rooms.map(r => r.fill));
  content.push('<g fill="none" pointer-events="none">');
  for (const shape of view.shapes || []) content.push(shapeGraphic(shape, context));
  content.push('</g>', ...rooms.map(r => r.label));
  if (context.isDemo) content.push(demoDimensions());
  content.push(measurementGraphic(context));
  svg.innerHTML = content.join('');
  $('zoomLabel').textContent = Math.round(fitBox[2] / box[2] * 100) + '%';
}
