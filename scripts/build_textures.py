"""Derive compact, palette-matched textures from CC0 Poly Haven sources.

The 1K sources live in assets/textures and are documented in docs/素材来源.md.
The web build only needs the 512px derivatives in public/textures.
"""

from pathlib import Path
from PIL import Image, ImageOps
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets" / "textures"
OUTPUT = ROOT / "public" / "textures"
OUTPUT.mkdir(parents=True, exist_ok=True)

# name: (source id, colour ramp or None to keep the photographed colour)
ASSETS = {
    "floor": ("wood_floor", ("#8f6138", "#bc905f", "#e2c497")),
    "wood": ("fine_grained_wood", ("#301b0e", "#54351f", "#7b5637")),
    "linen": ("cotton_jersey", ("#aa977e", "#cbb9a0", "#f0e5d4")),
    "grass": ("grass_ground", ("#3e5630", "#617a43", "#8fa266")),
    "paving": ("patio_tiles", ("#a4937e", "#c6b6a2", "#e0d4c1")),
    "roof": ("grey_roof_tiles_02", ("#293b37", "#48605a", "#74837c")),
    "tile": ("interior_tiles", None),
}


def rgb(hex_value: str) -> np.ndarray:
    value = hex_value.lstrip("#")
    return np.array([int(value[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def recolor(image: Image.Image, ramp: tuple[str, str, str]) -> Image.Image:
    gray = np.asarray(ImageOps.grayscale(image), dtype=np.float32)
    low, high = np.percentile(gray, [2, 98])
    value = np.clip((gray - low) / max(1, high - low), 0, 1)
    stops = [rgb(c) for c in ramp]
    left = np.where(value[..., None] <= .5, stops[0], stops[1])
    right = np.where(value[..., None] <= .5, stops[1], stops[2])
    mix = np.where(value[..., None] <= .5, value[..., None] / .5, (value[..., None] - .5) / .5)
    color = left + (right - left) * mix
    return Image.fromarray(np.clip(color, 0, 255).astype(np.uint8), "RGB")


def save(image: Image.Image, path: Path, quality: int = 88) -> None:
    image.resize((512, 512), Image.Resampling.LANCZOS).save(path, "JPEG", quality=quality, optimize=True)


def main() -> None:
    for name, (asset, ramp) in ASSETS.items():
        diffuse = Image.open(SOURCE / f"{asset}_diff.jpg")
        color = recolor(diffuse, ramp) if ramp else diffuse.convert("RGB")
        save(color, OUTPUT / f"{name}_color.jpg")
        save(Image.open(SOURCE / f"{asset}_nor.jpg"), OUTPUT / f"{name}_normal.jpg", 92)
        save(Image.open(SOURCE / f"{asset}_rough.jpg"), OUTPUT / f"{name}_rough.jpg")
        print(f"{name}: {asset} -> {OUTPUT}")


if __name__ == "__main__":
    main()
