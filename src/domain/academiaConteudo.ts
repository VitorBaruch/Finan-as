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
  /**
   * Missão prática da aula (nas aulas de casal, missão a dois). Também vai
   * escrita no fim do `conteudo`, porque a tela do modo zero só renderiza
   * conteúdo, exemplo e quiz — campo estruturado sozinho ficaria invisível.
   */
  missao?: string
  /** Fontes em linguagem simples (nome + ano, sem URL longa). Idem: também no fim do `conteudo`. */
  fontes?: string[]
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

/**
 * Módulo casal do modo zero (pesquisa de estratégias de casais, dez/2026).
 *
 * Expande o módulo existente `casal-e-familia` sem trocar nenhum slug antigo
 * (`zero-casal-conversa`, `zero-divisao-proporcional` continuam valendo para
 * progresso/XP já registrados). Cada aula nova traz quiz com explicação,
 * missão prática a dois e fontes em linguagem simples (nome + ano, sem URL).
 * XP segue o padrão da tela: concluir a aula + acertos no quiz — nada aqui
 * define XP próprio. Regra prática sem prova forte é rotulada "heurística":
 * ponto de partida para adaptar, nunca diagnóstico moral. Taxas e regras
 * brasileiras mudam: as aulas ensinam a ordem e a conta, não eternizam número.
 */
function aulaCasal(aula: Aula & { missao: string; fontes: string[] }): Aula {
  return {
    ...aula,
    conteudo: [
      ...aula.conteudo,
      `Missão prática a dois: ${aula.missao}`,
      `De onde vem isso: ${aula.fontes.join('; ')}.`,
    ],
  }
}

