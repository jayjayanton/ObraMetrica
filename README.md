# ObraMétrica · piloto Ecuador

Aplicación separada de PredioAI y Atlas Litoral para cuantificación asistida y presupuestos de acabados en USD. Diseño original en grafito, marfil y cobre. Nombre provisional; no se ha verificado disponibilidad de dominio o marca.

## Estudio integrado de presupuestos (diciembre 2026)

La página principal abre el estudio unificado en `static/own-plans/index.html`:

1. **Plano**: importa DXF (hasta 8 MiB) en la misma página mediante la API experimental `obrametrica-review`. La pantalla no redirige a Render. También admite JSON de proyectos guardados (hasta 20 MiB). Para DWG convierte a DXF; la demo manual en `static/index.html` sigue disponible.
2. **Trabajo**: selecciona pisos, revestimientos de paredes, pintura o zócalos. La geometría del ambiente proviene del plano, pero siempre se exige confirmación de escala y aprobación de cada contorno antes de calcular.
3. **Cantidades**: para pisos usa superficie neta; para paredes exige longitud, altura y exclusiones; pintura considera rendimiento y manos; zócalos descuentan vanos. Calcula desperdicio y, si hay cobertura por empaque, redondea la compra a unidades enteras.
4. **Proveedores**: importa una ficha autorizada por enlace HTTPS, introduce manualmente su precio o importa un catálogo autorizado. El comparador por m² admite pisos y revestimientos de pared con dimensiones verificadas. Pintura y zócalos pueden usar precios manuales por litro/metro con URL de origen. Cada partida guarda proveedor, producto, enlace, fecha declarada y precio unitario.
5. **Presupuesto**: varias partidas por proyecto; exporta CSV con fuentes, imprime el informe de hallazgos y guarda un JSON con geometría y partidas. Al reabrir, **se exige reconfirmar escala y ambientes**; los importes se recalculan y no se confían ciegamente los totales guardados.

### Límites y seguridad

- La extracción automática de precios se restringe a páginas/catálogos autorizados y metadatos compatibles; un enlace cualquiera puede requerir copia manual del precio/cobertura. No se garantiza stock, impuestos, envío, exactitud o actualidad del precio.
- El servicio remoto es un piloto con detección experimental, límites de archivo y concurrencia. Los planos se procesan temporalmente; evita subir información confidencial. No constituye una plataforma comercial endurecida.
- El cálculo material no incluye automáticamente costos de mano de obra, instalación o equipo; estos pueden requerir un APU adicional. El estudio manual original sigue disponible y no se mezcla con los presupuestos de este flujo.
- Servidor experimental: `ObraMetrica-ML/review_pilot/web_server.py`; la API de importación de productos permanece aislada en `supplier-api/`. El origen cruzado solo está autorizado para `https://jayjayanton.github.io` en las rutas CAD designadas.

## Ejecutar

- Para una demostración sin instalación, abre `static/index.html` en Chrome, Edge, Firefox o Safari. El ejemplo de dos plantas es ficticio. Permite medidas, capas, selección múltiple, presupuestos, CSV, impresión y guardar/reabrir proyectos JSON.
- Para importar DXF/PDF, usa Python 3.11+:
  ```sh
  python -m venv .venv
  source .venv/bin/activate # Windows: .venv\Scripts\activate
  pip install -r requirements.txt
  uvicorn server:app --host 127.0.0.1 --port 8000
  ```
  Abre http://127.0.0.1:8000. El estado del conversor está en `/api/health`.
- DWG: el servidor utiliza ODA File Converter si está disponible para `ezdxf.addons.odafc`, o `dwg2dxf` de LibreDWG en PATH. Instalar y comprobar el conversor, versión de archivo y condiciones de licencia por separado. No se distribuye un conversor ni se promete que todos los DWG sean compatibles. El navegador intenta mostrar la miniatura interna de ciertos DWG si la decodificación falla. La miniatura no habilita mediciones ni presupuesto. Exportar DXF es la alternativa recomendada en el piloto.
- El servicio utiliza archivos temporales y no persiste los planos. La descarga JSON incluye los datos del proyecto; trátala como información privada. No hay cuentas, pagos ni almacenamiento en nube.

## Qué está implementado

