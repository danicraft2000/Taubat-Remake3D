#!/usr/bin/env python3
"""
Gera texturas PBR procedurais e repetíveis (tileable) — sem dependência de bancos externos.
Saída: web/public/textures/<nome>_{albedo,normal,orm}.jpg  (ORM = oclusão, rugosidade, metal)
Também gera o atlas de fachadas dos edifícios vizinhos e o mostrador do relógio.

Todas as texturas são originais (geradas por código), livres para uso no projeto.
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "web", "public", "textures")


# ------------------------------------------------------------------ ruído
def value_noise(n, cells, rng):
    g = rng.random((cells, cells))
    z = ndimage.zoom(g, n / cells, order=3, mode="grid-wrap")
    return z[:n, :n]


def fbm(n, rng, base=4, octaves=6, persistence=0.5):
    acc = np.zeros((n, n))
    amp, tot = 1.0, 0.0
    c = base
    for _ in range(octaves):
        if c > n:
            break
        acc += amp * value_noise(n, c, rng)
        tot += amp
        amp *= persistence
        c *= 2
    acc /= tot
    return (acc - acc.min()) / (acc.max() - acc.min() + 1e-9)


def blur_wrap(a, s):
    return ndimage.gaussian_filter(a, s, mode="wrap")


def normal_from_height(h, strength=4.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx, ny = -dx * strength, dy * strength
    nz = np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], -1)
    return ((n * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8)


def save(name, albedo, height, rough, metal=None, ao=None, strength=4.0, size=None, alpha=None):
    os.makedirs(OUT, exist_ok=True)
    n = albedo.shape[0]
    a = (albedo.clip(0, 1) * 255).astype(np.uint8)
    if alpha is not None:
        img = Image.fromarray(np.dstack([a, (alpha.clip(0, 1) * 255).astype(np.uint8)]), "RGBA")
        img.save(os.path.join(OUT, f"{name}_albedo.png"), optimize=True)
    else:
        Image.fromarray(a).save(os.path.join(OUT, f"{name}_albedo.jpg"), quality=88)
    Image.fromarray(normal_from_height(height, strength)).save(os.path.join(OUT, f"{name}_normal.jpg"), quality=90)
    if ao is None:
        ao = 1 - 0.55 * (1 - height) ** 2 * 0.6
    if metal is None:
        metal = np.zeros_like(rough)
    orm = np.stack([ao, rough, metal], -1)
    Image.fromarray((orm.clip(0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, f"{name}_orm.jpg"), quality=90)
    print("  ", name, file=sys.stderr)


def tint(gray, rgb):
    return gray[..., None] * np.array(rgb)[None, None, :]


# ------------------------------------------------------------------ materiais
def plaster(n=1024, seed=1):
    rng = np.random.default_rng(seed)
    f = fbm(n, rng, 8, 7, 0.55)
    fine = fbm(n, rng, 64, 4, 0.6)
    stains = blur_wrap((fbm(n, rng, 3, 5, 0.6) > 0.62).astype(float), 18)
    drip = blur_wrap(np.clip(fbm(n, rng, 2, 3) * 1.4 - 0.6, 0, 1), 6)
    g = 0.93 - 0.06 * f - 0.05 * fine - 0.10 * stains * 0.6 - 0.05 * drip
    alb = tint(g, (1.0, 0.99, 0.97))
    h = 0.6 * fine + 0.4 * f
    rough = 0.82 + 0.1 * fine
    save("plaster", alb, h, rough, strength=2.2)


def brick(n=1024, seed=2):
    rng = np.random.default_rng(seed)
    rows, cols = 16, 4  # 1 m: tijolos 23x5.5 cm + junta 1 cm (≈ 4 x 16)
    yy, xx = np.mgrid[0:n, 0:n] / n
    r = np.floor(yy * rows).astype(int)
    off = (r % 2) * 0.5
    c = np.floor((xx * cols + off)).astype(int) % cols
    fy = (yy * rows) % 1
    fx = (xx * cols + off) % 1
    mort_y = 0.09
    mort_x = 0.045
    mortar = (fy < mort_y) | (fx < mort_x)
    bid = (r * 13 + c * 7) % 97
    base_rng = np.random.default_rng(seed + 10)
    col = base_rng.random((rows, cols + 1, 3))
    br = np.array([0.50, 0.25, 0.17])[None, None, :] * (0.78 + 0.35 * col[r % rows, c % (cols + 1)])
    noise = fbm(n, rng, 32, 5)
    br = br * (0.85 + 0.3 * noise[..., None])
    mort = np.array([0.62, 0.60, 0.56]) * (0.85 + 0.2 * noise[..., None])
    alb = np.where(mortar[..., None], mort, br)
    edge = np.minimum(np.minimum(fy - mort_y, 1 - fy) * rows * 3, np.minimum(fx - mort_x, 1 - fx) * cols * 8)
    h = np.where(mortar, 0.15, 0.7 + 0.3 * np.clip(edge, 0, 1) * 0.5 + 0.15 * noise)
    rough = np.where(mortar, 0.95, 0.78 + 0.1 * noise)
    save("brick", alb, blur_wrap(h, 1.2), rough, strength=6)


def roof_tile(n=1024, seed=3):
    """Telha colonial capa-canal envelhecida. A textura cobre ~2 x 2 m:
    7 pares capa/canal na horizontal e 5 fiadas na vertical (v cresce para o alto da água)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / n
    cols, rows = 7, 5
    U = xx * cols
    u = U % 1
    ci = np.floor(U).astype(int)
    prof = 0.5 + 0.5 * np.cos((u - 0.5) * 2 * math.pi)          # 1 = capa (convexa), 0 = canal
    V = yy * rows + 0.09 * prof                                   # borda inferior arredondada das capas
    v = V % 1
    ri = np.floor(V).astype(int) % rows
    half = ((u > 0.25) & (u < 0.75)).astype(int)
    tid = ((ci * 2 + half) * 17 + ri * 101) % 2000
    rnd = np.random.default_rng(seed + 1).random((3, 2000))
    var, hue, moss = rnd[0][tid], rnd[1][tid], rnd[2][tid]
    h = 0.62 * prof + 0.30 * v
    shadow = np.clip(1 - v / 0.10, 0, 1) ** 1.6                   # sombra sob a borda da fiada superior
    edge = np.clip((v - 0.965) / 0.035, 0, 1)                     # chanfro da borda
    h = h - 0.15 * edge
    noise = fbm(n, rng, 16, 6)
    g = rng.random((5, 70))
    streak = ndimage.zoom(g, (n / 5, n / 70), order=3, mode="grid-wrap")[:n, :n]
    streak = (streak - streak.min()) / (streak.max() - streak.min())
    base = np.array([0.60, 0.29, 0.17])
    warm = np.array([0.70, 0.40, 0.23])
    dark = np.array([0.40, 0.21, 0.14])
    col = base[None, None] * (1 - hue[..., None]) + warm[None, None] * hue[..., None]
    col = col * (0.7 + 0.4 * var[..., None])
    col = np.where((moss > 0.82)[..., None], dark[None, None] * (0.8 + 0.3 * var[..., None]), col)
    alb = col * (0.82 + 0.3 * noise[..., None])
    dirt = np.clip(streak ** 2.5 * (1 - prof) * 1.4, 0, 1)
    alb = alb * (1 - 0.5 * dirt[..., None]) + np.array([0.10, 0.11, 0.07]) * 0.5 * dirt[..., None]
    shade = (0.72 + 0.28 * prof) * (1 - 0.55 * shadow)
    alb = alb * shade[..., None]
    rough = 0.70 + 0.2 * noise + 0.08 * dirt
    ao = (0.65 + 0.35 * prof) * (1 - 0.5 * shadow)
    save("roof_tile", alb, blur_wrap(h, 0.8), rough, ao=ao, strength=10)


