# Cambios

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
