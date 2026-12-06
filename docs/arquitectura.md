# Arquitectura de Atalaya

**Arquitectura dirigida por contratos con verificación de evidencia.**

> **Estado (0.11.0):** todo el motor corre en el teléfono. Este documento describe
> el pipeline por contratos; la implementación viva está en
> `mobile/src/lib/engine/`. La carpeta `backend/` es **legado**: se conserva como
> referencia y para sus pruebas en Python, pero la app no la usa.

Un pipeline de investigación no falla por el prompt: falla por las transiciones entre
etapas. Aquí cada transición es un contrato tipado, y el sistema prefiere abstenerse
antes que inventar.

```
                 ┌──────────────┐
   pregunta ───► │ 1 Planificar │  contrato 2: ResearchPlan
                 └──────┬───────┘
                        ▼
                 ┌──────────────┐
                 │ 2 Buscar     │  Search API (en paralelo)
                 └──────┬───────┘
                        ▼
                 ┌──────────────┐
                 │ 3 Leer       │  Fetch API + ranking + dedupe
                 └──────┬───────┘  contrato 3: SourceSet
                        ▼
                 ┌──────────────┐
                 │ 4 Redactar   │  streaming con citas [n]
                 └──────┬───────┘  contrato 4: ResearchAnswer
                        ▼
                 ┌──────────────┐
                 │ 5 Verificar  │  contrato 5: AuditResult
                 └──────┬───────┘
                   ┌────┴─────┐
                repair      abstain
                   │           │
                   └─────┬─────┘
                         ▼
                 ┌──────────────┐
                 │ 6 Entregar   │  contrato 6: ResearchResult
                 └──────────────┘
```

## Los seis contratos

| # | Modelo | Precondición | Postcondición (se verifica) |
|---|---|---|---|
| 1 | `ResearchRequest` | Pregunta de 3–500 caracteres | Sin allowlist + denylist a la vez; espacios normalizados |
| 2 | `ResearchPlan` | Pregunta + modo | 1–5 consultas únicas, ≤128 caracteres (límite de la API) |
| 3 | `SourceSet` | Resultados de búsqueda | URL http(s) única, numeración única, toda fuente con texto |
| 4 | `ResearchAnswer` | Borrador + evidencia | Ninguna cita `[n]` sin fuente entregada |
| 5 | `AuditResult` | Respuesta + fuentes | Veredicto coherente con las afirmaciones |
| 6 | `ResearchResult` | Todo lo anterior | Confianza + limitaciones + uso; nunca borrador sin verificar |

## Invariantes del orquestador

- **I1** Sin evidencia mínima del modo → abstención, no respuesta.
- **I2** Las citas huérfanas se eliminan *antes* de construir la respuesta.
- **I3** Las fuentes se entregan únicas por URL y con tope por dominio.
- **I4** Si el auditor dicta `abstain`, se descarta el borrador ya transmitido
  (evento `reset` + abstención).
- **I5** Toda respuesta lleva confianza (`alta`/`media`/`baja`) y limitaciones.
- **I6** En el hilo solo se guardan respuestas verificadas.
- **I7** Solo se cachean resultados entregados y verificados; nunca abstenciones ni
  borradores.
- **I8** El gasto del día está acotado: si se alcanza el presupuesto, se rechaza la
  investigación antes de llamar al modelo.

## Qué evita realmente la alucinación

Los contratos no garantizan verdad; garantizan **estructura**. Las palancas reales:

1. **Evidencia antes de generar**: el redactor nunca ve la pregunta sin fuentes.
2. **Citas obligatorias**: cada afirmación factual lleva `[n]`.
3. **Saneamiento**: las citas que no resuelven se borran.
4. **Verificación post-hoc**: un modelo barato compara el borrador con las fuentes y
   marca afirmaciones no respaldadas.
5. **Reparación única**: se reescribe corrigiendo solo lo señalado.
6. **Abstención**: si el núcleo no está respaldado, se responde "no hay evidencia".

## Por qué el borrador se transmite antes de verificar

Streaming es la experiencia del producto. La alternativa (esperar la verificación y
luego transmitir) añade 5–10 segundos de pantalla congelada. Decisión: se transmite
marcado como borrador; si la verificación falla, el cliente recibe `reset` y el texto
se reemplaza. La UI debe indicar "verificando…" mientras el borrador está en pantalla.

## Orquestación por dominio

| Modo | Consultas | Fuentes | Modelo | Verificación | Tope por dominio |
|---|---|---|---|---|---|
| `quick` | 1 directa (sin LLM) | 4 | flash | no | 2 |
| `deep` | 2–4 | 8 | flash + thinking | sí + reparación | 2 |
| `academic` | 2–3 + filtros `site:` | 8 | v4-pro | sí, estricta | 2 |
| `news` | 1–2 + `after:` 7 días | 6 | flash | sí | 2 |

Los modos no son prompts distintos: son pipelines distintos (queries, presupuesto,
modelo, esfuerzo, dureza de la auditoría).

### Presupuesto de salida y thinking

Con `thinking` activado, el razonamiento consume del mismo presupuesto
(`max_tokens`) que la respuesta. Un presupuesto corto produce respuestas **vacías**
con `finish_reason=length`. Por eso cada modo define `max_output_tokens`
(3.500 en `quick`, 16.000 en `deep` y `academic`), y el orquestador trata un borrador
vacío como abstención con motivo explícito, nunca como respuesta válida.

## Eventos del motor

El motor emite eventos tipados (EngineEvent) directamente a la UI, sin red.
Los nombres se conservan por compatibilidad con la versión que usaba SSE:

`stage` · `plan` · `sources` · `delta` · `thinking` · `reset` · `audit` · `done` · `error`

El `thinking` solo informa caracteres de razonamiento, nunca el texto: el CoT no se
filtra al cliente.

## Trade-offs asumidos

| Decisión | Coste | Motivo |
|---|---|---|
| Auditoría con `flash` sin razonamiento | Algún falso positivo | 10× más barato y rápido que `v4-pro` |
| Una sola reparación | Puede quedar texto débil | Evita bucles y latencia impredecible |
| Streaming antes de verificar | Retractación visible | La espera sin feedback es peor producto |
| Solo 4 modos | Menos verticales | Crecer solo si las métricas lo piden |
| Hilos en JSON local | No escala a multiusuario | Es una app personal, no un SaaS |

## Métricas de éxito (pendientes de implementar)

1. **Cobertura de citas** ≥ 95 % de afirmaciones factuales con cita válida.
2. **No respaldadas** < 3 % según auditoría.
3. **Abstención correcta** en preguntas sin evidencia posible.

Sin estas tres cifras, "no alucina" es una opinión.