def metal_corrugated(n=512, seed=4):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / n
    waves = 5  # trapezoidal ~20 cm
    u = (xx * waves) % 1
    trap = np.clip(np.abs(u - 0.5) * 4 - 0.6, 0, 1)
    noise = fbm(n, rng, 16, 5)
    streak = blur_wrap(fbm(n, rng, 4, 4), 2)
    alb = tint(0.82 + 0.1 * noise - 0.1 * streak, (1, 1, 1))
    h = trap
    rough = 0.38 + 0.25 * noise + 0.15 * streak
    metal = 0.55 + 0.2 * noise
    save("metal_sheet", alb, h, rough, metal=metal, strength=7)


def concrete(n=1024, seed=5):
    rng = np.random.default_rng(seed)
    f = fbm(n, rng, 6, 7, 0.55)
    pores = (fbm(n, rng, 128, 2) > 0.82).astype(float)
    stains = blur_wrap(fbm(n, rng, 3, 4) ** 2.5, 10)
    g = 0.62 + 0.12 * f - 0.15 * stains - 0.08 * pores
    alb = tint(g, (1.0, 0.99, 0.96))
    h = 0.5 + 0.3 * f - 0.4 * pores
    rough = 0.88 - 0.1 * stains
    save("concrete", alb, h, rough, strength=2.5)


