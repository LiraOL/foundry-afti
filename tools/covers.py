"""Portadas originales de la galería: degradado por categoría + emblema geométrico.
Todo se dibuja con primitivas de Pillow (sin fuentes ni imágenes externas).

Uso: python tools/covers.py [hoja.png]
Escribe packages/afti-gallery/assets/<key>.webp; con un argumento guarda también una hoja de muestra."""
import math, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from modules_meta import MODULES

W, H, SS = 640, 300, 4
SW, SH = W * SS, H * SS
S = SH * 0.60 / 100
CX, CY = SW / 2, SH / 2

PAL = {
    "control":     ("#141b42", "#3a4ea6", "#8fd3ff"),
    "economia":    ("#3a2306", "#a8741a", "#ffd65a"),
    "rol":         ("#360d22", "#9a2d55", "#ffb3c9"),
    "mundo":       ("#09302c", "#23806f", "#a3f2cb"),
    "exploracion": ("#130f28", "#4a3b8c", "#cdbbff"),
}
CREAM = (246, 238, 220)

def hexrgb(h): h = h.lstrip("#"); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
def p(x, y): return (CX + x * S, CY + y * S)
def P(seq): return [p(x, y) for x, y in seq]
def R(v): return max(1, int(round(v * S)))
def box(x0, y0, x1, y1): return [*p(x0, y0), *p(x1, y1)]

def circ(d, x, y, r, v=255): d.ellipse(box(x - r, y - r, x + r, y + r), fill=v)
def ring(d, x, y, r, w, v=255): d.ellipse(box(x - r, y - r, x + r, y + r), outline=v, width=R(w))
def poly(d, seq, v=255): d.polygon(P(seq), fill=v)
def rrect(d, x0, y0, x1, y1, r, v=255): d.rounded_rectangle(box(x0, y0, x1, y1), radius=R(r), fill=v)
def line(d, seq, w, v=255):
    d.line(P(seq), fill=v, width=R(w), joint="curve")
    for x, y in (seq[0], seq[-1]): circ(d, x, y, w / 2, v)
def arc(d, x, y, r, a0, a1, w, v=255): d.arc(box(x - r, y - r, x + r, y + r), a0, a1, fill=v, width=R(w))
def star(n, ro, ri, rot=-90, cx=0, cy=0):
    out = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n); r = ro if i % 2 == 0 else ri
        out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out
def bez(p0, p1, p2, p3, n=24):
    out = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        out.append((u**3*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t**3*p3[0],
                    u**3*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t**3*p3[1]))
    return out

# ---------------------------------------------------------------- emblemas
def g_core(m, a):
    n, ro, ri = 9, 42, 33; pts = []
    for i in range(n):
        b = i * 360 / n
        for da, r in ((-13, ri), (-8, ro), (8, ro), (13, ri)):
            t = math.radians(b + da); pts.append((r * math.cos(t), r * math.sin(t)))
    poly(m, pts); circ(m, 0, 0, ri); circ(m, 0, 0, 18, 0)
    poly(a, [(10 * math.cos(math.radians(60 * i - 90)), 10 * math.sin(math.radians(60 * i - 90))) for i in range(6)])

def g_gallery(m, a):
    tiles = [(-44, -38, -3, -3), (3, -38, 44, -3), (-44, 3, -3, 38), (3, 3, 44, 38)]
    for i, t in enumerate(tiles):
        rrect(a if i == 1 else m, *t, 5)
    poly(m, [(-40, 34), (-28, 16), (-20, 26), (-14, 20), (-7, 34)], 0)
    circ(m, -14, 12, 3.5, 0)

def g_wallet(m, a):
    x = -20
    for k in range(4):
        y = 26 - k * 11
        m.ellipse(box(x - 24, y - 1, x + 24, y + 11), fill=255)
        m.rectangle(box(x - 24, y - 1, x + 24, y + 5), fill=255)
        m.ellipse(box(x - 24, y - 7, x + 24, y + 5), fill=255)
        m.ellipse(box(x - 24, y - 7, x + 24, y + 5), outline=0, width=R(1.6))
    circ(m, 24, -8, 27, 0)
    circ(a, 24, -8, 23); ring(a, 24, -8, 17, 2.2, 0)
    poly(a, star(4, 10, 3.2, cx=24, cy=-8))

def g_talkto(m, a):
    m.ellipse(box(-48, -38, 14, 8), fill=255); poly(m, [(-36, -2), (-42, 18), (-20, 4)])
    a.ellipse(box(-4, -8, 48, 30), fill=255); poly(a, [(34, 24), (42, 40), (20, 28)])
    m.ellipse(box(-9, -13, 53, 35), fill=0); poly(m, [(36, 20), (46, 46), (16, 30)], 0)
    for x in (10, 22, 34): circ(a, x, 11, 3.6, 0)

