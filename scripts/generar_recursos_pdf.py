"""Genera los recursos fijos del PDF del título (plan §3.2), a partir de la maqueta aprobada.

Salidas en recursos/pdf/: fondo.jpg (degradado, facetas, marco dorado y logo con contorno),
las fuentes en TTF (pdf-lib no lee woff2) y recursos/firmas/{profesor,director}.png (trazos decorativos).
Uso: python3 -I scripts/generar_recursos_pdf.py   (requiere Pillow, fonttools y brotli)
"""
import math
import random
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
WOFF2 = RAIZ / "recursos" / "fuentes-woff2"
SALIDA = RAIZ / "recursos" / "pdf"
FIRMAS = RAIZ / "recursos" / "firmas"
LOGO = RAIZ / "recursos" / "logo_full.png"

ANCHO, ALTO = 2200, 1700          # carta horizontal a 200 dpi
ORO = (212, 175, 106)
BLANCO = (248, 248, 250)
FUENTES = ["fraunces-latin-600-normal", "sora-latin-600-normal", "sora-latin-800-normal",
           "plus-jakarta-sans-latin-400-normal", "plus-jakarta-sans-latin-500-normal",
           "plus-jakarta-sans-latin-700-normal", "ibm-plex-sans-latin-500-normal", "ibm-plex-sans-latin-600-normal"]


def convertir_fuentes():
    for nombre in FUENTES:
        fuente = TTFont(WOFF2 / f"{nombre}.woff2")
        fuente.flavor = None
        fuente.save(SALIDA / f"{nombre}.ttf")


def fondo():
    w, h = ANCHO // 4, ALTO // 4
    img = Image.new("RGB", (w, h))
    px = img.load()
    cx, cy = w / 2, h * 0.45
    rmax = math.hypot(cx, cy)
    for y in range(h):
        for x in range(w):
            t = min(1.0, math.hypot(x - cx, y - cy) / rmax)
            px[x, y] = (int(22 - 14 * t), int(44 - 26 * t), int(82 - 44 * t))
    img = img.resize((ANCHO, ALTO), Image.BICUBIC)
    capa = Image.new("RGBA", (ANCHO, ALTO), (0, 0, 0, 0))
    dc = ImageDraw.Draw(capa)
    rnd = random.Random(7)
    for ex, ey in [(0, 0), (ANCHO, 0), (0, ALTO), (ANCHO, ALTO)]:
        for _ in range(9):
            pts = [(ex + rnd.uniform(-1, 1) * 620, ey + rnd.uniform(-1, 1) * 520) for _ in range(3)]
            dc.polygon(pts, fill=(70, 110, 170, rnd.randint(10, 34)))
    return Image.alpha_composite(img.convert("RGBA"), capa)


def marco(d):
    m1, m2, largo = 52, 92, 190
    d.rectangle([m1, m1, ANCHO - m1, ALTO - m1], outline=ORO, width=4)
    for (x, y, sx, sy) in [(m2, m2, 1, 1), (ANCHO - m2, m2, -1, 1), (m2, ALTO - m2, 1, -1), (ANCHO - m2, ALTO - m2, -1, -1)]:
        d.line([(x, y), (x + sx * largo, y)], fill=ORO, width=3)
        d.line([(x, y), (x, y + sy * largo)], fill=ORO, width=3)
    d.line([(m2 + largo + 40, m2), (ANCHO - m2 - largo - 40, m2)], fill=ORO, width=1)
    d.line([(m2 + largo + 40, ALTO - m2), (ANCHO - m2 - largo - 40, ALTO - m2)], fill=ORO, width=1)


def logo_con_contorno(alto):
    im = Image.open(LOGO).convert("RGB")
    tinta = im.convert("L").point(lambda v: 255 if v < 200 else 0)
    contorno = tinta.filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(1.2))
    base = Image.new("RGBA", im.size, (255, 255, 255, 0))
    base.putalpha(contorno)
    logo = im.convert("RGBA")
    logo.putalpha(tinta.filter(ImageFilter.GaussianBlur(0.6)))
    base = Image.alpha_composite(base, logo)
    base = base.crop(base.getbbox())
    return base.resize((int(base.width * alto / base.height), alto), Image.LANCZOS)


def generar_fondo():
    img = fondo()
    marco(ImageDraw.Draw(img))
    lg = logo_con_contorno(215)
    halo = Image.new("RGBA", img.size, (0, 0, 0, 0))
    hx, hy = (ANCHO - lg.width) // 2, 160
    halo.paste((255, 255, 255, 60), (hx, hy), lg.split()[3])
    img = Image.alpha_composite(img, halo.filter(ImageFilter.GaussianBlur(14)))
    img.paste(lg, (hx, hy), lg)
    img.convert("RGB").save(SALIDA / "fondo.jpg", quality=86)


def generar_trazo(semilla, destino):
    """Trazo decorativo de la plantilla; la validez la dan las firmas RSA, no esta imagen."""
    w, h = 700, 200
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rnd = random.Random(semilla)
    vueltas = rnd.uniform(4.5, 6.0)
    x0, y0, ancho = 90, 120, 520
    pts = []
    for i in range(400):
        t = i / 399
        env = (0.55 + 0.45 * math.sin(math.pi * t)) * (0.6 + 0.4 * math.sin(2 * math.pi * 1.7 * t + semilla))
        pts.append((x0 + t * ancho + (8 + 12 * env) * math.cos(2 * math.pi * vueltas * t + 0.6),
                    y0 - 60 * env * math.sin(2 * math.pi * vueltas * t) - 20 * math.sin(math.pi * t * 0.8)))
    ini = [(x0 - 10 + 50 * math.sin(2 * math.pi * k / 120), y0 - 60 + 70 * math.cos(2 * math.pi * k / 120) * (k / 120))
           for k in range(121)]
    d.line(ini, fill=BLANCO, width=7, joint="curve")
    d.line(pts, fill=BLANCO, width=7, joint="curve")
    d.line([(x0 + ancho * 0.05, y0 + 50), (x0 + ancho * 1.05, y0 + 24)], fill=BLANCO, width=5)
    img.save(destino)


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    FIRMAS.mkdir(parents=True, exist_ok=True)
    convertir_fuentes()
    generar_fondo()
    generar_trazo(3, FIRMAS / "profesor.png")
    generar_trazo(11, FIRMAS / "director.png")
    print("Recursos del PDF generados en", SALIDA)


if __name__ == "__main__":
    main()
