# Sistema de diseño — Atalaya

**Dirección:** editorial, serena, precisa. Un faro sobre el territorio, no un juguete.
Estructura **Material 3** (Android), identidad propia: papel de archivo, tinta y latón.

- Base: `mm-material-3-design` (tokens, tipografía, color, forma, estados).
- Criterio y revisión: `ui-ux-pro`.
- Implementación: `react-native-expo`.

## 1. Principios

1. **La respuesta es la protagonista.** El cromo desaparece; el texto manda.
2. **Un solo acento: latón.** Verde verdigris solo para estados de confianza/verificación.
3. **Silencio visual.** Sin degradados decorativos, sin sombras duras, sin ruido.
4. **Progreso honesto.** Cada etapa del pipeline se ve; el borrador se marca como no verificado.
5. **Legibilidad primero.** 16sp mínimo, medida 45–75 caracteres, interlineado 1.5.

## 2. Color (roles M3, no hex sueltos)

### Tema oscuro (principal)

| Rol | Hex | Uso |
|---|---|---|
| `primary` | `#D9B26F` | acciones principales, etapa activa, citas |
| `onPrimary` | `#241A0A` | texto sobre latón |
| `primaryContainer` | `#4A3A1E` | chips de cita, selección suave |
| `onPrimaryContainer` | `#F3DDB4` | texto sobre contenedor |
| `secondary` | `#A8C3BC` | verificación / confianza alta |
| `onSecondary` | `#0B211D` | — |
| `secondaryContainer` | `#243B36` | chip de modo seleccionado |
| `onSecondaryContainer` | `#C6E3DB` | — |
| `tertiary` | `#B9C4D6` | enlaces y metadatos |
| `error` | `#F2B8B5` | errores |
| `onError` | `#3B0908` | — |
| `errorContainer` | `#5C1A1A` | banners de error |
| `background` | `#0E1113` | fondo de app |
| `surface` | `#0E1113` | — |
| `surfaceContainerLowest` | `#0A0C0D` | zonas hundidas |
| `surfaceContainerLow` | `#14181A` | tarjetas de fuente |
| `surfaceContainer` | `#191E20` | campos de búsqueda |
| `surfaceContainerHigh` | `#1F2528` | hojas y menús |
| `surfaceContainerHighest` | `#262D30` | elementos flotantes |
| `onSurface` | `#E9E5DC` | texto principal |
| `onSurfaceVariant` | `#B4B0A6` | texto secundario |
| `outline` | `#6E6A61` | bordes fuertes |
| `outlineVariant` | `#3A3733` | divisores |

### Tema claro

| Rol | Hex |
|---|---|
| `primary` | `#7A5A20` |
| `onPrimary` | `#FFFFFF` |
| `primaryContainer` | `#F5E3BE` |
| `onPrimaryContainer` | `#2A1F08` |
| `secondary` | `#3F6B62` |
| `secondaryContainer` | `#C9E6DF` |
| `background` / `surface` | `#FBF8F1` |
| `surfaceContainerLow` | `#F5F1E8` |
| `surfaceContainer` | `#EFEAE0` |
| `onSurface` | `#1B1A17` |
| `onSurfaceVariant` | `#5E5A51` |
| `outlineVariant` | `#D8D1C4` |

Regla: nunca `#000` ni `#FFF` puros. Elevación por color de superficie, no por sombra.

## 3. Tipografía

| Rol | Fuente | Tamaño / línea | Peso |
|---|---|---|---|
| Display Small | serif | 36 / 44 | 400 |
| Headline Medium | serif | 28 / 36 | 400 |
| Headline Small | serif | 24 / 32 | 500 |
| Title Large | sans | 22 / 28 | 500 |
| Title Medium | sans | 16 / 24 | 500 |
| Body Large | sans | 16 / 24 | 400 |
| Body Medium | sans | 14 / 20 | 400 |
| Label Large | sans | 14 / 20 | 500 |
| Label Medium | sans | 12 / 16 | 500 |

- Serif: `Noto Serif` del sistema (`fontFamily: 'serif'` en Android).
- Sans: `Roboto` del sistema.
- Más adelante se puede empaquetar `Fraunces` para titulares; no en el MVP.
- Permitir escalado de fuente del sistema; nunca fijar `allowFontScaling={false}`.

## 4. Espaciado (rejilla 4/8)

