function rect(x, y, w, h) {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

function demoSheet(id, name, spaces) {
  const shapes = [];
  const rooms = spaces.map(([label, x, y, width, depth], index) => ({
    id: id + 'r' + index,
    name: label,
    points: rect(x, y, width, depth),
    layer: 'A-ESPACIOS',
    source: 'Ejemplo ficticio',
    reviewed: true
  }));
  const furniture = 'A-MOBILIARIO';
  const line = (points, layer = furniture, closed = false) => {
    shapes.push({ kind: points.length === 2 ? 'line' : 'poly', points, closed, layer });
  };
  const fixture = (x, y, w, h) => line(rect(x, y, w, h), furniture, true);
  const circle = (x, y, radius) => {
    shapes.push({ kind: 'circle', points: [[x, y]], radius, layer: furniture });
  };

  // Gaps in the walls are actual door and window openings in the drawn geometry.
  function wall(horizontal, offset, start, end, openings) {
    const point = (along, across = 0) => horizontal
      ? [along, offset + across]
      : [offset + across, along];
    let previous = start;
    for (const [from, to, type, side = 1] of openings) {
      if (from > previous) line([point(previous), point(from)], 'A-MUROS');
      if (type === 'window') {
        for (const sideOffset of [-0.048, 0, 0.048]) {
          line([point(from, sideOffset), point(to, sideOffset)], 'A-VENTANAS');
        }
        for (const division of [from, (from + to) / 2, to]) {
          line([point(division, -0.075), point(division, 0.075)], 'A-VENTANAS');
        }
      }
      if (type === 'door') {
        const width = to - from;
        line([point(from), point(from, side * width)], 'A-PUERTAS');
        const arc = Array.from({length: 13}, (_, i) => {
          const angle = (Math.PI / 2) * i / 12;
          return point(from + width * Math.cos(angle), side * width * Math.sin(angle));
        });
        line(arc, 'A-PUERTAS');
      }
      previous = to;
    }
    if (previous < end) line([point(previous), point(end)], 'A-MUROS');
  }

  function bed(x, y) {
    fixture(x, y, 1.55, 2.05);
    line([[x, y + 0.64], [x + 1.55, y + 0.64]]);
    fixture(x + 0.10, y + 0.10, 0.62, 0.35);
    fixture(x + 0.83, y + 0.10, 0.62, 0.35);
    fixture(x + 1.66, y, 0.38, 0.41);
  }

  function sofa(x, y) {
    fixture(x, y, 2, 0.78);
    fixture(x + 0.12, y + 0.16, 0.84, 0.49);
    fixture(x + 1.04, y + 0.16, 0.84, 0.49);
  }

  function bathroom(x, y) {
    fixture(x, y, 0.85, 0.88);
    line([[x, y], [x + 0.85, y + 0.88]]);
    line([[x + 0.85, y], [x, y + 0.88]]);
    fixture(x + 1.11, y, 0.51, 0.18);
    circle(x + 1.36, y + 0.40, 0.235);
    fixture(x + 0.05, y + 2.96, 1.12, 0.58);
    fixture(x + 0.24, y + 3.06, 0.62, 0.34);
  }

  function stairs(x, y) {
    const w = 0.84, depth = 3;
    fixture(x, y, w, depth);
    for (let i = 1; i < 13; i++) {
      const tread = y + depth * i / 13;
      line([[x, tread], [x + w, tread]]);
    }
    const mid = x + w / 2;
    line([[mid, y + 2.75], [mid, y + 0.25]]);
    line([[mid - 0.12, y + 0.45], [mid, y + 0.25], [mid + 0.12, y + 0.45]]);
  }

  if (id === 'pb') {
    wall(true, 0, 0, 12, [[0.65, 2.8, 'window'], [5.05, 6.9, 'window'], [9, 11, 'window']]);
    wall(true, 8, 0, 12, [[0.58, 2.9, 'window'], [6.42, 7.52, 'window'], [8.3, 11.65, 'open']]);
    wall(false, 0, 0, 8, [[0.6, 1.8, 'window'], [2.72, 3.7, 'door'], [5.05, 6.25, 'window']]);
    wall(false, 12, 0, 8, [[1.08, 2.7, 'window'], [4.38, 7.62, 'open']]);
    wall(false, 4, 0, 8, [[2.68, 3.65, 'door'], [4.35, 5.22, 'door', -1]]);
    wall(false, 8, 0, 8, [[2.65, 3.53, 'door']]);
    wall(false, 6, 4, 8, [[4.42, 5.22, 'door']]);
    wall(true, 4, 0, 12, [[4.88, 5.86, 'open'], [9.02, 10.94, 'open']]);
    sofa(0.4, 0.25);
    fixture(0.86, 1.3, 1.04, 0.52);
    fixture(2.94, 0.48, 0.70, 1.14);
    fixture(2.70, 0.69, 0.23, 0.38);
    fixture(2.70, 1.16, 0.23, 0.38);

    // Counter, sink and four-burner hob.
    line([[4.19, 0.19], [7.8, 0.19], [7.8, 2.25], [7.18, 2.25],
          [7.18, 0.82], [4.19, 0.82]], furniture, true);
    fixture(5.31, 0.29, 0.96, 0.43);
    fixture(5.38, 0.35, 0.36, 0.31);
    fixture(5.82, 0.35, 0.36, 0.31);
    fixture(7.23, 1.02, 0.51, 0.82);
    for (const cx of [7.37, 7.6]) for (const cy of [1.23, 1.62]) circle(cx, cy, 0.091);
    for (const cx of [4.82, 6.72]) line([[cx, 0.22], [cx, 0.79]]);

    fixture(8.32, 0.23, 2.06, 0.74);
    fixture(8.89, 0.39, 0.80, 0.17);
    fixture(9.04, 0.71, 0.48, 0.15);
    fixture(9.03, 1.02, 0.48, 0.4);
    fixture(11.34, 0.25, 0.45, 1.4);
    bed(0.37, 4.35);
    bathroom(6.16, 4.28);
    stairs(4.16, 4.76);
    fixture(9.1, 6.37, 1.53, 0.85);
    for (const cx of [9.30, 10.06]) {
      fixture(cx, 6.06, 0.39, 0.29);
      fixture(cx, 7.24, 0.39, 0.29);
    }
  } else {
    wall(true, 0, 0, 12, [[0.5, 2.8, 'window'], [6.58, 7.55, 'window'], [8.82, 11.18, 'window']]);
    wall(true, 8, 0, 12, [[0.7, 2.8, 'window'], [5.5, 7.2, 'window'], [9, 11.2, 'window']]);
    wall(false, 0, 0, 8, [[1.22, 2.72, 'window'], [4.8, 6.5, 'window']]);
    wall(false, 12, 0, 8, [[0.9, 2.1, 'window'], [4.9, 6.3, 'window']]);
    wall(false, 4, 0, 8, [[2.58, 3.46, 'door'], [4.27, 5.24, 'open']]);
    wall(false, 6, 0, 4, []);
    wall(false, 8, 0, 8, [[4.34, 5.20, 'door']]);
    wall(true, 4, 0, 12, [[2.72, 3.58, 'door', -1], [6.68, 7.48, 'door', -1], [8.55, 9.40, 'door', -1]]);
    bed(0.30, 0.37);
    bed(9.60, 0.36);
    bed(9.60, 4.32);
    bathroom(6.13, 0.23);
    fixture(4.2, 0.25, 1.60, 0.55);
    line([[4.32, 0.53], [5.68, 0.53]]);
    for (let i = 0; i < 8; i++) line([[4.4 + i * 0.17, 0.38], [4.48 + i * 0.17, 0.68]]);
    sofa(0.38, 4.27);
    fixture(0.89, 5.30, 0.98, 0.5);
    stairs(4.16, 4.76);
  }
  return {
    id, name, rooms, shapes, bounds: [-0.12, -0.12, 12.12, 8.12],
    unit: 1, scaleConfirmed: true, kind: 'demo', warnings: []
  };
}

const DEMO = () => ({
  name: 'Residencia Los Arrayanes',
  city: 'Quito, Ecuador',
  source: 'demo',
  note: 'Proyecto ficticio de dos plantas para practicar mediciones y presupuestos.',
  sheets: [
    demoSheet('pb', 'Planta baja', [
      ['Sala / comedor', 0, 0, 4, 4], ['Cocina', 4, 0, 4, 4], ['Estudio', 8, 0, 4, 4],
      ['Dormitorio', 0, 4, 4, 4], ['Circulación', 4, 4, 2, 4], ['Baño', 6, 4, 2, 4],
      ['Patio cubierto', 8, 4, 4, 4]
    ]),
    demoSheet('pa', 'Planta alta', [
      ['Dormitorio principal', 0, 0, 4, 4], ['Vestidor', 4, 0, 2, 4],
      ['Baño principal', 6, 0, 2, 4], ['Dormitorio 2', 8, 0, 4, 4],
      ['Sala familiar', 0, 4, 4, 4], ['Circulación', 4, 4, 4, 4], ['Dormitorio 3', 8, 4, 4, 4]
    ])
  ]
});
