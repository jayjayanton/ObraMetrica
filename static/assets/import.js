const importDialog = $('importModal');
const webDemo = location.protocol === 'file:' || /(^|\.)github\.io$/i.test(location.hostname);
const supportedFiles = new Set(['png', 'jpg', 'jpeg', 'json', 'pdf', 'dxf', 'dwg']);
const serverFormats = new Set(['pdf', 'dxf']);
const maxFileBytes = 35 * 1024 * 1024;
let importRequest = null;
let dialogOpener = null;

function fileExtension(file) {
  return file.name.split('.').pop().toLowerCase();
}

function importStatus(message = '', state = 'info') {
  const status = $('importStatus');
  status.textContent = message;
  status.dataset.state = state;
  status.classList.toggle('hidden', !message);
}

function setImportControls() {
  const busy = Boolean(importRequest);
  $('importBtn').disabled = busy || !selectedFile;
  $('file').disabled = busy;
  const savedProject = selectedFile && fileExtension(selectedFile) === 'json';
  $('city').disabled = busy || savedProject;
  $('newName').disabled = busy || savedProject;
  $('importBtn').setAttribute('aria-busy', String(busy));
}

function localImportHelp(ext) {
  if (ext === 'dxf') return 'Para reconocer los ambientes del DXF, abre la revisión CAD en línea desde el enlace de abajo. También puedes medir el DXF en el estudio con el servidor local.';
  return 'Para abrir un ' + ext.toUpperCase() +
    ', inicia el servidor local de ObraMétrica y abre el archivo desde esa versión. ' +
    'También puedes exportar el plano como PNG o JPG para medirlo aquí.';
}

function chooseFile(file) {
  if (importRequest) return;
  selectedFile = null;
  $('newName').value = '';
  if (!file) {
    importStatus();
  } else {
    const ext = fileExtension(file);
    if (!supportedFiles.has(ext)) {
      importStatus('Elige un plano PNG, JPG, DXF, DWG o PDF, o un proyecto JSON de ObraMétrica.', 'error');
    } else if (!file.size || file.size > maxFileBytes) {
      importStatus(file.size ? 'El archivo supera el límite de 35 MB. Elige una versión más pequeña.' : 'El archivo está vacío. Elige otra copia.', 'error');
    } else if (webDemo && serverFormats.has(ext)) {
      importStatus(localImportHelp(ext), 'error');
    } else {
      selectedFile = file;
      $('newName').value = ext === 'json' ? '' : file.name.replace(/\.[^.]+$/, '');
      const detail = ext === 'json' ? 'Se restaurarán los datos y rubros guardados.' :
        webDemo && ext === 'dwg' ? 'Se buscará una miniatura de solo lectura.' : '';
      importStatus([file.name, detail].filter(Boolean).join(' · '), 'ready');
    }
  }
  setImportControls();
}

function modal(open) {
  if (open) {
    if (importDialog.open) return;
    dialogOpener = document.activeElement;
    $('file').value = '';
    chooseFile(null);
    $('importGuide').textContent = webDemo
      ? 'Abre una imagen PNG/JPG o un proyecto JSON del estudio. Abajo encontrarás la opción de revisión en línea para DXF.'
      : 'Las imágenes y los proyectos JSON del estudio se abren en este navegador. Para importar CAD o PDF se necesita el servidor local.';
    importDialog.classList.remove('hidden');
    importDialog.showModal();
    $('file').focus();
  } else if (importDialog.open) {
    stopImport();
    importDialog.close();
  }
}

function stopImport() {
  importRequest?.abort();
  importRequest = null;
  $('drop').classList.remove('is-dragging');
}

