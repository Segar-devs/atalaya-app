# Atalaya

[English](README.md) · **Español**

App Android de investigación web con **DeepSeek**. Planifica, busca, lee, redacta y
**verifica con citas**; si no hay evidencia, se abstiene.

> Si no está en las fuentes, no se afirma.

Construida con **React Native + Expo + TypeScript**, con el motor corriendo en el
propio teléfono. El backend FastAPI se conserva como referencia (legado), pero la
app **no depende de ningún servidor**.

---

## 🧭 Cómo funciona

```
Pregunta
   → Planificar      (1-5 consultas)
   → Buscar          (herramientas de DeepSeek)
   → Leer            (texto de las fuentes)
   → Redactar        (streaming por etapas)
   → Verificar       (cada afirmación contra las fuentes)
   → Abstenerse      (si no hay evidencia)
   → Entregar        (respuesta + citas + confianza)
```

El motor emite eventos tipados (`stage`, `plan`, `sources`, `delta`, `thinking`,
`reset`, `cached`, `audit`, `done`, `error`) que la UI consume en tiempo real.

## 📱 Un solo modo: directo

| Componente | Dónde vive |
|---|---|
| Motor de investigación | `mobile/src/lib/engine/` |
| Clave de DeepSeek | `expo-secure-store` (cifrada en el teléfono) |
| Historial, caché e informes | SQLite local |
| Servidor | **Ninguno** en el camino de la app |

La app llama directamente a DeepSeek. La clave nunca se incluye en el APK ni en
el repositorio.

## ✨ Funcionalidad

- **Inicio**: buscador, modos, sugerencias, recientes y estado del motor.
- **Investigación**: streaming por lotes, etapas, fuentes, citas pulsables,
  verificación, limitaciones y seguimiento.
- **Informe largo**: 10, 30 o 60 páginas con índice y bibliografía, reanudable.
- **Biblioteca**: historial local, búsqueda y filtros por confianza.
- **Documentos**: análisis de documentos y extracción de texto.
- **Exportación**: PDF y Word generados en el teléfono.
- **Ajustes**: clave, límite de gasto, idioma y modo por defecto.

---

## 🛠️ Stack

| Parte | Tecnología |
|---|---|
| App | React Native 0.88 + Expo SDK 58 + TypeScript |
| Navegación | Expo Router |
| UI | Material 3 (tokens propios), React Native Reanimated |
| Datos locales | SQLite (`expo-sqlite`) |
| Secretos | `expo-secure-store` |
| Motor | DeepSeek API (chat, search, fetch) |
| Backend (legado) | FastAPI + Pydantic + httpx + python-docx |

---

## 📁 Estructura

```
atalaya-app/
├── mobile/                 # App Android (Expo + React Native + TypeScript)
│   ├── src/app/            # Rutas: inicio, investigación, biblioteca, ajustes…
│   ├── src/lib/engine/     # Motor: planificador, retriever, sintetizador, auditor
│   ├── src/components/     # Sistema visual y componentes
│   ├── web-shims/          # Shims para la vista previa web (no afectan Android)
│   └── scripts/            # Pruebas, evals y compilación del APK
├── docs/                   # Arquitectura, motor, diseño, pruebas, API legada
│   └── screenshots/        # Capturas de la app
├── backend/                # FastAPI (legado): referencia y tests
└── README.md
```

---

## 🖼️ Capturas

| Inicio | Modos | Informe largo |
|---|---|---|
| ![Inicio](docs/screenshots/01-inicio.png) | ![Modos](docs/screenshots/02-modos.png) | ![Informe largo](docs/screenshots/03-informe-largo.png) |

| Ajustes | Clave | Biblioteca |
|---|---|---|
| ![Ajustes](docs/screenshots/04-ajustes.png) | ![Clave](docs/screenshots/05-clave.png) | ![Biblioteca](docs/screenshots/06-biblioteca.png) |

| Documentos |
|---|
| ![Documentos](docs/screenshots/07-documentos.png) |

---

## 🚀 Desarrollo

### Requisitos

- Node 24+
- Android 8+ (arm64) para el teléfono
- Una clave de DeepSeek ([platform.deepseek.com](https://platform.deepseek.com/api_keys))

### App

```powershell
cd mobile
npm install
npx expo start          # Expo Go o emulador
npm run typecheck
```

### APK

El APK **no se incluye en el repositorio**. Se compila localmente:

```powershell
cd mobile
.\scripts\build_apk.ps1
# genera builds/atalaya-<version>-arm64.apk
adb install -r "builds\atalaya-0.11.0-arm64.apk"
```

Guía completa: [`mobile/BUILD_ANDROID.md`](mobile/BUILD_ANDROID.md).

### Vista previa web (opcional)

La app puede renderizarse en el navegador para revisar la UI:

```powershell
cd mobile
npx expo start --web
```

Los shims de `mobile/web-shims/` permiten que los módulos nativos no rompan la
versión web. **No afectan la app Android.**

### Clave

Abre **Ajustes**, pega la clave, guarda y pulsa **Probar conexión**. Se guarda
cifrada en el teléfono.

---

## 🧪 Pruebas

### App (sin red, sin saldo)

```powershell
cd mobile
npm run typecheck
npm run test:local      # 63 pruebas
```

Cubre parser de Markdown, streaming, PDF, `.docx`, formato y políticas del motor.

### Motor real (consume saldo)

```powershell
cd mobile
$env:DEEPSEEK_API_KEY = "sk-..."
npm run eval:engine     # preguntas reales; informe en evals/
```

### Backend (legado)

```powershell
cd backend
uv sync
uv run pytest -q        # 74 pruebas
uv run ruff check .
```

---

## 🔐 Seguridad y privacidad

| Medida | Detalle |
|---|---|
| Clave de DeepSeek | Solo en `expo-secure-store`; nunca en código, `.env` del repo ni APK |
| Datos | Historial y caché en SQLite local; no hay servidor |
| Secretos | `.env` y `backend/.env` ignorados por Git |
| Backend legado | Token compartido, rate limit, tope de gasto y errores sin fugas |
| Evals | Leen `DEEPSEEK_API_KEY` de una variable de entorno, no del repositorio |

---

## 📚 Documentación

- [Arquitectura](docs/arquitectura.md)
- [Motor local](docs/motor-local.md)
- [Sistema de diseño](docs/diseno.md)
- [Pruebas](docs/pruebas.md)
- [Auditoría del backend](docs/auditoria-backend.md)
- [Mejoras propuestas](docs/mejoras.md)
- [Contrato HTTP legado](docs/api.md)

---

## 📈 Roadmap

- [x] App autónoma (motor directo, sin PC)
- [x] Exportación PDF y Word en el teléfono
- [x] Informes largos reanudables
- [x] Capturas y documentación
- [ ] Ampliar evals a 15 preguntas
- [ ] Tema claro
- [ ] Sincronización opcional entre dispositivos

---

## 🔗 Repositorio

<https://github.com/Segar-devs/atalaya-app>

---


## Licencia

Propietaria. Copyright © 2026 Segar Devs. Todos los derechos reservados.
Se permite leer y evaluar el código; no se autoriza su uso, copia, modificación ni distribución sin permiso escrito.
Ver [LICENSE](LICENSE).
