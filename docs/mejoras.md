# Mejoras propuestas

Registro de mejoras pedidas por el usuario. Cada una se evalúa en cuatro
niveles antes de tocar código:

| Columna | Qué significa |
|---|---|
| **Viabilidad** | `sí` / `sí, con coste` / `no` |
| **Por qué** | La razón técnica o de producto, en una frase |
| **Esfuerzo** | `S` (< 1 h) · `M` (1–3 h) · `L` (media jornada o más) |
| **Depende de** | Recompilar APK, módulo nativo, coste de API, cambio de contrato… |

Criterios duros del proyecto que una mejora no puede romper:

1. La clave vive solo en `expo-secure-store`, nunca en el APK ni en Git.
2. Sin evidencia no hay respuesta; las citas siempre resuelven.
3. Las abstenciones no se cachean.
4. La app no depende de PC ni de backend (el modo PC se retiró en 0.11.0).
5. Una acción primaria por pantalla, 48 dp, 4/8 de rejilla, un solo acento.
6. Android es el único objetivo.

Una mejora es **no viable** si exige un servidor obligatorio (rompe el punto 4), si
imposibilita las citas verificables (rompe el 2), o si solo se puede hacer con
una API que no existe en DeepSeek.

---

## Lista

| # | Mejora | Viabilidad | Por qué | Esfuerzo | Depende de |
|---|---|---|---|---|---|
| 1 | Informes de 10 / 30 / 60 **páginas** (no fuentes) | Sí, con coste | Cada llamada no puede escupir 30 000 palabras: hace falta planificar secciones y redactarlas por turnos | L | Motor de informe largo + varios APK |
| 2 | Investigar también vídeos | **No** | 0 vídeos en 5 resultados y sin transcripción no hay nada que citar | — | — |
| 3 | Leer PDF que aparecen en la web | Sí | DeepSeek no acepta PDF (su API solo sube imágenes); hay que extraerlo en el teléfono | M | Módulo nativo PDFBox |
| 4 | Adjuntar documentos propios y preguntarles | Sí | Misma extracción + troceado + índice local; sin gastar búsquedas | L | Picker + extractor + FTS5 |
| 5 | Avisar cuando un punto no está en los documentos | Sí | Es la abstención actual, aplicada punto por punto | S | Va con la 4 |
| 6 | Exportar el análisis a PDF/DOCX | Sí | Los generadores ya existen | M | Va con la 4 |
| 7 | Mejorar la precisión de las búsquedas | Sí | Consultas en inglés, subpreguntas y filtros de calidad | M | — |

### Verificado en la documentación de DeepSeek (30/10/2026)

- La **Files API solo acepta imágenes** (JPEG, PNG, GIF, WebP; 64 MiB). No admite
  PDF, DOCX ni hojas de cálculo. Cualquier documento hay que extraerlo antes.
- `/v1/tools/fetch` devuelve 404 en tres PDF distintos y 25 273 caracteres en la
  misma página en HTML: la lectura web no sirve para PDF.
- Una búsqueda con «youtube» en la consulta devolvió 0 vídeos de 5 resultados.

### Tamaño real de un informe por páginas

| Informe | Palabras | Llamadas | Tiempo | Coste aprox. |
|---|---|---|---|---|
| 10 páginas | 4 000–5 000 | 4–6 | 2–3 min | $0,04 |
| 30 páginas | 12 000–15 000 | 10–14 | 5–8 min | $0,10 |
| 60 páginas | 24 000–30 000 | 18–26 | 10–18 min | $0,20 |

### Módulo Documentos · decisiones cerradas (31/10/2026)

- **Pestaña propia**, junto a Investigar, Biblioteca y Ajustes. No es un modo
  del buscador: es un módulo con su propio buscador dentro.
- **Solo documentos.** No se mezcla con la web: cada cita sale de un archivo
  adjunto, con su nombre y su página.
- **Hasta 20 documentos** adjuntos.
- Si hay documentos de temas distintos, el motor **organiza la respuesta por
  temas**: agrupa los fragmentos por documento y por asunto, y responde en el
  orden en que se pregunta. Un punto sin evidencia se marca como no encontrado.

Flujo:

1. Pestaña Documentos → adjuntar (máx. 20) → cada uno se extrae, trocea e indexa.
2. Buscador dentro de la pestaña → pregunta sobre los temas.
3. Respuesta con citas `[D2 pág. 4]`, agrupada por tema.
4. Exportar a PDF/Word y compartir.

**Implementado en 0.7.0 (31/10/2026):** pestaña con lista y tope de 20,
borrado, buscador propio, motor `docs-core` con planificación por temas,
recuperación por tema, citas `[D1 pág. 4]` validadas, abstención por tema,
resumen por documento cuando la petición es global y exportación a PDF/Word.
Verificado con `scripts/eval-docs.ts` (9/9, 0 citas inválidas).

### Informes largos · implementado en 0.8.0 (31/10/2026)

- Pantalla propia desde Inicio: 10, 30 o 60 páginas.
- Índice planificado, búsqueda global de fuentes, redacción sección a sección
  con progreso, verificación por bloque y ensamblado.
- PDF/Word con portada, índice y bibliografía.
- Si una sección no tiene evidencia se marca; si la auditoría no confirma su
  núcleo pero tiene citas, se conserva como borrador avisado.
- Verificado con `scripts/eval-report.ts`: 10 páginas → 6 secciones y 7.616
  palabras; 30 → 12 secciones y 24.090; 60 → 24 secciones y 43.701. 0 citas
  inválidas y 0 secciones vacías. El 2/11/2026 se corrigió la extensión: el
  informe de 10 páginas salía con 6 porque el objetivo era 4.500 palabras; ahora
  se calibra a **690 palabras por página**, se amplía hasta el objetivo y se
  recorta al mismo en un límite de párrafo o frase. La prueba de 10 en 0.8.3 dio
  6.864 palabras, 166 citas y 0 inválidas.

### Ajustes retirados en 0.8.0

- Se elimina el proveedor «PC (backend)» de Ajustes. La app usa siempre el motor
  directo; los ajustes con backend guardados se migran a directo al abrir.
- Vídeos y API de noticias siguen fuera de alcance: no hay transcripción que
  citar y la búsqueda de DeepSeek cubre las noticias.

### Verificado en el teléfono (31/10/2026, 0.8.0)

- Inicio con la tarjeta «Informe largo».
- Pantalla de informe con 10/30/60 páginas y estimación de tiempo y coste.
- Ajustes sin ninguna opción de PC; el motor directo y la clave siguen ahí.
- Biblioteca con `FlatList`, búsqueda, filtros y 3 investigaciones antiguas
  conservadas tras la migración de la base.



