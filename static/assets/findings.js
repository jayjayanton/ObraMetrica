/* Print a snapshot of the open project. Imported names and observations are plain text. */
(() => {
  'use strict';
  const drafts = new WeakMap();

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function reportSection({heading, paragraphs = [], table}) {
    const section = element('section');
    section.append(element('h2', heading));
    for (const paragraph of paragraphs) section.append(element('p', paragraph));
    if (table && table.rows.length) {
      const scroll = element('div', null, 'obra-findings-table');
      const grid = element('table');
      const head = grid.createTHead().insertRow();
      for (const title of table.headers) {
        const th = element('th', title);
        th.scope = 'col';
        head.append(th);
      }
      const body = grid.createTBody();
      for (const values of table.rows) {
        const row = body.insertRow();
        for (const value of values) row.insertCell().textContent = value ?? '—';
      }
      scroll.append(grid);
      section.append(scroll);
    }
    return section;
  }

  function open({title, project, sections, context}) {
    if (document.getElementById('obra-findings')) return;
    const trigger = document.activeElement;
    const dialog = element('dialog');
    dialog.id = 'obra-findings';
    dialog.setAttribute('aria-label', title);
    const article = element('article', null, 'obra-findings-document');
    const heading = element('header');
    const date = new Intl.DateTimeFormat('es-EC', {dateStyle: 'long'}).format(new Date());
    heading.append(element('span', 'ObraMétrica', 'obra-findings-brand'), element('h1', title),
      element('p', project + ' · ' + date));
    article.append(heading);
    for (const section of sections) article.append(reportSection(section));

    // A normal-flow copy paginates across long tables even in browsers which clip modal dialogs.
    const printPage = article.cloneNode(true);
    printPage.id = 'obra-findings-page';
    const printedNotes = element('section');
    const printedText = element('p', '', 'obra-findings-note-text');
    printedNotes.append(element('h2', 'Observaciones'), printedText);
    printPage.append(printedNotes);
    const label = element('label', 'Observaciones (opcional)');
    const notes = element('textarea');
    notes.id = 'obra-findings-notes';
    notes.rows = 3;
    notes.placeholder = 'Añade hallazgos de la revisión o pendientes para la obra.';
    label.htmlFor = notes.id;
    const notesSection = element('section', null, 'obra-findings-notes');
    notesSection.append(label, notes);
    article.append(notesSection);
    const hasContext = context !== null && typeof context === 'object';
    if (hasContext) notes.value = drafts.get(context) || '';
    function syncNotes() {
      printedText.textContent = notes.value.trim();
      printedNotes.hidden = !printedText.textContent;
      if (hasContext) drafts.set(context, notes.value);
    }
    syncNotes();
    notes.addEventListener('input', syncNotes);

    const controls = element('div', null, 'obra-findings-actions');
    const close = element('button', 'Volver al proyecto');
    const print = element('button', 'Imprimir o guardar PDF', 'primary');
    close.type = print.type = 'button';
    print.id = 'obra-findings-print';
    close.addEventListener('click', () => dialog.close());
    print.addEventListener('click', () => { syncNotes(); window.print(); });
    controls.append(close, print);
    dialog.append(article, controls);
    document.body.append(printPage, dialog);
    document.body.classList.add('obra-report-open');
    dialog.addEventListener('close', () => {
      printPage.remove();
      dialog.remove();
      document.body.classList.remove('obra-report-open');
      if (trigger?.isConnected) trigger.focus();
    }, {once: true});
    dialog.showModal();
    article.tabIndex = -1;
    article.focus({preventScroll: true});
    dialog.scrollTop = 0;
  }

  window.ObraFindings = {open};
})();
