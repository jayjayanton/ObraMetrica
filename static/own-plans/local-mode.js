// The local workspace reviews a snapshot; geometry corrections belong in the CAD service.
const localReview = (() => {
  const epsilon = 1e-8;
  const cache = new WeakMap();
  const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const sign = value => value > epsilon ? 1 : value < -epsilon ? -1 : 0;
  const on = (a, b, p) => sign(cross(a, b, p)) === 0 &&
    p[0] >= Math.min(a[0], b[0]) - epsilon && p[0] <= Math.max(a[0], b[0]) + epsilon &&
    p[1] >= Math.min(a[1], b[1]) - epsilon && p[1] <= Math.max(a[1], b[1]) + epsilon;
  const crosses = (a, b, c, d) => sign(cross(a, b, c)) * sign(cross(a, b, d)) < 0 &&
    sign(cross(c, d, a)) * sign(cross(c, d, b)) < 0;
  const touches = (a, b, c, d) => crosses(a, b, c, d) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);

  function edges(ring) {
    return ring.slice(0, -1).map((point, i) => [point, ring[i + 1]]);
  }
  function ringLocation(point, ring) {
    let inside = false;
    for (const [a, b] of ring) {
      if (on(a, b, point)) return 0;
      if ((a[1] > point[1]) !== (b[1] > point[1]) &&
          point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside ? 1 : -1;
  }
  function location(point, rings) {
    const outside = ringLocation(point, rings[0]);
    if (outside !== 1) return outside;
    for (let i = 1; i < rings.length; i++) {
      const hole = ringLocation(point, rings[i]);
      if (hole >= 0) return -hole;
    }
    return 1;
  }
  function geometryInfo(geometry) {
    if (cache.has(geometry)) return cache.get(geometry);
    const bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of geometry.coordinates[0]) {
      bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y);
    }
    const info = {bounds, rings: geometry.coordinates.map(edges), validated: false};
    cache.set(geometry, info);
    return info;
  }
  function validate(geometry) {
    const info = geometryInfo(geometry);
    if (info.validated) return;
    const {rings} = info;
    if (geometry.coordinates.reduce((n, ring) => n + ring.length, 0) > 2500)
      throw Error('El polígono es demasiado complejo para esta vista. Revísalo en el analizador DXF.');
    for (const [i, ring] of rings.entries()) {
      for (const [j, [a, b]] of ring.entries()) {
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < epsilon)
          throw Error('Hay vértices duplicados. Corrige el contorno en el analizador DXF.');
        for (let k = j + 2; k < ring.length; k++) {
          if (j === 0 && k === ring.length - 1) continue;
          if (touches(a, b, ...ring[k])) throw Error('El contorno se cruza consigo mismo. Revísalo en el analizador DXF.');
        }
      }
      if (i === 0) continue;
      if (ringLocation(ring[0][0], rings[0]) !== 1) throw Error('Hay un hueco fuera del perímetro. Revisa el plano DXF.');
      for (let j = 0; j < i; j++) {
        for (const edge of ring) {
          if (rings[j].some(other => touches(...edge, ...other))) throw Error('Hay contornos que se tocan o cruzan. Revisa el plano DXF.');
        }
        if (j && (ringLocation(ring[0][0], rings[j]) === 1 || ringLocation(rings[j][0][0], ring) === 1))
          throw Error('Se detectaron huecos superpuestos. Revisa el plano DXF.');
      }
    }
    info.validated = true;
  }
  // Check vertices and points just inside parallel boundaries for coincident or contained polygons.
  function hasInteriorSample(source, target) {
    for (const ring of source) for (const [a, b] of ring) {
      if (location(a, target) === 1) return true;
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      if (length <= epsilon) continue;
      const offset = Math.min(.0001, length * .001) / length;
      for (const direction of [-1, 1]) {
        const p = [(a[0] + b[0]) / 2 - direction * dy * offset, (a[1] + b[1]) / 2 + direction * dx * offset];
        if (location(p, source) === 1 && location(p, target) === 1) return true;
      }
    }
    return false;
  }
  function overlap(left, right) {
    const a = geometryInfo(left), b = geometryInfo(right), x = a.bounds, y = b.bounds;
    if (x[2] <= y[0] + epsilon || y[2] <= x[0] + epsilon ||
        x[3] <= y[1] + epsilon || y[3] <= x[1] + epsilon) return false;
    for (const ring of a.rings) for (const other of b.rings)
      for (const edge of ring) if (other.some(segment => crosses(...edge, ...segment))) return true;
    return hasInteriorSample(a.rings, b.rings) || hasInteriorSample(b.rings, a.rings);
  }
  function prepare(project) {
    if (!project?.metadata || !project.drawing || !Array.isArray(project.rooms) ||
        project.rooms.length > 300 || !Array.isArray(project.labels))
      throw Error('Elige un proyecto JSON guardado desde el analizador DXF de ObraMétrica.');
    const ids = new Set();
    let vertices = 0;
    for (const r of project.rooms) {
      if (!r || typeof r.id !== 'string' || ids.has(r.id) || typeof r.name !== 'string' ||
          !Array.isArray(r.label_ids) || (r.flags != null && !Array.isArray(r.flags)) ||
          !Array.isArray(r.geometry?.coordinates))
        throw Error('El proyecto contiene un ambiente incompleto. Vuelve a exportarlo desde el analizador DXF.');
      ids.add(r.id);
      vertices += r.geometry.coordinates.reduce((sum, ring) => sum + ring.length, 0);
      if (vertices > 30000) throw Error('El proyecto supera el límite de vértices de la revisión local.');
      const measurement = ObraQuantity.measure(r.geometry);
      r.area_m2 = measurement.area;
      r.perimeter_m = measurement.perimeter;
      r.reviewed = false;
    }
    project.scale_confirmed = false;
    return project;
  }
  return {prepare, validate, overlap};
})();
