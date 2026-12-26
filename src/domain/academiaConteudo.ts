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
  /** Tempo estimado de leitura, em minutos (trilha do zero). */
  duracaoMin?: number
  /** Exemplo numérico genérico, sempre rotulado como fictício. */
  exemplo?: string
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
  return (
    AULAS.find((a) => a.slug === slug) ??
    TRILHA_ZERO.flatMap((m) => m.aulas).find((a) => a.slug === slug)
  )
}

/**
 * Modo B da Academia CFO: ensinamento completo do zero, em módulos.
 *
 * Reaproveita as aulas existentes de `AULAS` (mesmos slugs) e completa com
 * aulas novas curtas, em linguagem simples e conceito antes do nome técnico.
 * Exemplos numéricos são genéricos e rotulados "Exemplo fictício:" — nada
 * aqui é recomendação de produto nem promessa de retorno.
 */

export interface ModuloZero {
  slug: string
  titulo: string
  descricao: string
  aulas: Aula[]
}

/** Pergunta de quiz com a resposta certa na posição indicada (para não ficar sempre na mesma). */
function pergunta(
  texto: string,
  correta: string,
  erradas: [string, string],
  explicacao: string,
  posicaoCorreta: 0 | 1 | 2,
): PerguntaQuiz {
  const opcoes = [...erradas]
  opcoes.splice(posicaoCorreta, 0, correta)
  return { pergunta: texto, opcoes, respostaCorreta: posicaoCorreta, explicacao }
}

function aulaExistente(slug: string, duracaoMin: number, exemplo?: string): Aula {
  const aula = AULAS.find((a) => a.slug === slug)
  if (!aula) throw new Error(`Aula existente não encontrada: ${slug}`)
  return { ...aula, duracaoMin, exemplo }
}

