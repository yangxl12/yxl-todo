"""Generate the local brand, browser and installed-app PNGs. Requires Pillow."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
BLUE = "#354bd9"
WHITE = "#ffffff"
LIME = "#c9f271"


def draw_mark(size: int, maskable: bool = False) -> Image.Image:
    canvas = Image.new("RGBA", (1024, 1024), BLUE if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    def scaled(points):
        return [tuple(round(coordinate * 10.24) for coordinate in point) for point in points]

    if not maskable:
        draw.rounded_rectangle((0, 0, 1023, 1023), radius=234, fill=BLUE)

    draw.polygon(scaled([(45, 20), (52, 38), (70, 45), (52, 52),
                         (45, 70), (38, 52), (20, 45), (38, 38)]), fill=WHITE)
    draw.ellipse((656, 656, 794, 794), fill=LIME)
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    draw_mark(96).save(ROOT / "src/assets/brand-mark.png", optimize=True)
    for filename, size in [
        ("favicon-32.png", 32),
        ("apple-touch-icon.png", 180),
        ("pwa-192x192.png", 192),
        ("pwa-512x512.png", 512),
        ("pwa-maskable-512x512.png", 512),
    ]:
        draw_mark(size, maskable="maskable" in filename).save(ROOT / "public" / filename, optimize=True)
