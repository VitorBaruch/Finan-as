# OCR local sem CDN — avaliação (foto do caderno/ponto)

**Atualização 29/12/2026 (noite): implementado.** Worker, núcleo
(2 variantes LSTM) e idioma `por` (best_int) empacotados em
`/ocr/v7/` pelo build, cache offline no service worker e CSP
ajustada — medição, limites e o teste que falta (foto real no
navegador/APK) em `docs/escala-seguranca-prontidao.md`, seção 1.
O texto abaixo é a avaliação original, mantida como registro.
Fixtures sintéticas de ruído de OCR (O por 0, S por 5, "RS" por
"R$", confiança baixa — nenhum dado real) cobrem o parser em
`src/domain/__tests__/ocr-fixtures-sinteticas.test.ts`; foto real no
aparelho continua sendo o teste que falta.

## Como está hoje

- `tesseract.js` 7 é dependência do projeto e entra por `import()`
  dinâmico: quem nunca usa a foto não baixa o motor no carregamento
  inicial.
- Mas `createWorker('por', ...)` sem caminhos usa os padrões da
  biblioteca: script do worker, núcleo WASM (`tesseract.js-core`) e o
  idioma português (`por.traineddata`) vêm de **CDN na primeira vez**,
  precisando de internet; depois ficam em cache do navegador
  (IndexedDB). No app Android empacotado acontece o mesmo: sem
  internet na primeira foto, o OCR não abre.
- A CSP de produção (`vercel.json`: `script-src 'self'` + hash,
  `worker-src 'self'`) tende a **bloquear** esse caminho CDN/blob na
  web. Ou seja: além de depender de terceiro, o OCR web pode já estar
  quebrado em produção — confirmar no aparelho/site antes de divulgar
  a função. A foto em si não sai do aparelho em nenhum dos caminhos.

## Empacotar local é viável, sem custo

O Tesseract.js aceita caminhos próprios, então dá para servir tudo da
mesma origem, copiado no build a partir do `node_modules` já instalado
(sem baixar binário novo nem pagar serviço):

```ts
const worker = await createWorker('por', undefined, {
  workerPath: '/ocr/worker.min.js',   // de tesseract.js/dist
  corePath: '/ocr/core',              // de tesseract.js-core (WASM)
  langPath: '/ocr/lang',              // por.traineddata.gz (modelo fast)
  gzip: true,
})
```

Peças e tamanho qualitativo (medir no build; ordem de grandeza):

| Peça | Tamanho aproximado | Observação |
|---|---|---|
| Script do worker | dezenas de KB | Vai em `public/ocr/` |
| Núcleo WASM (`tesseract.js-core`) | alguns MB no total, variantes SIMD/não-SIMD | O navegador baixa só a variante que usa; no APK todas ocupam espaço |
| Idioma português `por` (modelo *fast*) | ~1–2 MB comprimido | O modelo *best* é várias vezes maior e não compensa para caderno; ficar no *fast* |
| Chunk JS do `tesseract.js` | já existe hoje, sob demanda | Sem mudança |

Efeitos:

- **Web/PWA:** arquivos em `public/ocr/` só são baixados quando a
  pessoa usa a foto (não pesam no carregamento inicial); com regra de
  cache no service worker, a segunda vez funciona offline. CSP
  continua fechada (`'self'`), sem liberar CDN.
- **Android:** os mesmos arquivos vão dentro do APK/AAB — alguns MB a
  mais no pacote, OCR funcionando offline desde a primeira foto.
  Para loja isso é aceitável; é o preço de não depender de CDN.
- **Licença:** Tesseract.js/core e dados de idioma são Apache-2.0;
  manter os avisos de licença dos pacotes.
- **Build:** passo de cópia `node_modules → public/ocr` (script ou
  plugin do Vite) rodando no `npm run build`, para não versionar
  binário no repositório nem deixar arquivo velho quando a dependência
  atualizar. Conferir que o `cap sync` leva `public/ocr` para o
  Android e que o service worker não tenta precachear os MB do OCR
  para todo mundo.

## Recomendação

Empacotar local com o modelo *fast* antes de divulgar a foto do
caderno ou enviar para loja. Não é urgente para uso próprio com
internet, mas é o que destrava OCR offline, fecha a CSP sem exceção e
tira a dependência de CDN de terceiro. Alternativas descartadas:
OCR em nuvem (custo + foto saindo do aparelho, contra a promessa da
Privacidade) e ML Kit nativo Android (só Android, nova dependência
nativa e outra frente com o Antigravity; reconsiderar só se a
qualidade do Tesseract em letra de mão virar o gargalo).