const AULAS_CASAL_NOVAS: Aula[] = [
  aulaCasal({
    slug: 'casal-junto-no-comum-livre-no-individual',
    titulo: 'Junto no comum, livre no individual',
    resumo: 'O desenho que a pesquisa mais apoia: o dinheiro da vida comum é comum de verdade, e cada um tem uma parte livre sem precisar justificar.',
    nivelRecomendado: 2,
    duracaoMin: 4,
    conteudo: [
      'Existem três jeitos de organizar o dinheiro a dois: tudo junto, tudo separado com cada um pagando a sua parte, ou um meio-termo. A pesquisa com casais mostra que quem junta o dinheiro da vida comum tende a brigar menos e a se sentir mais "no mesmo time" — principalmente quando o dinheiro é apertado. O motivo é simples: some a contabilidade silenciosa de "quem deve quanto a quem" e a meta vira dos dois de verdade.',
      'Juntar não precisa ser conta bancária conjunta nem prova de amor. Pode ser um bolso comum dentro do app: as rendas entram (ou cada um coloca a sua parte), e dele saem casa, filhos, reserva e metas. Conta conjunta no banco tem risco próprio: cada titular pode movimentar e responde por saldo negativo, e ela não muda o regime de bens do casamento.',
      'O desenho prático é "junto no comum, livre no individual": o comum paga a vida compartilhada, e cada um recebe um dinheiro livre igual, para gastar sem prestar contas do detalhe. Assim o casal ganha o benefício de juntar sem transformar cada café em pedido de autorização.',
      'Atenção ao limite: se há dívida escondida, vício, coerção ou controle do dinheiro do outro, juntar tudo aumenta o dano. Nesse caso, o caminho seguro é manter o próprio dinheiro protegido e buscar ajuda — juntar é escolha dos dois, nunca imposição de um.',
    ],
    exemplo:
      'Exemplo fictício: rendas de R$ 4.000 e R$ 2.500 entram no comum. Dele saem R$ 4.500 de casa e metas, e cada um recebe R$ 250 de dinheiro livre. Sobram R$ 500 para a reserva.',
    missao:
      'Desenhem juntos, numa folha ou no app, três listas: o que é despesa comum, o que é meta comum e o que fica livre para cada um. Sem decidir valor ainda — só a fronteira.',
    fontes: [
      'Gladstone, Garbinsky e Mogilner (2022), estudo com mais de 38 mil pessoas sobre juntar ou separar o dinheiro',
      'experimento com recém-casados publicado no Journal of Consumer Research (2023)',
      'Serasa (2023), pesquisa com casais brasileiros',
    ],
    quiz: [
      pergunta(
        'Qual é o desenho "junto no comum, livre no individual"?',
        'A vida comum sai de um bolso comum, e cada um tem um valor livre sem justificar o detalhe.',
        ['Tudo junto, inclusive cada gasto pessoal, com justificativa.', 'Tudo separado, cada um pagando metade de cada conta.'],
        'O comum cobre a vida compartilhada; a parte livre protege a autonomia e tira o motivo de esconder gasto.',
        1,
      ),
      pergunta(
        'Conta conjunta no banco é obrigatória para juntar o dinheiro do casal?',
        'Não: um bolso comum transparente cumpre o papel, sem os riscos da conta solidária.',
        ['Sim: sem conta conjunta não existe dinheiro comum.', 'Sim, e ela muda o regime de bens do casamento.'],
        'O benefício está em enxergar e decidir o comum juntos. Conta conjunta bancária é uma forma, não a única — e não muda regime de bens.',
        0,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-rateio-proporcional',
    titulo: 'Rateio justo: proporcional, meio a meio ou sobra igual?',
    resumo: 'Três jeitos de dividir a despesa comum, com a conta de cada um — e o cuidado com quem reduz a renda para cuidar da família.',
    nivelRecomendado: 2,
    duracaoMin: 4,
    conteudo: [
      'Meio a meio parece justo, mas pesa diferente: metade da despesa pode ser 40% da renda de um e 60% da renda do outro. A divisão proporcional resolve isso: cada um contribui com a mesma fatia da própria renda. A conta é despesa comum vezes a renda de cada um dividida pela renda somada dos dois.',
      'Existe um terceiro jeito: a sobra igual. Quem ganha mais cobre a diferença para os dois terminarem o mês com o mesmo valor livre. É, na prática, "tudo junto com dinheiro livre igual". Maximiza a igualdade de autonomia, mas precisa ser combinado com clareza para não virar ressentimento de quem ganha mais.',
      'Não há um jeito "científico" — é uma escolha do casal, com consequência calculável. Um padrão que funciona bem: despesa comum proporcional à renda e dinheiro livre igual para os dois. Esforço proporcional, autonomia igual. E a regra se revisa quando a renda de alguém muda muito, em licença, desemprego ou redução de jornada.',
      'Um cuidado importante: se um dos dois reduz a renda para cuidar de filhos ou dos pais, o proporcional sobre a renda menor pune duas vezes — ganha menos e ainda contribui menos para a própria reserva e aposentadoria. O combinado justo compensa: o dinheiro comum aporta para a reserva e a previdência de quem cuida.',
    ],
    exemplo:
      'Exemplo fictício: rendas de R$ 6.000 e R$ 4.000, despesa comum de R$ 5.000. Meio a meio: R$ 2.500 para cada um (42% e 63% da renda). Proporcional: R$ 3.000 e R$ 2.000 (50% para os dois). Sobra igual: R$ 3.500 e R$ 1.500, e sobram R$ 2.500 para cada um.',
    missao:
      'Façam a conta dos três jeitos com a renda e a despesa comum reais de vocês (a tela de divisão do casal ajuda) e escolham um. Escrevam a regra e a data de revisão.',
    fontes: [
      'Código Civil, artigo 1.568: os cônjuges contribuem para a família na proporção dos rendimentos',
      'Gladstone, Garbinsky e Mogilner (2022), sobre juntar o dinheiro e alinhar metas',
    ],
    quiz: [
      pergunta(
        'Rendas de R$ 6.000 e R$ 4.000, despesa comum de R$ 5.000. Na divisão proporcional, quanto cada um paga?',
        'R$ 3.000 e R$ 2.000 — a mesma fatia da renda dos dois.',
        ['R$ 2.500 e R$ 2.500 — metade para cada um.', 'R$ 5.000 só de quem ganha mais.'],
        'Proporcional iguala a porcentagem da renda: 50% de cada um, valores diferentes.',
        2,
      ),
      pergunta(
        'Quem reduz a jornada para cuidar dos filhos precisa de quê no combinado?',
        'Compensação explícita, como aporte do comum para a reserva e a previdência de quem cuida.',
        ['Nada: o proporcional sobre a renda menor já é justo sozinho.', 'Pagar mais da despesa comum para compensar o tempo em casa.'],
        'Sem compensação, quem cuida ganha menos hoje e chega com menos reserva e aposentadoria depois.',
        0,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-dinheiro-livre',
    titulo: 'Dinheiro livre: autonomia combinada, sem prestação de contas',
    resumo: 'Um valor igual para cada um, que sai do comum no dia do pagamento e não precisa de justificativa — é o que tira o motivo de esconder gasto.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'Gastar do dinheiro comum costuma exigir justificativa — e é aí que nasce o gasto escondido: a pessoa quer privacidade ou quer evitar a conversa. O dinheiro livre resolve antes: um valor combinado, igual para os dois, que cada um gasta como quiser, sem prestar contas do detalhe. O parceiro vê quanto foi transferido, não em quê foi gasto.',
      'Igual para os dois, mesmo ganhando diferente: ele é dinheiro da casa convertido em autonomia, não salário. E continua igual em licença ou desemprego, enquanto existir dinheiro comum — autonomia não pode depender de quem está ganhando no momento.',
      'Para funcionar, combinem uma vez o que ele cobre (hobbies, presentes, saídas individuais) e o que não cobre (mercado, filhos, contas da casa). Se o dinheiro livre pagar despesa da casa, ele vira subsídio disfarçado, geralmente de quem ganha menos. Acabou, acabou até o mês seguinte; sobrou, acumula para um gosto maior.',
      'Quanto? Heurística (régua prática, sem prova de valor ideal): começar pequeno e sustentável — algo como 3% a 5% da renda líquida do casal somando os dois em fase de dívida, e 5% a 10% em fase estável. Se estoura todo mês, ajustam-se os dois valores juntos na reunião, nunca um só.',
    ],
    exemplo:
      'Exemplo fictício: renda líquida do casal de R$ 6.000. Pela régua de 5% para os dois somados, são R$ 300 — R$ 150 de dinheiro livre para cada um.',
    missao:
      'Combinem o valor igual do dinheiro livre e o que ele cobre e não cobre. Programem a transferência para o dia em que o dinheiro entra, já contada como gasto do comum.',
    fontes: [
      'Garbinsky e Gladstone (2019), sobre como gastar do comum pede justificativa',
      'NEFE (2021), pesquisa sobre motivos para esconder dinheiro do parceiro',
      'percentuais de tamanho: heurística de planejamento, não achado de pesquisa',
    ],
    quiz: [
      pergunta(
        'Por que o dinheiro livre é igual para os dois, mesmo com rendas diferentes?',
        'Porque ele é autonomia vinda da casa, não salário — igualar a autonomia evita ressentimento e segredo.',
        ['Porque quem ganha menos precisa gastar mais para compensar.', 'Porque a lei manda dividir todo gasto meio a meio.'],
        'O esforço na despesa comum pode ser proporcional; a autonomia, para ser de verdade, é igual.',
        1,
      ),
      pergunta(
        'O parceiro precisa saber em que o outro gastou o dinheiro livre?',
        'Não: vê o valor transferido, não o detalhe. É essa privacidade combinada que tira o motivo de esconder.',
        ['Sim: transparência exige cada compra justificada.', 'Só quando o gasto passa da metade do valor.'],
        'Transparência é sobre renda, dívida e meta. Dentro do dinheiro livre, privacidade é o combinado.',
        0,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-transparencia-sem-vigilancia',
    titulo: 'Transparência sem vigilância: saber o todo, não vigiar cada compra',
    resumo: 'Os dois sabem renda, dívidas, contas e metas. Ninguém precisa da senha nem do extrato de cada compra do outro.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'Discordância sobre dinheiro é um dos temas que mais pesam numa relação — e o problema costuma ser surpresa: dívida que aparece do nada, renda que o outro não conhece, meta que só um dos dois tem. Na pesquisa brasileira, menos da metade dos casais sabia quanto o parceiro ganha.',
      'Transparência mínima viável é os dois saberem: renda líquida de cada um, dívidas (saldo, custo e vencimento), contas e investimentos por instituição, seguros e beneficiários, e onde ficam os documentos importantes. Isso é saber o tamanho do todo.',
      'Transparência não é vigilância: não exige senha do outro, nem justificativa de cada compra dentro do dinheiro livre. Vigiar transação por transação reproduz o clima que empurra para o segredo — e controle financeiro do parceiro pode ser violência patrimonial, que a lei reconhece.',
      'O combinado que protege os dois: decisões acima de um valor combinado (ou qualquer dívida e parcelamento novo) são a duas chaves, com um tempo de espera antes de fechar. Abaixo disso, cada um decide no seu dinheiro livre. Emergência de saúde, segurança ou moradia é a exceção óbvia.',
    ],
    exemplo:
      'Exemplo fictício: casal combina que compra acima de R$ 500 ou qualquer parcelamento novo só fecha com os dois de acordo, depois de uma noite de espera. Abaixo disso, vale o dinheiro livre de cada um.',
    missao:
      'Montem juntos o mapa da casa: renda de cada um, dívidas com saldo e vencimento, contas, seguros e onde estão os documentos. Definam também o valor a partir do qual a decisão é a duas chaves.',
    fontes: [
      'Dew, Britt e Huston (2012), estudo sobre discordância financeira e divórcio',
      'Serasa (2023), pesquisa com casais brasileiros',
      'Lei Maria da Penha, artigo 7º, sobre violência patrimonial',
      'valor-limite e tempo de espera: heurística prática, sem prazo ideal comprovado',
    ],
    quiz: [
      pergunta(
        'O que é transparência saudável entre o casal?',
        'Os dois saberem renda, dívidas, contas, metas e beneficiários — sem vigiar cada compra do dinheiro livre.',
        ['Um ter a senha e conferir cada compra do outro.', 'Nenhum saber nada do outro, para não brigar.'],
        'Saber o todo evita surpresa; vigiar o detalhe cria o segredo que se queria evitar.',
        2,
      ),
      pergunta(
        'Para que serve a regra das "duas chaves"?',
        'Compra grande ou dívida nova só fecha com os dois de acordo, depois de uma espera combinada.',
        ['Para um dos dois poder vetar qualquer gasto do outro.', 'Para dividir a senha do banco entre os dois.'],
        'Ela governa compromisso futuro grande, não o gasto do dia a dia dentro do combinado.',
        1,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-reuniao-20-minutos',
    titulo: 'A reunião de 20 minutos: pauta curta, decisão registrada',
    resumo: 'Uma conversa mensal com pauta fixa e rodízio de quem apresenta — para o dinheiro virar decisão, não briga solta.',
    nivelRecomendado: 2,
    duracaoMin: 3,
    conteudo: [
      'Casal que conversa de dinheiro com regularidade tende a se sentir mais "mesmo time". Não é a conversa longa e tensa uma vez por ano: é um ritual curto, com pauta, que termina com decisão. Heurística prática: uns 20 minutos por mês, e uma revisão maior a cada trimestre ou ano.',
      'Pauta fixa em quatro perguntas: o que mudou (renda, dívida, gasto fora da curva)? As metas e a reserva estão no ritmo? Que decisão acima do limite está pendente? Qual é o único ajuste do próximo mês? Um ajuste só — lista grande vira culpa e ninguém cumpre.',
      'Rodiziem quem apresenta os números. Quando só um dos dois sabe as senhas, as contas e as dívidas, a casa fica a um imprevisto do caos e o outro fica dependente. Esse "CFO da casa" único é risco, não organização.',
      'Anotem o que foi decidido, com quem faz e até quando. Decisão sem registro volta como discussão no mês seguinte. E meta compartilhada precisa de valor, data e aporte automático: meta sem aporte é desejo, não plano.',
    ],
    exemplo:
      'Exemplo fictício: em 20 minutos, o casal vê que o mercado estourou, decide pausar um parcelamento novo e combina guardar R$ 300 a mais na reserva no mês seguinte. Um ajuste, registrado.',
    missao:
      'Marquem a primeira reunião de 20 minutos com dia e hora, usando a pauta das quatro perguntas. Quem não costuma mexer no dinheiro apresenta os números desta vez.',
    fontes: [
      'Fidelity (2024), pesquisa Couples & Money com casais e dinheiro',
      'frequência e duração: heurística prática, sem formato ideal comprovado em estudo',
    ],
    quiz: [
      pergunta(
        'Qual é a pauta da reunião mensal do casal?',
        'O que mudou, metas e reserva no ritmo, decisões pendentes e um único ajuste para o mês.',
        ['Revisar cada compra dos dois, uma por uma.', 'Decidir todas as compras do ano de uma vez.'],
        'Pauta curta e um ajuste por vez transformam conversa em decisão cumprível.',
        0,
      ),
      pergunta(
        'Por que rodiziar quem apresenta os números?',
        'Para os dois saberem conduzir a casa — um único "CFO" é risco e dependência.',
        ['Para quem apresenta poder decidir sozinho naquele mês.', 'Não precisa: quem ganha mais deve apresentar sempre.'],
        'Se só um sabe contas e dívidas, qualquer imprevisto com essa pessoa vira caos para o outro.',
        2,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-divida-do-parceiro',
    titulo: 'Dívida do parceiro: problema da casa, sem emprestar o nome',
    resumo: 'A dívida de um drena o fluxo dos dois — mas a solução não é passar a dívida para o CPF do outro.',
    nivelRecomendado: 1,
    duracaoMin: 4,
    conteudo: [
      'Dívida cara de qualquer um dos dois drena a casa inteira: o juro sai do mesmo orçamento que paga aluguel e mercado. Por isso ela é problema do fluxo da casa. Mas problema da casa não significa transferir a culpa — nem o CPF.',
      'Nunca empreste o nome, coassine ou faça empréstimo para "limpar" o outro sem plano e teto combinados. Na pesquisa brasileira, quase 1 em cada 5 pessoas já teve o nome negativado por causa do parceiro. Emprestar o nome troca um problema por dois.',
      'O caminho: inventário completo e sem punição para quem conta (anistia para revelar, rigor para não repetir) — saldo, custo do juro, vencimento, se já negativou. Dívida escondida descoberta depois corrói mais que o valor dela. Depois, ordem de ataque: primeiro a dívida de juro maior, que é a que mais custa.',
      'Combinem as travas junto com a ajuda: congelar parcelamento novo, reduzir limite de cartão, definir quanto o dinheiro comum acelera a quitação e quanto quem deve aporta a mais do próprio dinheiro livre, com data de revisão. Se houver compulsão por gasto ou jogo, o app não resolve: vale ajuda profissional e proteger o dinheiro comum com limites e duas chaves.',
    ],
    exemplo:
      'Exemplo fictício: um dos dois revela R$ 3.000 no rotativo. O comum acelera a quitação até um teto combinado, quem deve aporta R$ 100 a mais do próprio dinheiro livre e o limite do cartão cai até a dívida zerar.',
    missao:
      'Façam o inventário de dívidas dos dois, sem julgamento: saldo, juro, vencimento. Marquem qual é a mais cara e combinem teto de ajuda do comum e travas até ela acabar.',
    fontes: [
      'Serasa (2023), pesquisa com casais brasileiros',
      'revisão de estudos sobre ordem de quitação de dívidas (2024)',
    ],
    quiz: [
      pergunta(
        'O parceiro pediu para você fazer um empréstimo no seu nome para limpar o nome dele. Qual é a resposta segura?',
        'Não emprestar o nome sem plano e teto: ajudar pelo fluxo da casa, sem transferir a dívida de CPF.',
        ['Fazer o empréstimo rápido, para o nome dele ficar limpo.', 'Coassinar qualquer valor, porque casal é um só.'],
        'Emprestar nome é a porta para os dois ficarem negativados. Ajuda se faz com acordo, teto e trava.',
        1,
      ),
      pergunta(
        'Qual dívida atacar primeiro, em geral?',
        'A de juro maior, porque é a que mais custa por mês parado.',
        ['A menor, sempre, mesmo com rotativo aberto.', 'A mais antiga, independente do juro.'],
        'No Brasil, com juro de cartão na casa de centenas por cento ao ano, deixar a mais cara esperando sai muito caro.',
        0,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-ordem-do-proximo-real',
    titulo: 'A ordem do próximo real: para onde vai a sobra do casal',
    resumo: 'Essenciais, mini-reserva, dívida cara, reserva completa, proteção, metas e aposentadoria — nessa ordem, e por quê.',
    nivelRecomendado: 1,
    duracaoMin: 5,
    conteudo: [
      'Quando sobra dinheiro — salário, bônus, décimo terceiro — a pergunta é: qual é o próximo real, o destino que mais protege e faz crescer? A ordem prática é esta: primeiro, essenciais e pagamentos mínimos em dia, parando de criar dívida nova. Sem isso, qualquer plano é maquiagem.',
      'Segundo, uma mini-reserva de um mês de gastos essenciais, fácil de pegar. É ela que impede voltar ao cartão no primeiro imprevisto enquanto a dívida está sendo atacada. Se a empresa oferece contrapartida na previdência (ela coloca junto quando você coloca), capturar essa contrapartida costuma valer muito — é retorno imediato sobre o que você aporta.',
      'Terceiro, quitar dívida cara: toda dívida cujo custo passa do que uma aplicação segura rende depois do imposto. Rotativo e cheque especial vêm antes de qualquer investimento, sempre — nenhum investimento seguro rende centenas por cento ao ano. Antes de pagar, vale negociar desconto para quitar e comparar trocar por crédito mais barato, só se o custo total cair de verdade.',
      'Quarto, completar a reserva da casa. Quinto, proteção se há dependentes. Só depois metas por prazo e aposentadoria com aporte automático. Percentuais de referência são heurística: em fase de dívida, quase toda a sobra vai para dívida e mini-reserva; estabilizando, guardar algo como 15% a 25% da renda líquida do casal já é ritmo forte. Quem ganha pouco e guarda 5% com constância está prosperando — a conta certa é pela meta e pelo prazo, não por percentual universal.',
    ],
    exemplo:
      'Exemplo fictício: sobraram R$ 1.000 e há R$ 2.000 no rotativo. Investir os R$ 1.000 renderia pouco por mês; usar os R$ 1.000 para abater o rotativo corta um juro muitas vezes maior. O próximo real vai para a dívida.',
    missao:
      'Localizem em qual degrau a casa está hoje — mínimos, mini-reserva, dívida cara, reserva, proteção, metas — e decidam o destino da próxima sobra antes de ela chegar.',
    fontes: [
      'Banco Central e Tesouro Direto, orientações oficiais ao investidor (consultadas em 2026)',
      'Lei 14.690/2023, teto de juros e encargos do rotativo',
      'percentuais por fase: heurística de planejamento, não regra comprovada',
    ],
    quiz: [
      pergunta(
        'Com rotativo aberto e uma sobra no mês, para onde vai o próximo real?',
        'Para sair do rotativo (depois dos mínimos e da mini-reserva), antes de investir.',
        ['Para um investimento, para o rendimento compensar o juro.', 'Para uma meta de lazer, para manter a motivação.'],
        'Nenhuma aplicação segura rende perto do que o rotativo cobra. Quitar é o "investimento" de maior retorno.',
        2,
      ),
      pergunta(
        'Para que serve a mini-reserva de um mês antes de atacar a dívida com tudo?',
        'Para o primeiro imprevisto não empurrar o casal de volta ao cartão enquanto quita.',
        ['Para render enquanto a dívida espera.', 'Ela não serve: todo real deve ir para a dívida, sem exceção.'],
        'Sem um colchão mínimo, qualquer conserto urgente vira dívida nova e o plano desanda.',
        1,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-reserva-da-casa',
    titulo: 'Reserva da casa: um colchão só, calculado pelo gasto essencial',
    resumo: 'A reserva é da casa, não dobrada por pessoa — e o tamanho depende de quantas rendas sustentam a família.',
    nivelRecomendado: 2,
    duracaoMin: 4,
    conteudo: [
      'Reserva de emergência do casal é um colchão só, da casa: gasto essencial mensal vezes o número de meses que vocês querem cobrir. Não é dobrada por pessoa, nem calculada sobre o salário — é sobre o que a casa precisa para continuar de pé: moradia, comida, contas, transporte, saúde.',
      'Quantos meses? Heurística de planejamento, não lei: algo como 3 a 6 meses com duas rendas estáveis, e 6 a 12 meses com renda variável, autônoma ou única. Duas rendas em setores diferentes protegem mais; mesma empresa, filhos pequenos ou saúde frágil empurram para o topo da faixa.',
      'Onde guardar: onde pega rápido, sem trava e sem oscilação — a facilidade de resgatar vale mais que render um pouco a mais. Reserva não é ação, fundo imobiliário, cripto, previdência nem dinheiro travado por carência. E FGTS não é reserva: o saque é restrito, então ele não socorre no imprevisto.',
      'O teste do casal é perder uma renda: se um dos dois parar de ganhar por três meses, a reserva cobre a diferença entre o essencial e a renda que restou? É essa conta — e não um número mágico — que diz se a reserva está do tamanho certo.',
    ],
    exemplo:
      'Exemplo fictício: gasto essencial de R$ 5.500 por mês. Reserva de seis meses são R$ 33.000. Guardando R$ 2.000 por mês, ela se forma em cerca de 15 a 17 meses — e depois o mesmo aporte vira meta e aposentadoria, sem mudar o padrão de vida.',
    missao:
      'Calculem o gasto essencial mensal da casa e escolham quantos meses querem cobrir. Façam o teste: se uma renda parar por três meses, quanto falta por mês?',
    fontes: [
      'Banco Central, orientação de guardar alguns meses de gastos em aplicação segura e de fácil acesso (consultada em 2026)',
      'Tesouro Direto, orientação oficial sobre reserva (consultada em 2026)',
      'faixas de meses: heurística de planejamento, adaptável à renda da casa',
    ],
    quiz: [
      pergunta(
        'Como se calcula a reserva da casa?',
        'Gasto essencial mensal vezes os meses que o casal quer cobrir — um colchão só.',
        ['Um salário inteiro para cada pessoa, somados.', '10% da renda, independente do gasto da casa.'],
        'A reserva cobre o custo de manter a casa de pé, não o padrão de vida inteiro nem o salário.',
        0,
      ),
      pergunta(
        'FGTS conta como reserva de emergência?',
        'Não: o saque é restrito, então ele não socorre no imprevisto do dia a dia.',
        ['Sim: é dinheiro guardado no nome do trabalhador.', 'Sim, se o saldo passar de três salários.'],
        'Reserva precisa estar disponível quando o imprevisto chega. Dinheiro travado não cumpre esse papel.',
        2,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-protecao-e-filhos',
    titulo: 'Proteção e filhos: segurar a renda antes de investir para a criança',
    resumo: 'Seguro faz sentido quando alguém depende da renda; filho pede reserva e conta da queda de renda antes de investimento no nome dele.',
    nivelRecomendado: 3,
    duracaoMin: 4,
    conteudo: [
      'Seguro de vida e de invalidez protege renda, não é investimento. Ele faz sentido quando alguém depende do que você ganha — filhos, parceiro, pais — ou quando uma dívida ficaria para a família. Sem dependentes nem dívida que fique, tende a ser dispensável.',
      'Quanto contratar não tem fórmula oficial. Um método defensável é o das necessidades: gasto mensal a repor vezes os anos de reorganização, mais dívidas e custos pontuais como educação, menos reservas e seguros que já existem. Réguas de mercado como "5 a 10 vezes a renda anual" são heurística editorial, não norma — usem como ponto de partida, não como verdade.',
      'Filho muda o patamar de gasto e, por um tempo, a renda: licença, redução de jornada e creche são os itens que mais pesam. Antes de investir "para a criança", reforcem a reserva, mapeiem a queda de renda do período e o custo recorrente novo. Educação dos filhos não deve canibalizar reserva e aposentadoria dos pais: filho pode financiar a faculdade; pai não financia a própria aposentadoria.',
      'Eventos de vida pedem revisão do combinado: filho, troca ou perda de emprego, doença, herança, compra de imóvel. Na revisão entram beneficiários de seguro e previdência e o acesso aos documentos — proteção que ninguém sabe onde está não protege.',
    ],
    exemplo:
      'Exemplo fictício: família gasta R$ 4.000 essenciais por mês e quer 5 anos de reorganização se uma renda faltar: R$ 240.000, mais dívidas, menos a reserva que já existe. É essa conta — não um múltiplo mágico — que dimensiona a proteção.',
    missao:
      'Respondam juntos: se uma renda faltar, quem depende dela e por quanto tempo? Listem seguros e beneficiários atuais e confiram se os dois sabem onde estão os documentos.',
    fontes: [
      'método das necessidades para seguro de vida, referência de planejamento (consultada em 2026)',
      'múltiplos de renda: heurística de mercado, sem fórmula oficial',
    ],
    quiz: [
      pergunta(
        'Quando seguro de vida faz mais sentido?',
        'Quando alguém depende da renda de quem contrata, ou uma dívida ficaria para a família.',
        ['Sempre, como investimento de longo prazo.', 'Só depois dos 60 anos.'],
        'Seguro protege renda de quem depende dela. Sem dependentes, o prêmio tende a ser gasto sem função.',
        1,
      ),
      pergunta(
        'Antes de investir para o filho, o que vem primeiro?',
        'Reserva da casa, conta da queda de renda na licença e aposentadoria dos pais em dia.',
        ['Uma aplicação no nome da criança, o quanto antes.', 'Escola cara, mesmo financiada com dívida.'],
        'A base dos pais é a proteção real do filho. Investir para ele com rotativo aberto é trocar segurança por aparência.',
        0,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-aposentadoria-a-dois',
    titulo: 'Aposentadoria a dois: a lacuna entre o INSS e a vida que vocês querem',
    resumo: 'Planejar pela diferença entre a renda desejada e o benefício estimado dos dois — e quando o PGBL ajuda de verdade.',
    nivelRecomendado: 3,
    duracaoMin: 5,
    conteudo: [
      'Aposentadoria a dois se planeja pela lacuna: a renda mensal que vocês querem na aposentadoria menos o benefício estimado do INSS de cada um. É a lacuna, multiplicada pelos anos de aposentadoria, que diz quanto guardar — não um percentual mágico. E o horizonte é o de quem viver mais, não a média dos dois.',
      'Discordar sobre "quanto basta" é o normal entre casais. Por isso a conta aberta ajuda mais que opinião: renda desejada, INSS estimado de cada um (dá para consultar no Meu INSS), patrimônio que já existe e aporte mensal possível. Heurística de esforço: guardar algo como 10% a 15% da renda líquida desde cedo, mais começando tarde — ajustem pela lacuna, não pela régua.',
      'Investimento "do casal" é visão de conjunto, não necessariamente conta conjunta: títulos e previdência são por CPF, e o casal planeja como uma carteira só, executando no CPF de quem tem vantagem. Manter a contribuição ao INSS em dia, mesmo autônomo ou MEI, é proteção — invalidez, pensão e maternidade — não só aposentadoria.',
      'Previdência privada: o PGBL permite deduzir até 12% da renda bruta tributável de quem declara o imposto de renda no modelo completo, e o imposto incide sobre o total no resgate. O VGBL não deduz e tributa só o rendimento. Regra prática: PGBL só ajuda quem declara completo, tem alíquota alta, contribui ao INSS e reinveste a restituição — e cada um usa o limite do próprio CPF. Taxa de administração alta come o benefício fiscal: comparem o fundo, não só o rótulo. Previdência não é reserva e não tem garantia do FGC.',
    ],
    exemplo:
      'Exemplo fictício: o casal quer R$ 6.000 por mês na aposentadoria e estima R$ 3.500 somando os dois benefícios do INSS. A lacuna é R$ 2.500 por mês — é para cobrir ela que o aporte mensal existe.',
    missao:
      'Consultem a estimativa do INSS de cada um, combinem a renda mensal desejada e calculem a lacuna. Depois confiram: quem declara completo e poderia usar PGBL no próprio CPF?',
    fontes: [
      'Previc e Susep, órgãos do governo, regras de PGBL e VGBL (consultadas em 2026)',
      'Fidelity (2024), pesquisa Couples & Money sobre discordância em aposentadoria',
      'percentuais de esforço: heurística de planejamento, ajustável pela lacuna',
    ],
    quiz: [
      pergunta(
        'O que é a lacuna da aposentadoria do casal?',
        'A renda mensal desejada menos o benefício estimado do INSS dos dois.',
        ['A diferença entre os salários atuais dos dois.', 'O valor que falta para quitar o imóvel.'],
        'É a lacuna que dimensiona o aporte: guardar sem saber o tamanho do buraco é chute.',
        2,
      ),
      pergunta(
        'Para quem o PGBL costuma valer a pena?',
        'Quem declara o imposto no modelo completo, tem alíquota alta, contribui ao INSS e reinveste a restituição.',
        ['Para todo mundo, porque deduz imposto.', 'Para quem declara no modelo simplificado.'],
        'Sem declaração completa e alíquota alta, o benefício fiscal some — e taxa alta ainda come o rendimento.',
        0,
      ),
    ],
  }),
  aulaCasal({
    slug: 'casal-armadilhas',
    titulo: 'Armadilhas do dinheiro a dois: o que evitar recomendar e fazer',
    resumo: 'Conta conjunta como prova de amor, regra fechada como diagnóstico, investir com rotativo aberto e outras ciladas.',
    nivelRecomendado: 2,
    duracaoMin: 4,
    conteudo: [
      'Primeira armadilha: "conta conjunta ou não é casal de verdade". A evidência favorece juntar o comum, mas forçar com dívida escondida, vício ou coerção é perigoso — e namoro recente, sem vida comum, pode funcionar bem separado com rateio claro. Caminho gradual também é caminho.',
      'Segunda: transformar transparência em vigilância e regra prática em diagnóstico moral. 50/30/20, "guarde 20% ou fracassou", espera mágica de 24 horas e seguro de "10 vezes a renda" são heurísticas — réguas de partida que precisam de adaptação à renda e à cidade de vocês, não notas de corte. Ranking de quem gastou mais e alerta a cada compra do parceiro medem obediência, não progresso.',
      'Terceira: investir antes de quitar dívida cara — inclusive "investir para o filho" com rotativo aberto. E reserva no lugar errado: ação, cripto, previdência ou dinheiro travado não socorrem imprevisto. Antecipação de saque-aniversário do FGTS é empréstimo, não dinheiro grátis.',
      'Quarta: produto misturado e promessa boa demais. Título de capitalização não é investimento, seguro "que investe" costuma cobrar caro pelas duas coisas, consórcio não é poupança, e ganho alto garantido é sinal de golpe. Some a isso um CFO e um passageiro: se só um sabe tudo, a casa está frágil. O antídoto de todas é o mesmo: combinado escrito, conta aberta e revisão na reunião.',
    ],
    exemplo:
      'Exemplo fictício: casal guarda R$ 500 por mês "para o filho" enquanto paga rotativo sobre R$ 3.000. O juro da dívida cresce muito mais rápido que o investimento — a ordem certa quita primeiro e investe depois.',
    missao:
      'Passem pela lista juntos e marquem quais armadilhas já apareceram na casa de vocês. Escolham uma para desarmar neste mês e registrem na pauta da reunião.',
    fontes: [
      'Gladstone, Garbinsky e Mogilner (2022) e Serasa (2023), sobre juntar dinheiro e casais brasileiros',
      'origem e limites da regra 50/30/20 (Warren e Tyagi, 2005) — heurística, não lei',
    ],
    quiz: [
      pergunta(
        'A regra 50/30/20 é o quê?',
        'Uma heurística de partida, adaptável — não diagnóstico de sucesso ou fracasso do casal.',
        ['Uma lei da matemática financeira que todos devem cumprir.', 'Uma recomendação oficial do Banco Central.'],
        'Ela nasceu num livro de 2005, em outro país. Serve como direção, nunca como nota de corte.',
        1,
      ),
      pergunta(
        'Qual destas é armadilha clássica do casal?',
        'Investir para o filho mantendo rotativo aberto no cartão.',
        ['Ter dinheiro livre igual para os dois.', 'Revisar o combinado quando a renda muda.'],
        'O juro do rotativo cresce muito mais que qualquer investimento seguro. Ordem importa: dívida cara primeiro.',
        0,
      ),
    ],
  }),
]

function nova(slug: string): Aula {
  const aula = [...AULAS_ZERO_NOVAS, ...AULAS_CASAL_NOVAS].find((a) => a.slug === slug)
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
    descricao:
      'Junto no comum, livre no individual: rateio justo, transparência sem vigilância, reunião curta e a ordem do próximo real para prosperar a dois.',
    aulas: [
      nova('zero-casal-conversa'),
      nova('casal-junto-no-comum-livre-no-individual'),
      nova('zero-divisao-proporcional'),
      nova('casal-rateio-proporcional'),
      nova('casal-dinheiro-livre'),
      nova('casal-transparencia-sem-vigilancia'),
      nova('casal-reuniao-20-minutos'),
      nova('casal-divida-do-parceiro'),
      nova('casal-ordem-do-proximo-real'),
      nova('casal-reserva-da-casa'),
      nova('casal-protecao-e-filhos'),
      nova('casal-aposentadoria-a-dois'),
      nova('casal-armadilhas'),
    ],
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

/** Slugs das aulas novas do módulo casal (modo zero), na ordem da trilha. */
export const SLUGS_AULAS_CASAL_ZERO: string[] = AULAS_CASAL_NOVAS.map((a) => a.slug)

export type MomentoCasal = 'divida-cara' | 'sem-reserva' | 'rateio-injusto' | 'sem-combinado'

/**
 * Aula do modo zero sugerida para cada momento do casal (ex.: a aba Casal e
 * família sugere conforme o que está pegando). `principal` é a primeira
 * leitura; `tambem` são as seguintes do mesmo momento. Só slugs — quem
 * decide o momento e renderiza é a tela.
 */
export const SUGESTAO_AULA_CASAL_POR_MOMENTO: Record<
  MomentoCasal,
  { principal: string; tambem: string[] }
> = {
  'divida-cara': {
    principal: 'casal-ordem-do-proximo-real',
    tambem: ['casal-divida-do-parceiro', 'casal-armadilhas'],
  },
  'sem-reserva': {
    principal: 'casal-reserva-da-casa',
    tambem: ['casal-ordem-do-proximo-real', 'casal-protecao-e-filhos'],
  },
  'rateio-injusto': {
    principal: 'casal-rateio-proporcional',
    tambem: ['zero-divisao-proporcional', 'casal-dinheiro-livre'],
  },
  'sem-combinado': {
    principal: 'casal-junto-no-comum-livre-no-individual',
    tambem: ['zero-casal-conversa', 'casal-transparencia-sem-vigilancia', 'casal-reuniao-20-minutos'],
  },
}
