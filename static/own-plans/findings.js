/* Build the local CAD report from the same approved rooms, list and current quote used by the workspace. */
(() => {
  'use strict';
  const decimal = new Intl.NumberFormat('es-EC', {maximumFractionDigits: 3}).format;
  const scaleNumber = new Intl.NumberFormat('es-EC', {maximumSignificantDigits: 8}).format;
  const money = new Intl.NumberFormat('es-EC', {style: 'currency', currency: 'USD'}).format;
  const kinds = {floor: 'Piso', wall_tile: 'Revestimiento de pared', paint: 'Pintura', skirting: 'Zócalo'};

  function roomSections(project) {
    const approved = project.rooms.filter(item => project.scale_confirmed && item.reviewed);
    const pending = project.rooms.length - approved.length;
    const totals = approved.reduce((sum, item) => sum + item.area_m2, 0);
    const paragraphs = [
      project.scale_confirmed ? 'Escala confirmada por el usuario para este plano.' : 'Escala pendiente de confirmación. Las superficies quedan pendientes.',
      approved.length + (approved.length === 1 ? ' ambiente aprobado · ' : ' ambientes aprobados · ') +
        pending + (pending === 1 ? ' pendiente de aprobación.' : ' pendientes de aprobación.')
    ];
    if (approved.length) {
      const largest = approved.reduce((largest, item) => item.area_m2 > largest.area_m2 ? item : largest);
      paragraphs.push('La suma de los contornos aprobados es ' + decimal(totals) + ' m². La mayor superficie aprobada corresponde a «' +
        largest.name + '» (' + decimal(largest.area_m2) + ' m²).');
    }
    if (Number.isFinite(project.metadata.metres_per_unit)) {
      paragraphs.push('Escala declarada por el archivo: ' + scaleNumber(project.metadata.metres_per_unit) + ' m por unidad de dibujo.');
    }
    const rooms = {
      heading: 'Revisión de ambientes',
      table: {headers: ['Ambiente', 'Revisión', 'Área', 'Perímetro', 'Observaciones del plano'], rows: project.rooms.map(item => {
        const reviewed = project.scale_confirmed && item.reviewed;
        const flags = (item.flags || []).map(flag => Object.hasOwn(flagLabels, flag) ? flagLabels[flag] : String(flag));
        return [item.name, reviewed ? 'Aprobado por el usuario' : 'Pendiente', reviewed ? decimal(item.area_m2) + ' m²' : '—',
          reviewed ? decimal(item.perimeter_m) + ' m' : '—', flags.join(' ') || '—'];
      })}
    };
    return [{heading: 'Hallazgos de la revisión', paragraphs}, ...(project.rooms.length ? [rooms] : [])];
  }

  function quantitySection(items) {
    const section = {heading: 'Cantidades de materiales', paragraphs: []};
    if (!items.length) {
      section.paragraphs.push('Aún no se han agregado materiales de ambientes aprobados.');
      return section;
    }
    const priced = items.filter(item => item.cost !== null);
    const pending = items.length - priced.length;
    if (priced.length) section.paragraphs.push('Subtotal de materiales con precio ingresado: ' + money(priced.reduce((sum, item) => sum + item.cost, 0)) + ' USD.');
    if (pending) section.paragraphs.push('Rubros con precio pendiente: ' + pending + '.');
    section.paragraphs.push('El costo se calcula sobre la cantidad a comprar, incluido el desperdicio y, si corresponde, el redondeo a empaques completos.');
    const rows = items.map(item => {
      const detail = item.detail;
      const assumptions = [];
      if (detail.wall_length_m != null) assumptions.push('Longitud de pared ' + decimal(detail.wall_length_m) + ' m');
      if (detail.height_m != null) assumptions.push('Altura ' + decimal(detail.height_m) + ' m');
      if (detail.excluded_area_m2 != null) assumptions.push('Vanos ' + decimal(detail.excluded_area_m2) + ' m²');
      if (detail.excluded_length_m != null) assumptions.push('Tramos excluidos ' + decimal(detail.excluded_length_m) + ' m');
      if (detail.coats != null) assumptions.push(detail.coats + ' manos a ' + decimal(detail.coverage_m2_per_l) + ' m²/L');
      if (item.packages !== null) assumptions.push(item.packages + (item.packages === 1 ? ' empaque de ' : ' empaques de ') + decimal(item.pack) + ' ' + item.unit);
      if (item.source?.url) assumptions.push('Producto: ' + (item.source.product || 'sin nombre') +
        ' · Proveedor: ' + (item.source.supplier || 'sin nombre') +
        ' · Ficha: ' + item.source.url + (item.source.observed_at ? ' · Precio observado: ' + item.source.observed_at : ''));
      return [item.room_name + ' · ' + kinds[item.kind], decimal(item.net) + ' ' + item.net_unit,
        decimal(item.waste) + ' %', decimal(item.required) + ' ' + item.unit, decimal(item.purchase) + ' ' + item.unit,
        item.price == null ? 'Pendiente' : money(item.price) + '/' + item.unit,
        item.cost == null ? 'Pendiente' : money(item.cost), assumptions.join(' · ') || '—'];
    });
    section.table = {headers: ['Ambiente y acabado', 'Neto', 'Desperdicio', 'Requerido', 'Compra', 'Precio unitario (USD)', 'Costo (USD)', 'Datos de cálculo'], rows};
    return section;
  }

  function quoteSection(chosen) {
    if (!chosen) return {heading: 'Cotización de proveedor', paragraphs: ['No hay una cotización seleccionada para el ambiente activo.']};
    const {offer, quote} = chosen;
    const purchase = decimal(quote.purchase) + ' m²' + (quote.packages == null ? '' : ' (' + quote.packages +
      (quote.packages === 1 ? ' caja de ' : ' cajas de ') + decimal(offer.coverage_m2) + ' m²)');
    const paragraphs = [
      'Oferta seleccionada para «' + quote.room_name + '»: ' + offer.name + ' · ' + offer.supplier + '.',
      'Precio de la ficha: ' + money(offer.price) + (offer.price_unit === 'box' ? ' por caja.' : ' por m².') +
        ' Área neta ' + decimal(quote.net) + ' m². Desperdicio ' + decimal(quote.waste) + ' %. Compra ' + purchase + '.',
      'Total estimado de esta oferta: ' + money(quote.cost) + ' USD. ' +
        (quantityPanel.entriesForReport().some(item => item.room_id === quote.room_id &&
          item.source?.url === offer.url) ?
          'Ya forma parte del presupuesto de materiales; no se suma una segunda vez.' :
          'Todavía no se incluyó en el presupuesto de materiales.'),
      (offer.source === 'manual' ? 'Precio confirmado por el usuario.' : 'Precio de catálogo.') +
        (offer.observed_at ? ' Fecha registrada: ' + offer.observed_at.slice(0,10) + '.' : '') + ' Ficha: ' + offer.url
    ];
    return {heading: 'Cotización de proveedor', paragraphs};
  }

  byId('room-findings').addEventListener('click', () => {
    if (!P) return;
    ObraFindings.open({
      title: 'Informe de hallazgos del plano',
      project: String(P.metadata.source || 'Proyecto CAD importado'),
      context: P.drawing,
      sections: [...roomSections(P), quantitySection(quantityPanel.entriesForReport()), quoteSection(supplierPanel?.quoteForReport())]
    });
  });
})();
