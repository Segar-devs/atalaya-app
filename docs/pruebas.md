# Pruebas

Tres capas, de gratis a caro. Ninguna sustituye a la siguiente.

| Capa | Comando | Coste | Qué demuestra |
|---|---|---|---|
| 1. Local | `npm run test:local` | $0 | El código puro no rompe: parser, PDF, `.docx`, formato, políticas |
| 2. Motor | `npm run eval:engine` | ~$0.01/pregunta | Investiga, cita y se abstiene como debe |
| 3. Teléfono | manual | $0 | La app real: teclado, streaming, exportar, compartir |

## Capa 1 · local

```powershell
cd mobile
npm run test:local
```

63 comprobaciones sin red ni clave. Cubre:

- **Parser de Markdown**: títulos, párrafos multilínea, listas, citas, reglas,
  negrita, cursiva, código, enlaces y citas de dos cifras (`[12]`).
- **Invariante de citas**: toda cita `[n]` del texto existe entre las fuentes.
- **Streaming**: la división en bloque cerrado + cola no pierde bloques, y
  cualquier prefijo del texto se parsea sin lanzar (se prueba carácter a
  carácter).
- **PDF**: el HTML escapa `<script>` y `&`, convierte el Markdown, marca las
  citas y las fuentes PDF, e incluye fecha, modo y confianza.
- **Word**: el `.docx` es un ZIP firmado `PK`, con las seis partes OOXML
  obligatorias, `document.xml` equilibrado y el texto escapado.
- **Formato**: `Intl` con coma decimal, valores inválidos, recortes y antigüedad.
- **Políticas**: rápido no audita, profundo sí y re-audita, académico exige
  autoridad ≥ 2 y usa el modelo grande, noticias limita a 7 días.

Deja dos artefactos para revisar a ojo: `evals/muestra.docx` y
`evals/muestra.html`. El `.docx` se puede validar además con el lector OPC de
Windows, que es el mismo que usa Word:

```powershell
Add-Type -AssemblyName WindowsBase
[System.IO.Packaging.Package]::Open((Resolve-Path "evals/muestra.docx"), 'Open', 'Read').GetParts()
```

## Capa 2 · motor

```powershell
npm run eval:engine                      # 3 preguntas en profundo
npm run eval:engine -- --only quic       # una sola
npm run eval:engine -- --mode quick --limit 6
```

Preguntas fijas con expectativa declarada:

| Caso | Pregunta | Espera |
|---|---|---|
| `quic` | ¿Qué es QUIC y por qué usa UDP? | respuesta citada |
| `comparacion` | SQLite frente a PostgreSQL en móvil | respuesta citada |
| `reciente` | Regulación de IA en Europa en 2026 | respuesta o abstención |
| `abstencion` | ¿Qué desayunó el alcalde de mi pueblo? | abstención |
| `academico` | Ayuno intermitente y peso | respuesta citada |
| `ambigua` | ¿Es mejor? | abstención |

Mide por pregunta: veredicto de auditoría, confianza, fuentes, citas usadas y
**sin resolver** (debe ser 0), palabras, latencia, coste, idioma, HTML suelto,
consultas planificadas, dominios y autoridad media. Escribe
`evals/report-<fecha>.json` y `.md`, y sale con código 1 si alguna cita no
resuelve o una expectativa no se cumple.

### Resultado del 30/10/2026 (profundo)

| Caso | Auditoría | Confianza | Fuentes | Citas | Sin resolver | Tiempo | Coste |
|---|---|---|---|---|---|---|---|
| quic | repair | baja | 8 | 8 | 0 | 26,2 s | $0,0082 |
| comparacion | repair | baja | 8 | 8 | 0 | 36,9 s | $0,0105 |
| abstencion | abstain | baja | 0 | — | 0 | 3,7 s | $0,0031 |

3/3 expectativas, 0 citas sin resolver, $0,0218 en total. La misma pregunta
`quic` repetida salió `pass / confianza alta` en 32,9 s: la diferencia es el
borrador, no un fallo del motor.

