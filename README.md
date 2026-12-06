# Atalaya

**[English](README.md)** · [Español](README.es.md)

**AI-powered research app for Android.** It plans, searches, reads, writes and
**verifies every claim against its sources** — and refuses to answer when there is
no evidence.

> If it is not in the sources, it is not stated.

Built with React Native + Expo + TypeScript. The research engine runs **on the phone**
and calls the LLM directly: no server, no account, no data leaving the device.

---

## What it solves

| Problem | How Atalaya handles it |
|---|---|
| Chatbots invent facts | Every answer is checked against the fetched sources; unsupported claims are flagged |
| "Where did this come from?" | Inline citations `[n]`, clickable, with the source text stored locally |
| Research takes hours | Plan → search → read → write → verify in one pass, streamed live |
| No signal, no notes | History, cache and reports live in SQLite on the phone |

---

## Screenshots

| Home | Modes | Long report |
|---|---|---|
| ![Home](docs/screenshots/01-inicio.png) | ![Modes](docs/screenshots/02-modos.png) | ![Long report](docs/screenshots/03-informe-largo.png) |

| Settings | API key | Library |
|---|---|---|
| ![Settings](docs/screenshots/04-ajustes.png) | ![Key](docs/screenshots/05-clave.png) | ![Library](docs/screenshots/06-biblioteca.png) |

| Documents |
|---|
| ![Documents](docs/screenshots/07-documentos.png) |

---

## Features

- **Research**: streaming by stages, planned queries, sources, clickable citations,
  confidence, limitations and follow-up questions.
- **Long reports**: 10, 30 or 60 pages with table of contents and bibliography,
  resumable section by section.
- **Library**: local history, search and filters by confidence.
- **Documents**: extract and analyse text from your own files.
- **Export**: PDF and Word generated **on the phone**.
- **Settings**: API key stored in the device keychain, daily budget, language, default mode.
- **Modes**: quick, deep, academic and news, each with its own retrieval and verification policy.

---

## Stack

| Part | Technology |
|---|---|
| App | React Native 0.88 + Expo SDK 58 + TypeScript |
| Navigation | Expo Router |
| UI | Material 3 tokens, Reanimated |
| Local data | SQLite (`expo-sqlite`) |
| Secrets | `expo-secure-store` |
| Engine | DeepSeek API (chat, search, fetch) |
| Legacy backend | FastAPI + Pydantic (reference and tests only) |

---

## Run it

```bash
cd mobile
npm install
npx expo start        # Expo Go or emulator
npm run typecheck
npm run test:local    # 63 tests, no network, no API spend
```

APK builds are local and **not published in the repository**:

```bash
cd mobile
./scripts/build_apk.ps1
```

---

## Tests

| Layer | Command | Count |
|---|---|---|
| App logic (parser, PDF, DOCX, engine policies) | `npm run test:local` | 63 |
| Legacy backend | `pytest` in `backend/` | 74 |
| Real engine (costs API credit) | `npm run eval:engine` | manual |

---

## Security

- The API key lives only in `expo-secure-store`; never in code, `.env` or the APK.
- No server in the app path: the phone talks to the model provider directly.
- History and cache stay in local SQLite.
- No telemetry.

---

## License

Proprietary. Copyright © 2026 Segar Devs. All rights reserved.
Reading and evaluation allowed; use, copying, modification or distribution without
written permission is not. See [LICENSE](LICENSE).
