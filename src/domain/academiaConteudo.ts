import type { NivelSaudeFinanceira } from './types'

export interface PerguntaQuiz {
  pergunta: string
  opcoes: string[]
  /** Índice (0-based) da opção correta em `opcoes`. */
  respostaCorreta: number
  explicacao: string
}

export interface Aula {
  slug: string
  titulo: string
  resumo: string
  /** Parágrafos do conteúdo — cada string é um parágrafo separado. */
  conteudo: string[]
  /** Pra quem esse conteúdo é mais urgente agora — só um destaque visual, nunca bloqueia o acesso. */
  nivelRecomendado: NivelSaudeFinanceira
  /** Mini-quiz de fixação (3 perguntas) exibido ao final da aula — nem toda aula tem um. */
  quiz?: PerguntaQuiz[]
}

export const AULAS: Aula[] = [
  {
    slug: 'rotativo-do-cartao',
    titulo: 'Por que o rotativo do cartão é a dívida mais cara do Brasil',
    resumo: 'Entenda por que pagar só o mínimo da fatura é a armadilha financeira mais comum e mais cara do país.',
    nivelRecomendado: 1,
    conteudo: [
      'Quando você paga só o valor mínimo da fatura do cartão, o resto vira "crédito rotativo" — e essa é, historicamente, uma das modalidades de crédito mais caras do mercado brasileiro, com taxas que passam de 400% ao ano em muitos bancos.',
      'O problema não é usar o cartão — é deixar uma parte da fatura "rolar" pro mês seguinte. Como os juros incidem sobre o saldo devedor e se acumulam rápido, uma dívida que parecia pequena pode dobrar de tamanho em poucos meses.',
      'Se você está no rotativo agora, a prioridade número um — antes de qualquer investimento ou simulação de compra — é sair dele. Veja o "Planejador de Dívidas" pra montar um plano de quitação que caiba no seu orçamento sem sufocar o básico.',
    ],
    quiz: [
      {
        pergunta: 'O que acontece quando você paga só o valor mínimo da fatura do cartão?',
        opcoes: [
          'Nada — o restante fica congelado sem juros até o próximo mês.',
          'O restante vira crédito rotativo, com juros entre os mais altos do mercado brasileiro.',
          'O banco cancela automaticamente o valor não pago.',
        ],
        respostaCorreta: 1,
        explicacao: 'O saldo não pago entra no rotativo, uma das linhas de crédito mais caras do país — as taxas podem passar de 400% ao ano.',
      },
      {
        pergunta: 'Qual é a prioridade número um pra quem está no rotativo?',
        opcoes: [
          'Fazer um novo investimento pra tentar compensar os juros.',
          'Sair do rotativo antes de qualquer outra decisão financeira.',
          'Aumentar o limite do cartão pra ter mais fôlego.',
        ],
        respostaCorreta: 1,
        explicacao: 'Nenhum investimento comum rende mais do que os juros do rotativo cobram — sair dele vem antes de qualquer outra prioridade.',
      },
      {
        pergunta: 'Por que o rotativo costuma crescer tão rápido?',
        opcoes: [
          'Porque os juros incidem sobre o saldo devedor e se acumulam mês a mês.',
          'Porque o banco soma uma taxa fixa única, que não cresce com o tempo.',
          'Porque o valor mínimo da fatura aumenta automaticamente todo mês.',
        ],
        respostaCorreta: 0,
        explicacao: 'Os juros incidem sobre o saldo devedor e compõem mês a mês — por isso uma dívida pequena pode dobrar rápido se ficar parada no rotativo.',
      },
    ],
  },
  {
    slug: 'sair-do-rotativo',
    titulo: 'Como sair do cartão de crédito rotativo',
    resumo: 'Passos práticos pra parar de rolar fatura e voltar a fechar o cartão em dia.',
    nivelRecomendado: 1,
    conteudo: [
      'Primeiro passo: pare de usar o cartão enquanto a dívida não for quitada. Cada nova compra parcelada ou gasto no cartão só adia a solução.',
      'Segundo: se o valor da fatura for grande demais pra pagar de uma vez, considere portabilidade de dívida ou empréstimo com juros mais baixos (consignado, por exemplo) especificamente pra quitar o cartão — trocar uma dívida de 400% ao ano por uma de 30% ao ano já é um avanço enorme.',
      'Terceiro: cadastre a fatura em aberto como uma dívida no "Planejador de Dívidas" — ele calcula quanto do seu orçamento dá pra usar pra acelerar a quitação sem deixar de pagar o essencial do mês.',
    ],
  },
  {
    slug: 'reserva-de-emergencia',
    titulo: 'O que é uma reserva de emergência e quanto guardar',
    resumo: 'A diferença entre "ter uma sobra no fim do mês" e ter uma reserva de verdade.',
    nivelRecomendado: 2,
    conteudo: [
      'A reserva de emergência é dinheiro guardado especificamente pra imprevistos — perda de renda, conserto urgente, uma emergência de saúde — e não pra qualquer sobra do mês. Ela precisa estar num lugar de fácil acesso (não vale imóvel, não vale investimento que trava o dinheiro).',
      'Uma referência comum é guardar de 3 a 6 meses das suas despesas essenciais. Famílias com renda mais instável (autônomos, comissionados) tendem a precisar de reservas maiores; quem tem renda fixa e estável pode ficar mais confortável com o mínimo de 3 meses.',
      'No app, cadastre a reserva como uma Meta do tipo "Reserva de emergência" — o Dashboard mostra automaticamente quantos dias de despesa ela já cobre.',
    ],
    quiz: [
      {
        pergunta: 'Pra que serve a reserva de emergência?',
        opcoes: [
          'Pra qualquer sobra de dinheiro no fim do mês, sem destino definido.',
          'Especificamente pra imprevistos — perda de renda, conserto urgente, emergência de saúde.',
          'Pra comprar bens de forma parcelada com desconto.',
        ],
        respostaCorreta: 1,
        explicacao: 'A reserva tem um propósito específico: cobrir imprevistos, não é sinônimo de qualquer dinheiro guardado.',
      },
      {
        pergunta: 'Onde a reserva de emergência deve ficar guardada?',
        opcoes: [
          'Em qualquer investimento, mesmo que o resgate demore meses.',
          'Investida em um imóvel, que costuma valorizar com o tempo.',
          'Num lugar de fácil acesso, pra poder ser usada rapidamente quando precisar.',
        ],
        respostaCorreta: 2,
        explicacao: 'Liquidez é o critério principal da reserva — ela precisa estar disponível rápido, mesmo que renda menos do que outras opções.',
      },
      {
        pergunta: 'Qual referência comum de quanto guardar numa reserva de emergência?',
        opcoes: [
          'De 3 a 6 meses das despesas essenciais.',
          'Exatamente 1 mês de despesas essenciais, nunca mais que isso.',
          'O equivalente a um ano completo de toda a renda bruta.',
        ],
        respostaCorreta: 0,
        explicacao: 'De 3 a 6 meses de despesas essenciais é a referência mais comum — rendas mais instáveis tendem a precisar do teto dessa faixa.',
      },
    ],
  },
  {
    slug: 'bola-de-neve-vs-avalanche',
    titulo: 'Bola de Neve vs Avalanche: qual estratégia de quitação escolher',
    resumo: 'As duas estratégias mais usadas pra sair de várias dívidas ao mesmo tempo — e quando cada uma faz mais sentido.',
    nivelRecomendado: 1,
    conteudo: [
      'Bola de Neve: quita primeiro a dívida de MENOR saldo, não importa o juro. A vantagem é psicológica — ver uma dívida inteira sumir rápido dá tração pra continuar o plano.',
      'Avalanche: quita primeiro a dívida de MAIOR juro, não importa o saldo. Matematicamente, essa é quase sempre a estratégia mais barata no total, porque reduz o tempo em que os juros mais caros continuam correndo.',
      'Na prática: se você precisa de motivação pra manter o foco, Bola de Neve costuma funcionar melhor. Se o que importa é pagar o menor total possível de juros, Avalanche ganha. O "Planejador de Dívidas" simula as duas pra você comparar o prazo e o total de juros de cada uma com as suas dívidas reais.',
    ],
  },
  {
    slug: 'orcamento-por-categoria',
    titulo: 'Orçamento por categoria: como definir limites realistas',
    resumo: 'Por que um orçamento genérico ("gastar menos") não funciona e como fazer um que você realmente siga.',
    nivelRecomendado: 2,
    conteudo: [
      'Um orçamento só funciona se for baseado no que você realmente gasta, não no que você acha que "deveria" gastar. Comece olhando os últimos 2-3 meses de despesas por categoria antes de definir qualquer limite.',
      'Defina limites um pouco abaixo da média histórica, não drasticamente abaixo — um corte de 10-15% é sustentável; um corte de 50% de uma vez costuma ser abandonado nas primeiras semanas.',
      'Revise o orçamento todo mês. Categorias que estouram o limite com frequência não são "falta de disciplina" — geralmente é o limite que está irreal e precisa ser ajustado.',
    ],
  },
  {
    slug: 'juros-compostos',
    titulo: 'Juros compostos: o efeito que trabalha a favor ou contra você',
    resumo: 'O mesmo mecanismo que faz uma dívida crescer rápido é o que faz um investimento crescer rápido.',
    nivelRecomendado: 2,
    conteudo: [
      'Juros compostos significam que os juros de um período passam a render juros também nos períodos seguintes — o crescimento (ou a dívida) acelera com o tempo, não é linear.',
      'Numa dívida, isso trabalha contra você: quanto mais tempo uma dívida com juros altos fica em aberto, maior a fatia dos seus pagamentos que vira só juros, não amortização do valor original.',
      'Num investimento, o mesmo efeito trabalha a seu favor: começar cedo, mesmo com valores pequenos, costuma valer mais no longo prazo do que começar tarde com valores maiores — o tempo é o maior aliado dos juros compostos.',
    ],
  },
  {
    slug: 'a-vista-parcelado-ou-investir',
    titulo: 'À vista, parcelado ou investir: como decidir uma compra grande',
    resumo: 'A pergunta certa não é "eu tenho o dinheiro?", é "o que rende mais: pagar agora ou financiar e investir a diferença?".',
    nivelRecomendado: 3,
    conteudo: [
      'Se o parcelamento tem juros MENORES do que a rentabilidade que seu dinheiro consegue no investimento, financiar e manter o dinheiro investido pode deixar você com mais patrimônio no final — mesmo pagando "juros" no parcelamento.',
      'Se o parcelamento tem juros MAIORES do que sua rentabilidade esperada, pagar à vista quase sempre compensa mais, mesmo abrindo mão do dinheiro investido hoje.',
      'Essa decisão só faz sentido considerar com uma reserva de emergência já estruturada — comprometer o dinheiro da reserva numa aposta de rentabilidade é trocar segurança por um ganho incerto. Use o "Simulador de Cenários" (Cenário 3) pra comparar as duas opções com os números reais da sua compra.',
    ],
  },
  {
    slug: 'patrimonio-liquido',
    titulo: 'Patrimônio líquido: como acompanhar sua evolução real',
    resumo: 'Por que olhar só o saldo da conta engana, e o que de fato mostra se você está progredindo.',
    nivelRecomendado: 3,
    conteudo: [
      'Patrimônio líquido é tudo que você tem (contas, investimentos, imóvel, carro) menos tudo que você deve (financiamentos, empréstimos, fatura em aberto). É esse número, não o saldo da conta corrente, que mostra se sua situação está melhorando de verdade mês a mês.',
      'É comum o saldo da conta oscilar bastante (entra salário, saem contas) sem que isso diga muito sobre progresso real. O patrimônio líquido, acompanhado mês a mês, filtra esse ruído.',
      'Cadastre seus ativos (imóvel, veículo, investimentos) e passivos (financiamentos, empréstimos) em "Patrimônio" pra esse número aparecer automaticamente nos Indicadores.',
    ],
  },
]

export function encontrarAula(slug: string): Aula | undefined {
  return AULAS.find((a) => a.slug === slug)
}
