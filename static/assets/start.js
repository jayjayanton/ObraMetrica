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
renderBudget();

function setSummaryLayout() {
  $('metricsPanel').open = !compactStudio.matches;
}
setSummaryLayout();
compactStudio.addEventListener('change', setSummaryLayout);