importDialog.addEventListener('cancel', stopImport);
importDialog.addEventListener('close', () => {
  if (importDialog.open) return;
  stopImport();
  setImportControls();
  if (dialogOpener?.isConnected && !dialogOpener.closest('.hidden')) {
    dialogOpener.focus({preventScroll: true});
  } else {
    $('uploadTop').focus({preventScroll: true});
  }
});
$('closeModal').onclick = () => modal(false);
$('file').onchange = event => chooseFile(event.target.files[0]);
const dropZone = $('drop');
dropZone.ondragover = event => {
  event.preventDefault();
  if (!importRequest) dropZone.classList.add('is-dragging');
};
dropZone.ondragleave = event => {
  if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('is-dragging');
};
dropZone.ondrop = event => {
  event.preventDefault();
  dropZone.classList.remove('is-dragging');
  if (importRequest) return;
  $('file').value = '';
  if (event.dataTransfer.files.length !== 1) {
    chooseFile(null);
    importStatus('Selecciona un solo archivo por proyecto.', 'error');
    return;
  }
  chooseFile(event.dataTransfer.files[0]);
};

function readImageURL(file, ext) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('No se pudo leer la imagen. Vuelve a seleccionar el archivo.'));
    reader.readAsDataURL(file.slice(0, file.size, ext === 'png' ? 'image/png' : 'image/jpeg'));
  });
}

function imageSize(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
    image.onerror = () => reject(Error('El navegador no pudo abrir esta imagen. Exporta una copia como PNG o JPG.'));
    image.src = url;
  });
}

function thumbProject(name, city, url, width, height, version) {
  return {
    name, city, source: 'dwg',
    note: 'Miniatura integrada del archivo ' + (version || 'DWG') + '. Para medir, abre la geometría con un conversor local.',
    sheets: [{
      id: 'thumbnail', name: 'Portada DWG', kind: 'thumbnail', image: url,
      bounds: [0, 0, width, height], shapes: [], rooms: [], unit: 0, scaleConfirmed: false,
      warnings: ['Miniatura de solo lectura.']
    }]
  };
}

function dwgThumb(buffer) {
  const bytes = new Uint8Array(buffer);
  const data = new DataView(buffer);
  const signature = [0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28,
    0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b];
  for (let i = 0; i < Math.min(bytes.length - 40, 1000000); i++) {
    if (bytes[i] !== signature[0] || !signature.every((byte, k) => bytes[i + k] === byte)) continue;
    for (let header = i + signature.length; header < Math.min(bytes.length - 40, i + 4096); header++) {
      if (data.getUint32(header, true) !== 40) continue;
      const width = data.getInt32(header + 4, true);
      const signedHeight = data.getInt32(header + 8, true);
      const height = Math.abs(signedHeight);
      const bitsPerPixel = data.getUint16(header + 14, true);
      if (width < 1 || width > 4096 || height < 1 || height > 4096 ||
          ![24, 32].includes(bitsPerPixel) || data.getUint32(header + 16, true) !== 0 ||
          data.getUint16(header + 12, true) !== 1) continue;
      const stride = Math.ceil(width * bitsPerPixel / 32) * 4;
      const start = header + 40;
      if (start + stride * height > bytes.length) continue;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      const pixels = context.createImageData(width, height);
      for (let y = 0; y < height; y++) {
        const row = start + (signedHeight > 0 ? height - 1 - y : y) * stride;
        for (let x = 0; x < width; x++) {
          const src = row + x * bitsPerPixel / 8;
          const dst = (y * width + x) * 4;
          pixels.data[dst] = bytes[src + 2];
          pixels.data[dst + 1] = bytes[src + 1];
          pixels.data[dst + 2] = bytes[src];
          pixels.data[dst + 3] = 255;
        }
      }
      context.putImageData(pixels, 0, 0);
      return {url: canvas.toDataURL('image/png'), width, height};
    }
  }
  return null;
}