const AULAS_ZERO_NOVAS: Aula[] = [
  {
    slug: 'zero-entra-sai-sobra',
    titulo: 'Entra, sai, sobra: as três perguntas de todo mês',
    resumo: 'Antes de qualquer nome técnico: quanto entrou, quanto saiu e quanto sobrou.',
    nivelRecomendado: 1,
    duracaoMin: 3,
    conteudo: [
      'Toda casa, todo mês, responde três perguntas: quanto dinheiro entrou, quanto saiu e quanto sobrou (ou faltou). Se saiu mais do que entrou, a diferença veio de algum lugar: reserva, cartão ou dívida.',
      'O erro mais comum é olhar só o saldo da conta. Saldo alto no dia do salário não quer dizer sobra: parte dele já tem dono nas contas que ainda vão vencer.',
      'Quando essas três perguntas são organizadas por categoria, o nome técnico é DRE. O nome é de empresa, mas a pergunta é de casa: para onde foi o dinheiro?',
    ],
    exemplo:
      'Exemplo fictício: entraram R$ 4.000, saíram R$ 3.600, sobraram R$ 400 — ou seja, 10% do que entrou.',
    quiz: [
      pergunta(
        'Se saiu mais do que entrou num mês, a diferença veio de onde?',
        'Da reserva, do cartão ou de dívida — algum lugar pagou a diferença.',
        ['De lugar nenhum: o mês simplesmente fecha negativo.', 'Do banco, que cobre a diferença sem custo.'],
        'Dinheiro não some nem aparece: faltou no mês, alguém financiou — reserva, cartão ou empréstimo.',
        1,
      ),
      pergunta(
        'Saldo alto no dia do salário significa que sobrou dinheiro?',
        'Não: parte do saldo já está comprometida com contas que vão vencer.',
        ['Sim: saldo alto é sempre dinheiro livre.', 'Sim, se o saldo passar de um salário inteiro.'],
        'Saldo é foto do momento; sobra é o que resta depois de todos os compromissos do mês.',
        0,
      ),
    ],
  },
  {
    slug: 'zero-fluxo-de-caixa',
    titulo: 'O calendário do dinheiro: quando entra e quando sai',
    resumo: 'Não basta o mês fechar positivo: o dia em que cada conta vence importa.',
    nivelRecomendado: 1,
    duracaoMin: 3,
    conteudo: [
      'Um mês pode fechar no positivo e mesmo assim apertar no meio: salário no dia 30 não paga o aluguel do dia 5 sem dinheiro guardado ou crédito.',
      'Por isso, além de quanto, importa quando. Anotar vencimento e data de pagamento transforma susto em planejamento: dá para negociar data, adiantar ou guardar a diferença.',
      'Esse entra-e-sai ao longo dos dias tem nome técnico: fluxo de caixa. É o calendário do dinheiro da casa.',
    ],
    exemplo:
      'Exemplo fictício: aluguel de R$ 1.200 vence dia 5, salário de R$ 3.000 cai dia 30. Sem reserva, os 25 dias entre um e outro precisam ser cobertos de algum jeito.',
    quiz: [
      pergunta(
        'Um mês que fecha positivo pode apertar no meio?',
        'Sim: se as contas vencem antes do salário cair, falta caixa no caminho.',
        ['Não: se o total do mês é positivo, nunca falta.', 'Só se houver dívida de cartão.'],
        'O problema é o timing: vencimento antes da entrada pede reserva ou renegociação de data.',
        2,
      ),
      pergunta(
        'O que é fluxo de caixa, em linguagem simples?',
        'O calendário do dinheiro: quando entra e quando sai, dia a dia.',
        ['O saldo final da conta no fim do mês.', 'A lista de tudo que a casa possui.'],
        'Fluxo é movimento no tempo, não foto do saldo.',
        0,
      ),
    ],
  },
  {
    slug: 'zero-fixo-variavel',
    titulo: 'Gasto fixo, gasto variável e o que dá para mexer',
    resumo: 'Separar o que se repete todo mês do que muda ajuda a saber onde ajustar.',
    nivelRecomendado: 1,
    duracaoMin: 3,
    conteudo: [
      'Gasto fixo é o que se repete: aluguel, mensalidade, assinatura. Gasto variável muda com o uso: mercado, lazer, transporte do dia a dia.',
      'Fixo não quer dizer impossível de mexer — quer dizer que mexer leva tempo (renegociar, cancelar, trocar de plano). Variável ajusta rápido, mas costuma ser a parte menor do aperto.',
      'Quem quer sobra no mês olha os dois: um fixo renegociado economiza todo mês sem esforço; um variável sem teto escapa sem perceber.',
    ],
    exemplo:
      'Exemplo fictício: cancelar uma assinatura de R$ 40 por mês economiza R$ 480 no ano, sem precisar decidir de novo todo mês.',
    quiz: [
      pergunta(
        'Qual é a vantagem de reduzir um gasto fixo?',
        'A economia se repete todo mês, sem nova decisão.',
        ['Ela só vale no mês da renegociação.', 'Gasto fixo não pode ser reduzido nunca.'],
        'Fixo renegociado vira sobra automática nos meses seguintes.',
        1,
      ),
    ],
  },
  {
    slug: 'zero-teto-por-categoria',
    titulo: 'Teto por categoria sem virar proibição',
    resumo: 'Orçamento funciona como aviso antecipado, não como castigo.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'Definir um teto para mercado, lazer e transporte não proíbe gastar: avisa enquanto ainda dá tempo de ajustar o resto do mês.',
      'Teto bom nasce do gasto real dos últimos meses, um pouco abaixo da média. Teto inventado, muito abaixo da realidade, é abandonado na segunda semana.',
      'Estourou uma categoria? Antes da culpa, a pergunta: o teto era realista ou o gasto escapou? Às vezes quem precisa de ajuste é o limite.',
    ],
    exemplo:
      'Exemplo fictício: mercado gasta em média R$ 1.100 por mês. Um teto de R$ 1.000 pede ajuste pequeno; um de R$ 600 pede milagre.',
    quiz: [
      pergunta(
        'Como definir um teto de categoria que funcione?',
        'A partir do gasto real recente, um pouco abaixo da média.',
        ['Pelo valor que seria ideal num mundo perfeito.', 'Copiando o teto de outra família.'],
        'Teto realista com corte pequeno é sustentável; corte radical costuma ser abandonado.',
        0,
      ),
    ],
  },
  {
    slug: 'zero-revisao-do-mes',
    titulo: 'A revisão de 15 minutos no fim do mês',
    resumo: 'Um ritual curto para o próximo mês nascer melhor que o anterior.',
    nivelRecomendado: 2,
    duracaoMin: 2,
    conteudo: [
      'Uma vez por mês, quinze minutos: quanto entrou, quanto saiu, o que estourou e o que vai vencer no mês que vem. Só isso já evita a maioria dos sustos.',
      'A revisão não é julgamento: é ajuste de rota. Um teto para corrigir, uma conta para renegociar, um valor para guardar antes de gastar.',
      'Guardar no começo do mês (pagar-se primeiro) funciona melhor que guardar a sobra, porque sobra costuma não sobrar.',
    ],
    exemplo:
      'Exemplo fictício: guardar R$ 200 no dia do salário, antes dos gastos, junta R$ 2.400 em um ano — sem depender de sobra.',
    quiz: [
      pergunta(
        'Por que guardar no começo do mês funciona melhor?',
        'Porque a sobra do fim do mês costuma não existir.',
        ['Porque o banco paga mais juros no começo do mês.', 'Porque guardar no fim é proibido.'],
        'Pagar-se primeiro transforma guardar em compromisso, não em resto.',
        2,
      ),
    ],
  },
  {
    slug: 'zero-onde-guardar-reserva',
    titulo: 'Onde guardar a reserva: fácil de pegar vale mais que render',
    resumo: 'Liquidez é a palavra-chave: reserva precisa estar disponível rápido.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'Reserva de emergência tem um trabalho: estar disponível no dia do imprevisto. Se o dinheiro está travado por meses, ele não cumpre esse trabalho, por mais que renda.',
      'A facilidade de resgatar tem nome técnico: liquidez. Para reserva, liquidez alta vale mais que rendimento alto.',
      'Esta aula é educativa e não recomenda produto nenhum: o critério é poder pegar o dinheiro rápido, sem multa e sem vender bem nenhum.',
    ],
    exemplo:
      'Exemplo fictício: uma reserva de R$ 6.000 travada por um ano não paga o conserto urgente de R$ 800 hoje.',
    quiz: [
      pergunta(
        'Qual é o critério principal de onde guardar a reserva?',
        'Poder resgatar rápido, sem trava nem multa.',
        ['Render o máximo possível, mesmo travado.', 'Estar em um bem que valoriza, como imóvel.'],
        'Liquidez primeiro: reserva que não sai na emergência não é reserva.',
        1,
      ),
    ],
  },
  {
    slug: 'zero-cartao-fechamento-vencimento',
    titulo: 'Cartão sem medo: fechamento, vencimento e fatura',
    resumo: 'Entender o ciclo da fatura evita compra que cai no mês errado.',
    nivelRecomendado: 1,
    duracaoMin: 3,
    conteudo: [
      'Todo cartão tem dois dias importantes: o fechamento, quando a fatura do ciclo é somada, e o vencimento, quando ela precisa ser paga.',
      'Compra feita depois do fechamento cai na fatura seguinte. Isso pode dar até quase dois meses de prazo — ou virar armadilha, se a pessoa esquece que a compra existe.',
      'Cartão não é renda extra: é uma forma de pagar depois. O limite é o teto que o banco aceita, não o quanto a casa pode gastar.',
    ],
    exemplo:
      'Exemplo fictício: cartão fecha dia 20 e vence dia 27. Uma compra no dia 21 só aparece na fatura que vence no dia 27 do mês seguinte.',
    quiz: [
      pergunta(
        'Uma compra feita depois do fechamento da fatura cai onde?',
        'Na fatura do ciclo seguinte.',
        ['Na fatura que já fechou, com multa.', 'Ela é cancelada automaticamente.'],
        'Depois do fechamento, a compra entra no próximo ciclo — prazo maior, mas continua sendo dívida.',
        0,
      ),
      pergunta(
        'O limite do cartão representa o quê?',
        'O teto que o banco aceita emprestar, não o quanto a casa pode gastar.',
        ['Uma renda extra garantida todo mês.', 'O valor que pode gastar sem pagar depois.'],
        'Limite é crédito, não renda: tudo que entra na fatura precisa sair do bolso depois.',
        2,
      ),
    ],
  },
  {
    slug: 'zero-parcelas',
    titulo: 'Parcela pequena, compromisso grande',
    resumo: 'Doze parcelas cabem no bolso uma a uma — o problema é a soma de todas.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'Parcela engana porque parece pequena. O que aperta não é uma parcela: é a soma de todas as parcelas comprometendo os próximos meses.',
      'Antes de parcelar, a pergunta é: quanto do salário dos próximos meses já está comprometido? Se a soma passa de uma fatia saudável da renda, a compra nova espera.',
      'Parcela sem juros não é de graça se ela ocupa o lugar da reserva ou empurra outra conta para o rotativo.',
    ],
    exemplo:
      'Exemplo fictício: cinco compras de 10x de R$ 150 somam R$ 750 por mês comprometidos — um quarto de uma renda de R$ 3.000.',
    quiz: [
      pergunta(
        'O que torna o parcelamento perigoso?',
        'A soma das parcelas comprometendo os próximos meses.',
        ['O número de parcelas, sempre que passa de três.', 'Parcelar qualquer valor acima de R$ 100.'],
        'Uma parcela cabe; várias juntas ocupam a renda futura inteira.',
        1,
      ),
    ],
  },
  {
    slug: 'zero-casal-conversa',
    titulo: 'Dinheiro a dois: combinado claro briga menos',
    resumo: 'O que é da casa, o que é de cada um e quando fazem o acerto.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'A maioria das brigas de dinheiro a dois não é sobre valor: é sobre combinado que nunca foi feito. O que é despesa da casa? O que é de cada um? Quem paga o quê?',
      'Um combinado simples resolve: categorias da casa divididas, gastos pessoais livres dentro de um teto, e um dia fixo de acerto no mês.',
      'Transparência não é controle: cada um saber o tamanho do todo evita surpresa, e surpresa é o que vira briga.',
    ],
    exemplo:
      'Exemplo fictício: casal combina que mercado e aluguel são da casa, lazer individual até R$ 300 é livre, e o acerto acontece todo dia 5.',
    quiz: [
      pergunta(
        'Qual combinado mais evita briga de dinheiro a dois?',
        'Definir o que é da casa, o que é de cada um e o dia do acerto.',
        ['Uma pessoa controlar todos os gastos da outra.', 'Nunca falar de dinheiro para não brigar.'],
        'Regra clara e acerto regular tiram o achismo da conversa.',
        0,
      ),
    ],
  },
  {
    slug: 'zero-divisao-proporcional',
    titulo: 'Divisão justa: proporcional à renda, não meio a meio',
    resumo: 'Quem ganha mais contribui com mais reais, mas com a mesma fatia da renda.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'Dividir meio a meio parece justo, mas pesa diferente: metade do aluguel pode ser 20% da renda de um e 40% da renda do outro.',
      'Na divisão proporcional, cada um contribui com a mesma porcentagem da própria renda. Quem ganha mais paga mais reais; o esforço fica igual.',
      'Não existe regra única: o importante é o casal escolher uma regra, escrever e revisar quando a renda mudar.',
    ],
    exemplo:
      'Exemplo fictício: rendas de R$ 4.000 e R$ 2.000, despesa da casa de R$ 1.800. Proporcional: R$ 1.200 e R$ 600 — 30% da renda de cada um.',
    quiz: [
      pergunta(
        'Na divisão proporcional, o que fica igual entre os dois?',
        'A fatia da renda de cada um comprometida com a casa.',
        ['O valor em reais que cada um paga.', 'O saldo final das contas pessoais.'],
        'Mesma porcentagem, valores diferentes: esforço igual, peso igual.',
        2,
      ),
    ],
  },
  {
    slug: 'zero-holerite',
    titulo: 'Lendo o holerite sem medo: bruto, descontos e líquido',
    resumo: 'O salário do contrato não é o que cai na conta — e dá para conferir.',
    nivelRecomendado: 2,
    duracaoMin: 4,
    conteudo: [
      'O holerite mostra três blocos: o que a empresa paga (salário bruto, horas extras, adicionais), o que é descontado (INSS, imposto de renda, vale-transporte, faltas) e o que cai na conta (líquido).',
      'Conferir leva minutos: horas extras batem com o ponto? O desconto de transporte é o combinado? Adiantamento foi abatido certo?',
      'Planejar o mês pelo bruto é erro clássico: quem paga as contas é o líquido, na data em que ele cai.',
    ],
    exemplo:
      'Exemplo fictício: bruto de R$ 3.000, descontos de R$ 350, líquido de R$ 2.650. É com os R$ 2.650 que o orçamento deve ser montado.',
    quiz: [
      pergunta(
        'Com qual valor o orçamento da casa deve ser montado?',
        'Com o líquido, que é o que cai na conta.',
        ['Com o bruto, que é o salário do contrato.', 'Com a média entre bruto e líquido.'],
        'Conta se paga com dinheiro que caiu: líquido, na data do pagamento.',
        1,
      ),
    ],
  },
  {
    slug: 'zero-inss-irrf',
    titulo: 'INSS e imposto de renda: por que descontam do salário',
    resumo: 'Dois descontos diferentes, com motivos diferentes — e faixas progressivas.',
    nivelRecomendado: 2,
    duracaoMin: 4,
    conteudo: [
      'O INSS é a contribuição para a Previdência: é ele que sustenta aposentadoria, auxílio-doença e outros benefícios. O desconto é por faixas: cada pedaço do salário paga uma alíquota.',
      'O imposto de renda retido na fonte é um adiantamento do imposto anual, também por faixas, com deduções como dependentes. Quem ganha abaixo da faixa inicial não paga.',
      'As tabelas mudam com o tempo e os valores oficiais são os do governo: esta aula explica o mecanismo, não substitui a tabela vigente nem orientação contábil.',
    ],
    exemplo:
      'Exemplo fictício: num sistema de faixas, só o pedaço do salário dentro de cada faixa paga aquela alíquota — ganhar um pouco mais nunca faz o líquido cair.',
    quiz: [
      pergunta(
        'Num desconto por faixas, o que acontece ao ganhar um pouco mais?',
        'Só o pedaço novo paga a alíquota da faixa maior; o líquido não cai por isso.',
        ['Todo o salário passa a pagar a alíquota maior.', 'O líquido sempre diminui quando o bruto sobe.'],
        'Faixa progressiva incide por pedaço, não sobre o salário inteiro.',
        0,
      ),
      pergunta(
        'Para que serve o desconto de INSS?',
        'Financiar a Previdência: aposentadoria e benefícios.',
        ['Pagar o imposto de renda anual.', 'Formar uma poupança pessoal no banco.'],
        'INSS é contribuição previdenciária; imposto de renda é outro desconto, com outra finalidade.',
        2,
      ),
    ],
  },
  {
    slug: 'zero-casa-como-empresa',
    titulo: 'A casa como empresa: resultado, caixa e patrimônio',
    resumo: 'Três olhares que empresas usam e que servem igual para a família.',
    nivelRecomendado: 3,
    duracaoMin: 4,
    conteudo: [
      'Empresa saudável olha três coisas: o resultado do mês (entrou menos saiu), o caixa (dinheiro disponível e quando vence cada conta) e o patrimônio (o que tem menos o que deve).',
      'A casa é igual: mês positivo com caixa apertado pede calendário; caixa folgado com dívida crescendo pede atenção ao patrimônio.',
      'Nenhum dos três olhares sozinho conta a história. Juntos, eles mostram se a família está progredindo de verdade ou só girando.',
    ],
    exemplo:
      'Exemplo fictício: mês com sobra de R$ 500, caixa de R$ 800 e dívidas de R$ 9.000. O resultado é bom, mas o patrimônio ainda pede plano de quitação.',
    quiz: [
      pergunta(
        'Quais são os três olhares da casa como empresa?',
        'Resultado do mês, caixa e patrimônio.',
        ['Saldo, limite do cartão e salário bruto.', 'Receita, despesa e lazer.'],
        'Resultado, caixa e patrimônio juntos mostram progresso real.',
        1,
      ),
    ],
  },
  {
    slug: 'zero-investimentos-basicos',
    titulo: 'Investimentos básicos: liquidez, risco e diversificação',
    resumo: 'Conceitos para entender qualquer opção — sem recomendação de produto.',
    nivelRecomendado: 3,
    duracaoMin: 4,
    conteudo: [
      'Investir é emprestar ou aplicar dinheiro esperando retorno, sempre com algum risco. Três perguntas explicam qualquer opção: em quanto tempo pego de volta (liquidez), o que pode dar errado (risco) e quanto pode render (retorno esperado, nunca garantido).',
      'Diversificação é não colocar tudo num lugar só: se uma parte vai mal, o resto segura. É o mesmo motivo de não depender de uma renda só.',
      'Aviso educativo: esta aula ensina conceitos e não recomenda produto, corretora ou aplicação nenhuma. Rentabilidade passada não garante retorno futuro, e promessa de ganho alto e garantido é sinal de alerta, não de oportunidade.',
    ],
    exemplo:
      'Exemplo fictício: guardar a reserva onde resgata no mesmo dia e um objetivo de longo prazo em outra aplicação é diversificar pelo prazo de cada dinheiro.',
    quiz: [
      pergunta(
        'O que é diversificação?',
        'Não concentrar tudo num lugar só, para uma parte ruim não derrubar o todo.',
        ['Investir sempre no produto que mais rendeu no mês passado.', 'Trocar de aplicação toda semana.'],
        'Espalhar reduz o impacto de um único problema.',
        0,
      ),
      pergunta(
        'Promessa de ganho alto e garantido significa o quê?',
        'Sinal de alerta: retorno alto sem risco não existe de verdade.',
        ['Uma oportunidade que deve ser aproveitada rápido.', 'Que o produto é regulamentado e seguro.'],
        'Risco e retorno andam juntos; garantia de ganho alto é clássico golpe.',
        2,
      ),
    ],
  },
]

