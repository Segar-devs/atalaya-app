# Cambios

## 0.11.0 — 6 de diciembre de 2026

**Retirado el modo PC.** La app es autónoma y ya no habla con ningún servidor.

- Se eliminan de la app: el proveedor (`direct`/`backend`), la URL del backend,
  el token `X-Atalaya-Token`, el cliente HTTP (`lib/api.ts`) y el streaming SSE
  (`lib/sse.ts`).
- Ajustes ya no pide token ni URL; solo la clave de DeepSeek.
- Los documentos y la exportación a Word usan siempre el motor local.
- Los ajustes antiguos se migran solos: se ignoran `apiUrl`, `token` y
  `provider` al leerlos.
- `backend/` se conserva como referencia histórica; no forma parte de la app.

## 0.10.8 — 12 de noviembre de 2026

- Corregido el mojibake de las etiquetas de modos en `config.ts`.

## 0.10.7 — 12 de noviembre de 2026

- PDF de documentos: si el extractor devuelve `fullText` vacío, se reconstruye
  desde las páginas (antes un PDF legible podía marcarse como escaneado).
- PDF generado en el teléfono sin WebView.
- Permiso de notificaciones para el servicio en primer plano.

## 0.10.6 — 12 de noviembre de 2026

- El auditor ve todas las fuentes; confianza media cuando solo hay detalles
  menores.
- La caché se invalida por versión del motor.

## 0.10.5 — 12 de noviembre de 2026

- Compilación de diagnóstico (sin cambios de producto).

## 0.10.4 — 12 de noviembre de 2026

- Compilación de diagnóstico (sin cambios de producto).

## 0.10.3 — 12 de noviembre de 2026

- El verificador cuenta extractos, cifras de la pregunta y cifras de tres
  dígitos.

## 0.10.2 — 11 de noviembre de 2026

- Verificador determinista de cifras y citas: una cifra que no está en las
  fuentes obliga a reparar o abstenerse.

## 0.10.1 · 11 de noviembre de 2026

Correcciones de la auditoría de frontend.

- `pdf.ts`: si el extractor devuelve `fullText` vacío y el texto por páginas, se
  reconstruye desde las páginas. Antes un PDF legible podía marcarse como
  «escaneado» y rechazarse.
- Informes: al reanudar ya no se duplican las secciones ya guardadas.
- Biblioteca: el filtro por texto ya no dispara una doble consulta por tecla (se
  quitó la dependencia de `query` del `useFocusEffect`).

## 0.10.0 · 11 de noviembre de 2026

Informes en segundo plano.

- Servicio en primer plano (`dataSync`) con **notificación de progreso**:
  «Sección 4 de 24». El informe sigue escribiéndose con la pantalla apagada o
  usando otras apps.
- Config plugin propio (`plugins/with-background-actions.js`) que declara los
  permisos y el servicio en el AndroidManifest (Android 14+).
- Se apoya en el checkpoint de 0.9.0: si HyperOS mata el proceso igualmente, al
  volver se reanuda desde la última sección.
- Dependencia `react-native-background-actions` (v4, `dataSync`).

## 0.9.0 · 2 de noviembre de 2026

Checkpoint y reanudación de informes largos.

- El motor de informe ahora vive en un **runner global**: si sales de la pantalla
  (o de la app), el informe sigue mientras el proceso esté vivo.
- **Checkpoint en SQLite**: cada sección se guarda al cerrarla, junto con el
  índice, las fuentes y el uso. Si Android mata la app, al volver a Informe
  largo se ofrece **Reanudar** desde la última sección.
- La reanudación salta planificar y buscar y conserva las secciones ya escritas:
  no repite trabajo ni gasta saldo de más.
- El botón de volver durante un informe permite «Dejar en segundo plano»,
  «Seguir en pantalla» o «Cancelar».
- Tablas nuevas `reports` y `report_sections`. `listUnfinishedReports()` para
  la lista de informes a medias.

## 0.8.3 · 2 de noviembre de 2026

Conteo de páginas ajustado en los informes largos.

- Objetivo de **690 palabras por página**: 10 → 6.900, 30 → 20.700, 60 → 41.400.
- Cada sección se recorta al objetivo en un límite de párrafo o frase. El modelo
  se pasaba un 10–20 % y era lo que convertía 30 páginas en 35 y 60 en 63.
- Si una sección es un solo bloque de texto, el recorte cae a límite de palabra
  para no dejarla por encima.
- El 30 y el 60 anteriores quedaron completos (12 y 24 secciones, 0 vacías,
  0 citas inválidas); este recorte solo lleva el total al objetivo de páginas.
- Prueba real de 10 páginas: 6,864 palabras, 6 secciones, 166 citas, 0
  inválidas, $0,0435 y 5,9 min. Con las 693 palabras/página del teléfono son
  9,9 páginas.
- Se añade `docs/auditoria-backend.md` con la revisión del backend opcional.

