"""Draws the extension icons (16, 32, 48, 128 px) into icons/.

A big screen with a small window popping out of its corner. Drawn at 512 px and
scaled down, so the small sizes stay smooth. Needs Pillow: pip install pillow
"""

from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 512
BACKGROUND = (79, 70, 229)      # indigo
WHITE = (255, 255, 255)
OUT = Path(__file__).resolve().parent.parent / "icons"


def draw() -> Image.Image:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([16, 16, SIZE - 16, SIZE - 16], radius=112, fill=BACKGROUND)
    # The screen.
    d.rounded_rectangle([96, 128, 416, 368], radius=28, outline=WHITE, width=34)
    # The pop-out window, overlapping the screen's corner.
    d.rounded_rectangle([256, 256, 456, 400], radius=22, fill=BACKGROUND)
    d.rounded_rectangle([276, 272, 440, 384], radius=16, fill=WHITE)
    return img


def main() -> None:
    OUT.mkdir(exist_ok=True)
    big = draw()
    for size in (16, 32, 48, 128):
        big.resize((size, size), Image.LANCZOS).save(OUT / f"icon{size}.png")
        print(f"icons/icon{size}.png")


if __name__ == "__main__":
    main()
