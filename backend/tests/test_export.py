from __future__ import annotations

import io
import zipfile

PAYLOAD = {
    "format": "docx",
    "title": "Qué es QUIC y por qué importa",
    "question": "¿Qué es QUIC?",
    "markdown": (
        "## Qué es QUIC\n\n"
        "QUIC es un protocolo de transporte sobre UDP [1].\n\n"
        "- Reduce la latencia\n"
        "- Cifra por defecto\n\n"
        "> Un transporte moderno para la web.\n\n"
        "**Negrita**, *cursiva* y `código`.\n"
    ),
    "sources": [
        {
            "n": 1,
            "title": "RFC 9114 — HTTP/3",
            "url": "https://www.rfc-editor.org/rfc/rfc9114.html",
        },
        {
            "n": 2,
            "title": "RFC 9000 — QUIC",
            "url": "https://www.rfc-editor.org/rfc/rfc9000.html",
            "domain": "rfc-editor.org",
        },
    ],
    "confidence": "alta",
    "limitations": ["Solo se revisaron dos fuentes."],
    "mode": "deep",
    "language": "es",
}


def _document_xml(content: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        return archive.read("word/document.xml").decode("utf-8")


async def test_export_docx_returns_a_real_word_file(client) -> None:
    response = await client.post("/api/export", json=PAYLOAD)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    assert response.headers["content-disposition"].startswith("attachment;")
    assert ".docx" in response.headers["content-disposition"]
    assert response.content[:2] == b"PK"
    assert len(response.content) > 5000


async def test_export_docx_contains_content_and_sources(client) -> None:
    response = await client.post("/api/export", json=PAYLOAD)
    xml = _document_xml(response.content)

    assert "Qué es QUIC y por qué importa" in xml
    assert "QUIC es un protocolo de transporte" in xml
    assert "RFC 9114" in xml
    assert "https://www.rfc-editor.org/rfc/rfc9000.html" in xml
    assert "Limitaciones" in xml
    assert "Fuentes" in xml


async def test_export_docx_in_english_uses_english_labels(client) -> None:
    payload = {**PAYLOAD, "language": "en", "limitations": ["Only two sources."]}
    response = await client.post("/api/export", json=payload)
    xml = _document_xml(response.content)

    assert "RESEARCH REPORT" in xml
    assert "Sources" in xml
    assert "Limitations" in xml


async def test_export_requires_token(anon_client) -> None:
    response = await anon_client.post("/api/export", json=PAYLOAD)
    assert response.status_code == 401


async def test_export_rejects_unknown_format(client) -> None:
    response = await client.post("/api/export", json={**PAYLOAD, "format": "pdf"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"


async def test_export_validates_markdown_presence(client) -> None:
    payload = {key: value for key, value in PAYLOAD.items() if key != "markdown"}
    response = await client.post("/api/export", json=payload)
    assert response.status_code == 422
