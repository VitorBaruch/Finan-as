# Modo prestador de serviço

Aba Serviços no Meu trabalho, **sempre visível** para todos (antes ela
só aparecia com freelance cadastrado ou ativação escondida na aba Mês,
e o usuário não achava). Card de descoberta nas outras abas e botão no
card de freelance apontam para ela.

Mesma base do freelance, sem cadastro duplicado: serviço planejado é um
freelance não pago (a receber), feito é o mesmo registro pago. O livre
por dia enxerga uma vez só (receita virtual existente). Testes em
`src/domain/prestadorServico.test.ts` provam a não-duplicação.

Inclui: meta do mês em serviços pela diária média líquida real, preço
certo com material/deslocamento/imposto (MEI DAS rateado, carnê-leão
por alíquota) e comparação por líquido/hora, agenda com recorrência
semanal idempotente e encaixes livres, clientes (atraso, material,
líquido), mês fraco com reserva sugerida e orçamento copiável/WhatsApp.

Perfil e custos extras por serviço ficam neste aparelho (localStorage);
os serviços em si sincronizam como freelance. DAS padrão é editável.

## Precificação sugerida integrada

Card "Quanto cobrar?" com conta aberta, sugestão editável, nunca ordem:

- **Só CPF**: usa os custos reais da casa já no app — contas fixas
  recorrentes + gasto essencial variável (média real ou teto do
  orçamento, via fôlego) + metas/reserva cadastradas (quanto guardar
  por mês para chegar no prazo) + DAS do MEI. Sem custos no app, cai
  para a meta informada e avisa.
- **Com empresa**: custos fixos manuais (aluguel, funcionário,
  DAS/impostos, ferramentas, depreciação, outros) + pró-labore
  (0 = sugerido pelo custo da casa). O custo da casa só soma de novo
  se a pessoa desmarcar "já está no pró-labore" — sem duplicar; o DAS
  não entra duas vezes neste modo.
- Resultado completo: preço mínimo para não perder, preço para a
  meta, preço com margem sobre o preço, preço/hora, diária,
  faturamento mensal necessário, sensibilidade de ocupação
  50/70/90%, dias trabalháveis, material/transporte/comida médios
  por serviço e carnê-leão com gross-up quando aplicável.
- Integração: botões levam o preço sugerido ao orçamento e ao
  "preço certo" e a necessidade calculada vira a meta do mês da
  meta em serviços — mesmo cálculo, sem duplicar.