async function importOnServer(file, name, city, signal) {
  const ext = fileExtension(file);
  let health;
  try {
    const response = await fetch('/api/health', {signal, redirect: 'error'});
    if (response.ok) health = await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
  }
  if (health?.status !== 'ok' || health.dxf !== true || health.pdf !== true) {
    throw Error(localImportHelp(ext));
  }
  const form = new FormData();
  form.append('file', file);
  form.append('name', name);
  form.append('city', city);
  const response = await fetch('/api/import', {method: 'POST', body: form, signal, redirect: 'error'});
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw Error('El servidor no pudo procesar el plano. Revisa que el servicio local esté disponible.');
  }
  const result = await response.json();
  if (!response.ok) throw Error(typeof result.detail === 'string' ? result.detail : 'El servidor no pudo interpretar este archivo.');
  return result;
}

async function loadFile(file, signal) {
  const ext = fileExtension(file);
  const name = $('newName').value.trim() || file.name;
  const city = $('city').value.trim() || 'Ecuador';
  if (ext === 'json') {
    let saved;
    try {
      saved = JSON.parse(await file.text());
    } catch {
      throw Error('Este JSON no se pudo leer. Elige un proyecto exportado desde ObraMétrica.');
    }
    if (saved?.drawing && saved.metadata && Array.isArray(saved.rooms)) {
      throw Error('Este JSON es un proyecto de revisión CAD. Entra en Planos CAD y elige «Abrir proyecto JSON».');
    }
    if (saved?.format !== 'obrametrica-v1') throw Error('Elige un proyecto JSON guardado desde el estudio de ObraMétrica.');
    return {project: saved.project, items: saved.items || [], markup: saved.markup || 0};
  }
  if (['png', 'jpg', 'jpeg'].includes(ext)) {
    const image = await readImageURL(file, ext);
    const [width, height] = await imageSize(image);
    return {project: {
      name, city, source: 'imagen', note: 'Calibra una distancia conocida antes de dibujar áreas o medir longitudes.',
      sheets: [{
        id: 'img', name: 'Imagen', kind: 'image', image, bounds: [0, 0, width, height],
        shapes: [], rooms: [], unit: 0, scaleConfirmed: false
      }]
    }};
  }
  let serverError;
  if (!webDemo) {
    try {
      return {project: await importOnServer(file, name, city, signal)};
    } catch (error) {
      if (signal.aborted) throw error;
      serverError = error instanceof TypeError
        ? Error('Comprueba la conexión con el servidor local de ObraMétrica y vuelve a abrir el plano.')
        : error;
    }
  }
  if (ext !== 'dwg') throw serverError || Error(localImportHelp(ext));
  const buffer = await file.arrayBuffer();
  const version = new TextDecoder().decode(buffer.slice(0, 6));
  if (!/^AC10\d\d$/.test(version)) throw Error('La cabecera de este archivo no corresponde a un plano DWG.');
  const thumb = dwgThumb(buffer);
  if (!thumb) {
    throw Error('El DWG no tiene una miniatura compatible. ' +
      (serverError?.message || 'Ábrelo con el conversor local de ObraMétrica o exporta la vista como imagen.'));
  }
  return {project: thumbProject(name, city, thumb.url, thumb.width, thumb.height, version)};
}

$('importBtn').onclick = async () => {
  if (!selectedFile || importRequest) return;
  if (projectHasChanges() && !confirm('Se reemplazará el proyecto actual y sus cambios sin guardar. ¿Continuar?')) return;
  const request = new AbortController();
  importRequest = request;
  setImportControls();
  importStatus('Abriendo ' + selectedFile.name + '…');
  try {
    const result = await loadFile(selectedFile, request.signal);
    if (request !== importRequest || request.signal.aborted || !importDialog.open) return;
    openProject(result.project, result.items, result.markup);
    markProjectSaved();
    modal(false);
    setPanel('viewerPanel');
    showWork();
    window.scrollTo(0, 0);
    msg('Proyecto abierto.');
  } catch (error) {
    if (!request.signal.aborted && importDialog.open) {
      importStatus(error.message || 'No se pudo abrir el archivo. Revisa el formato e inténtalo de nuevo.', 'error');
    }
  } finally {
    if (request === importRequest) {
      importRequest = null;
      setImportControls();
    }
  }
};

// Set only in the separate, private preview build.
const PRIVATE_REFERENCE = null;
