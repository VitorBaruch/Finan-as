# Cálculos — fontes, anos-base e premissas

Auditoria de 27/12/2026. Regra da casa: cálculo educador, decisão do
usuário, nenhuma recomendação de investimento. Toda tabela tem ano
rotulado na tela e premissa editável; tabela futura não confirmada nunca
é inventada — mantém-se a última oficial com o ano visível.

## Tributário e folha (referência 2026)

- **INSS empregado**: faixas até R$ 1.621,00 / 2.902,84 / 4.354,27 /
  8.475,55 a 7,5% / 9% / 12% / 14% progressivos. Fonte: Portaria
  Interministerial MPS/MF nº 13/2026; tabela oficial em
  https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal
- **IR mensal 2026**: base isenta até R$ 2.428,80; 7,5% até 2.826,65;
  15% até 3.751,05; 22,5% até 4.664,68; 27,5% acima. Dependente
  R$ 189,59/mês; desconto simplificado mensal até R$ 607,20 (vale o mais
  vantajoso entre simplificado e deduções legais). Fonte: Receita
  Federal, Tributação de 2026,
  https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026
- **Redutor Lei nº 15.270/2025**: mensal — rendimentos tributáveis até
  R$ 5.000: redução até R$ 312,89 (zera o imposto); R$ 5.000,01 a
  7.350: redução = 978,62 − 0,133145 × rendimento; acima: zero; sempre
  limitada ao imposto. Anual (ano-calendário 2026) — até R$ 60.000:
  até R$ 2.694,15; R$ 60.000,01 a 88.200: 8.429,73 − 0,095575 ×
  rendimento. Fonte: Lei nº 15.270/2025 (Planalto) e Receita Federal.
- **IRPF anual ano-calendário 2026**: base isenta até R$ 29.145,60;
  faixas 33.919,80 / 45.012,60 / 55.976,16; dependente R$ 2.275,08/ano;
  educação até R$ 3.561,50 por pessoa; desconto simplificado 20% com
  teto de R$ 17.640,00. Fonte: Receita Federal, Tributação de 2026.
- **Ganho de capital**: 15% até R$ 5 mi de ganho, 17,5% de 5 a 10 mi,
  20% de 10 a 30 mi, 22,5% acima, por parcela. Fonte: Lei nº
  8.981/1995, art. 21. Isenções explicadas na tela (único imóvel até
  R$ 440 mil, pequeno valor, reinvestimento residencial em 180 dias);
  apuração oficial é no GCAP da Receita.
- **Carnê-leão**: tabela mensal real (não anual ÷ 12), deduções de
  livro-caixa, INSS e dependentes, com o redutor mensal.

## Previdência e aposentadoria

- **Coeficiente INSS**: 60% da média de todos os salários desde
  jul/1994 + 2 pontos por ano acima de 15 anos (mulher) ou 20 (homem),
  piso salário mínimo e teto do ano. Fonte: EC nº 103/2019, art. 26;
  piso/teto 2026 pela Portaria MPS/MF nº 13/2026. Estimativa: conferir
  no Meu INSS.
- **PGBL**: dedução até 12% da renda tributável na declaração completa;
  IR no resgate sobre o total. **VGBL**: sem dedução; IR só sobre o
  rendimento. Fonte: Lei nº 9.250/1995 e SUSEP.
- **Tabela regressiva previdência**: 35% até 2 anos, 30% 2–4, 25% 4–6,
  20% 6–8, 15% 8–10, 10% acima de 10, por prazo de cada aporte. Fonte:
  Lei nº 11.053/2004, art. 1º. Progressiva: tabela do IRPF, retenção de
  15% como antecipação.
- **IR renda fixa**: 22,5% até 180 dias, 20% 181–360, 17,5% 361–720,
  15% acima. Fonte: Lei nº 11.033/2004. LCI/LCA de pessoa física são
  isentas nas regras atuais — marcável por item; mudança futura de lei
  entra como premissa editável, não como fato.
- **FGC**: alerta acima de R$ 250 mil por instituição/conglomerado
  (limite editável). Fonte: Fundo Garantidor de Créditos.

## Trabalho e cenários

- **FGTS**: depósito de 8% da remuneração (2% aprendiz), multa de 40%
  na demissão sem justa causa e 20% no acordo. Fonte: Lei nº
  8.036/1990 e CLT art. 484-A.
- **Adicional noturno**: 20% sobre a hora reduzida de 52min30 entre
  22h e 5h, extra incidindo no trecho. Fonte: CLT arts. 73 e 59.
- **Amortização SAC e Price**: fórmulas clássicas mês a mês em
  centavos; taxa anual efetiva convertida por equivalência
  `(1+anual)^(1/12)−1`, nunca dividida por 12.
- **ITCMD**: imposto estadual, teto nacional de 8% (Resolução do
  Senado nº 9/1992), progressividade obrigatória pela EC nº 132/2023 e
  normas gerais da LC nº 227/2026; alíquota efetiva é premissa
  editável porque cada estado tem a sua tabela (SP, por exemplo,
  mantém 4% até nova lei produzir efeitos).

## Núcleo da família

- Divisão do casal e rateios somam exato em centavos (maior resto).
- Balanço: ativo = passivo + patrimônio líquido por construção.
- DRE por competência (compra no cartão no mês da compra; pagamento da
  fatura é transferência, não despesa). Fluxo de caixa parte do saldo
  real na véspera da janela.
- Dívidas: juros compostos mensais sobre o saldo, mínimas antes da
  cascata, mês a mês em centavos. Quitação: desconto mínimo é o valor
  presente das parcelas ao rendimento informado — mesmo fluxo dos dois
  lados.
- Livre por dia e fôlego: fatura compromete no vencimento, vencida
  compromete hoje, receita prevista de hoje entra, nada conta duas
  vezes.

## Pluggy (Open Finance pessoal)

- Passport pessoal gratuito: só leitura, próprios dados, até 5
  conexões, 1 conta por CPF; promete saldos, transações, cartões e
  investimentos e webhooks. Fora do gratuito: identidade/KYC,
  categorização automática e Pix/pagamentos. Comercial: Dados a partir
  de R$ 2.500/mês e Pagamentos a partir de R$ 500/mês. Fontes:
  https://www.pluggy.ai/passport e https://www.pluggy.ai/precos e
  https://docs.pluggy.ai/pt/reference
- Posição de investimento é retrato de patrimônio, nunca lançamento de
  receita/despesa (dupla contagem proibida). Empréstimos e
  consentimentos são lidos se o acesso pessoal liberar; recusa vira
  aviso sem quebrar a sincronização.
