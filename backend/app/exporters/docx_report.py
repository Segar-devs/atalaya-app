"""Generación del informe en .docx (Word real, editable).

Sin dependencias del sistema: `python-docx` es Python puro. El documento respeta
la identidad de Atalaya (titulares serif, latón, papel cálido) y conserva las
citas `[n]` para que coincidan con las fuentes listadas al final.
"""

from __future__ import annotations

import io
import re
from datetime import UTC, datetime

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

from .models import ExportRequest, ExportSource

BRASS = RGBColor(0x7A, 0x5A, 0x20)
MUTED = RGBColor(0x5E, 0x5A, 0x51)
INK = RGBColor(0x1B, 0x1A, 0x17)

TEXT = {
    "es": {
        "kicker": "ATALAYA · INFORME DE INVESTIGACIÓN",
        "question": "Pregunta",
        "limitations": "Limitaciones",
        "sources": "Fuentes",
        "mode": "Modo",
        "confidence": "Confianza",
        "footer": "Generado con Atalaya",
        "modes": {
            "quick": "rápido",
            "deep": "profundo",
            "academic": "académico",
            "news": "noticias",
        },
        "confidence_labels": {"alta": "alta", "media": "media", "baja": "baja"},
    },
    "en": {
        "kicker": "ATALAYA · RESEARCH REPORT",
        "question": "Question",
        "limitations": "Limitations",
        "sources": "Sources",
        "mode": "Mode",
        "confidence": "Confidence",
        "footer": "Generated with Atalaya",
        "modes": {
            "quick": "quick",
            "deep": "deep",
            "academic": "academic",
            "news": "news",
        },
        "confidence_labels": {"alta": "high", "media": "medium", "baja": "low"},
    },
}

_LINK_RE = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
_INLINE_RE = re.compile(r"(\*\*.+?\*\*|(?<!\*)\*[^*]+?\*|`[^`]+?`|\[[^\]]+\]\(https?://[^)\s]+\))")


def build_docx_report(data: ExportRequest) -> bytes:
    strings = TEXT[data.language]
    created = data.created_at or datetime.now(UTC)
    if data.language == "es":
        date_label = created.astimezone(UTC).strftime("%d/%m/%Y")
    else:
        date_label = created.astimezone(UTC).strftime("%Y-%m-%d")

    doc = Document()
    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.4)
    section.right_margin = Cm(2.4)

    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.35

    for style_name in ("Heading 1", "Heading 2", "Heading 3"):
        style = doc.styles[style_name]
        style.font.name = "Georgia"
        style.font.color.rgb = BRASS
    doc.styles["Heading 1"].font.size = Pt(22)
    doc.styles["Heading 2"].font.size = Pt(15)
    doc.styles["Heading 3"].font.size = Pt(12.5)

    doc.core_properties.title = data.title
    doc.core_properties.author = "Atalaya"
    doc.core_properties.subject = data.question
    doc.core_properties.comments = "Informe de investigación generado por Atalaya"

    # Cabecera de marca
    kicker = doc.add_paragraph()
    run = kicker.add_run(strings["kicker"])
    run.font.size = Pt(8.5)
    run.font.bold = True
    run.font.color.rgb = MUTED

    doc.add_heading(data.title, level=1)

    meta = doc.add_paragraph()
    meta_text = (
        f"{date_label}  ·  {strings['mode']}: {strings['modes'][data.mode]}"
        f"  ·  {strings['confidence']}: {strings['confidence_labels'][data.confidence]}"
    )
    run = meta.add_run(meta_text)
    run.font.size = Pt(9)
    run.font.color.rgb = MUTED
    _rule(doc)

    label = doc.add_paragraph()
    run = label.add_run(strings["question"].upper())
    run.font.size = Pt(8.5)
    run.font.bold = True
    run.font.color.rgb = MUTED
    question = doc.add_paragraph()
    run = question.add_run(data.question)
    run.font.italic = True
    run.font.size = Pt(11)

    _render_markdown(doc, data.markdown)

    if data.limitations:
        doc.add_heading(strings["limitations"], level=2)
        for item in data.limitations:
            paragraph = doc.add_paragraph(style="List Bullet")
            _add_inline(paragraph, item)

    if data.sources:
        doc.add_heading(strings["sources"], level=2)
        for source in sorted(data.sources, key=lambda item: item.n):
            _add_source(doc, source)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer.add_run(f"{strings['footer']}  ·  {date_label}")
    run.font.size = Pt(8)
    run.font.color.rgb = MUTED

    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