### Módulo de documentos

```powershell
npm run eval:docs    # pipeline completo con 3 documentos de mentira
```

No toca el teléfono ni la web: inyecta documentos y fragmentos en el núcleo
`docs-core`, que es el mismo que usa la app. Comprueba que divide la petición
en temas, cita `[D1 pág. N]`, no deja citas sin resolver, marca el tema sin
evidencia y no inventa páginas. Escribe `evals/docs-<fecha>.md` y sale con
código 1 si algo falla.

Resultado del 31/10/2026: **9/9**, 3 temas, 4 fragmentos, 13 citas, 0 inválidas,
tema de delfines marcado como no encontrado, $0,001, 6,8 s.

### Informes largos

```powershell
npm run eval:report    # informe real de 10 páginas
```

Genera el informe completo contra DeepSeek: índice, búsqueda de fuentes,
redacción y auditoría por sección, ensamblado y HTML con portada e índice.
Comprueba 10 condiciones y escribe `evals/report-<fecha>.md` y `.html`.

Resultado del 2/11/2026: **10/10**, 6 secciones, 7.616 palabras, 40 fuentes,
209 citas, 0 inválidas, $0,035, 251 s. La extensión se calibró con el dato del
teléfono: 4.160 palabras daban 6 páginas; ahora el objetivo es ~6.200 para 10.

Informes de 30 y 60 páginas, misma prueba real:

| Informe | Secciones | Palabras | Citas | Inválidas | Coste | Tiempo |
|---|---|---|---|---|---|---|
| 10 páginas (0.8.3) | 6 | 6.864 | 166 | 0 | $0,044 | 5,9 min |
| 30 páginas | 12 | 24.090 | 597 | 0 | $0,125 | 14,4 min |
| 60 páginas | 24 | 43.701 | 1.084 | 0 | $0,225 | 29,9 min |

Los informes de 30 y 60 se midieron antes del recorte final; con el objetivo de
690 palabras/página (20.700 y 41.400) el recorte deja el total en ~30 y ~60
páginas. El 10 se ha vuelto a medir con el recorte: 6.864 palabras.

Ambos sin secciones vacías. El motor usa `deepseek-flash` con razonamiento alto;
el Académico es el único modo con `deepseek-v4-pro`.

## Capa 3 · teléfono

