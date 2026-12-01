'use strict';

function studioFindingsReport() {
  const demo = project.source === 'demo';
  const scaledViews = project.sheets.filter(view => unit(view) > 0).length;
  const viewRows = [];
  const roomRows = [];
  let pendingRooms = 0;

  for (const view of project.sheets) {
    const scale = unit(view);
    const scaleLabel = scale ? `${scaleNumber.format(scale)} m por unidad`
      : view.kind === 'thumbnail' ? 'Miniatura sin escala medible' : 'Escala pendiente';
    viewRows.push([view.name, scaleLabel, (view.warnings || []).join(' ') || '—']);

    for (const room of view.rooms) {
      if (!room.reviewed) pendingRooms++;
      const state = room.reviewed ? 'Marcado como revisado' : 'Candidato pendiente de revisión';
      const source = typeof room.source === 'string' ? room.source : '';
      const area = scale ? `${fmt(roomArea(room) * scale ** 2)} m²` : 'Sin escala';
      const perimeter = scale ? `${fmt(pathLen(room.points, true) * scale)} m` : 'Sin escala';
      roomRows.push([view.name, room.name, area, perimeter, [state, source].filter(Boolean).join(' · ')]);
    }
  }

  const summary = [
    demo ? `Proyecto ficticio de demostración · ${project.city}.` : `${project.city} · Origen: ${project.source}.`,
    `Vistas con escala definida: ${scaledViews} de ${project.sheets.length}. Contornos registrados: ${roomRows.length}. Pendientes de revisión: ${pendingRooms}.`
  ];
  if (!demo && project.note) summary.push(project.note);
  const budget = budgetTotals();
  if (items.length) {
    const largest = items.reduce((highest, item) => highest.total >= item.total ? highest : item);
    const lineCount = items.length === 1 ? 'un rubro' : `${items.length} rubros`;
    summary.push(`El presupuesto incluye ${lineCount} por ${money(budget.total)} USD con el recargo. El mayor subtotal corresponde a «${largest.name}» (${money(largest.total)}).`);
  } else {
    summary.push('Aún no se han agregado rubros al presupuesto.');
  }

  const sections = [
    {heading: 'Hallazgos del estudio', paragraphs: summary},
    {heading: 'Escala y alcance por vista', table: {headers: ['Vista', 'Escala', 'Advertencias del plano'], rows: viewRows}}
  ];
  if (roomRows.length) {
    sections.push({heading: 'Mediciones por ambiente',
      paragraphs: ['Áreas y perímetros de los contornos en todas las vistas. Revisa posibles repeticiones entre una planta y sus zonas derivadas.'],
      table: {headers: ['Vista', 'Ambiente', 'Área en planta', 'Perímetro', 'Revisión y origen'], rows: roomRows}});
  }

  // Present a completed trace even if the estimator has not converted it into a budget item.
  if (currentRoute === 'estudio' && manual && sheet().kind !== 'thumbnail') {
    if (manual.type === 'count') {
      sections.push({heading: 'Conteo activo', paragraphs: [`${sheet().name} · Elementos marcados: ${manual.points.length}.`]});
    } else if (manual.type === 'length') {
      const length = unit() ? `${fmt(pathLen(manual.points) * unit())} m` : 'Escala pendiente';
      sections.push({heading: 'Longitud activa', paragraphs: [`${sheet().name} · ${length}.`]});
    }
  }

  if (items.length) {
    const rows = items.map(item => {
      const unitCost = `Material ${money(item.mat)}, mano de obra ${money(item.labor)}, equipo ${money(item.equip)} por ${item.unit}. Desperdicio ${fmt(item.waste)} %.`;
      const vertical = ['walls', 'paint', 'walltile'].includes(item.taskId) &&
        item.source !== 'Cantidad ingresada manualmente' && nonnegative(item.height) && nonnegative(item.deduct);
      const quantityBasis = vertical ? `${item.source}. Altura ${fmt(item.height)} m, vanos ${fmt(item.deduct)} m².` : item.source;
      return [`${item.name} · ${item.sheet} · ${item.location}`, `${fmt(item.qty)} ${item.unit}`, quantityBasis, unitCost, money(item.total)];
    });
    sections.push({heading: 'Rubros y precios unitarios',
      paragraphs: ['Cada rubro conserva la cantidad y el precio registrados al agregarlo. Si cambia un contorno, la escala o un precio, revisa el rubro antes de cotizar. Los precios iniciales son ilustrativos. El desperdicio se aplica al material.'],
      table: {headers: ['Rubro y ubicación', 'Cantidad', 'Origen de la cantidad', 'Precios y supuestos (USD)', 'Subtotal (USD)'], rows}});
    sections.push({heading: 'Total presupuestado', table: {
      headers: ['Concepto', 'Importe (USD)'],
      rows: [['Costo directo', money(budget.direct)], [`Recargo global (${fmt(budget.markup)} %)`, money(budget.surcharge)], ['Total estimado sin IVA', money(budget.total)]]
    }});
  }

  return {title: 'Informe de mediciones y presupuesto', project: project.name, context: project, sections};
}

$('findingsBtn').addEventListener('click', () => window.ObraFindings.open(studioFindingsReport()));