def g_shopy(m, a):
    poly(m, [(-48, -30), (0, -46), (48, -30)])
    for i in range(6):
        x0 = -48 + i * 16; d = a if i % 2 == 0 else m
        d.rectangle(box(x0, -30, x0 + 16, -14), fill=255)
        d.pieslice(box(x0, -22, x0 + 16, -6), 0, 180, fill=255)
    rrect(m, -42, -6, -36, 30, 1.5); rrect(m, 36, -6, 42, 30, 1.5)
    rrect(m, -48, 14, 48, 34, 3)
    circ(a, -14, 7, 5); circ(a, -2, 7, 5); circ(a, 10, 7, 5)

def g_wclock(m, a):
    ring(m, 0, 0, 40, 7)
    for i in range(12):
        t = math.radians(i * 30); r0 = 27 if i % 3 == 0 else 30
        line(m, [(r0 * math.cos(t), r0 * math.sin(t)), (33 * math.cos(t), 33 * math.sin(t))], 3 if i % 3 == 0 else 2)
    line(a, [(0, 0), (0, -26)], 4.5); line(a, [(0, 0), (16, 9)], 5.5); circ(a, 0, 0, 6)

def g_wcontrol(m, a):
    rrect(m, -50, -34, 50, 34, 8); rrect(m, -42, -26, 42, 26, 3, 0)
    for r in range(2):
        for c in range(3):
            x0 = -36 + c * 25; y0 = -20 + r * 22
            rrect(a if (r + c) % 2 == 0 else m, x0, y0, x0 + 21, y0 + 18, 4)

def g_wlight(m, a):
    arc(m, 0, -40, 7, 180, 360, 3.5)
    poly(m, [(-16, -36), (16, -36), (23, -27), (-23, -27)])
    rrect(m, -19, -27, 19, 24, 4); rrect(m, -13, -21, 13, 18, 2, 0)
    poly(m, [(-23, 24), (23, 24), (17, 32), (-17, 32)])
    a.ellipse(box(-7, -3, 7, 13), fill=255); poly(a, [(-6.5, 4), (6.5, 4), (0, -14)])
    for ang in (-25, 0, 25, 155, 180, 205):
        t = math.radians(ang)
        line(a, [(31 * math.cos(t), 31 * math.sin(t) - 2), (42 * math.cos(t), 42 * math.sin(t) - 2)], 3.5)

def cloud(d, v, grow=0):
    circ(d, -20, -2, 16 + grow, v); circ(d, 2, -12, 21 + grow, v); circ(d, 23, 0, 14 + grow, v)
    rrect(d, -38 - grow, -2 - grow, 38 + grow, 14 + grow, 8 + grow, v)

def g_wweather(m, a):
    circ(a, 26, -22, 14)
    for i in range(8):
        t = math.radians(i * 45 - 90)
        line(a, [(26 + 18 * math.cos(t), -22 + 18 * math.sin(t)), (26 + 24 * math.cos(t), -22 + 24 * math.sin(t))], 3)
    cloud(a, 0, grow=4); cloud(m, 255)
    for x in (-20, -2, 16):
        line(a, [(x + 4, 22), (x - 2, 36)], 4)

def g_wsound(m, a):
    m.ellipse(box(-44, 16, -26, 30), fill=255); m.ellipse(box(-12, 10, 6, 24), fill=255)
    rrect(m, -30, -28, -25, 23, 1); rrect(m, 2, -34, 7, 17, 1)
    poly(m, [(-30, -28), (7, -36), (7, -26), (-30, -18)])
    for r in (12, 21, 30):
        arc(a, 14, 0, r, -42, 42, 4.5)

def almond(rx, ry, n=40, cx=0, cy=0):
    top = [(cx + rx * (2 * i / n - 1), cy - ry * (1 - (2 * i / n - 1) ** 2)) for i in range(n + 1)]
    bot = [(cx + rx * (1 - 2 * i / n), cy + ry * (1 - (1 - 2 * i / n) ** 2)) for i in range(1, n)]
    return top + bot

def g_bfog(m, a):
    poly(m, almond(46, 28)); poly(m, almond(38, 21), 0)
    circ(m, 0, 0, 14); circ(m, 0, 0, 5.5, 0)
    for y0 in (10, 22):
        wave = [(x, y0 + 3.2 * math.sin(x / 7.5)) for x in range(-52, 53, 2)]
        line(m, wave, 9, 0); line(a, wave, 4.5)