## 0.8.2 · 2 de noviembre de 2026

Informes de 30 y 60 páginas verificados completos.

- **30 páginas:** 12 secciones, 24.090 palabras, 597 citas, 0 inválidas,
  $0,125 y 14,4 min. Sin secciones vacías.
- **60 páginas:** 24 secciones, 43.701 palabras, 1.084 citas, 0 inválidas,
  $0,225 y 29,9 min. Sin secciones vacías.
- Se corrigieron las secciones que volvían vacías: el razonamiento consumía los
  6.000 tokens de salida. Ahora el límite es 12.000 y, si el texto sigue vacío,
  se reintenta sin razonamiento.
- La ampliación de secciones cortas se repite hasta dos veces y apunta al
  objetivo completo, no al 90 %. Una sección con al menos una cita se conserva
  como borrador avisado en vez de sustituirse por una frase.
- Objetivo calibrado a ~620 palabras por página: 6.200 / 18.600 / 37.200. El
  modelo suele quedarse un 15–17 % por encima, así que 10 → 10–11 páginas,
  30 → 30–32 y 60 → 60–63 en el visor del teléfono.
- Los informes largos siguen usando `deepseek-flash` con razonamiento alto; solo
  el modo Académico usa `deepseek-v4-pro`.

## 0.8.1 · 2 de noviembre de 2026

Corrección de extensión de los informes largos.

- El informe de 10 páginas salía con 6: el motor pedía ~4.500 palabras y el
  visor del teléfono llena ~1.000 palabras por página. Ahora el objetivo es
  **~7.000 palabras** para 10 páginas, con 6 secciones (antes 4).
- 30 páginas: 12 secciones y ~21.000 palabras. 60 páginas: 24 secciones y
  ~42.000 palabras.
- Si una sección se queda por debajo del 90 % de su objetivo, el motor le pide
  ampliarla con las mismas fuentes antes de verificarla.
- El formato del PDF vuelve al tamaño denso probado (10,5 pt); el cambio a
  11 pt disparaba el informe a 13–16 páginas.
- `eval:report` del 2/11/2026: 6 secciones, 7.616 palabras, 40 fuentes, 209
  citas, 0 inválidas, $0,035, 251 s.

## 0.8.0 · 31 de octubre de 2026

Informes largos y cierre de los pendientes.

- **Informe largo de 10, 30 o 60 páginas** desde Inicio. Planifica un índice,
  reúne fuentes para todas las secciones, redacta bloque a bloque, verifica cada
  bloque y ensambla el informe. Progreso real («sección 4 de 10») y cancelación.
- El PDF y el Word del informe llevan **portada, índice y bibliografía**; el
  texto se exporta sin el título duplicado.
- Si una sección se queda sin evidencia, se dice; si la auditoría no confirma su
  núcleo pero tiene citas, se conserva como borrador avisado en vez de borrarla.
- **Ajustes sin modo PC:** la app investiga siempre en directo con DeepSeek. Los
  ajustes antiguos con backend se migran solos a directo.
- **Noticias** caducan en caché a los 90 minutos (antes 6 horas).
- **Abstenciones fuera de la caché:** nueva columna `abstained` en SQLite para no
  reutilizar nunca una respuesta sin evidencia.
- **Académico** exige autoridad 3/4 o más; fuera catálogos y paquetes.
- **Biblioteca** con `FlatList` para muchos historiales.
- `npm run eval:report`: informe real de 10 páginas en Node. Resultado del
  31/10/2026: 4 secciones, 4.160 palabras, 40 fuentes, 142 citas, 0 inválidas,
  $0,022, 150 s. `test:local`: 48/48.

## 0.7.0 · 31 de octubre de 2026

Módulo Documentos: un cuarto sitio de la app, con buscador propio, para
preguntar a los archivos del teléfono sin salir a internet.

- Pestaña **Documentos** junto a Investigar, Biblioteca y Ajustes.
- Hasta **20 documentos** PDF o TXT. Se extrae el texto en el teléfono, se
  trocea por página y se indexa con FTS5. Nada se sube a un servidor.
- Lista de adjuntos con páginas y fragmentos, borrado con confirmación y aviso
  claro al llegar al límite.
- Una sola caja de pregunta: el motor reparte la petición en temas, recupera
  fragmentos de cada uno y redacta una sección por tema, en el orden pedido.
- Citas **`[D1 pág. 4]`**, validadas contra los fragmentos reales: una página
  inventada se elimina antes de mostrarla.
- Si un tema no está en los archivos, escribe «No encontrado en los documentos
  adjuntos» en vez de rellenarlo con conocimiento del modelo.
- La respuesta se guarda en Biblioteca y se exporta a PDF o Word con las citas
  y la bibliografía por documento y página.
- `npm run eval:docs` prueba el pipeline completo en Node con documentos de
  mentira: 9/9 comprobaciones, 0 citas inválidas, ~$0,001 por consulta.

