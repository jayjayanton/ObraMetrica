# ObraMétrica · piloto Ecuador

### Alfombra/moqueta y selección por exclusión

La opción **Alfombra / moqueta** lleva directamente a la sección verificada de [Alfombras y Protectores de Kywi](https://www.kywi.com.ec/decoracion-y-acabados/pisos-y-revestimientos/alfombras-y-protectores). Una selección múltiple permite incluir todos los ambientes aprobados salvo uno o varios desmarcados: el presupuesto conserva partidas por habitación. La categoría contiene moquetas por metro lineal y tapetes por unidad además de otros productos: **la app no convierte automáticamente precios por metro lineal a USD/m² sin ancho y cobertura verificados**. Para la estimación actual se exige una ficha con precio confirmado por m² o caja y, cuando corresponde, área de cobertura por caja.

## Precio de venta mostrado en Kywi (2 de diciembre de 2026)

La ficha del producto muestra el **precio de venta** directamente junto al SKU, separado del precio anterior (si hay descuento) y de las cuotas de tarjeta. En el ejemplo [MAX FLOORING SPC Roble Monaco, SKU 341561](https://www.kywi.com.ec/piso-flot-spc-5mm-roble-monaco-cj176mt-341561/p), el precio visible al verificar la página el **2 de diciembre de 2026** era **$43,30 por caja de 1,76 m²**. Equivale a aproximadamente **$24,60/m²**. En otros momentos hubo una promoción a $33,77 por caja con $43,30 como precio anterior; la aplicación debe preferir el importe de venta activo que aparece inmediatamente debajo de «SKU», no las cuotas ni un precio tachado.

Con esa evidencia, ObraMétrica puede:
- Precargar el precio de referencia observado del SKU 341561 **etiquetándolo con su fecha**, sin presentarlo como una tarifa nueva o garantizada.
- Extraer del **texto visible que la persona copie desde la ficha** un precio de venta junto a un SKU y título reconocibles, separarlo del precio anterior y omitir cuotas. Si el texto no contiene un bloque de producto identificable, no adivina el precio.
- Recalcular precio USD/m² y número de cajas, conservar en el carrito/CSV el precio y su procedencia, y permitir al comprador ajustar la oferta según condiciones promocionales o de pago.

**Límite técnico confirmado:** la respuesta HTML inicial del sitio no contiene el SKU ni el precio y el endpoint público de catálogo que se probó devolvió una lista vacía. Por eso no se declara que al pegar *cualquier* URL se recupera siempre su precio actualizado. Sí se puede leer desde un navegador que renderice JavaScript; para automatizarlo en la app general se necesitaría un proveedor/API autorizado o una integración de navegador Selenium/Playwright con límites, compatibilidad de despliegue y revisión de términos. No se ejecutan rastreos masivos ni transacciones del proveedor.

## Edición de geometrías, multiselección y carrito (diciembre 2026)

El visor DXF ofrece selección de ambientes con **zoom al contorno** y desplazamiento automático de la lista. Activa **Seleccionar varios** (o Ctrl/Cmd/Shift + clic) para marcar habitaciones aprobadas directamente en el plano y reflejarlas en la selección de Materiales; permite excluir habitaciones individuales de un material sin cambiar el resto del proyecto.

Si la geometría no es aceptable, deja el ambiente pendiente (o retira su aprobación) y confirma la escala. El editor incorpora **Dividir con línea** (2 clics que cruzan dos bordes del ambiente), **Dibujar polígono interior** (3 o más vértices completamente dentro del espacio) y **Redibujar perímetro** (3 o más vértices de reemplazo). Indica el nombre y pulsa **Guardar geometría**: actualiza áreas y perímetros, añade el ambiente nuevo cuando corresponda, conserva el resto de habitaciones y habilita **Deshacer**. Las nuevas geometrías quedan pendientes de aprobación. No se permiten auto-intersecciones, huecos perdidos, cortes que no atraviesan dos bordes, ni solapes con áreas ya aprobadas. Para divisiones que cruzan huecos o geometrías complejas hace falta editar el DXF en una herramienta CAD más completa. Estas mediciones se basan en geometría 2D revisada, no son planos de obra certificados.

Después de añadir un material desde **Materiales**, se abre **Carrito de materiales** con la partida por habitación, metros cuadrados/litros/metros requeridos, cajas por habitación, enlace al proveedor, costo, subtotal, opciones de quitar, exportar CSV y guardar el proyecto JSON. No se hace ningún pedido ni se cobra nada a Kywi.

### Extracción segura de fichas de materiales

Para la referencia [Kywi SPC Roble Monaco SKU 341561](https://www.kywi.com.ec/piso-flot-spc-5mm-roble-monaco-cj176mt-341561/p), la URL sugiere SKU **341561**, espesor **5 mm**, caja **1,76 m²** y categoría SPC. Copiar el título o descripción permite interpretar **122 × 18 cm × 5 mm**, material y acabado. La ficha puede contener un precio vigente, otro anterior y cuotas promocionales: **no se elige ninguno automáticamente cuando son ambiguos**. Cuando el usuario verifica y escribe el precio real por caja, se calcula el equivalente USD/m² y el número entero de cajas para cada ambiente. No se infieren precios de identificadores de URL.

ObraMétrica interpreta **información introducida por el usuario o copiada de una ficha**, más feeds/páginas expresamente autorizados. No ejecuta Selenium ni BeautifulSoup sobre Kywi sin permisos. El código de extracción de metadatos no debe utilizarse para reproducir contenido propietario sin autorización; una integración comercial completa requiere consentimiento o fuente autorizada por el proveedor. Más información en los [términos de Kywi](https://www.kywi.com.ec/institucionales/terminos-condiciones).

Pruebas: `node --test tests/*.cjs`. Las acciones de GitHub comprueban también el flujo en Chromium local con `tests/browser_workflow.mjs`, incluyendo una muestra ficticia para no usar planos privados, precios reales o transacciones.

## Interfaz por herramientas y presupuestos por habitaciones (diciembre 2026)

La interfaz distingue entre **Cómo funciona** (cuatro tarjetas informativas sin navegación) y las **pestañas operativas** de arriba (Proyecto, Plano, Cantidades, Materiales). Antes de cargar un proyecto, las pestañas muestran páginas previas independientes y no esconden la vista debajo del paso 1. Después de cargar el archivo, abren el visor CAD con el panel de trabajo correspondiente.

El importador sigue siendo experimental. El usuario confirma la escala y aprueba los límites de cada habitación: «Aprobar ambiente» señala exactamente ese requisito, «Guardar nombre» informa si no hubo cambios, y «Elegir acabado» dirige primero a la validación pendiente o a Materiales. Los controles nunca deben fallar en silencio.

Para pruebas reproducibles, **Probar dos habitaciones ficticias (60 y 50 m²)** carga `static/own-plans/sample-two-rooms.json`, claramente señalizado como proyecto inventado; dentro de Materiales aparece una ficha de porcelanato ficticia (`$17,60/caja`, `1,44 m²/caja`). Esto permite ejercitar la aprobación, selección múltiple, cantidades y presupuesto sin archivos del usuario ni precios reales.

En **Materiales**, elige uno o varios ambientes **aprobados** y un producto. Para pisos el sistema calcula y guarda una partida separada por habitación, incluidos desperdicio y redondeo de cajas, de modo que puedas aplicar la misma madera a los cuartos de 60 y 50 m², o elegir otro producto para otro cuarto después. Al cambiar de habitación, se selecciona la habitación activa por defecto para evitar reemplazar involuntariamente los materiales de otras. Los revestimientos de pared se cotizan individualmente cuando sus alturas, longitudes y vanos requieren verificación propia.

El proveedor no se introduce a mano en el flujo habitual de madera/cerámica: se deriva del dominio de la ficha elegida. La forma de «Vincular producto» se eliminó de Cantidades y la información del producto se concentra en Materiales. Para pintura y zócalos se conserva una sección diferenciada de referencia del proveedor y precio unitario por litro/metro.

**Selenium sigue pendiente**, y no se presenta como una integración activa: GitHub Pages no puede supervisar otra pestaña del usuario. Un adaptador de navegador necesitaría ejecutarse en un servidor autorizado, con consentimiento y permisos de origen, o usar API/feeds del proveedor. El usuario puede abrir la categoría correspondiente de Kywi, copiar la URL de su producto y confirmar los datos antes de agregarlo al presupuesto.

Aplicación separada de PredioAI y Atlas Litoral para cuantificación asistida y presupuestos de acabados en USD. Diseño original en grafito, marfil y cobre. Nombre provisional; no se ha verificado disponibilidad de dominio o marca.

## Experiencia web

La portada pública (`/` y `static/index.html`) presenta ObraMétrica y permite abrir el estudio CAD unificado en `static/own-plans/index.html`. Incluye un ejemplo interactivo de superficies claramente ilustrativo, el flujo de revisión y materiales, y los formatos de salida. La demostración de la portada no escribe datos en un proyecto.

Los enlaces existentes al estudio manual (`static/index.html#estudio`, `#presupuesto`, `#guia`) y las rutas directas del estudio CAD siguen disponibles. La raíz conserva los anclajes de las herramientas CAD y dirige las visitas sin anclaje a la portada. La capa visual comparte la identidad en cobre y grafito, mejora el tamaño de los controles y se adapta a pantallas pequeñas; respeta la preferencia de movimiento reducido.


## Flujo de CAD real → tienda → presupuesto (diciembre de 2026)

El flujo de trabajo público está en `static/own-plans/index.html`:

1. **Subir DXF** al analizador temporal en Render, o cargar un proyecto JSON. El primer ambiente queda seleccionado en el mismo visor CAD (no en una ventana nueva).
2. **Verificar escala y aprobar contorno** del ambiente. Área y perímetro se calculan desde la geometría revisada. El visor permanece visible en la columna izquierda; a la derecha están revisión, rubros, cantidades y proveedores.
3. **Seleccionar un acabado**, por ejemplo pisos de madera/laminado, porcelanato, cerámica, revestimientos de pared, pintura o zócalos.
4. **Ir directamente a la sección correspondiente de Kywi**, sin navegar primero dentro de un catálogo genérico: el enlace abre otra pestaña, sin perder el dibujo. El usuario elige su producto y copia la URL.
5. **Volver al mismo ambiente**, pegar el enlace (o usar el botón de portapapeles), interpretar metadatos autorizados cuando estén disponibles y confirmar producto, **precio y unidad de venta**. Si la ficha no está autorizada para importación, permite copiar los datos visibles y analizarlos localmente sin adivinar precios ambiguos.
6. **Confirmar y añadir al presupuesto**: un único botón calcula cantidad, merma, cajas enteras y costo del producto para el ambiente revisado, guarda el enlace y la fecha, y actualiza la tabla de presupuesto de inmediato. No exige copiar el precio a otra forma y pulsar otro botón.
7. **Exportar** CSV, informe y JSON de proyecto + partidas; la reapertura obliga a revisar escala y ambientes de nuevo.

**Unidades y alcance:** El comparador automático por m² usa pisos y revestimientos de pared con longitud, altura y deducciones introducidas por el usuario. Para pintura y zócalos se ofrecen enlaces directos a Kywi, pero el presupuesto se calcula por litro o metro desde los campos de Cantidades, donde se puede conservar la ficha. Los materiales/precios de prueba nunca se presentan como ofertas reales. Mano de obra y equipo no se calculan automáticamente en este flujo.

### Selenium: integración permitida y límites actuales

Selenium se evaluó como futuro adaptador de tiendas, **no como un rastreador de todas las páginas de Kywi**. Una aplicación web pública no puede leer ni controlar las pestañas de otra web por seguridad del navegador. Para recuperar una selección automáticamente haría falta una integración de proveedor (API o feed autorizado), un flujo de captura explícitamente instalado/autorizado, o un servicio de navegador autorizado que envíe únicamente productos seleccionados por el usuario.

La importación en producción hoy sigue **restringida a fuentes autorizadas** y por eso un enlace de Kywi puede necesitar completar manualmente el precio, la presentación y el rendimiento. No se afirma que Selenium está desplegado, que se dispone de permiso para raspar el sitio, ni que los precios o stock sean actualizados. Antes de activar Selenium o una integración comercial de Kywi, comprobar sus términos y solicitar autorización para el uso previsto, establecer cuotas y validar precios y unidades con datos verificables. El sistema nunca debe inventar una unidad por m² cuando el producto se vende por caja, galón, litro, pieza o metro.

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
