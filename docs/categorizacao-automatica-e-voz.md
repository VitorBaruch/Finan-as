# Categorização automática e lançamento por voz

## Como uma compra se categoriza sozinha

Ordem de decisão, igual no app (`src/domain/categorizacao.ts`) e no servidor
do banco conectado (`supabase/functions/banco-conectado/index.ts`, função
`categorizar`):

1. **Regra da pessoa** — a mais específica vence ("posto ipiranga" > "posto").
   Regra aprendida de CNPJ guarda os 14 dígitos e casa formatado ou corrido.
2. **Memória da loja** — mesmo CNPJ (dígito verificador conferido) ou mesmo
   estabelecimento normalizado (sem prefixo do banco, número, "LTDA", UF) que
   a pessoa já classificou: categoriza igual sozinho e explica
   ("categorizei porque você já classificou X assim"). Loja classificada de
   jeitos diferentes vira dúvida, sem chute.
3. **Arquivo** (importação) — categoria escrita no extrato/fatura.
4. **Dicionário brasileiro** — segmento ("supermercado", "posto", "farmácia")
   e rede conhecida e distintiva pelo nome, apontando para categoria que a
   pessoa já tem. Nome ambíguo ("extra", "dia", "amazon" sozinho) fica de
   fora; "mercado livre/pago" não é supermercado.
5. **Categoria da Pluggy** (servidor, quando vier na transação) como dica.
6. **Histórico parecido** (cliente) — descrições semelhantes votam.
7. **Reserva** ("Outras Despesas/Receitas") — e reserva **não ensina**: o que
   caiu nela não vota na memória, senão o erro se reforça para sempre.

Corrigir a categoria de um lançamento aprende na hora: CNPJ vira a regra (ou o
nome limpo da loja), previstas semelhantes são oferecidas para ajustar junto,
realizado antigo nunca é recategorizado sem a pessoa mandar.

**Fila "precisam de você"** (Configurações → Banco conectado e tela de
Regras): só compras automáticas que caíram na reserva, agrupadas por loja.
Uma decisão resolve todas as daquela loja, ensina a regra para as próximas e
ajusta previstas semelhantes. O que já categorizou sozinho não aparece.

## Notificação do celular: o que não dá

PWA não lê notificação de outros aplicativos — o navegador não permite, e o
app não promete isso (texto na tela do banco conectado). O caminho automático
real é o banco conectado (Pluggy, só leitura); para entrar na hora: foto do
comprovante, texto rápido ou voz.

## Lançamento por voz

Botão + → aba **Falando** e microfone grande na entrada rápida da Hoje.
Web Speech API do navegador, pt-BR, permissão só no toque, estado "ouvindo",
transcrição visível, prévia "Entendi: …" com conta/categoria/titular
editáveis e **Confirmar** grande embaixo; depois de confirmar dá para falar o
próximo sem fechar.

Parse (`src/domain/voz.ts`): valor em número ("Uber 20 reais") ou por extenso
("vinte e cinco reais e cinquenta centavos", "mil e duzentos"), descrição
limpa de verbo de enchimento ("gastei no uber"), titular citado, categoria
pelo mesmo motor da categorização automática ("supermercado" → Alimentação,
"escola" → Educação). Sem reconhecimento no navegador, o mesmo texto pode ser
digitado e o entendimento é o mesmo.

Privacidade, escrita na tela: o microfone só liga no toque; quem reconhece é
o navegador (no Chrome, o áudio vai para o serviço de voz do Google); o app
não grava nem guarda áudio, só o lançamento confirmado (tag `voz`).

## Limites honestos

- CNPJ só ajuda quando o banco manda o CNPJ na descrição; sem ele, vale nome
  normalizado + dicionário + memória.
- Dicionário não cobre comércio local desconhecido: primeira compra cai na
  fila, uma correção ensina para sempre.
- Voz depende do navegador (Chrome Android/desktop funciona; Safari/iOS tem
  suporte parcial) e, no Chrome, de internet para reconhecer.
- A Edge Function precisa ser republicada para o servidor usar o motor novo;
  até lá, o cliente já categoriza na importação, na voz e na fila.