## 0.6.3 · 31 de octubre de 2026

- Extracción de PDF y guardado: cada documento se trocea por página y se
  indexa en SQLite con FTS5.
- `searchChunks()` recupera fragmentos con BM25 y devuelve vacío cuando no hay
  coincidencias, para que el motor se abstenga en vez de inventar.

## 0.6.2 · 31 de octubre de 2026

- Pantalla Documentos: adjuntar PDF o TXT, extraer el texto en el teléfono y
  mostrar páginas, caracteres y un extracto. Detecta PDF escaneado.

## 0.5.5 · 30 de octubre de 2026

- Las etapas ya no mienten: «Leer» se marca hecho en todos los modos (siempre
  se leen fuentes) y «Verificar» sale tachado con un guion solo en rápido, que
  es el único modo sin auditoría.
- `[1][9]` dejaba de leerse como «19»: las citas contiguas se separan.
- Se elimina el texto suelto «resultado guardado» que aparecía bajo el título
  en respuestas cacheadas (se filtraba por `plan.caveats`).
- El bloque de notas del motor pasa a llamarse «VERIFICACIÓN» para no
  confundirse con la sección «Limitaciones» que escribe el redactor.

## 0.5.4 · 30 de octubre de 2026

- Respuestas más largas y con más material: profundo 950 palabras y 5 consultas
  (antes 650 y 4), académico 1000 y 8 fuentes leídas, rápido 300, noticias 600.
- Cada fuente entrega hasta 4200 caracteres al redactor (antes 2600).
- Referencias al final: cada fuente muestra su URL completa.

## 0.5.2 · 30 de octubre de 2026

- Medido en el teléfono: rápido 321 palabras / 10,6 s · profundo 1138 palabras /
  46,1 s sobre la misma pregunta.

## 0.5.1 · 30 de octubre de 2026

- Los chips seleccionados usan latón (`primaryContainer`) en vez de verde. El
  verde queda solo para verificación y éxito; antes competía con el botón
  primario en Ajustes.
- La acción de los avisos («Añadir clave») tiene 44 dp de alto efectivos y se
  alinea al centro; antes era texto de 13 px con `hitSlop` de 8.
- `evals/` y las capturas locales salen del control de versiones.

## 0.5.0 · 30 de octubre de 2026

Revisión de interfaz: señales honestas, menos ruido en tiempo real y controles
del tamaño que pide el sistema de diseño.

### Streaming

- El texto se acumula y se pinta cada 90 ms en vez de un re-render por token.
  Antes cada delta re-parseaba el Markdown completo: coste O(n²) en respuestas
  largas.
- `Markdown` memoiza los bloques ya cerrados y solo repinta el último párrafo
  mientras llega texto.
- Durante la investigación las fuentes se resumen en una línea (`8 fuentes
  leídas`) en vez de montar el carrusel con animaciones.

### Estado y errores

- El indicador de Inicio muestra el estado real (clave guardada, sin clave, sin
  token, sin conexión) en lugar de un punto verde con la versión.
- Falta la clave deja de mostrarse como error rojo: es el primer paso de la
  configuración.
- Las investigaciones distinguen `invalid_api_key`, `insufficient_balance`,
  `unauthorized`, `rate_limited` y `stream_closed`. Cuando reintentar no
  arregla nada, la acción principal es **Abrir ajustes**.

### Lectura

- Las citas son pastillas numeradas con fondo, más fáciles de acertar que
  `[n]` en texto plano.
- Exportar y compartir aparecen al pie de la respuesta y de una investigación
  guardada, no solo en la cabecera.

### Inicio y biblioteca

- Se quita el icono de Ajustes duplicado de la cabecera (ya está en la barra de
  pestañas).
- El titular baja a 30 px y el subtítulo solo aparece con el archivo vacío.
- Los cuatro chips de modo se sustituyen por un selector que abre una hoja con
  la descripción de cada modo.
- Biblioteca: el buscador y la pista de borrado solo existen cuando hay
  investigaciones; el estado vacío se centra y ofrece tres preguntas que lanzan
  la investigación; filtros por confianza; la confianza se lee como texto, no
  solo por color.

### Sistema de diseño

- Objetivos táctiles a 48 dp (botones de icono, chips, seguimientos, feedback).
- Un solo listener de «reducir movimiento» para toda la app.
- Sin doble animación al cambiar de pestaña.
- Importes con `Intl.NumberFormat` (`0,011 US$`), saldo visible en Ajustes.

## 0.4.0

- Animaciones de entrada, feedback táctil y pulso de etapa.
- Barra de navegación de Android oculta (`expo-navigation-bar`).

## 0.3.0

- Motor directo en TypeScript: el teléfono llama a DeepSeek sin backend.
- Exportación Word en el dispositivo (OOXML con `fflate`).

## 0.2.0

- Historial local en SQLite, lector de fuentes y exportación PDF.
