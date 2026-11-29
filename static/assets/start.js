if (PRIVATE_REFERENCE) {
  $('exampleFile').classList.remove('hidden');
  $('exampleFile').onclick = () => {
    openProject(thumbProject('Planos(1).dwg', 'Ecuador', PRIVATE_REFERENCE, 180, 90, 'AC1021'));
    modal(false);
    showWork();
  };
}

resetView();
render();


const phoneLayout = window.matchMedia('(max-width: 680px)');
function setSummaryLayout() {
  $('metricsPanel').open = !phoneLayout.matches;
}
setSummaryLayout();
phoneLayout.addEventListener('change', setSummaryLayout);
