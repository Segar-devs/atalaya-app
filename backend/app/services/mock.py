"""Cliente simulado: permite construir y probar la app sin API key.

Implementa la misma interfaz que DeepSeekClient. No es un mock tonto de tests:
devuelve fuentes realistas y un texto con citas válidas para que el móvil se
pueda desarrollar de verdad (streaming, estados, fuentes, errores).
"""

from __future__ import annotations

import asyncio
import json
from typing import Any

from ..config import Settings

_SOURCES: list[dict[str, Any]] = [
    {
        "title": "Cómo funcionan los motores de búsqueda con RAG",
        "url": "https://www.example.org/rag-search-engines",
        "site_name": "Example Research",
        "snippet": (
            "Un pipeline de investigación combina búsqueda web, extracción de "
            "contenido, ranking y síntesis con citas verificables."
        ),
        "content": (
            "Los sistemas de respuesta aumentada por recuperación (RAG) separan "
            "la búsqueda de la generación. Primero se recuperan documentos, luego "
            "se seleccionan los más relevantes y finalmente un modelo redacta una "
            "respuesta usando únicamente esos documentos. La ventaja frente a un "
            "chat sin recuperación es que cada afirmación puede rastrearse a una "
            "fuente concreta. Los pipelines modernos añaden una etapa de "
            "verificación posterior que comprueba si las afirmaciones del borrador "
            "están respaldadas por el texto recuperado."
        ),
        "authority": 3,
        "rerank_score": 2.4,
        "date": "2026-08-14T00:00:00+00:00",
    },
    {
        "title": "Evaluación de la fidelidad en respuestas con citas",
        "url": "https://journal.example.net/citation-fidelity",
        "site_name": "Example Journal",
        "snippet": (
            "Medir la cobertura de citas y la tasa de afirmaciones no respaldadas "
            "es más informativo que evaluar la fluidez del texto."
        ),
        "content": (
            "La fidelidad de una respuesta con citas se mide con tres indicadores: "
            "cobertura de citas (proporción de afirmaciones factuales que llevan "
            "una cita válida), tasa de afirmaciones no respaldadas (afirmaciones "
            "que la fuente citada no sostiene) y calibración de la abstención "
            "(capacidad del sistema de no responder cuando no hay evidencia). "
            "Los estudios coinciden en que pedir al modelo que cite sin verificar "
            "después produce citas plausibles pero a veces inexactas, por lo que "
            "la verificación automática es necesaria."
        ),
        "authority": 4,
        "rerank_score": 2.1,
        "date": "2026-05-02T00:00:00+00:00",
    },
    {
        "title": "Diseño por contrato aplicado a pipelines de lenguaje",
        "url": "https://engineering.example.com/design-by-contract-llm",
        "site_name": "Example Engineering",
        "snippet": (
            "Definir precondiciones y postcondiciones entre etapas convierte fallos "
            "silenciosos en errores detectables antes de llegar al usuario."
        ),
        "content": (
            "El diseño por contrato propone que cada componente declare qué "
            "necesita para funcionar y qué garantiza al terminar. En un pipeline "
            "de lenguaje esto se traduce en esquemas tipados por etapa. Si la "
            "etapa de planificación devuelve consultas duplicadas o demasiado "
            "largas, el contrato falla y el pipeline se detiene. La ventaja no es "
            "solo la robustez: también hace observable el comportamiento del "
            "sistema, porque cada transición deja un artefacto validable."
        ),
        "authority": 3,
        "rerank_score": 2.0,
        "date": "2026-03-20T00:00:00+00:00",
    },
    {
        "title": "Búsqueda web en tiempo real para agentes",
        "url": "https://docs.example.io/realtime-web-search",
        "site_name": "Example Docs",
        "snippet": (
            "La frescura de los resultados importa más que el tamaño del modelo en "
            "preguntas sobre hechos recientes."
        ),
        "content": (
            "En preguntas sobre hechos recientes, la calidad de la recuperación "
            "explica más varianza que el modelo generador. Un modelo pequeño con "
            "buenas fuentes supera a un modelo grande que responde de memoria. Por "
            "eso los asistentes de investigación priorizan la búsqueda, el filtrado "
            "por fecha y la lectura del contenido completo de las páginas."
        ),
        "authority": 2,
        "rerank_score": 1.8,
        "date": "2026-09-01T00:00:00+00:00",
    },
]

