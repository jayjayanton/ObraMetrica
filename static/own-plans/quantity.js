/* Measurements and material quantities for an approved room. */
(function (root) {
  'use strict';

  function readNumber(value, label, min, max) {
    if (value == null || typeof value === 'boolean' || String(value).trim() === '') {
      throw Error('Ingresa ' + label + '.');
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max) {
      throw Error('Revisa ' + label + '. El valor está fuera del rango permitido.');
    }
    return number;
  }

  function measure(geometry) {
    if (geometry?.type !== 'Polygon' || !Array.isArray(geometry.coordinates) || !geometry.coordinates.length) {
      throw Error('El ambiente debe tener un contorno poligonal.');
    }

    let area = 0;
    let perimeter = 0;
    geometry.coordinates.forEach((ring, index) => {
      if (!Array.isArray(ring) || ring.length < 4) {
        throw Error('Cada contorno necesita al menos tres vértices y un punto de cierre.');
      }

      const first = ring[0];
      const last = ring[ring.length - 1];
      if (!Array.isArray(first) || !Array.isArray(last) || first[0] !== last[0] || first[1] !== last[1]) {
        throw Error('El contorno del ambiente debe estar cerrado.');
      }

      let twiceArea = 0;
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1];
        const b = ring[i];
        if (!Array.isArray(a) || !Array.isArray(b) ||
            !Number.isFinite(a[0]) || !Number.isFinite(a[1]) ||
            !Number.isFinite(b[0]) || !Number.isFinite(b[1])) {
          throw Error('Las coordenadas del ambiente deben ser numéricas.');
        }
        // Shift to a local origin to retain precision in georeferenced drawings.
        twiceArea += (a[0] - first[0]) * (b[1] - first[1]) - (b[0] - first[0]) * (a[1] - first[1]);
        perimeter += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      const ringArea = Math.abs(twiceArea) / 2;
      area += index === 0 ? ringArea : -ringArea;
    });
    if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(perimeter)) {
      throw Error('Revisa el contorno del ambiente. Su superficie debe ser mayor que cero.');
    }
    return {area, perimeter};
  }

  function calculate(room, scaleConfirmed, options) {
    if (!scaleConfirmed || !room?.reviewed) {
      throw Error('Confirma la escala y aprueba el ambiente antes de calcular.');
    }
    const {area, perimeter} = measure(room.geometry);
    const {kind} = options;
    const waste = readNumber(options.waste, 'el porcentaje de desperdicio (0 a 100)', 0, 100);
    const detail = {};
    let net = area;
    let materialQuantity = area;
    let unit = 'm²';
    let basis = 'Reviewed net floor area (holes excluded)';

    if (kind !== 'floor') {
      if (!['skirting', 'wall_tile', 'paint'].includes(kind)) throw Error('Elige un material de la lista.');
      const length = readNumber(options.length, 'la longitud de las paredes que vas a cubrir', 0.001, perimeter + 1e-6);
      detail.wall_length_m = length;
      if (kind === 'skirting') {
        const gaps = readNumber(options.gaps, 'la longitud de puertas y tramos excluidos', 0, length);
        detail.excluded_length_m = gaps;
        net = length - gaps;
        materialQuantity = net;
        unit = 'm';
        basis = 'Confirmed wall-face length less door gaps / exclusions';
      } else {
        const height = readNumber(options.height, 'la altura del acabado en metros', 0.001, 100);
        const gross = length * height;
        const deduct = readNumber(options.deduct, 'el área de vanos y superficies excluidas', 0, gross);
        detail.height_m = height;
        detail.excluded_area_m2 = deduct;
        net = gross - deduct;
        materialQuantity = net;
        basis = 'Wall-face length × finish height − confirmed opening/excluded area';
        if (kind === 'paint') {
          const coats = readNumber(options.coats, 'el número de manos de pintura (1 a 20)', 1, 20);
          if (!Number.isInteger(coats)) throw Error('Ingresa un número entero de manos de pintura.');
          const coverage = readNumber(options.coverage, 'el rendimiento de la pintura en m²/L por mano', 0.001, 1000);
          detail.coats = coats;
          detail.coverage_m2_per_l = coverage;
          materialQuantity = net * coats / coverage;
          unit = 'L';
          basis += '; coats ÷ product coverage';
        }
      }
    }
    if (net <= 0) throw Error('Las deducciones cubren todo el tramo o la superficie. Revisa sus medidas.');

    const required = materialQuantity * (1 + waste / 100);
    const pack = options.pack === '' || options.pack == null ? null :
      readNumber(options.pack, 'la cantidad por empaque', 0.0001, 1e6);
    const packages = pack === null ? null : Math.max(1, Math.ceil(required / pack - 1e-10));
    const purchase = packages === null ? required : packages * pack;
    const price = options.price === '' || options.price == null ? null :
      readNumber(options.price, 'el precio por ' + unit, 0, 1e8);

    return {
      kind, room_id: room.id, room_name: room.name, net, net_unit: kind === 'skirting' ? 'm' : 'm²',
      required, purchase, unit, waste, pack, packages, price, cost: price === null ? null : price * purchase,
      basis, detail, area_m2: area, perimeter_m: perimeter
    };
  }

  root.ObraQuantity = {measure, calculate};
  if (typeof module !== 'undefined') module.exports = root.ObraQuantity;
})(typeof window === 'undefined' ? globalThis : window);