def granite(n=512, seed=6):
    """Base de pedra (embasamento das igrejas): blocos de granito cinza."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / n
    rows, cols = 2, 2
    r = np.floor(yy * rows).astype(int)
    off = (r % 2) * 0.5
    fx = (xx * cols + off) % 1
    fy = (yy * rows) % 1
    joint = (fx < 0.015) | (fy < 0.03)
    speck = fbm(n, rng, 96, 3)
    g = 0.42 + 0.18 * speck + 0.08 * fbm(n, rng, 8, 5)
    alb = tint(g, (0.95, 0.95, 0.97))
    alb[joint] *= 0.5
    h = np.where(joint, 0.1, 0.8 + 0.2 * speck)
    rough = 0.62 + 0.25 * speck
    save("granite", alb, blur_wrap(h, 1), rough, strength=5)


def pavers(n=1024, seed=7):
    """Bloquete intertravado retangular (estacionamentos, calçadas novas): 1 m = 5 x 10 peças."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / n
    rows, cols = 10, 5
    r = np.floor(yy * rows).astype(int)
    off = (r % 2) * 0.5
    fx = (xx * cols + off) % 1
    fy = (yy * rows) % 1
    joint = (fx < 0.04) | (fy < 0.08)
    cid = (np.floor(xx * cols + off).astype(int) * 7 + r * 11) % 53
    var = np.random.default_rng(seed + 1).random(53)[cid]
    noise = fbm(n, rng, 32, 5)
    g = 0.55 + 0.12 * var + 0.1 * noise
    alb = tint(g, (0.98, 0.95, 0.9))
    alb[joint] = alb[joint] * 0.45
    h = np.where(joint, 0.0, 0.85 + 0.15 * noise)
    rough = 0.85 + 0.1 * noise
    save("pavers", alb, blur_wrap(h, 1.3), rough, strength=5)


def portuguese_pavement(n=1024, seed=8):
    """Calçada de pedra portuguesa (mosaico de pedras irregulares)."""
    rng = np.random.default_rng(seed)
    pts = rng.random((900, 2))
    yy, xx = np.mgrid[0:n, 0:n] / n
    from scipy.spatial import cKDTree
    P = np.concatenate([pts + [dx, dy] for dx in (-1, 0, 1) for dy in (-1, 0, 1)])
    tree = cKDTree(P)
    d, idx = tree.query(np.stack([xx.ravel(), yy.ravel()], -1), k=2)
    d1, d2 = d[:, 0].reshape(n, n), d[:, 1].reshape(n, n)
    cell = (idx[:, 0] % 900).reshape(n, n)
    edge = np.clip((d2 - d1) * 140, 0, 1)
    var = np.random.default_rng(seed + 1).random(900)[cell]
    dark = (fbm(n, rng, 2, 2) > 0.62)  # desenho em ondas (estilo calçadão)
    wave = (np.sin((xx * 2 + 0.25 * np.sin(yy * math.pi * 4)) * math.pi * 2) > 0.55)
    base = np.where(wave[..., None], np.array([0.22, 0.21, 0.2]), np.array([0.85, 0.83, 0.79]))
    alb = base * (0.85 + 0.2 * var[..., None]) * (0.4 + 0.6 * edge[..., None])
    h = 0.3 + 0.7 * edge * (0.8 + 0.2 * var)
    rough = 0.75 + 0.15 * var
    save("portuguese_pavement", alb, h, rough, strength=5)


