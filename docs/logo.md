# Logo — casa com coração

Escolhido pelo Vitor em 26/12/2026 entre três conceitos. Casa violeta→rosa
sobre roxo profundo, o telhado subindo como gráfico de crescimento, coração
vazado no meio e o ponto lima (a folga) no topo: família, casa e dinheiro
subindo num desenho só.

## Onde vive

- `src/components/Logo.tsx` — componente reutilizável (login, sidebar,
  gaveta, barra do celular). Fundo próprio, legível nos temas Colorido e
  Essencial, claro e escuro.
- `public/favicon.svg` e `public/icons/icon.svg` — mesmo desenho vetorial.
- `public/icons/icon-maskable.svg` — fundo cheio e símbolo dentro da zona
  segura, para o recorte adaptativo do Android.
- `public/icons/*.png` — 192/512/maskable/apple-touch gerados localmente
  para PWA e iOS. Atenção: o push por snapshot só aceita UTF-8, então os
  PNG não sobem; em produção valem os SVG do manifest.
- Templates de e-mail (`supabase/templates/*.html`) — SVG inline no
  cabeçalho; cliente que não suporta (Gmail) remove o desenho e fica só o
  nome, sem imagem quebrada.
- PDF (`src/domain/exportarPdf.ts`) — logo redesenhado com as formas do
  jsPDF, cores em tom médio (PDF não tem gradiente aqui).

## Para mudar o desenho

Edite a geometria em `scripts/gerar-logo.py` e em `src/components/Logo.tsx`
(mesmos números), rode `python3 scripts/gerar-logo.py` para regenerar
favicon/ícones/PNG e atualize os templates de e-mail e o PDF se a forma
mudar. Suba a versão do cache em `public/sw.js` para o aparelho trocar o
ícone antigo.