# --------------------------------------------------------------------------
# Markdown -> Word
# --------------------------------------------------------------------------
def _render_markdown(doc, markdown: str) -> None:
    paragraph_buffer: list[str] = []

    def flush() -> None:
        if paragraph_buffer:
            paragraph = doc.add_paragraph()
            _add_inline(paragraph, " ".join(paragraph_buffer))
            paragraph_buffer.clear()

    for raw_line in markdown.splitlines():
        line = raw_line.strip()
        if not line:
            flush()
            continue
        if line.startswith("### "):
            flush()
            doc.add_heading(line[4:], level=3)
        elif line.startswith("## "):
            flush()
            doc.add_heading(line[3:], level=2)
        elif line.startswith("# "):
            flush()
            doc.add_heading(line[2:], level=1)
        elif line in {"---", "***"}:
            flush()
            _rule(doc)
        elif re.match(r"^[-*]\s+", line):
            flush()
            paragraph = doc.add_paragraph(style="List Bullet")
            _add_inline(paragraph, re.sub(r"^[-*]\s+", "", line))
        elif re.match(r"^\d+\.\s+", line):
            flush()
            paragraph = doc.add_paragraph(style="List Number")
            _add_inline(paragraph, re.sub(r"^\d+\.\s+", "", line))
        elif line.startswith("> "):
            flush()
            paragraph = doc.add_paragraph(style="Intense Quote")
            _add_inline(paragraph, line[2:])
        else:
            paragraph_buffer.append(line)

    flush()


def _add_inline(paragraph, text: str) -> None:
    for token in _INLINE_RE.split(text):
        if not token:
            continue
        link = _LINK_RE.fullmatch(token)
        if link:
            _add_hyperlink(paragraph, link.group(2), link.group(1))
        elif token.startswith("**") and token.endswith("**"):
            run = paragraph.add_run(token[2:-2])
            run.bold = True
        elif token.startswith("`") and token.endswith("`"):
            run = paragraph.add_run(token[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(9.5)
        elif token.startswith("*") and token.endswith("*") and len(token) > 2:
            run = paragraph.add_run(token[1:-1])
            run.italic = True
        else:
            paragraph.add_run(token)


def _add_source(doc, source: ExportSource) -> None:
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.left_indent = Cm(0.7)
    paragraph.paragraph_format.first_line_indent = Cm(-0.7)
    paragraph.paragraph_format.space_after = Pt(4)

    number = paragraph.add_run(f"[{source.n}]  ")
    number.bold = True
    number.font.color.rgb = BRASS

    paragraph.add_run(f"{source.title.strip()} — ")
    _add_hyperlink(paragraph, source.url, source.url)


def _add_hyperlink(paragraph, url: str, text: str) -> None:
    part = paragraph.part
    rel_id = part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), rel_id)

    run = OxmlElement("w:r")
    properties = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "7A5A20")
    properties.append(color)
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    properties.append(underline)
    size = OxmlElement("w:sz")
    size.set(qn("w:val"), "18")
    properties.append(size)
    run.append(properties)

    text_node = OxmlElement("w:t")
    text_node.text = text
    text_node.set(qn("xml:space"), "preserve")
    run.append(text_node)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def _rule(doc) -> None:
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(4)
    paragraph.paragraph_format.space_after = Pt(10)
    properties = paragraph._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), "D8D1C4")
    borders.append(bottom)
    properties.append(borders)