def asphalt(n=1024, seed=9):
    rng = np.random.default_rng(seed)
    grit = fbm(n, rng, 256, 2)
    f = fbm(n, rng, 6, 6)
    cracks = np.clip(1 - np.abs(fbm(n, rng, 5, 5) - 0.5) * 40, 0, 1) * (fbm(n, rng, 3, 3) > 0.6)
    patches = blur_wrap((fbm(n, rng, 3, 5) > 0.66).astype(float), 3)
    g = 0.2 + 0.06 * grit + 0.05 * f - 0.05 * cracks + 0.04 * patches
    alb = tint(g, (1.0, 1.0, 1.02))
    h = 0.5 + 0.4 * grit - 0.5 * cracks
    rough = 0.86 + 0.08 * grit - 0.1 * patches
    save("asphalt", alb, h, rough, strength=3)


def grass(n=1024, seed=10):
    rng = np.random.default_rng(seed)
    blades = fbm(n, rng, 160, 3, 0.6)
    f = fbm(n, rng, 5, 6)
    dry = blur_wrap(fbm(n, rng, 3, 4), 6)
    g1 = np.array([0.20, 0.34, 0.11])
    g2 = np.array([0.38, 0.40, 0.16])
    mix = np.clip(dry * 1.3 - 0.35, 0, 1)
    alb = (g1 * (1 - mix[..., None]) + g2 * mix[..., None]) * (0.75 + 0.45 * blades[..., None]) * (0.85 + 0.25 * f[..., None])
    h = blades
    rough = 0.9 + 0.08 * blades
    save("grass", alb, h, rough, strength=4)


def soil(n=512, seed=11):
    rng = np.random.default_rng(seed)
    f = fbm(n, rng, 8, 7)
    pebbles = (fbm(n, rng, 64, 2) > 0.7).astype(float)
    alb = tint(0.45 + 0.15 * f + 0.1 * pebbles, (0.62, 0.42, 0.3))
    h = 0.4 + 0.3 * f + 0.4 * pebbles
    save("soil", alb, h, 0.92 - 0.1 * pebbles, strength=4)


def wood(n=512, seed=12):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / n
    warp = fbm(n, rng, 4, 5)
    rings = np.sin((xx * 22 + warp * 3.0) * math.pi * 2) * 0.5 + 0.5
    grain = fbm(n, rng, 64, 3)
    planks = ((xx * 4) % 1 < 0.02)
    g = 0.55 + 0.25 * rings * 0.5 + 0.15 * grain
    alb = tint(g, (0.52, 0.33, 0.19))
    alb[planks] *= 0.4
    h = 0.5 + 0.3 * rings * 0.3 + 0.2 * grain - 0.5 * planks
    save("wood", alb, h, 0.6 + 0.2 * grain, strength=3)


def painted_metal(n=256, seed=13):
    rng = np.random.default_rng(seed)
    f = fbm(n, rng, 8, 5)
    alb = tint(0.92 - 0.05 * f, (1, 1, 1))
    save("painted_metal", alb, f * 0.2, 0.35 + 0.15 * f, metal=np.full((n, n), 0.6), strength=1)


def water(n=512, seed=14):
    rng = np.random.default_rng(seed)
    h = blur_wrap(fbm(n, rng, 8, 6, 0.55), 2)
    alb = tint(0.25 + 0.05 * h, (0.25, 0.38, 0.40))
    save("water", alb, h, np.full((n, n), 0.05), strength=6)


