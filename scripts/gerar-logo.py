#!/usr/bin/env python3
"""Gera o logo 'casa com coração' do Finanças da Família em SVG (+ PNG local via PIL)."""
import math, os

BASE = os.path.expanduser('~/workspace/financas-familia/codigo')

# Geometria (viewBox 512) — casa violeta->rosa, telhado subindo como gráfico,
# coração vazado, ponto lima no topo, sobre roxo profundo.
CASA = "M116 284 L222 188 L292 254 L396 152 V398 Q396 428 366 428 H146 Q116 428 116 398 Z"
CORACAO = ("M256 390 C238 366 180 334 180 292 C180 263 201 244 226 244 "
           "C240 244 251 252 256 263 C261 252 272 244 286 244 "
           "C311 244 332 263 332 292 C332 334 274 366 256 390 Z")
TELHADO = "M82 264 L222 126 L292 198 L390 98"

def svg(maskable=False, prefixo=''):
    fundo = ('<rect width="512" height="512" fill="url(#%sfundo)"/>' % prefixo) if maskable else \
            ('<rect width="512" height="512" rx="112" fill="url(#%sfundo)"/>' % prefixo)
    abre = '<g transform="translate(56 56) scale(0.78125)">' if maskable else '<g>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Finanças da Família">
  <defs>
    <linearGradient id="{prefixo}fundo" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4c1d95"/><stop offset="1" stop-color="#2a065e"/>
    </linearGradient>
    <linearGradient id="{prefixo}casa" x1="0" y1="0" x2="1" y2="0.35">
      <stop offset="0" stop-color="#9333ea"/><stop offset="1" stop-color="#f472b6"/>
    </linearGradient>
    <linearGradient id="{prefixo}telhado" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="#a855f7"/><stop offset="1" stop-color="#f9a8d4"/>
    </linearGradient>
  </defs>
  {fundo}
  {abre}
    <path fill="url(#{prefixo}casa)" fill-rule="evenodd" d="{CASA} {CORACAO}"/>
    <path d="{TELHADO}" fill="none" stroke="url(#{prefixo}telhado)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="424" cy="82" r="27" fill="#a3e635"/>
  </g>
</svg>
'''

os.makedirs(f'{BASE}/public/icons', exist_ok=True)
for caminho, conteudo in [
    ('public/favicon.svg', svg()),
    ('public/icons/icon.svg', svg()),
    ('public/icons/icon-maskable.svg', svg(maskable=True)),
]:
    with open(f'{BASE}/{caminho}', 'w') as f:
        f.write(conteudo)
    print('svg', caminho)

# ---- PNGs locais (apple-touch/PWA) desenhados com PIL, supersampling 4x ----
from PIL import Image, ImageDraw

def lerp(a, b, t): return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
def hexc(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))

def gradiente(tam, c1, c2, diagonal=True):
    pequeno = 64
    img = Image.new('RGB', (pequeno, pequeno))
    px = img.load()
    for y in range(pequeno):
        for x in range(pequeno):
            t = (x + y) / (2 * pequeno) if diagonal else x / pequeno
            px[x, y] = lerp(c1, c2, t)
    return img.resize((tam, tam), Image.BILINEAR)

def bezier(p0, p1, p2, p3, n=40):
    pts = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        pts.append((u**3*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t**3*p3[0],
                    u**3*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t**3*p3[1]))
    return pts

def coracao_pts():
    pts = [(256, 390)]
    pts += bezier((256,390),(238,366),(180,334),(180,292))
    pts += bezier((180,292),(180,263),(201,244),(226,244))
    pts += bezier((226,244),(240,244),(251,252),(256,263))
    pts += bezier((256,263),(261,252),(272,244),(286,244))
    pts += bezier((286,244),(311,244),(332,263),(332,292))
    pts += bezier((332,292),(332,334),(274,366),(256,390))
    return pts

def desenhar(tam_final, maskable=False):
    S = 4; T = tam_final * S; k = T / 512
    img = gradiente(T, hexc('#4c1d95'), hexc('#2a065e')).convert('RGBA')
    if not maskable:  # cantos arredondados transparentes
        masc = Image.new('L', (T, T), 0)
        ImageDraw.Draw(masc).rounded_rectangle([0, 0, T-1, T-1], radius=112*k, fill=255)
        img.putalpha(masc)
    escala = 0.78125 if maskable else 1.0
    off = 56 if maskable else 0
    def P(x, y): return ((off + x*escala)*k, (off + y*escala)*k)
    # casa com gradiente horizontal via máscara
    casa_masc = Image.new('L', (T, T), 0)
    d = ImageDraw.Draw(casa_masc)
    casa = [(116,284),(222,188),(292,254),(396,152),(396,398)]
    d.polygon([P(x,y) for x,y in casa] + [P(366,428), P(146,428), P(116,398)], fill=255)
    d.rounded_rectangle([P(116,368)[0], P(116,368)[1], P(396,428)[0], P(396,428)[1]], radius=30*k*escala, fill=255)
    d.polygon([P(x,y) for x,y in coracao_pts()], fill=0)
    casa_img = gradiente(T, hexc('#9333ea'), hexc('#f472b6'), diagonal=False).convert('RGBA')
    img.paste(casa_img, (0,0), casa_masc)
    d = ImageDraw.Draw(img)
    telhado = [P(82,264), P(222,126), P(292,198), P(390,98)]
    d.line(telhado, fill=hexc('#d879c8') + (255,), width=round(34*k*escala), joint='curve')
    for x, y in (telhado[0], telhado[-1]):
        r = 17*k*escala; d.ellipse([x-r, y-r, x+r, y+r], fill=hexc('#d879c8') + (255,))
    cx, cy = P(424, 82); r = 27*k*escala
    d.ellipse([cx-r, cy-r, cx+r, cy+r], fill=hexc('#a3e635') + (255,))
    return img.resize((tam_final, tam_final), Image.LANCZOS)

for nome, tam, mask in [('icon-192.png',192,False),('icon-512.png',512,False),
                        ('icon-maskable-512.png',512,True),('apple-touch-icon.png',180,True)]:
    desenhar(tam, mask).save(f'{BASE}/public/icons/{nome}')
    print('png', nome)
desenhar(512).save('/tmp/logo-preview.png')
print('preview /tmp/logo-preview.png')
