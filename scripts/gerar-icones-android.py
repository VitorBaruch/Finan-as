#!/usr/bin/env python3
"""Ícones e splash Android a partir do logo casa-coração já aprovado.

Fonte: public/icons/icon-maskable-512.png (512, fundo cheio).
Gera mipmap legado/redondo/adaptativo e splash retrato/paisagem
nas densidades que o Capacitor criou. Rode depois de `cap add android`
ou quando o logo mudar: python3 scripts/gerar-icones-android.py
"""
import os
from PIL import Image, ImageDraw

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(BASE, 'android/app/src/main/res')
logo = Image.open(os.path.join(BASE, 'public/icons/icon-maskable-512.png')).convert('RGBA')
FUNDO = (42, 6, 94, 255)  # #2a065e

DENSIDADES = {
    'mdpi': (48, 108),
    'hdpi': (72, 162),
    'xhdpi': (96, 216),
    'xxhdpi': (144, 324),
    'xxxhdpi': (192, 432),
}

for densidade, (legado, adaptativo) in DENSIDADES.items():
    pasta = os.path.join(RES, f'mipmap-{densidade}')
    os.makedirs(pasta, exist_ok=True)
    # Legado quadrado
    logo.resize((legado, legado), Image.LANCZOS).save(os.path.join(pasta, 'ic_launcher.png'))
    # Legado redondo: máscara circular sobre o mesmo logo
    redondo = logo.resize((legado, legado), Image.LANCZOS)
    mascara = Image.new('L', (legado, legado), 0)
    ImageDraw.Draw(mascara).ellipse([0, 0, legado - 1, legado - 1], fill=255)
    redondo.putalpha(mascara)
    redondo.save(os.path.join(pasta, 'ic_launcher_round.png'))
    # Adaptativo: logo com respiro dentro da zona segura (72/108),
    # fundo vem da cor ic_launcher_background.
    frente = Image.new('RGBA', (adaptativo, adaptativo), (0, 0, 0, 0))
    lado = round(adaptativo * 0.72)
    frente.paste(logo.resize((lado, lado), Image.LANCZOS),
                 ((adaptativo - lado) // 2, (adaptativo - lado) // 2))
    frente.save(os.path.join(pasta, 'ic_launcher_foreground.png'))
    print('icone', densidade)

# Cor de fundo do ícone adaptativo = roxo profundo do logo
with open(os.path.join(RES, 'values/ic_launcher_background.xml'), 'w') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            '    <color name="ic_launcher_background">#2A065E</color>\n</resources>\n')

SPLASH = {
    'drawable': (480, 320),
    'drawable-port-mdpi': (320, 480), 'drawable-port-hdpi': (480, 800),
    'drawable-port-xhdpi': (720, 1280), 'drawable-port-xxhdpi': (960, 1600),
    'drawable-port-xxxhdpi': (1280, 1920),
    'drawable-land-mdpi': (480, 320), 'drawable-land-hdpi': (800, 480),
    'drawable-land-xhdpi': (1280, 720), 'drawable-land-xxhdpi': (1600, 960),
    'drawable-land-xxxhdpi': (1920, 1280),
}
for pasta_nome, (largura, altura) in SPLASH.items():
    pasta = os.path.join(RES, pasta_nome)
    os.makedirs(pasta, exist_ok=True)
    tela = Image.new('RGBA', (largura, altura), FUNDO)
    lado = round(min(largura, altura) * 0.42)
    tela.paste(logo.resize((lado, lado), Image.LANCZOS),
               ((largura - lado) // 2, (altura - lado) // 2))
    tela.convert('RGB').save(os.path.join(pasta, 'splash.png'))
    print('splash', pasta_nome)

# Ícone da loja (512) e gráfico de destaque (1024x500) do pacote Play
loja = os.path.join(BASE, 'loja')
os.makedirs(os.path.join(loja, 'telas'), exist_ok=True)
logo.resize((512, 512), Image.LANCZOS).save(os.path.join(loja, 'icone-512.png'))
destaque = Image.new('RGBA', (1024, 500), FUNDO)
lado = 360
destaque.paste(logo.resize((lado, lado), Image.LANCZOS), ((1024 - lado) // 2, (500 - lado) // 2))
destaque.convert('RGB').save(os.path.join(loja, 'grafico-destaque-1024x500.png'))
print('loja icone + destaque')