def leaves(n=512, seed=15):
    """Textura de folhagem com alpha (cards de copa)."""
    rng = np.random.default_rng(seed)
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for _ in range(2600):
        x, y = rng.random(2) * n
        L = rng.uniform(10, 22)
        a = rng.uniform(0, math.pi * 2)
        w = L * 0.38
        g = rng.uniform(0.55, 1.0)
        col = (int(40 * g), int(95 * g + rng.uniform(0, 30)), int(28 * g), 255)
        pts = []
        for t in np.linspace(0, math.pi * 2, 10):
            px = math.cos(t) * L * 0.5
            py = math.sin(t) * w * 0.5
            pts.append((x + px * math.cos(a) - py * math.sin(a), y + px * math.sin(a) + py * math.cos(a)))
        d.polygon(pts, fill=col)
    arr = bleed(np.asarray(img).astype(float) / 255)
    alpha = arr[..., 3]
    alb = arr[..., :3]
    h = alpha * (0.5 + 0.5 * fbm(n, rng, 32, 3))
    save("leaves", alb, h, np.full((n, n), 0.75), strength=3, alpha=alpha)


def bark(n=256, seed=16):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n] / n
    f = fbm(n, rng, 4, 6)
    ridges = np.abs(np.sin((xx * 9 + f * 1.5) * math.pi)) ** 0.5
    alb = tint(0.3 + 0.2 * ridges, (0.45, 0.36, 0.28))
    save("bark", alb, ridges, np.full((n, n), 0.9), strength=6)


def bleed(arr):
    """Preenche o RGB das áreas transparentes com a cor vizinha (evita bordas escuras nos mipmaps)."""
    a = arr[..., 3:4]
    rgb = arr[..., :3]
    acc_c, acc_a = rgb * a, a.copy()
    out = rgb.copy()
    for s in (2, 6, 18, 48):
        bc = ndimage.gaussian_filter(acc_c, (s, s, 0), mode="wrap")
        ba = ndimage.gaussian_filter(acc_a, (s, s, 0), mode="wrap")
        fill = bc / np.maximum(ba, 1e-6)
        m = (a[..., 0] < 0.5) & (ba[..., 0] > 1e-4)
        out[m] = np.where(np.isnan(fill[m]), out[m], fill[m])
    return np.concatenate([np.where(a > 0.5, rgb, out), a], -1)


def palm_frond(n=512, seed=17):
    """Folha de palmeira pinada (jerivá/palmeira-imperial): raque central e folíolos estreitos
    e pendentes. Desenhada em 2x e reduzida (antisserrilhado). Base embaixo, ponta em cima."""
    rng = np.random.default_rng(seed)
    N = n * 2
    img = Image.new("RGBA", (N, N), (70, 105, 40, 0))
    d = ImageDraw.Draw(img)
    cx = N * 0.5
    K = 58
    for k in range(K):
        t = (k + 0.5) / K                      # 0 base -> 1 ponta
        y0 = N * (0.97 - 0.94 * t)
        L = N * 0.47 * (math.sin(math.pi * min(1, t * 1.08 + 0.04)) ** 0.8) * rng.uniform(0.85, 1.05)
        for s in (-1, 1):
            if rng.random() < 0.06:
                continue                        # folíolo quebrado/ausente
            ang = math.radians(rng.uniform(28, 40))
            droop = rng.uniform(0.15, 0.32)
            w = N * 0.011 * rng.uniform(0.8, 1.2)
            g = rng.uniform(0.75, 1.05)
            yel = rng.uniform(0, 0.25) * (1 - t)
            col = (int((52 + 60 * yel) * g), int((112 + 30 * yel) * g), int((34 + 6 * yel) * g), 255)
            pts_l, pts_r = [], []
            M = 14
            for i in range(M + 1):
                q = i / M
                along = q * L
                px = cx + s * along * math.sin(math.pi / 2 - ang) * 1.0
                py = y0 - along * math.cos(math.pi / 2 - ang) * 0.9 + droop * L * q * q
                ww = w * math.sin(math.pi * min(1, q * 1.15 + 0.02)) ** 0.6
                nx, ny = 0.35, s * 1.0
                ln = math.hypot(nx, ny)
                pts_l.append((px - nx / ln * ww, py - ny / ln * ww * 0.6))
                pts_r.append((px + nx / ln * ww, py + ny / ln * ww * 0.6))
            d.polygon(pts_l + pts_r[::-1], fill=col)
    # raque
    for i in range(40):
        t0, t1 = i / 40, (i + 1) / 40
        wr = int(N * 0.012 * (1 - t0) + 2)
        d.line([(cx, N * (0.99 - 0.96 * t0)), (cx, N * (0.99 - 0.96 * t1))], fill=(118, 120, 62, 255), width=wr)
    img = img.resize((n, n), Image.LANCZOS)
    arr = np.asarray(img).astype(float) / 255
    arr = bleed(arr)
    h = arr[..., 3] * (0.6 + 0.4 * fbm(n, rng, 32, 3))
    save("palm_frond", arr[..., :3], h, np.full((n, n), 0.62), strength=2.5, alpha=arr[..., 3])