- Importación DXF de espacio modelo y presentaciones por separado; enumeración de capas, entidades de línea, curvas aproximadas, polilíneas, textos, bloques insertados y contornos hatch de visualización. Las presentaciones no aplanan viewports. Las coordenadas Z se registran como rango; se usa proyección XY, no medición 3D.
- PDF de hasta 30 páginas como imágenes de página, PNG/JPG, escala manual y medición sobre cada vista.
- Candidatos de ambiente basados en contornos cerrados y nombres de capa/etiquetas; no es un modelo IA entrenado ni reconocimiento robusto de recintos. No se infieren planos de planta automáticamente. El usuario puede separar una planta/zona con dos esquinas en model space; se crea una vista derivada que conserva solo entidades totalmente contenidas y advierte sobre duplicación de cantidades. En un dibujo complejo se debe seleccionar/calibrar cada área con cuidado.
- Calibración por dos puntos o unidad CAD confirmada (sin escala, no hay cantidades geométricas). Selección de varios ambientes, áreas manuales etiquetables, longitudes y conteos. Pintura/revestimiento vertical: perímetro o longitud × altura menos deducción manual de vanos. Mampostería: únicamente longitud trazada por el usuario × altura menos vanos (o cantidad verificada ingresada manualmente); evita contar caras duplicadas. Perímetros de dos ambientes pueden contar caras de muro compartidas; no equivalen a un volumen de obra ni a un cómputo de muros físicos únicos. No se validan solapes de áreas manuales.
- APU editable (material, mano de obra, equipo, desperdicio aplicado solo al material, recargo global opcional); todos los precios precargados son ficticios, no precios de mercado ni APU oficial ecuatoriano. El usuario introduce costos y ajustes propios. IVA no aplicado automáticamente.
- CSV, impresión a PDF mediante navegador, JSON local, edición de nombre/confirmación de ambiente y eliminación de rubros.

## Informes de hallazgos

En el estudio manual, abre **Informe de hallazgos** para revisar las mediciones disponibles y los rubros del presupuesto. Cada rubro conserva la cantidad y el precio registrados al agregarlo. Comprueba la escala y actualiza los rubros afectados si modificaste el plano o los precios. Escribe tus observaciones sobre el alcance, por ejemplo si el cliente debe confirmar el revestimiento o la altura de una pared. La demostración usa un proyecto ficticio.

En **Planos CAD**, abre el informe después de abrir el proyecto JSON del analizador DXF. Consulta qué ambientes están aprobados y cuáles siguen pendientes. Comprueba el desperdicio y la cantidad de empaques que se comprarían. El subtotal suma las partidas con precio. Una oferta seleccionada para el ambiente activo aparece por separado para evitar contarla dos veces.

En la vista previa, selecciona **Imprimir o guardar PDF** y elige el destino en el menú de impresión del navegador. La preparación del informe se realiza en el navegador. El documento recoge el estado del estudio en ese momento y sirve como estimación de trabajo.

## Validación y seguridad antes de comercializar

1. Conseguir DXF de los planos reales y mediciones de referencia verificadas por contratistas. Validar unidades, polígonos, puertas, paredes, límites y distintas versiones de CAD; medir errores por tipo de rubro.
2. Validar licencias comerciales de conversor DWG y bibliotecas (incluyendo PyMuPDF: AGPL/comercial). Sustituir o licenciar componentes según el modelo de distribución. La aplicación no incorpora binarios de ODA o LibreDWG.
3. Mejorar separación de plantas dentro de model space (detección automática y recorte geométrico), viewports transformados, escalas anotativas, XREF, huecos, selección por elevación y geometrías complejas. No usar miniaturas para mediciones.
4. Añadir segmentación/visión computacional con muestras anotadas y revisión humana. Probar detección de espacios, paredes, puertas, ventanas y clasificación de cocina/baños. Evitar confundir inferencia con geometría verificada.
5. Contrastar y versionar precios locales por ciudad/proveedor/fecha; importar listas APU de fuentes autorizadas. No automatizar cumplimiento NEC, IRM, permisos ni certificaciones.
6. Antes de exponer el servicio a internet: autenticación, aislamiento del conversor, cuotas, límites de CPU/memoria/tiempo, manejo seguro de archivos, política de privacidad, auditoría de dependencias, pruebas de carga, facturación y consentimiento. El servidor es un prototipo local de usuario de confianza, no un servicio SaaS endurecido.

## Pruebas

`python -m unittest discover -s tests -v`

La muestra DXF sintética generada por las pruebas en `tests/` permite reproducir un plano con etiqueta de cocina, dos espacios, capas y presentación. No incluye el DWG privado del usuario.

## Demo web

El frontend estático puede publicarse desde la rama `main` (raíz) con GitHub Pages. La demo no requiere servidor; la importación de DXF/PDF y DWG completo requiere ejecutar el backend local. Los precios son ilustrativos.

## Experimental hybrid measurement workspace

The new CAD/CNN room review interface is version-controlled in [review/](review/README.md). It supports layer-aware preprocessing, automatic room candidates and interactive boundary corrections through the private local review API. This prototype does not replace the live GitHub Pages application; production API hosting and independent validation remain pending.
