# Planejador de Dívidas

Reconstruído em 26/12/2026 a partir do print do Vitor: renda média
R$ 4.423,42 e despesas essenciais R$ 0 porque nenhuma categoria estava
marcada como essencial. A tela antiga só simulava com margem manual e
duas estratégias; agora é planejamento completo.

## Essenciais sem marcação esquecida

- `sugerirEssenciais` (domínio) reconhece pelo nome/grupo da categoria,
  sem acento: moradia/aluguel/condomínio, contas/água/luz/internet,
  alimentação/mercado, saúde, transporte e educação/faculdade. Nunca
  sugere financeira, lazer, vestuário ou assinaturas.
- Na tela, card de confirmação de 1 toque ("Confirmar todas como
  essenciais" grava `categoria.essencial`, que sincroniza e melhora
  fôlego/relatórios) ou "Agora não" (dispensa guardada no estado).
- Enquanto não confirma, `estimarEssenciais` usa o histórico das
  sugeridas (média dos 3 meses fechados, só meses com movimento, só
  BRL) e a tela rotula "estimativa pelo histórico". Essencial nunca
  volta a ser R$ 0 por esquecimento quando há histórico.
- Renda média também divide só por meses com receita, para mês vazio
  não diluir.

## Inventário

`listarDividas` junta, sem duplicar:

- cartão com saldo negativo (vencimento da fatura atual);
- compras parceladas recorrentes (saldo = parcelas restantes, incluindo
  ocorrências que o gerador ainda não lançou — ele só gera 3 meses);
- passivos do Patrimônio (empréstimo/financiamento);
- contas vencidas (previsto de despesa com data passada, fora cartão e
  fora recorrência);
- dívidas manuais cadastradas na tela (saldo, parcela, taxa,
  vencimento).

Cada dívida tem origem, parcela mensal, vencimento e dias de atraso.
Taxa editável por dívida e incluir/excluir do plano, tudo persistido.

## Plano

- Margem segura = renda média − essenciais − reserva intocável.
- Aporte extra mensal (freelance/hora extra) e aporte único com mês
  (13º, venda, restituição) entram como cenário.
- Três ordens de ataque comparadas lado a lado: maior juros primeiro
  (avalanche), menor saldo primeiro (bola de neve) e vencida primeiro.
  Todas pagam as parcelas mínimas; muda o destino do extra. Cada uma
  mostra data de quitação, juros totais e caixa liberado ao fim.
  Recomendada: menor juros (desempate menor prazo), exceto vencida com
  mais de 30 dias quando limpar o atraso custa até 10% de juros a mais.
- Plano mês a mês: quanto sai, para quem, juros do mês, saldo restante,
  caixa já liberado e o que quita naquele mês.
- Veredito em uma frase no topo, com os números.
- Renegociação: desconto alvo gera proposta à vista, economia e 12x sem
  juros, com roteiro curto de ligação e alerta anti-golpe de boleto.
- Alertas de atraso em linguagem simples (atenção até 30 dias, urgente
  depois, risco de nome sujo acima de 90, sem assustar).
- Acompanhamento: "Paguei este mês" registra o pagamento; dívida manual
  abate o saldo e o plano recalcula na hora. Atrasar não gera bronca, só
  número novo a partir dos saldos de hoje.
- Integração: caixa liberado conversa com fôlego do mês e livre por dia
  (links na tela), contas vencendo em Vencimentos e quitação antecipada
  no Simulador de Cenários.

## Persistência

Estado do plano (manuais, reserva, estratégia, aportes, exclusões,
taxas, dispensas e pagamentos) em linha única:

- Dexie v16, tabela `planoDividas` (`{ id, dados }`);
- Supabase `public.plano_dividas` (`dados jsonb`, PK `(user_id, id)`,
  RLS dono + família via `familia_pode_ver/familia_pode_escrever`,
  realtime), migração `20261226_plano_dividas.sql` aplicada em
  26/12/2026 com backup antes em
  `backups/backup-2026-12-26-antes-plano-dividas.json` (fora do repo);
- sync genérico via `ORDEM_TABELAS`/`mapping.ts`, backup local inclui a
  tabela. Modo local sem login funciona igual.

## Limites honestos

- Atraso de fatura de cartão fechada e não paga não é derivável do saldo
  da conta; o vencimento mostrado é o da fatura atual.
- Taxa de juros de cartão/parcelada não vem dos dados: começa em 0 e a
  pessoa ajusta. Sem taxa, a ordem por juros empata e o desempate é
  atraso/prazo.
- Simulação supõe renda, essencial e taxas constantes; é plano, não
  promessa. Não testado em aparelho real.
