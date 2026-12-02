/* Material takeoff for the currently approved room. Estimates belong to the open project. */
const quantityPanel = (() => {
  'use strict';

  const fields = Object.fromEntries(
    [...document.querySelectorAll('[id^="qty-"]')].map(node => [node.id.slice(4), node])
  );
  const names = {floor: 'Piso', wall_tile: 'Revestimiento de pared', paint: 'Pintura', skirting: 'Zócalo'};
  const csvNames = {
    floor: 'Piso / Flooring', wall_tile: 'Revestimiento de muro / Wall tile',
    paint: 'Pintura / Paint', skirting: 'Zócalo / Skirting'
  };
  const number = new Intl.NumberFormat('es-EC', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const currency = new Intl.NumberFormat('es-EC', {style: 'currency', currency: 'USD'});
  const fieldNames = ['kind', 'waste', 'length', 'height', 'deduct', 'gaps', 'coats', 'coverage', 'pack', 'price'];
  let estimates = [];
  let lastSelection;
  let selectionWasReady;
  let current = null;
  let preferredKind = 'floor';
  let pendingSaved = []; // Saved estimates wait for a fresh scale and room review.

  const selectedRoom = () => selected.length === 1 ? room(selected[0]) : null;
  const signature = space => JSON.stringify([space.id, space.name, space.geometry, space.reviewed]);
  const packsText = count => count === 1 ? '1 empaque' : count + ' empaques';

  function preview() {
    const kind = fields.kind.value;
    const walls = kind === 'wall_tile' || kind === 'paint';
    const unit = kind === 'paint' ? 'L' : kind === 'skirting' ? 'm' : 'm²';
    fields['wall-length'].hidden = kind === 'floor';
    fields['use-perimeter'].hidden = kind === 'floor';
    fields['wall-height'].hidden = !walls;
    fields['area-deduction'].hidden = !walls;
    fields['linear-deduction'].hidden = kind !== 'skirting';
    fields['coats-wrap'].hidden = kind !== 'paint';
    fields['cover-wrap'].hidden = kind !== 'paint';
    fields['pack-label'].textContent = 'Cantidad por empaque (' + unit + ', opcional)';
    fields['price-label'].textContent = 'Precio por ' + unit + ' (USD, opcional)';
    fields.add.disabled = true;
    current = null;

    const space = selectedRoom();
    if (!space?.reviewed || !P?.scale_confirmed) {
      fields.result.textContent = 'Pendiente de aprobación';
      return;
    }
    try {
      const options = Object.fromEntries(fieldNames.map(key => [key, fields[key].value]));
      current = ObraQuantity.calculate(space, P.scale_confirmed, options);
      const parts = [number.format(current.required) + ' ' + current.unit + ' con desperdicio'];
      if (current.packages !== null) {
        parts.push(packsText(current.packages) + ' (' + number.format(current.purchase) + ' ' + current.unit + ')');
      }
      if (current.cost !== null) parts.push(currency.format(current.cost));
      fields.result.textContent = parts.join(' · ');
      fields.add.disabled = false;
    } catch (error) {
      fields.result.textContent = error.message;
    }
  }

  function renderTable() {
    const rows = document.createDocumentFragment();
    let totalCost = 0;
    let unpriced = 0;
    estimates.forEach((entry, index) => {
      const row = document.createElement('tr');
      const values = [
        entry.room_name, names[entry.kind], number.format(entry.net) + ' ' + entry.net_unit,
        number.format(entry.required) + ' ' + entry.unit,
        entry.packages === null ? '—' : packsText(entry.packages)
      ];
      values.forEach(value => { row.insertCell().textContent = value; });
      const sourceCell = row.insertCell();
      if (entry.source?.url) {
        const link = document.createElement('a');
        link.href = entry.source.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = entry.source.supplier || 'Ver producto';
        sourceCell.append(link);
        if (entry.source.product) {
          const detail = document.createElement('small');
          detail.textContent = entry.source.product;
          sourceCell.append(detail);
        }
      } else sourceCell.textContent = 'Sin fuente';
      row.insertCell().textContent = entry.cost === null ? '—' : currency.format(entry.cost);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'mini';
      remove.dataset.index = index;
      remove.textContent = 'Quitar';
      remove.setAttribute('aria-label', 'Quitar ' + names[entry.kind] + ' de ' + entry.room_name);
      row.insertCell().append(remove);
      rows.append(row);
      if (entry.cost === null) unpriced++;
      else totalCost += entry.cost;
    });
    fields.rows.replaceChildren(rows);
    fields.export.disabled = !estimates.length;

    if (!estimates.length) {
      fields.total.textContent = 'Aún no hay materiales en la lista.';
      return;
    }
    const lineCount = estimates.length === 1 ? '1 rubro' : estimates.length + ' rubros';
    const pending = unpriced ? ' · ' + unpriced + ' sin precio' : '';
    fields.total.textContent = lineCount + ' · Materiales con precio ' + currency.format(totalCost) + pending;
  }

  function sync() {
    const space = selectedRoom();
    const ready = !!(space?.reviewed && P?.scale_confirmed);
    const selectedSignature = space ? signature(space) : null;
    // A room may appear in multiple materials. Compare its geometry once per update.
    const signatures = new Map();
    if (space) signatures.set(space.id, selectedSignature);
    const valid = estimates.filter(entry => {
      if (!P?.scale_confirmed) return false;
      if (!signatures.has(entry.room_id)) {
        const source = room(entry.room_id);
        signatures.set(entry.room_id, source?.reviewed ? signature(source) : null);
      }
      return entry.signature === signatures.get(entry.room_id);
    });
    const removed = valid.length !== estimates.length;
    if (removed) {
      estimates = valid;
      renderTable();
    }

    const changed = lastSelection !== selectedSignature || selectionWasReady !== ready;
    if (changed) {
      lastSelection = selectedSignature;
      selectionWasReady = ready;
      for (const key of ['length', 'height', 'coverage', 'pack', 'price',
        'source-supplier', 'source-product', 'source-url', 'source-date']) fields[key].value = '';
      fields.deduct.value = '0';
      fields.gaps.value = '0';
      fields.coats.value = '2';
      fields.waste.value = '10';
      fields.kind.value = preferredKind;
      fields.room.textContent = space?.name || 'Sin ambiente seleccionado';
      fields.controls.disabled = !ready;
      fields.length.placeholder = space ? 'Hasta ' + number.format(ObraQuantity.measure(space.geometry).perimeter) + ' m' : 'Longitud medida';
      if (ready) fields.note.textContent = 'Elige el material e ingresa las medidas y el precio que correspondan.';
      else if (!P) fields.note.textContent = 'Abre un proyecto revisado para calcular sus materiales.';
      else if (!space) fields.note.textContent = 'Selecciona un ambiente en el plano o en la lista.';
      else if (!P.scale_confirmed) fields.note.textContent = 'Confirma la escala del plano para aprobar este ambiente.';
      else fields.note.textContent = 'Aprueba el contorno del ambiente para calcular los materiales.';
      preview();
    }
    if (removed) fields.note.textContent = 'Se retiraron los materiales de ambientes modificados. Revisa sus medidas antes de agregarlos nuevamente.';
    recoverSaved();
  }

  fields.controls.addEventListener('input', preview);
  fields['use-perimeter'].addEventListener('click', () => {
    const space = selectedRoom();
    if (!space?.reviewed || !P?.scale_confirmed) return;
    fields.length.value = ObraQuantity.measure(space.geometry).perimeter.toFixed(4);
    fields.note.textContent = 'Se usó el perímetro del ambiente como referencia. Verifica qué caras de paredes se cubrirán y descuenta tramos compartidos o excluidos.';
    preview();
  });
  fields.kind.addEventListener('change', () => setKind(fields.kind.value));
  fields.add.addEventListener('click', () => {
    preview();
    if (!current) return;
    let source = null;
    const urlText = fields['source-url'].value.trim();
    if (urlText) {
      let url;
      try { url = new URL(urlText); } catch { fields.note.textContent = 'El enlace del proveedor no es válido.'; return; }
      if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) {
        fields.note.textContent = 'El enlace del proveedor debe ser HTTPS y sin credenciales.';
        return;
      }
      source = {
        supplier: fields['source-supplier'].value.trim().slice(0, 100),
        product: fields['source-product'].value.trim().slice(0, 180),
        url: url.href,
        observed_at: fields['source-date'].value || null
      };
    }
    const entry = {...current, signature: signature(selectedRoom()), source};
    const index = estimates.findIndex(item => item.room_id === entry.room_id && item.kind === entry.kind);
    if (index < 0) estimates.push(entry);
    else estimates[index] = entry;
    renderTable();
    document.dispatchEvent(new Event('obra:budget-updated'));
    fields.note.textContent = names[entry.kind] + ' de ' + entry.room_name + (index < 0 ? ' se agregó' : ' se actualizó') + ' en la lista.';
  });

  fields.rows.addEventListener('click', event => {
    const button = event.target.closest('button[data-index]');
    if (!button) return;
    estimates.splice(Number(button.dataset.index), 1);
    renderTable();
    document.dispatchEvent(new Event('obra:budget-updated'));
    const remaining = fields.rows.querySelectorAll('button');
    (remaining[Math.min(Number(button.dataset.index), remaining.length - 1)] || fields.add).focus();
  });

  fields.export.addEventListener('click', () => {
    sync();
    if (!estimates.length) return;
    const rows = [[
      'room', 'material', 'net_surface', 'net_unit', 'quantity_including_waste', 'purchase_quantity',
      'unit', 'waste_pct', 'pack_size', 'packs', 'price_usd_per_unit', 'material_cost_usd',
      'wall_length_m', 'height_m', 'excluded_area_m2', 'excluded_length_m', 'coats', 'coverage_m2_per_l', 'basis',
      'supplier', 'product', 'product_url', 'price_observed_at', 'price_source', 'previous_list_price_usd'
    ]];
    for (const item of estimates) {
      rows.push([
        item.room_name, csvNames[item.kind], item.net, item.net_unit, item.required, item.purchase, item.unit,
        item.waste, item.pack, item.packages, item.price, item.cost, item.detail.wall_length_m,
        item.detail.height_m, item.detail.excluded_area_m2, item.detail.excluded_length_m,
        item.detail.coats, item.detail.coverage_m2_per_l, item.basis,
        item.source?.supplier || '', item.source?.product || '', item.source?.url || '', item.source?.observed_at || '',
        item.source?.price_source || '', item.source?.list_price ?? ''
      ]);
    }
    const csvCell = value => {
      let text = String(value ?? '');
      if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    save('obrametrica_material_quantities.csv', rows.map(row => row.map(csvCell).join(',')).join('\n'), 'text/csv');
  });

  document.addEventListener('obra:project-opened', () => {
    estimates = [];
    pendingSaved = [];
    lastSelection = undefined;
    renderTable();
  });
  document.addEventListener('obra:view-updated', sync);
  renderTable();
  sync();
  function setKind(kind) {
    if (!Object.hasOwn(names, kind)) return;
    const changed = preferredKind !== kind;
    preferredKind = kind;
    fields.kind.value = kind;
    if (changed) {
      // Never reuse a product/price from wood flooring as a paint or skirting price.
      for (const field of ['pack','price','source-supplier','source-product','source-url','source-date']) fields[field].value = '';
      fields.length.value = '';
      fields.height.value = '';
      fields.coverage.value = '';
      fields.deduct.value = '0';
      fields.gaps.value = '0';
    }
    preview();
  }

  function addSupplierOffer(offer, quote, targetRoom = selectedRoom()) {
    const space = targetRoom;
    if (!P?.scale_confirmed || !space?.reviewed || !offer || !quote ||
        !['floor', 'wall_tile'].includes(quote.kind) || quote.room_id !== space.id) {
      throw Error('Aprueba el ambiente y revisa la cotización antes de agregar el producto.');
    }
    const kind = quote.kind;
    const options = {
      kind, waste: quote.waste, pack: offer.coverage_m2 ?? '', price: offer.price_m2,
      length: quote.detail.wall_length_m,
      height: quote.detail.height_m,
      deduct: quote.detail.excluded_area_m2
    };
    const recalculated = ObraQuantity.calculate(space, true, options);
    if (Math.abs(recalculated.net - quote.net) > 0.00001 ||
        !Number.isFinite(quote.cost) || quote.cost < 0) throw Error('Los datos del producto o de la medición cambiaron. Vuelve a cotizar.');

    // Apply to any approved room without changing the active room's editor.
    if (selectedRoom()?.id === space.id) {
      setKind(kind);
      fields.waste.value = quote.waste;
      fields.pack.value = offer.coverage_m2 ?? '';
      fields.price.value = offer.price_m2;
      if (kind === 'wall_tile') {
        fields.length.value = quote.detail.wall_length_m;
        fields.height.value = quote.detail.height_m;
        fields.deduct.value = quote.detail.excluded_area_m2;
      }
      attachOffer(offer);
      preview();
    }
    const source = {
      supplier: offer.supplier, product: offer.name, url: offer.url,
      observed_at: offer.observed_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      sku: offer.sku || '', listed_price: offer.price, selling_unit: offer.price_unit,
      coverage_m2: offer.coverage_m2,
      dimensions:offer.dimensions||null, thickness:offer.thickness||null,
      price_source:offer.price_source || 'user_verified',
      list_price:offer.list_price ?? null,
      note: offer.price_source==='dated_reference' ?
        'Precio de referencia fechado; verifica el importe actual en Kywi antes de comprar.' :
        'Precio y unidad visibles en el proveedor o confirmados por el usuario. No garantiza disponibilidad.'
    };
    const entry = {...recalculated, cost: quote.cost, signature: signature(space), source};
    const index = estimates.findIndex(x => x.room_id === entry.room_id && x.kind === entry.kind);
    if (index < 0) estimates.push(entry); else estimates[index] = entry;
    renderTable();
    fields.note.textContent = (index < 0 ? 'Producto agregado' : 'Producto actualizado') +
      ' para ' + space.name + ': ' + offer.name + ', ' + currency.format(quote.cost) +
      '. Confirma vigencia, envío e instalación con el proveedor.';
    document.dispatchEvent(new Event('obra:budget-updated'));
    return entry;
  }

  function attachOffer(offer) {
    if (!offer || !selectedRoom()?.reviewed) return;
    fields['source-supplier'].value = offer.supplier || '';
    fields['source-product'].value = offer.name || '';
    fields['source-url'].value = offer.url || '';
    fields['source-date'].value = offer.observed_at?.slice(0, 10) || '';
    document.getElementById('linked-source').open = true;
  }

  function restoreSaved(items) {
    if (!Array.isArray(items) || items.length > 500) throw Error('El presupuesto guardado no es válido.');
    pendingSaved = items.slice();
    recoverSaved();
    if (pendingSaved.length) fields.note.textContent =
      'Proyecto recuperado. Confirma la escala y aprueba cada ambiente para recalcular las partidas guardadas.';
  }

  function recoverSaved() {
    if (!P?.scale_confirmed || !pendingSaved.length) return;
    const remaining = [];
    let recovered = 0;
    for (const saved of pendingSaved) {
      try {
        if (!saved || !Object.hasOwn(names, saved.kind)) continue;
        const space = room(saved.room_id);
        if (!space) continue;
        if (!space.reviewed) { remaining.push(saved); continue; }
        const detail = saved.detail || {};
        const recalc = ObraQuantity.calculate(space, true, {
          kind: saved.kind, waste: saved.waste, pack: saved.pack ?? '', price: saved.price ?? '',
          length: detail.wall_length_m, height: detail.height_m,
          deduct: detail.excluded_area_m2, gaps: detail.excluded_length_m,
          coats: detail.coats, coverage: detail.coverage_m2_per_l
        });
        let source = null;
        if (saved.source?.url) {
          const u = new URL(saved.source.url);
          if (u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.')) {
            source = {
              supplier: String(saved.source.supplier || '').slice(0, 100),
              product: String(saved.source.product || '').slice(0, 180),
              url: u.href,
              observed_at: String(saved.source.observed_at || '').slice(0, 10),
              sku:String(saved.source.sku||'').slice(0,100),
              listed_price:saved.source.listed_price??null,
              selling_unit:saved.source.selling_unit||null,
              coverage_m2:saved.source.coverage_m2??null,
              dimensions:String(saved.source.dimensions||'').slice(0,180),
              thickness:String(saved.source.thickness||'').slice(0,80),
              price_source:String(saved.source.price_source||'').slice(0,80),
              list_price:saved.source.list_price??null
            };
          }
        }
        if (!estimates.some(x => x.room_id === saved.room_id && x.kind === saved.kind)) {
          estimates.push({...recalc, signature: signature(space), source});
          recovered++;
        }
      } catch { /* Recalculate rather than trusting saved totals; discard invalid entries. */ }
    }
    pendingSaved = remaining;
    if (recovered) {
      renderTable();
      fields.note.textContent = recovered + ' partidas guardadas recalculadas. Confirma que los precios sigan vigentes.';
      document.dispatchEvent(new Event('obra:budget-updated'));
    }
  }
  function removeEntry(roomId,kind) {
    const index=estimates.findIndex(x=>x.room_id===roomId&&x.kind===kind);
    if(index<0)return false;
    estimates.splice(index,1);
    renderTable();
    document.dispatchEvent(new Event('obra:budget-updated'));
    return true;
  }
  return {
    entriesForReport() { sync(); return estimates; },
    entriesForSave() { sync(); return [...estimates, ...pendingSaved]; },
    setKind, attachOffer, addSupplierOffer, restoreSaved, removeEntry
  };
})();
