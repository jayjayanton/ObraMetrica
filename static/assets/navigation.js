'use strict';

const routeTargets = {
  inicio: ['navHome', 'home'],
  estudio: ['navWorkspace', 'work'],
  presupuesto: ['navBudget', 'budget'],
  guia: ['navAbout', 'about']
};
const element = id => document.getElementById(id);
const compactStudio = window.matchMedia('(max-width: 680px)');
let currentRoute = 'inicio';
let workspaceLoad;
let workspaceReady = false;

// Classic scripts keep local-file use working. They download together and execute in order.
function loadWorkspace() {
  if (!workspaceLoad) {
    const files = ['demo', 'model', 'drawing', 'render', 'findings', 'studio-findings', 'controls', 'import', 'start'];
    workspaceLoad = Promise.all(files.map(name => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'assets/' + name + '.js';
      script.async = false;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    }))).then(() => {
      workspaceReady = true;
      element('work').inert = false;
      element('workspaceStatus').hidden = true;
    });
  }
  return workspaceLoad;
}

function loadError() {
  element('toast').textContent = 'No se pudo cargar el estudio. Revisa tu conexión y recarga la página.';
  element('toast').classList.remove('hidden');
}

function routeFromLocation() {
  const name = location.hash.slice(1);
  return Object.hasOwn(routeTargets, name) ? name : 'inicio';
}

function navigate(route) {
  if (location.hash !== '#' + route) location.hash = route;
  else applyRoute(true);
}

function showWork() {
  navigate('estudio');
}

function setPanel(id, focus = false) {
  element('studio').dataset.panel = id;
  for (const button of document.querySelectorAll('[data-jump]')) {
    button.setAttribute('aria-pressed', String(button.dataset.jump === id));
  }
  if (focus) {
    element(id).focus({ preventScroll: true });
    element(id).scrollIntoView({ block: 'start' });
  }
}

async function applyRoute(focusContent = false) {
  const route = routeFromLocation();
  if (workspaceReady && currentRoute === 'estudio' && route !== 'estudio') {
    if (viewerPanel.classList.contains('viewer-expanded')) expandViewer(false);
    if (document.fullscreenElement === viewerPanel) document.exitFullscreen().catch(() => {});
  }
  currentRoute = route;
  const isWork = route === 'estudio' || route === 'presupuesto';
  document.body.dataset.route = route;
  element('workspaceStatus').hidden = !isWork || workspaceReady;
  element('home').classList.toggle('hidden', route !== 'inicio');
  element('work').classList.toggle('hidden', !isWork);
  element('studio').classList.toggle('hidden', route !== 'estudio');
  element('budget').classList.toggle('hidden', route !== 'presupuesto');
  element('about').classList.toggle('hidden', route !== 'guia');
  element('uploadTop').hidden = route === 'inicio';
  element('workspaceContext').textContent = route === 'presupuesto' ? 'Presupuesto del proyecto' : 'Estudio de cantidades';
  element('homeStudio').textContent = workspaceReady ? 'Volver al estudio' : 'Explorar el ejemplo';
  for (const [name, [id]] of Object.entries(routeTargets)) {
    const link = element(id);
    if (name === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  const target = element(routeTargets[route][1]);
  document.querySelector('.skip').href = '#' + target.id;
  if (focusContent) {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  if (isWork && !workspaceReady) {
    target.setAttribute('aria-busy', 'true');
    try { await loadWorkspace(); }
    catch {
      element('workspaceStatus').textContent = 'No se pudo cargar el estudio. Revisa tu conexión y recarga la página.';
    } finally {
      target.removeAttribute('aria-busy');
      if (focusContent && route === currentRoute && document.activeElement === document.body) {
        target.focus({ preventScroll: true });
      }
    }
  }
}

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  const target = element(routeTargets[currentRoute][1]);
  target.tabIndex = -1;
  target.focus();
});
document.querySelectorAll('[data-open-plan]').forEach(button => {
  button.addEventListener('click', async () => {
    const route = currentRoute;
    try {
      await loadWorkspace();
      if (currentRoute === route) modal(true);
    } catch { loadError(); }
  });
});
document.querySelectorAll('[data-jump]').forEach(button => {
  button.addEventListener('click', () => setPanel(button.dataset.jump, true));
});
for (const id of ['calBtn', 'regionBtn']) {
  element(id).addEventListener('click', () => {
    if (compactStudio.matches) setPanel('viewerPanel', true);
  });
}
element('measureSelection').addEventListener('click', () => setPanel('viewerPanel', true));
element('calculateSelection').addEventListener('click', () => setPanel('takeoffPanel', true));
element('reviewBudget').addEventListener('click', () => navigate('presupuesto'));
for (const id of ['aboutDemo', 'emptyStudio']) element(id).addEventListener('click', showWork);
element('demoBtn').addEventListener('click', async () => {
  try {
    await loadWorkspace();
    if (currentRoute === 'guia') loadDemo();
  } catch { loadError(); }
});
window.addEventListener('hashchange', () => applyRoute(true));
applyRoute();
