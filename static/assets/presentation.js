/* Independent floor estimate. The sample never reads or writes project data. */
(() => {
  'use strict';
  const samples = {
    sala: {area: 24, label: 'la sala'},
    habitacion: {area: 18, label: 'la habitación'},
    cocina: {area: 12, label: 'la cocina'}
  };
  const number = new Intl.NumberFormat('es-EC', {maximumFractionDigits: 2});
  const buttons = [...document.querySelectorAll('[data-demo-room]')];
  const zones = document.querySelectorAll('[data-plan-room]');
  const waste = document.getElementById('demo-waste');
  let selected = 'sala';

  function render() {
    const sample = samples[selected];
    const percent = Number(waste.value);
    buttons.forEach(item => item.setAttribute('aria-pressed', String(item.dataset.demoRoom === selected)));
    zones.forEach(zone => zone.classList.toggle('is-selected', zone.dataset.planRoom === selected));
    waste.setAttribute('aria-valuetext', percent + ' %');
    document.getElementById('waste-label').textContent = percent + ' %';
    document.getElementById('om-demo-room-label').textContent = sample.label;
    document.getElementById('om-demo-area').textContent = number.format(sample.area);
    document.getElementById('om-demo-required').textContent = number.format(sample.area * (100 + percent) / 100);
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    selected = button.dataset.demoRoom;
    render();
  }));
  zones.forEach(zone => zone.addEventListener('click', () => {
    selected = zone.dataset.planRoom;
    render();
  }));
  waste.addEventListener('input', render);
  render();
})();