_ANSWER = """## Qué hace un motor de investigación tipo Perplexity

Un asistente de investigación no responde de memoria: **primero busca, luego lee y
solo después redacta** [1]. Esa separación es la que permite que cada afirmación
tenga un dueño verificable.

El pipeline típico tiene cinco etapas: descomposición de la pregunta en varias
búsquedas, recuperación de resultados, lectura del contenido completo de las mejores
fuentes, ranking por relevancia y autoridad, y síntesis con citas [1][3]. En
preguntas sobre hechos recientes, la calidad de la recuperación pesa más que el
tamaño del modelo [4].

### Por qué las citas no bastan por sí solas

Pedirle al modelo que cite sin verificar produce citas plausibles pero a veces
inexactas [2]. La defensa real es una etapa de verificación posterior: se comprueba
si cada afirmación está sostenida por el texto de la fuente citada y, si no lo está,
se repara o se abstiene [2][3].

### Qué mide si el sistema funciona

- **Cobertura de citas**: porcentaje de afirmaciones factuales con cita válida [2].
- **Tasa de no respaldadas**: afirmaciones que la fuente no sostiene [2].
- **Abstención correcta**: no inventar cuando no hay evidencia [3].

> Esto es una respuesta **simulada** de Atalaya: sirve para probar la app sin gastar
> tokens. Con tu API key verás respuestas reales sobre fuentes reales.
"""

_FOLLOWUPS = [
    "¿Cómo se mide la tasa de afirmaciones no respaldadas?",
    "¿Qué diferencia hay entre reranking y verificación?",
    "¿Cuándo conviene que el sistema se abstenga en lugar de responder?",
]


class MockClient:
    is_mock = True

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def model_for(self, alias: str) -> str:
        return f"mock-{alias}"

    async def search(
        self,
        query: str,
        *,
        count: int = 8,
        need_content: bool = True,
        ori_question: str | None = None,
    ) -> list[dict[str, Any]]:
        await asyncio.sleep(0.35)
        results = []
        for item in _SOURCES[: min(count, 4)]:
            copy = dict(item)
            if not need_content:
                copy["content"] = ""
            results.append(copy)
        return results

    async def fetch(self, url: str) -> dict[str, Any]:
        await asyncio.sleep(0.25)
        for item in _SOURCES:
            if item["url"] == url:
                return {"title": item["title"], "content": item["content"]}
        return {"title": "", "content": ""}

    async def complete(
        self,
        messages: list[dict[str, Any]],
        *,
        model: str = "fast",
        thinking: bool = False,
        effort: str = "high",
        json_mode: bool = False,
        max_tokens: int = 2048,
        temperature: float | None = 0.2,
        purpose: str = "generic",
    ) -> str:
        await asyncio.sleep(0.2)
        if purpose == "plan":
            question = _last_user_text(messages)
            base = " ".join(question.split())[:100] or "investigación"
            return json.dumps(
                {
                    "intent": base,
                    "language": "es",
                    "queries": [
                        {"q": base, "kind": "primary", "rationale": "consulta principal"},
                        {
                            "q": f"{base} evidencia reciente",
                            "kind": "verification",
                            "rationale": "contraste",
                        },
                    ],
                    "caveats": ["respuesta simulada"],
                },
                ensure_ascii=False,
            )
        if purpose == "audit":
            return (
                '{"verdict": "pass", "unsupported": [], '
                '"notes": "modo simulado: no se audita de verdad"}'
            )
        if purpose == "followups":
            return json.dumps({"questions": _FOLLOWUPS}, ensure_ascii=False)
        return _ANSWER

    async def stream(
        self,
        messages: list[dict[str, Any]],
        *,
        model: str = "fast",
        thinking: bool = True,
        effort: str = "high",
        max_tokens: int = 8192,
        purpose: str = "answer",
    ):
        text = _ANSWER
        buffer = ""
        for char in text:
            buffer += char
            if len(buffer) >= 12:
                yield ("text", buffer)
                buffer = ""
                await asyncio.sleep(0.012)
        if buffer:
            yield ("text", buffer)
        yield ("finish", "stop")


def _last_user_text(messages: list[dict[str, Any]]) -> str:
    for message in reversed(messages):
        if message.get("role") == "user":
            content = message.get("content")
            if not isinstance(content, str):
                continue
            marker = "Pregunta del usuario:"
            if marker in content:
                return content.split(marker, 1)[1].split("\n", 1)[0].strip()
            return content
    return ""