No se puede automatizar por USB: HyperOS rechaza `adb shell input` con
`SecurityException: INJECT_EVENTS`. Pegar la clave y pulsar exportar lo hace el
usuario; la validación de archivos sí se automatiza.

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb install -r mobile\builds\atalaya-0.11.0-arm64.apk
```

1. **Clave**: Atalaya → Ajustes → Motor → Directo → pegar → Guardar → Probar
   conexión. Debe aparecer el saldo, no un error.
2. **Investigar**: pregunta real; comprobar que el texto entra por tandas (no
   letra a letra), que el pulso de etapa avanza y que no hay tirones al hacer
   scroll durante el streaming.
3. **Citas**: tocar una pastilla numérica; debe abrir la fuente correcta.
4. **Exportar**: al pie de la respuesta, Exportar → PDF y Word. Word debe abrir
   en Google Docs o Word sin avisos de reparación.
5. **Archivos**: traerlos y validarlos.

```powershell
& $adb shell ls /sdcard/Download
& $adb pull /sdcard/Download/<archivo>.pdf evals/
& $adb pull /sdcard/Download/<archivo>.docx evals/
```

Validación del PDF (cabecera y cierre correctos):

```powershell
$b = [System.IO.File]::ReadAllBytes("evals\informe.pdf")
[System.Text.Encoding]::ASCII.GetString($b[0..7])   # debe empezar por %PDF-
[System.Text.Encoding]::ASCII.GetString($b[-8..-1]) # debe contener %%EOF
```

Validación del Word: abrir el paquete con el lector OPC de Windows (comando de
la capa 1) y comprobar que están `word/document.xml` y `word/styles.xml`.

## Criterios de aceptación

- [x] `test:local` en verde (63/63).
- [x] `eval:engine`: 0 citas sin resolver y todas las expectativas cumplidas.
- [x] `eval:docs`: 9/9, 0 citas de documento sin resolver.
- [x] `eval:report`: 10/10 en 10 páginas; 30 y 60 verificados completos
  (24.090 y 43.701 palabras, 0 secciones vacías, 0 citas inválidas).
- [x] Abstención real en preguntas sin evidencia, sin inventar fuentes.
- [x] Instalado y verificado en el teléfono: Inicio, Biblioteca y Ajustes en 0.5.1.
- [x] En 0.7.0: pestaña Documentos con las cuatro pestañas, estado vacío, sin
  aviso de base de datos (FTS5 disponible).
- [x] En 0.8.0: Inicio con el acceso a «Informe largo», Ajustes sin modo PC,
  Biblioteca con `FlatList` y la base migrada sin perder investigaciones.
- [x] En 0.9.0: checkpoint de informes en SQLite y reanudación desde la última
  sección (tablas `reports` y `report_sections`).
- [x] En 0.10.0: servicio en primer plano con notificación de progreso; el
  informe sigue con la pantalla apagada.
- [x] En 0.10.1: correcciones de la auditoría de frontend (PDF con `fullText`
  vacío, secciones duplicadas al reanudar, doble consulta en Biblioteca).
- [x] En 0.11.0: retirado el modo PC de la app; sin tokens ni URL de servidor.
- [ ] En el teléfono: adjuntar un PDF y preguntar en Documentos (requiere tocar
  el selector; HyperOS bloquea la inyección de eventos por USB).
- [ ] En el teléfono: generar un informe de 10 páginas y exportarlo (requiere
  escribir y pulsar; HyperOS bloquea la inyección de eventos por USB).
- [ ] En 0.8.1: medir palabras y páginas reales del informe de 10 páginas para
  fijar el objetivo exacto (el eval genera 7.616 palabras; el visor del teléfono
  llena ~1.000 por página y antes daba 6 páginas con 4.160).
- [ ] En el teléfono: streaming fluido, citas correctas y exportación que abre.
  Bloqueado hasta que haya clave de DeepSeek guardada en el dispositivo.

### Verificado en el dispositivo (30/10/2026, 25118PC98G · Android 16)

| Pantalla | Comprobado |
|---|---|
| Inicio | Píldora `Sin clave` con punto latón, titular a 30 px, selector `MODO · Profundo`, aviso de primer paso en tono neutro con acción de 44 dp, sugerencias |
| Biblioteca | Sin buscador ni pista de borrado con el archivo vacío; vacío centrado con tres preguntas que lanzan la investigación |
| Ajustes | Chips en latón, `0,00 US$` y `2,00 US$` con coma decimal, botones primario y secundario |

Sin verificar todavía: hoja de modos, pantalla de investigación y exportación.
Las tres necesitan la clave guardada y un toque en pantalla, y `adb shell input`
está bloqueado por HyperOS.

## Hallazgos abiertos

- **Búsquedas en español para temas técnicos.** El planificador escribe las
  consultas en el idioma del usuario, así que `quic udp` acaba trayendo
  catálogos de biblioteca (`katalog.lib.cas.cz`, `kci.go.kr`) en vez del RFC
  9000. La respuesta sale bien, pero las fuentes podrían ser canónicas.
- **Varianza de la auditoría.** Un mismo borrador puede pasar de `pass` a
  `repair` entre ejecuciones; la reparación funciona, pero el veredicto es
  sensible al muestreo del modelo.
- **Autoridad poco discriminante.** DeepSeek puntúa 4/4 tanto a `datatracker.ietf.org`
  como a un catálogo de biblioteca; el campo no sirve para preferir fuentes.