# ------------------------------------------------------------------ atlas de fachadas (edifícios vizinhos)
def facade_atlas(cell=512, seed=20):
    """8 células (4x2), cada uma = 1 vão (3 m) x 1 pavimento (3 m).
    Alpha do albedo = máscara de tingimento (1 = parede pintada).
    Canal azul do ORM traz metal; o 'emissive' (janelas acesas à noite) é derivado da máscara de vidro
    gravada em facade_glass.png."""
    rng = np.random.default_rng(seed)
    W, H = cell * 4, cell * 2
    alb = np.zeros((H, W, 3))
    tm = np.zeros((H, W))
    hgt = np.zeros((H, W))
    rough = np.zeros((H, W))
    metal = np.zeros((H, W))
    glass = np.zeros((H, W))
    px = cell / 3.0  # pixels por metro
    wall_noise = fbm(cell, rng, 8, 6)

    def rect(arr, c, x0, y0, x1, y1, val):
        cx, cy = (c % 4) * cell, (c // 4) * cell
        # y em metros a partir do piso (embaixo) -> linha da imagem
        r0 = cy + int(cell - y1 * px)
        r1 = cy + int(cell - y0 * px)
        c0 = cx + int(x0 * px)
        c1 = cx + int(x1 * px)
        arr[r0:r1, c0:c1] = val

    for c in range(8):
        cx, cy = (c % 4) * cell, (c // 4) * cell
        alb[cy:cy + cell, cx:cx + cell] = (0.88 + 0.08 * wall_noise[..., None]) * np.array([1, 0.99, 0.97])
        tm[cy:cy + cell, cx:cx + cell] = 1
        hgt[cy:cy + cell, cx:cx + cell] = 0.5 + 0.1 * wall_noise
        rough[cy:cy + cell, cx:cx + cell] = 0.85

    def window(c, x0, y0, x1, y1, frame=(0.95, 0.95, 0.93), grille=False, shutter=False):
        rect(alb, c, x0 - 0.08, y0 - 0.12, x1 + 0.08, y1 + 0.06, np.array(frame))
        rect(tm, c, x0 - 0.08, y0 - 0.12, x1 + 0.08, y1 + 0.06, 0)
        rect(hgt, c, x0 - 0.08, y0 - 0.12, x1 + 0.08, y1 + 0.06, 0.62)
        rect(alb, c, x0, y0, x1, y1, np.array([0.12, 0.15, 0.18]))
        rect(hgt, c, x0, y0, x1, y1, 0.3)
        rect(rough, c, x0, y0, x1, y1, 0.08)
        rect(metal, c, x0, y0, x1, y1, 0.1)
        rect(glass, c, x0, y0, x1, y1, 1)
        # caixilhos
        xm = (x0 + x1) / 2
        rect(alb, c, xm - 0.025, y0, xm + 0.025, y1, np.array(frame))
        rect(glass, c, xm - 0.025, y0, xm + 0.025, y1, 0)
        rect(alb, c, x0, y0 - 0.12, x1, y0 - 0.04, np.array([0.8, 0.8, 0.78]))  # peitoril
        if grille:
            for k in range(1, 8):
                xx = x0 + (x1 - x0) * k / 8
                rect(alb, c, xx - 0.012, y0, xx + 0.012, y1, np.array([0.1, 0.1, 0.1]))
                rect(glass, c, xx - 0.012, y0, xx + 0.012, y1, 0)
        if shutter:
            for xs in (x0 - 0.55, x1 + 0.05):
                rect(alb, c, xs, y0, xs + 0.5, y1, np.array([0.18, 0.32, 0.22]))
                rect(tm, c, xs, y0, xs + 0.5, y1, 0)
                for k in range(12):
                    yy = y0 + (y1 - y0) * k / 12
                    rect(alb, c, xs, yy, xs + 0.5, yy + 0.02, np.array([0.1, 0.2, 0.14]))

    # 0: residencial com grade
    window(0, 0.9, 1.0, 2.1, 2.25, grille=True)
    # 1: residencial com venezianas
    window(1, 1.0, 0.95, 2.0, 2.3, frame=(0.98, 0.98, 0.96), shutter=True)
    # 2: loja com porta de enrolar (térreo)
    rect(alb, 2, 0.15, 0.0, 2.85, 2.45, np.array([0.55, 0.57, 0.6]))
    rect(tm, 2, 0.15, 0.0, 2.85, 2.45, 0)
    rect(metal, 2, 0.15, 0.0, 2.85, 2.45, 0.6)
    rect(rough, 2, 0.15, 0.0, 2.85, 2.45, 0.45)
    for k in range(40):
        y = 0.05 + k * 0.06
        rect(alb, 2, 0.15, y, 2.85, y + 0.012, np.array([0.35, 0.36, 0.38]))
        rect(hgt, 2, 0.15, y, 2.85, y + 0.012, 0.35)
    rect(alb, 2, 0.0, 2.5, 3.0, 2.95, np.array([0.75, 0.2, 0.15]))  # faixa de letreiro
    # 3: loja envidraçada
    rect(alb, 3, 0.1, 0.0, 2.9, 2.5, np.array([0.1, 0.12, 0.14]))
    rect(glass, 3, 0.1, 0.0, 2.9, 2.5, 1)
    rect(tm, 3, 0.1, 0.0, 2.9, 2.5, 0)
    rect(rough, 3, 0.1, 0.0, 2.9, 2.5, 0.05)
    rect(alb, 3, 1.47, 0.0, 1.53, 2.5, np.array([0.7, 0.7, 0.72]))
    rect(alb, 3, 0.0, 2.55, 3.0, 2.95, np.array([0.15, 0.3, 0.6]))
    # 4: apartamento com sacada
    window(4, 0.5, 0.05, 2.5, 2.4, frame=(0.85, 0.86, 0.88))
    rect(alb, 4, 0.3, 0.0, 2.7, 1.05, np.array([0.92, 0.92, 0.9]))
    rect(tm, 4, 0.3, 0.0, 2.7, 1.05, 0)
    rect(glass, 4, 0.3, 0.0, 2.7, 1.05, 0)
    rect(hgt, 4, 0.3, 0.0, 2.7, 1.05, 0.9)
    # 5: escritório (pano de vidro em faixa)
    rect(alb, 5, 0.0, 0.85, 3.0, 2.6, np.array([0.16, 0.22, 0.27]))
    rect(glass, 5, 0.0, 0.85, 3.0, 2.6, 1)
    rect(tm, 5, 0.0, 0.85, 3.0, 2.6, 0)
    rect(rough, 5, 0.0, 0.85, 3.0, 2.6, 0.04)
    rect(metal, 5, 0.0, 0.85, 3.0, 2.6, 0.3)
    rect(alb, 5, 1.48, 0.85, 1.52, 2.6, np.array([0.5, 0.52, 0.55]))
    # 6: galpão (chapa metálica com faixa de iluminação zenital)
    cx, cy = 2 * cell, cell
    yy, xx = np.mgrid[0:cell, 0:cell] / cell
    corr = (np.abs(((xx * 15) % 1) - 0.5) * 4 - 0.6).clip(0, 1)
    alb[cy:cy + cell, cx:cx + cell] = (0.78 + 0.06 * corr[..., None]) * np.array([0.92, 0.94, 0.96])
    hgt[cy:cy + cell, cx:cx + cell] = corr
    metal[cy:cy + cell, cx:cx + cell] = 0.5
    rough[cy:cy + cell, cx:cx + cell] = 0.45
    tm[cy:cy + cell, cx:cx + cell] = 0.35
    rect(alb, 6, 0.0, 2.3, 3.0, 2.8, np.array([0.55, 0.6, 0.62]))
    rect(glass, 6, 0.0, 2.3, 3.0, 2.8, 0.6)
    # 7: parede cega com basculante
    window(7, 1.2, 1.8, 1.8, 2.3)
    # textura de reboco e sujeira na base
    dirt = np.zeros((H, W))
    for c in range(8):
        cx, cy = (c % 4) * cell, (c // 4) * cell
        g = np.linspace(0, 1, cell)[:, None] ** 6
        dirt[cy:cy + cell, cx:cx + cell] = g * 0.25
    alb = alb * (1 - dirt[..., None])
    os.makedirs(OUT, exist_ok=True)
    a8 = (alb.clip(0, 1) * 255).astype(np.uint8)
    Image.fromarray(np.dstack([a8, (tm * 255).astype(np.uint8)]), "RGBA").save(os.path.join(OUT, "facade_atlas_albedo.png"), optimize=True)
    Image.fromarray(normal_from_height(blur_wrap(hgt, 1.0), 5)).save(os.path.join(OUT, "facade_atlas_normal.jpg"), quality=90)
    orm = np.stack([np.ones_like(rough), rough, metal], -1)
    Image.fromarray((orm * 255).astype(np.uint8)).save(os.path.join(OUT, "facade_atlas_orm.jpg"), quality=90)
    Image.fromarray((glass.clip(0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, "facade_atlas_glass.png"), optimize=True)
    print("   facade_atlas", file=sys.stderr)


def roof_flat(n=512, seed=21):
    """Laje impermeabilizada / telhado plano dos vizinhos."""
    rng = np.random.default_rng(seed)
    f = fbm(n, rng, 6, 6)
    stains = blur_wrap(fbm(n, rng, 3, 4) ** 2, 8)
    g = 0.55 + 0.1 * f - 0.2 * stains
    save("roof_flat", tint(g, (0.98, 0.97, 0.95)), f, 0.9 - 0.1 * stains, strength=2)


def clock_face(n=1024):
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = n / 2
    d.ellipse([8, 8, n - 8, n - 8], fill=(245, 243, 232, 255), outline=(30, 30, 30, 255), width=18)
    for k in range(60):
        a = k / 60 * math.pi * 2
        r0 = c - 40 if k % 5 else c - 90
        w = 6 if k % 5 else 16
        d.line([(c + math.sin(a) * r0, c - math.cos(a) * r0), (c + math.sin(a) * (c - 24), c - math.cos(a) * (c - 24))],
               fill=(25, 25, 25, 255), width=w)
    try:
        font = ImageFont.truetype("DejaVuSerif-Bold.ttf", 90)
    except OSError:
        font = ImageFont.load_default()
    nums = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"]
    for k, s in enumerate(nums):
        a = k / 12 * math.pi * 2
        r = c - 170
        x, y = c + math.sin(a) * r, c - math.cos(a) * r
        bb = d.textbbox((0, 0), s, font=font)
        d.text((x - (bb[2] - bb[0]) / 2, y - (bb[3] - bb[1]) / 2 - bb[1]), s, fill=(25, 25, 25, 255), font=font)
    img.save(os.path.join(OUT, "clock_face_albedo.png"), optimize=True)
    print("   clock_face", file=sys.stderr)


def main():
    print("gerando texturas...", file=sys.stderr)
    only = set(sys.argv[1:])
    for fn in (plaster, brick, roof_tile, metal_corrugated, concrete, granite, pavers, portuguese_pavement,
               asphalt, grass, soil, wood, painted_metal, water, leaves, bark, palm_frond, facade_atlas,
               roof_flat, clock_face):
        if not only or fn.__name__ in only:
            fn()


if __name__ == "__main__":
    main()