def g_bhide(m, a):
    left = bez((0, -46), (-26, -46), (-40, -20), (-42, 36))
    right = bez((42, 36), (40, -20), (26, -46), (0, -46))
    poly(m, left + [(-30, 30), (30, 30)] + right)
    m.ellipse(box(-20, -22, 20, 26), fill=0)
    poly(m, [(-42, 36), (42, 36), (30, 26), (-30, 26)])
    a.ellipse(box(-12, -2, -3, 3), fill=255); a.ellipse(box(3, -2, 12, 3), fill=255)

def g_binteract(m, a):
    rrect(m, -34, 22, 34, 34, 4)
    line(m, [(0, 20), (24, -28)], 7); circ(m, 0, 20, 9)
    circ(m, 24, -28, 13, 0); circ(a, 24, -28, 9.5)
    for s in range(200, 262, 14):
        arc(a, 0, 20, 46, s, s + 7, 3.5)

def g_loot(m, a):
    m.pieslice(box(-42, -32, 42, 22), 180, 360, fill=255)
    rrect(m, -42, -5, 42, 34, 4)
    m.line(P([(-46, -5), (46, -5)]), fill=0, width=R(2.5))
    for x in (-28, 28): rrect(a, x - 3.5, -24, x + 3.5, 34, 1.5)
    rrect(m, -13, -15, 13, 11, 4, 0)
    rrect(a, -9, -11, 9, 7, 3); circ(a, 0, -4, 3, 0); poly(a, [(-2, -3), (2, -3), (3, 4), (-3, 4)], 0)

def g_rep(m, a):
    sh = [(-36, -36), (0, -44), (36, -36), (36, 0)] + bez((36, 0), (36, 22), (18, 34), (0, 46))[1:] + bez((0, 46), (-18, 34), (-36, 22), (-36, 0))[1:]
    poly(m, sh)
    inner = [(x * 0.8, y * 0.8 - 1) for x, y in sh]
    m.line(P(inner + [inner[0]]), fill=0, width=R(2.6), joint="curve")
    poly(a, star(5, 19, 8, cx=0, cy=-2))

def g_lectern(m, a):
    left = [(-46, -20)] + bez((-46, -20), (-32, -31), (-13, -30), (-2, -19))[1:] + [(-2, 31)] + bez((-2, 31), (-13, 22), (-32, 22), (-46, 29))[1:]
    poly(m, left); poly(m, [(-x, y) for x, y in left])
    for i, y in enumerate((-12, -3, 6, 15)):
        line(m, [(-39, y + 1), (-24, y - 1), (-9, y + 1)], 2.2, 0)
        line(m, [(9, y + 1), (24, y - 1), (39 - (14 if i == 3 else 0), y + 1)], 2.2, 0)
    poly(a, [(-4, -21), (5, -21), (5, 44), (0.5, 37), (-4, 44)])

def g_wauto(m, a):
    arc(m, 0, 0, 36, 205, 335, 7); arc(m, 0, 0, 36, 25, 155, 7)
    for ang in (335, 155):
        t = math.radians(ang); cx, cy = 36 * math.cos(t), 36 * math.sin(t)
        tx, ty = -math.sin(t), math.cos(t)       # tangente (sentido horario)
        nx, ny = math.cos(t), math.sin(t)
        poly(m, [(cx + nx * 10, cy + ny * 10), (cx - nx * 10, cy - ny * 10), (cx + tx * 14, cy + ty * 14)])
    poly(a, [(-12, -18), (12, -18), (0, 0)]); poly(a, [(-12, 18), (12, 18), (0, 0)])
    rrect(a, -15, -22, 15, -17, 2); rrect(a, -15, 17, 15, 22, 2)

def g_wtravel(m, a):
    poly(a, star(4, 30, 8, rot=-45)); poly(a, star(4, 44, 9, rot=-90), 0)
    ring(m, 0, 0, 24, 2.2)
    poly(m, star(4, 46, 9, rot=-90)); circ(m, 0, 0, 4.5, 0)

def g_callgm(m, a):
    circ(m, 0, -34, 5)
    m.pieslice(box(-20, -32, 20, 8), 180, 360, fill=255)
    poly(m, [(-20, -12), (20, -12), (24, 12), (34, 20), (-34, 20), (-24, 12)])
    rrect(m, -36, 19, 36, 26, 3)
    circ(a, 0, 33, 6)
    arc(a, 0, -6, 44, -48, -14, 4); arc(a, 0, -6, 44, 194, 228, 4)
    arc(a, 0, -6, 54, -42, -20, 3.5); arc(a, 0, -6, 54, 200, 222, 3.5)

