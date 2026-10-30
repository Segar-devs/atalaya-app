"""Genera el icono, el foreground adaptativo y el splash de Atalaya.

Se ejecuta a mano cuando cambie la identidad visual:

    uv run --with pillow python scripts/make_icon.py

Produce PNGs sin texto, reproducibles y con el mismo lenguaje que la app:
tinta, latón y un punto verdigris.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 1024
SS = 2  # supersampling para bordes suaves
BRASS = (217, 178, 111, 255)
VERDIGRIS = (168, 195, 188, 255)
INK = (14, 17, 19, 255)
WHITE = (255, 255, 255, 255)

OUT = Path(__file__).resolve().parent.parent / "assets" / "images"


def _line(draw: ImageDraw.ImageDraw, points, color, width):
    draw.line(points, fill=color, width=width, joint="curve")


def draw_mark(color=BRASS, accent=VERDIGRIS) -> Image.Image:
    canvas = SIZE * SS
    image = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    def p(x: float, y: float) -> tuple[int, int]:
        return (int(x * SS), int(y * SS))

    w = 15 * SS

    # Antena y baliza
    _line(draw, [p(512, 236), p(512, 286)], color, 10 * SS)
    r = 13 * SS
    cx, cy = p(512, 218)
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=accent)

    # Techo
    _line(draw, [p(404, 336), p(512, 272), p(620, 336)], color, w)

    # Galería
    draw.rounded_rectangle(
        [p(400, 330)[0], p(400, 330)[1], p(624, 386)[0], p(624, 386)[1]],
        radius=8 * SS,
        outline=color,
        width=w,
    )

    # Cuerpo en trapecio
    _line(draw, [p(432, 386), p(372, 748), p(652, 748), p(592, 386)], color, w)

    # Plinto
    draw.rounded_rectangle(
        [p(348, 748)[0], p(348, 748)[1], p(676, 782)[0], p(676, 782)[1]],
        radius=6 * SS,
        outline=color,
        width=w,
    )

    # Bandas interiores (se estrechan con el cuerpo)
    for y, inset in ((456, 6), (546, 10), (636, 14)):
        left = 432 - (432 - 372) * ((y - 386) / (748 - 386)) + inset
        right = 592 + (652 - 592) * ((y - 386) / (748 - 386)) - inset
        _line(draw, [p(left, y), p(right, y)], color, 8 * SS)

    # Ventanas
    for y, rr in ((470, 13), (560, 11)):
        cx, cy = p(512, y)
        draw.ellipse(
            [cx - rr * SS, cy - rr * SS, cx + rr * SS, cy + rr * SS],
            outline=color,
            width=7 * SS,
        )

    # Puerta
    draw.rounded_rectangle(
        [p(484, 686)[0], p(484, 686)[1], p(540, 748)[0], p(540, 748)[1]],
        radius=22 * SS,
        outline=color,
        width=8 * SS,
    )

    return image.resize((SIZE, SIZE), Image.LANCZOS)


def with_background(mark: Image.Image, scale: float, background=INK) -> Image.Image:
    base = Image.new("RGBA", (SIZE, SIZE), background)
    size = int(SIZE * scale)
    resized = mark.resize((size, size), Image.LANCZOS)
    offset = (SIZE - size) // 2
    base.alpha_composite(resized, (offset, offset))
    return base


def on_transparent(mark: Image.Image, scale: float) -> Image.Image:
    base = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    size = int(SIZE * scale)
    resized = mark.resize((size, size), Image.LANCZOS)
    offset = (SIZE - size) // 2
    base.alpha_composite(resized, (offset, offset))
    return base


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    mark = draw_mark()
    monochrome_mark = draw_mark(color=WHITE, accent=WHITE)

    with_background(mark, 0.86).save(OUT / "icon.png")
    on_transparent(mark, 0.64).save(OUT / "adaptive-foreground.png")
    on_transparent(monochrome_mark, 0.64).save(OUT / "adaptive-monochrome.png")
    on_transparent(mark, 0.78).save(OUT / "splash-icon.png")

    print("Iconos generados en", OUT)


if __name__ == "__main__":
    main()