| Token | dp |
|---|---|
| `space1` | 4 |
| `space2` | 8 |
| `space3` | 12 |
| `space4` | 16 |
| `space5` | 24 |
| `space6` | 32 |
| `space7` | 40 |
| `space8` | 48 |

- Márgenes de pantalla en móvil: **16**.
- Separación entre secciones: **24–32**.
- Dentro de tarjetas: **16**.
- Área táctil mínima: **48**.

## 5. Forma

| Token | Radio | Uso |
|---|---|---|
| `xs` | 4 | snackbars, campos densos |
| `sm` | 8 | imágenes, chips de cita |
| `md` | 12 | tarjetas |
| `lg` | 16 | hojas |
| `xl` | 28 | FAB, bottom sheet |
| `full` | 999 | botones, chips de modo, buscador |

## 6. Componentes clave

**Buscador (Home)** — 56dp de alto, `surfaceContainer`, radio `full`, icono de lupa 24,
placeholder `onSurfaceVariant`, botón de enviar 48dp con `primary`. Al escribir, el
borde pasa a `primary` (2dp).

**Chips de modo** — 32dp visibles + área táctil 48; seleccionado
`secondaryContainer` + `onSecondaryContainer`; no seleccionado `outlineVariant`.
Etiquetas desde `/api/config`.

**Tarjeta de fuente** — `surfaceContainerLow`, radio 12, padding 16, favicon 20,
título `Title/M` 2 líneas, dominio `Label/M` en `onSurfaceVariant`, chevron.
Número de cita `n` en un cuadrado 24 con `primaryContainer`.

**Chip de cita inline** — píldora 20–24dp, `primaryContainer`, número en
`onPrimaryContainer`, margen 2. Al pulsar: resalta la fuente o la abre.

**Línea de etapas** — 4 pasos (Planificar, Buscar, Leer, Verificar). Punto 8dp;
completado `secondary`, activo `primary` con pulso suave, pendiente `outlineVariant`.
Texto `Label/M`. Nunca mostrar el razonamiento interno, solo "analizando…".

**Respuesta** — Markdown con `Body/L` (16/24), títulos en serif, bloques de cita con
borde izquierdo 2dp `primary`. Las citas `[n]` se transforman en chips.

**Feedback** — dos iconos (👍/👎) 48dp a la derecha del título de la respuesta; tras
enviar, se sustituyen por "Gracias".

**Borrador no verificado** — banner discreto sobre el texto: "Verificando fuentes…"
con `secondaryContainer`; desaparece al llegar `audit`/`done`.

## 7. Movimiento

- Duración 150–300 ms, `ease-out`; entrada de contenido 200 ms.
- Solo `transform` y `opacity`.
- Streaming de texto: sin animación por token; el texto aparece tal cual.
- Etapa activa: pulso de opacidad 0.6→1 cada 1.2 s.
- Respetar `AccessibilityInfo.isReduceMotionEnabled`.

## 8. Mapa de pantallas

| Pantalla | Acción primaria | Estados |
|---|---|---|
| **Inicio** | preguntar | vacío (sugerencias), historial, error de conexión |
| **Investigación** | leer respuesta | etapas, borrador, verificado, abstención, error, reintento |
| **Fuente** (modal) | leer / abrir original | cargando, contenido, expirado (abrir URL) |
| **Biblioteca** | retomar | vacío, lista, búsqueda |
| **Ajustes** | configurar | URL, token, idioma (es/en), modo por defecto, conexión |

Navegación: barra inferior de 3 destinos (Investigar, Biblioteca, Ajustes) + pantalla
de investigación a pantalla completa. En tablets, lista-detalle.

## 9. Accesibilidad

- Contraste verificado en ambos temas.
- `accessibilityLabel` en todo icono sin texto.
- Orden de foco lógico; el botón atrás de Android vuelve a Inicio, no cierra la app.
- Fuente escalable; probar a 200 %.
- No transmitir información solo por color: las etapas llevan icono/etiqueta.

## 10. Revisión antes de dar una pantalla por terminada

1. ¿Hay una sola acción primaria?
2. ¿Todo el espaciado está en la rejilla 4/8?
3. ¿Los 5 estados están diseñados?
4. ¿Contraste y área táctil cumplen?
5. ¿Funciona a 320dp de ancho y con fuente al 200 %?
6. ¿Se respeta "reducir movimiento"?
7. ¿El texto se lee sin esfuerzo?