def g_safety(m, a):
    rrect(m, -19, -46, 19, 46, 10)
    for y in (-28, 0, 28): circ(m, 0, y, 11, 0)
    circ(a, 0, 28, 10); circ(a, 0, 0, 6); circ(a, 0, -28, 6)
    for s in (-1, 1):
        for y in (-28, 0, 28): poly(m, [(s * 22, y - 9), (s * 36, y - 9), (s * 22, y + 7)])
def g_tak(m, a):
    for y, d in ((40, m), (24, a), (8, m)): rrect(d, -40, y - 7, 12, y + 6, 4)      # pila de llanas
    poly(m, bez((-28, -2), (-26, -18), (-18, -22), (-19, -30)) + bez((-9, -30), (-10, -22), (-2, -18), (0, -2)))      # la angular
    circ(m, -14, -37, 10); rrect(a, -25, -30, -3, -25, 2.5)
    rrect(a, 24, -6, 38, 46, 4)      # un muro

GLYPHS = {k[2:]: v for k, v in globals().items() if k.startswith("g_")}

# ---------------------------------------------------------------- fondo
def background(cat):
    c0, c1 = hexrgb(PAL[cat][0]), hexrgb(PAL[cat][1])
    g = Image.linear_gradient("L")
    grad = ImageChops.add(g.rotate(90).resize((W, H)).point(lambda v: v * 0.62),
                          g.resize((W, H)).point(lambda v: v * 0.38))
    img = Image.composite(Image.new("RGB", (W, H), c1), Image.new("RGB", (W, H), c0), grad)
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((W / 2 - 150, H / 2 - 110, W / 2 + 150, H / 2 + 110), fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(60))
    img = Image.composite(Image.new("RGB", (W, H), (255, 255, 255)), img, glow.point(lambda v: v * 0.35))
    dots = Image.new("L", (W, H), 0); dd = ImageDraw.Draw(dots)
    for y in range(-10, H + 20, 18):
        for x in range(-10, W + 20, 18):
            ox = 9 if (y // 18) % 2 else 0
            dd.ellipse((x + ox - 1.2, y - 1.2, x + ox + 1.2, y + 1.2), fill=255)
    img = Image.composite(Image.new("RGB", (W, H), (255, 255, 255)), img, dots.point(lambda v: v * 0.06))
    vig = Image.new("L", (W, H), 0)
    ImageDraw.Draw(vig).rectangle((0, 0, W, H), fill=255)
    ImageDraw.Draw(vig).ellipse((-W * 0.15, -H * 0.35, W * 1.15, H * 1.35), fill=0)
    vig = vig.filter(ImageFilter.GaussianBlur(50))
    return Image.composite(Image.new("RGB", (W, H), (0, 0, 0)), img, vig.point(lambda v: v * 0.55))

def render(mod):
    cat = mod["category"]; accent = hexrgb(PAL[cat][2])
    main = Image.new("L", (SW, SH), 0); acc = Image.new("L", (SW, SH), 0)
    GLYPHS[mod["key"]](ImageDraw.Draw(main), ImageDraw.Draw(acc))
    main = main.resize((W, H), Image.LANCZOS); acc = acc.resize((W, H), Image.LANCZOS)
    union = ImageChops.lighter(main, acc)
    img = background(cat)
    halo = union.filter(ImageFilter.GaussianBlur(18)).point(lambda v: v * 0.45)
    img = Image.composite(Image.new("RGB", (W, H), accent), img, halo)
    shadow = Image.new("L", (W, H), 0); shadow.paste(union, (0, 5))
    shadow = shadow.filter(ImageFilter.GaussianBlur(5)).point(lambda v: v * 0.5)
    img = Image.composite(Image.new("RGB", (W, H), (0, 0, 0)), img, shadow)
    img = Image.composite(Image.new("RGB", (W, H), CREAM), img, main)
    img = Image.composite(Image.new("RGB", (W, H), accent), img, acc)
    return img

out = ROOT / "packages" / "afti-gallery" / "assets"
out.mkdir(parents=True, exist_ok=True)
sheet = Image.new("RGB", (W // 2 * 3, H // 2 * math.ceil(len(MODULES) / 3)), (20, 20, 20))
for i, mod in enumerate(MODULES):
    img = render(mod)
    img.save(out / f"{mod['key']}.webp", "WEBP", quality=86, method=6)
    sheet.paste(img.resize((W // 2, H // 2), Image.LANCZOS), ((i % 3) * W // 2, (i // 3) * H // 2))
if len(sys.argv) > 1: sheet.save(Path(sys.argv[1]))
print("ok", len(MODULES), "portadas en", out)
