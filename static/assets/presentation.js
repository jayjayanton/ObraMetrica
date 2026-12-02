/* Isolated, illustrative landing-page interaction. It never changes a project. */
(() => {
  'use strict';
  const samples = {
    sala: {area: 24, label: 'la sala'},
    habitacion: {area: 18, label: 'la habitación'},
    cocina: {area: 12, label: 'la cocina'}
  };
  const number = new Intl.NumberFormat('es-EC', {maximumFractionDigits: 1});
  const buttons = document.querySelectorAll('[data-demo-room]');
  buttons.forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.demoRoom;
    const sample = samples[key];
    if (!sample) return;
    buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    document.querySelectorAll('[data-plan-room]').forEach(room => room.classList.toggle('is-selected', room.dataset.planRoom === key));
    document.getElementById('om-demo-room-label').textContent = sample.label;
    document.getElementById('om-demo-area').textContent = number.format(sample.area);
    document.getElementById('om-demo-required').textContent = number.format(sample.area * 1.1);
  }));
})();