function nova(slug: string): Aula {
  const aula = AULAS_ZERO_NOVAS.find((a) => a.slug === slug)
  if (!aula) throw new Error(`Aula nova não encontrada: ${slug}`)
  return aula
}

export const TRILHA_ZERO: ModuloZero[] = [
  {
    slug: 'fundamentos',
    titulo: 'Fundamentos',
    descricao: 'Entra, sai, sobra — e o calendário do dinheiro.',
    aulas: [
      nova('zero-entra-sai-sobra'),
      nova('zero-fluxo-de-caixa'),
      nova('zero-fixo-variavel'),
      aulaExistente('juros-compostos', 4),
    ],
  },
  {
    slug: 'orcamento',
    titulo: 'Orçamento',
    descricao: 'Tetos por categoria e a revisão mensal que mantém o plano vivo.',
    aulas: [
      aulaExistente('orcamento-por-categoria', 4),
      nova('zero-teto-por-categoria'),
      nova('zero-revisao-do-mes'),
    ],
  },
  {
    slug: 'dividas-e-juros',
    titulo: 'Dívidas e juros',
    descricao: 'Por que dívida cara cresce sozinha e como sair dela com plano.',
    aulas: [
      aulaExistente('rotativo-do-cartao', 4),
      aulaExistente('sair-do-rotativo', 4),
      aulaExistente('bola-de-neve-vs-avalanche', 4),
    ],
  },
  {
    slug: 'reserva',
    titulo: 'Reserva de emergência',
    descricao: 'O dinheiro que compra tempo quando o imprevisto chega.',
    aulas: [aulaExistente('reserva-de-emergencia', 4), nova('zero-onde-guardar-reserva')],
  },
  {
    slug: 'cartao',
    titulo: 'Cartão de crédito',
    descricao: 'Fatura, fechamento, parcelas: usar sem virar dívida.',
    aulas: [nova('zero-cartao-fechamento-vencimento'), nova('zero-parcelas')],
  },
  {
    slug: 'casal-e-familia',
    titulo: 'Casal e família',
    descricao: 'Combinados e divisão justa para o dinheiro não virar briga.',
    aulas: [nova('zero-casal-conversa'), nova('zero-divisao-proporcional')],
  },
  {
    slug: 'salario-impostos-holerite',
    titulo: 'Salário, impostos e holerite',
    descricao: 'Bruto, descontos e líquido: conferir o que cai na conta.',
    aulas: [nova('zero-holerite'), nova('zero-inss-irrf')],
  },
  {
    slug: 'casa-como-empresa-e-investimentos',
    titulo: 'Casa como empresa e investimentos básicos',
    descricao: 'Resultado, caixa, patrimônio — e os conceitos antes de investir.',
    aulas: [
      nova('zero-casa-como-empresa'),
      aulaExistente('patrimonio-liquido', 4),
      aulaExistente('a-vista-parcelado-ou-investir', 4),
      nova('zero-investimentos-basicos'),
    ],
  },
]

export const TOTAL_AULAS_ZERO: number = TRILHA_ZERO.reduce((a, m) => a + m.aulas.length, 0)
