/* Repair main and step navigation: hidden sections are not valid anchor destinations.
   A project has a fixed CAD viewer + independently scrolling quantity/supplier sidebar.
   Handle both that layout and the no-project state in one place. */
(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const preview = byId('nav-preview');
  const upload = byId('json-entry');
  const sidebar = document.querySelector('#review-work .work-sidebar');
  const layout = document.querySelector('#review-work .layout');
  const header = document.querySelector('.mast');
  const navLinks = [...document.querySelectorAll(
    '.mast nav a[href^="#"], .local-nav a[href^="#"], .mast-actions a[href="#json-entry"]'
  )];
  const primaryLinks = [...document.querySelectorAll('.mast nav a[href^="#"]')];
  const sections = new Set(['#main', '#json-entry', '#viewer', '#side', '#work-type', '#qty-panel', '#supplier-panel']);

  const examples = Object.freeze({
    '#viewer': {
      kicker: 'PLANO · ASÍ FUNCIONA',
      title: 'Consulta y selecciona ambientes de tu plano',
      description: 'Aquí aparecerá el plano CAD que cargues. Podrás seleccionar cada habitación, revisar su contorno, comprobar la escala y confirmar las superficies para tu presupuesto.',
      details: ['Carga un DWG, un DXF o un proyecto JSON guardado.', 'Confirma las unidades del dibujo y las medidas.', 'Haz clic en un ambiente para usar sus cantidades.'],
      stat: '50 m²', unit: 'Área ilustrativa', note: 'Este valor es únicamente un ejemplo; las medidas se calcularán de tu archivo.'
    },
    '#side': {
      kicker: 'REVISIÓN DE AMBIENTES',
      title: 'Valida las habitaciones antes de calcular',
      description: 'Cada ambiente importado tendrá su área y perímetro, con opciones para revisar sus límites y aprobarlo.',
      details: ['Selecciona un ambiente del plano.', 'Comprueba su nombre y geometría.', 'Aprueba el ambiente después de verificar la escala.'],
      stat: '10 × 5 m', unit: 'Habitación ilustrativa', note: 'Las mediciones se basarán en geometría verificada del plano.'
    },
    '#work-type': {
      kicker: 'ELIGE EL TIPO DE OBRA',
      title: 'Decide qué vas a modificar',
      description: 'Puedes presupuestar pisos, revestimientos de paredes, pintura o zócalos. Cada partida conserva su unidad de medida.',
      details: ['Pisos por m² de superficie verificada.', 'Paredes: longitud × altura menos vanos.', 'Pintura en litros y zócalos por metro lineal.'],
      stat: '4', unit: 'Tipos de trabajo', note: 'Cada rubro se añade al presupuesto del ambiente seleccionado.'
    },
    '#qty-panel': {
      kicker: 'CANTIDADES · PRESUPUESTO',
      title: 'De las medidas a las cantidades de obra',
      description: 'ObraMétrica calcula superficies, desperdicio, cantidad de cajas y costo para el ambiente aprobado. También admite precios y datos del proveedor.',
      details: ['Área y perímetro derivados del plano.', 'Ajusta desperdicio, vanos y tamaños de empaque.', 'Agrega partidas al presupuesto y exporta el resultado.'],
      stat: '55 m²', unit: '50 m² + 10 % merma', note: 'Cálculo ficticio: no se han cargado medidas ni precios reales.'
    },
    '#supplier-panel': {
      kicker: 'MATERIALES · PROVEEDORES',
      title: 'Vincula productos al presupuesto de tu habitación',
      description: 'Accede desde aquí a las secciones pertinentes de Kywi, confirma la ficha y el precio de un producto, y asígnalo a un ambiente medido.',
      details: ['Selecciona una categoría, como madera o cerámica.', 'Abre la sección adecuada de Kywi y copia el enlace elegido.', 'Confirma precio, unidad de venta y cobertura antes de cotizar.'],
      stat: '$300', unit: '50 m² × $6/m²', note: 'Ejemplo ilustrativo de material sin merma, transporte ni instalación.'
    }
  });

  function hasProject() {
    return typeof P !== 'undefined' && !!P && !byId('review-work').hidden;
  }

  function pageTop(target) {
    const offset = (header?.getBoundingClientRect().height || 0) + 14;
    return Math.max(0, window.scrollY + target.getBoundingClientRect().top - offset);
  }

  function scrollPage(target, smooth = true) {
    window.scrollTo({top: pageTop(target), behavior: smooth ? 'smooth' : 'auto'});
  }

  function scrollSection(target, smooth = true) {
    if (!target) return;
    // On desktop the side panels are inside a scroll container. Native hash
    // scrolling only changes the URL or scrolls an unrelated ancestor.
    if (sidebar && sidebar.contains(target) &&
        sidebar.scrollHeight > sidebar.clientHeight + 4 &&
        ['auto', 'scroll'].includes(getComputedStyle(sidebar).overflowY)) {
      scrollPage(layout, smooth);
      const rect = target.getBoundingClientRect();
      const parent = sidebar.getBoundingClientRect();
      const destination = sidebar.scrollTop + rect.top - parent.top - 10;
      sidebar.scrollTo({top: Math.max(0, destination), behavior: smooth ? 'smooth' : 'auto'});
    } else {
      scrollPage(target, smooth);
    }
  }

  function highlight(hash) {
    const current = hash === '#supplier-panel' ? '#supplier-panel' :
      hash === '#qty-panel' || hash === '#work-type' ? '#qty-panel' :
      hash === '#viewer' || hash === '#side' ? '#viewer' : '#main';
    primaryLinks.forEach(link => {
      if (link.getAttribute('href') === current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    // The four explanatory guide buttons are intentionally independent from navigation.
  }

  function showPreview(hash, smooth) {
    const data = examples[hash];
    if (!data) return;
    byId('nav-preview-kicker').textContent = data.kicker;
    byId('nav-preview-title').textContent = data.title;
    byId('nav-preview-description').textContent = data.description;
    byId('nav-preview-stat').textContent = data.stat;
    byId('nav-preview-unit').textContent = data.unit;
    byId('nav-preview-example-note').textContent = data.note;
    const points = data.details.map((detail, index) => {
      const item = document.createElement('div');
      item.className = 'nav-preview-item';
      const marker = document.createElement('span');
      marker.textContent = String(index + 1).padStart(2, '0');
      const label = document.createElement('p');
      label.textContent = detail;
      item.append(marker, label);
      return item;
    });
    byId('nav-preview-details').replaceChildren(...points);
    preview.hidden = false;
    document.body.classList.add('section-preview');
    scrollPage(preview, smooth);
    preview.focus({preventScroll:true});
  }

  function navigate(hash, {history = true, smooth = true} = {}) {
    if (!sections.has(hash)) return;
    if (history && location.hash !== hash) window.history.pushState(null, '', hash);
    highlight(hash);
    if (hash === '#main') {
      document.body.dataset.workspaceView = 'project';
      document.body.classList.remove('section-preview');
      preview.hidden = true;
      window.scrollTo({top:0, behavior:smooth ? 'smooth' : 'auto'});
      return;
    }
    if (hash === '#json-entry') {
      document.body.dataset.workspaceView = 'project';
      document.body.classList.remove('section-preview');
      preview.hidden = true;
      scrollPage(upload, smooth);
      return;
    }
    if (!hasProject()) {
      // Don't let a navigation action look like it failed when CAD-dependent
      // panels cannot yet be shown. Show a useful feature preview instead.
      showPreview(hash, smooth);
      return;
    }
    document.body.classList.remove('section-preview');
    preview.hidden = true;
    document.body.dataset.workspaceView = hash === '#supplier-panel' ? 'materials' :
      hash === '#qty-panel' ? 'quantities' : 'plan';
    const target = document.querySelector(hash);
    if (target) {
      scrollSection(target, smooth);
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({preventScroll:true});
    }
  }

  navLinks.forEach(link => link.addEventListener('click', event => {
    const hash = link.getAttribute('href');
    if (!sections.has(hash)) return;
    event.preventDefault();
    navigate(hash);
  }));

  // Browser back/forward and direct links should behave identically to clicks.
  const fromUrl = () => navigate(sections.has(location.hash) ? location.hash : '#main',
    {history:false, smooth:false});
  window.addEventListener('popstate', fromUrl);
  window.addEventListener('hashchange', fromUrl);

  byId('nav-preview-upload').addEventListener('click', () => {
    navigate('#main', {history:true, smooth:false});
    scrollPage(upload);
    byId('upload-dxf').click();
  });
  byId('nav-preview-demo').addEventListener('click', () => {
    document.body.classList.remove('section-preview');
    window.ObraDemo?.load();
  });

  document.addEventListener('obra:project-opened', () => {
    document.body.classList.remove('section-preview');
    preview.hidden = true;
    if (!location.hash || location.hash === '#main' || location.hash === '#json-entry') {
      navigate('#viewer', {history:false, smooth:false});
    } else {
      navigate(location.hash, {history:false, smooth:false});
    }
  });

  // Top menu opens actual tools; four explanatory steps never change the URL.
  window.ObraNavigation = {navigate};
  // A bookmarked #supplier-panel opens a standalone tool preview before upload.
  fromUrl();
})();
