import type { ContaFinanceira, ItemPatrimonial, Lancamento, Meta, NivelSaudeFinanceira, OrcamentoCategoria, SimulacaoFinanciamento } from './types'
import { calcularProgressoMeta, saldoConta, saldoPorRestricao } from './reports'
import { formatBRL } from './format'

export interface MissaoCfo {
  /** Texto da missão — descreve o desafio (se ainda pendente) ou parabeniza (se já resolvido). */
  texto: string
  /** Se a condição que a missão cobra já está resolvida — muda o tom visual (neutro/positivo em vez de alerta). */
  resolvida: boolean
  /** Atalho direto pra tela onde a ação acontece. */
  cta: { label: string; to: string }
}

export interface ContextoMissoesCfo {
  contas: ContaFinanceira[]
  lancamentos: Lancamento[]
  metas: Meta[]
  orcamentos: OrcamentoCategoria[]
  itensPatrimoniais: ItemPatrimonial[]
  simulacoesSalvas: SimulacaoFinanciamento[]
  nivelAtual: NivelSaudeFinanceira | null
}

function cartoesNoRotativo(contexto: ContextoMissoesCfo) {
  return contexto.contas
    .filter((c) => c.tipo === 'cartao' && !c.arquivada)
    .map((c) => ({ conta: c, saldo: saldoConta(c, contexto.lancamentos) }))
    .filter((c) => c.saldo < 0)
}

/** Retorna a "Missão do CFO" dessa aula com base nos dados reais do app — ou `null` se a aula não tem uma. */
export function obterMissaoCfo(slug: string, contexto: ContextoMissoesCfo): MissaoCfo | null {
  switch (slug) {
    case 'rotativo-do-cartao': {
      const rotativos = cartoesNoRotativo(contexto)
      if (rotativos.length === 0) {
        return { texto: 'Nenhum cartão seu está no rotativo agora — nenhuma missão pendente aqui.', resolvida: true, cta: { label: 'Ver Lançamentos', to: '/lancamentos' } }
      }
      const pior = rotativos.reduce((a, b) => (a.saldo < b.saldo ? a : b))
      const { livre } = saldoPorRestricao(contexto.contas, contexto.lancamentos)
      const faturaEmAberto = -pior.saldo
      const texto =
        livre > 0
          ? `O "${pior.conta.nome}" está com fatura em aberto de ${formatBRL(faturaEmAberto)}. Sua missão hoje: aloque ${formatBRL(Math.min(faturaEmAberto, livre))} do seu saldo livre (${formatBRL(livre)}) pra abater essa fatura antes que os juros do rotativo comam mais.`
          : `O "${pior.conta.nome}" está com fatura em aberto de ${formatBRL(faturaEmAberto)}, e seu saldo livre também está negativo (${formatBRL(livre)}) — não há dinheiro sobrando agora pra abater direto. Sua missão hoje: revise despesas variáveis pra liberar caixa antes que os juros do rotativo aumentem a dívida.`
      return {
        texto,
        resolvida: false,
        cta: { label: 'Registrar pagamento em Lançamentos', to: '/lancamentos' },
      }
    }
    case 'sair-do-rotativo': {
      const rotativos = cartoesNoRotativo(contexto)
      if (rotativos.length === 0) {
        return { texto: 'Nenhuma fatura no rotativo agora — ótimo sinal, continue assim.', resolvida: true, cta: { label: 'Ver Planejador de Dívidas', to: '/planejador-dividas' } }
      }
      const pior = rotativos.reduce((a, b) => (a.saldo < b.saldo ? a : b))
      return {
        texto: `Sua missão: cadastre a fatura em aberto do "${pior.conta.nome}" (${formatBRL(-pior.saldo)}) como uma dívida no Planejador e escolha uma estratégia (Bola de Neve ou Avalanche) pra sair dela.`,
        resolvida: false,
        cta: { label: 'Abrir Planejador de Dívidas', to: '/planejador-dividas' },
      }
    }
    case 'reserva-de-emergencia': {
      const reserva = contexto.metas.find((m) => m.tipo === 'reserva_emergencia')
      if (!reserva) {
        return { texto: 'Você ainda não tem uma meta de reserva de emergência cadastrada. Sua missão: crie uma em "Metas".', resolvida: false, cta: { label: 'Criar meta de reserva', to: '/metas' } }
      }
      const progresso = calcularProgressoMeta(reserva, contexto.contas, contexto.lancamentos)
      if (progresso.percentual >= 100) {
        return { texto: `Sua reserva de emergência já cobre a meta de ${formatBRL(reserva.valorAlvo)} — parabéns, base estruturada.`, resolvida: true, cta: { label: 'Ver Metas', to: '/metas' } }
      }
      return {
        texto: `Sua reserva está em ${progresso.percentual.toFixed(0)}% da meta. Sua missão: guarde mais ${formatBRL(progresso.faltam)} pra completar.`,
        resolvida: false,
        cta: { label: 'Ver progresso em Metas', to: '/metas' },
      }
    }
    case 'bola-de-neve-vs-avalanche': {
      const dividas = contexto.itensPatrimoniais.filter((i) => i.tipo === 'passivo')
      if (dividas.length === 0) {
        return { texto: 'Nenhuma dívida cadastrada no Patrimônio agora — nada pra otimizar aqui no momento.', resolvida: true, cta: { label: 'Ver Patrimônio', to: '/patrimonio' } }
      }
      const total = dividas.reduce((a, d) => a + d.valor, 0)
      return {
        texto: `Você tem ${dividas.length} dívida(s) cadastrada(s) somando ${formatBRL(total)}. Sua missão: acesse o Planejador de Dívidas e decida entre Bola de Neve ou Avalanche.`,
        resolvida: false,
        cta: { label: 'Abrir Planejador de Dívidas', to: '/planejador-dividas' },
      }
    }
    case 'orcamento-por-categoria': {
      const total = contexto.orcamentos.length
      if (total === 0) {
        return { texto: 'Você ainda não definiu nenhum limite de orçamento. Sua missão: configure ao menos 3 categorias em "Orçamento".', resolvida: false, cta: { label: 'Definir orçamento', to: '/orcamento' } }
      }
      if (total < 3) {
        return { texto: `Você já definiu ${total} limite(s) de orçamento. Sua missão: cubra mais algumas categorias importantes do seu dia a dia.`, resolvida: false, cta: { label: 'Ajustar orçamento', to: '/orcamento' } }
      }
      return { texto: `Você já cobre ${total} categorias no orçamento — boa base. Sua missão: revise os limites com o gasto real do mês.`, resolvida: true, cta: { label: 'Revisar orçamento', to: '/orcamento' } }
    }
    case 'juros-compostos': {
      if (contexto.simulacoesSalvas.length === 0) {
        return { texto: 'Sua missão: abra o Simulador CFO e veja na prática como os juros compostos pesam num financiamento real que você está considerando.', resolvida: false, cta: { label: 'Abrir Simulador CFO', to: '/simulador-cfo' } }
      }
      return { texto: `Você já salvou ${contexto.simulacoesSalvas.length} simulação(ões) de financiamento. Sua missão: revise se as taxas ainda batem com o que o banco está oferecendo agora.`, resolvida: true, cta: { label: 'Ver simulações salvas', to: '/simulador' } }
    }
    case 'a-vista-parcelado-ou-investir': {
      if (contexto.nivelAtual !== 3) {
        return {
          texto: 'Esse comparativo só faz sentido com a reserva de emergência já estruturada. Sua missão: foque primeiro na aula "reserva de emergência" antes de simular financiamentos.',
          resolvida: false,
          cta: { label: 'Ver Diagnóstico Financeiro', to: '/diagnostico' },
        }
      }
      return { texto: 'Sua base está estruturada (Nível 3). Sua missão: use o Cenário 3 do Simulador de Cenários pra comparar uma compra real que você está considerando.', resolvida: true, cta: { label: 'Abrir Simulador de Cenários', to: '/simulador' } }
    }
    case 'patrimonio-liquido': {
      const total = contexto.itensPatrimoniais.length
      if (total === 0) {
        return { texto: 'Você ainda não cadastrou nenhum ativo ou passivo. Sua missão: cadastre ao menos seus principais bens e dívidas em "Patrimônio".', resolvida: false, cta: { label: 'Cadastrar patrimônio', to: '/patrimonio' } }
      }
      return { texto: `Você já tem ${total} item(ns) cadastrado(s) no Patrimônio. Sua missão: confira se os valores (saldo devedor, valor de mercado) ainda refletem a realidade.`, resolvida: true, cta: { label: 'Revisar Patrimônio', to: '/patrimonio' } }
    }
    case 'casal-junto-no-comum-livre-no-individual':
    case 'casal-transparencia-sem-vigilancia':
    case 'casal-reuniao-20-minutos':
    case 'casal-dinheiro-livre':
    case 'casal-armadilhas': {
      // Combinado não dá para verificar nos dados: a missão é fazer a conversa
      // e registrar a regra. Nunca marcamos como resolvida por inferência.
      const textoPorSlug: Record<string, string> = {
        'casal-junto-no-comum-livre-no-individual':
          'Sua missão a dois: listem o que é despesa comum, o que é meta comum e o que fica livre para cada um — e confiram se as contas e titulares no app refletem esse desenho.',
        'casal-transparencia-sem-vigilancia':
          'Sua missão a dois: montem o mapa da casa (renda de cada um, dívidas, contas, seguros, documentos) e definam o valor a partir do qual a decisão é a duas chaves.',
        'casal-reuniao-20-minutos':
          'Sua missão a dois: façam a reunião de 20 minutos com a pauta das quatro perguntas e registrem um único ajuste para o próximo mês, com quem faz e até quando.',
        'casal-dinheiro-livre':
          'Sua missão a dois: combinem o valor igual do dinheiro livre, o que ele cobre e o que não cobre, e programem a transferência para o dia em que o dinheiro entra.',
        'casal-armadilhas':
          'Sua missão a dois: marquem quais armadilhas já apareceram na casa de vocês e escolham uma para desarmar neste mês.',
      }
      return {
        texto: textoPorSlug[slug],
        resolvida: false,
        cta: { label: 'Abrir Casal e família', to: '/casal' },
      }
    }
    case 'casal-rateio-proporcional': {
      const pessoas = new Set<string>()
      for (const conta of contexto.contas) {
        const nome = conta.titular?.trim()
        if (nome && nome.toLowerCase() !== 'casal') pessoas.add(nome)
      }
      for (const lancamento of contexto.lancamentos) {
        const nome = lancamento.titular?.trim()
        if (nome && nome.toLowerCase() !== 'casal') pessoas.add(nome)
      }
      if (pessoas.size < 2) {
        return {
          texto: 'Sua missão a dois: cadastrem os titulares das contas e lançamentos com o nome de cada um — sem isso, o rateio e o acerto não enxergam quem pagou o quê.',
          resolvida: false,
          cta: { label: 'Abrir Casal e família', to: '/casal' },
        }
      }
      return {
        texto: `Vocês já têm ${pessoas.size} titulares identificados. Sua missão a dois: confiram o acerto do mês e se a regra combinada (proporcional, meio a meio ou sobra igual) continua justa com as rendas atuais.`,
        resolvida: false,
        cta: { label: 'Ver divisão e acerto', to: '/casal' },
      }
    }
    case 'casal-divida-do-parceiro':
    case 'casal-ordem-do-proximo-real': {
      const rotativos = cartoesNoRotativo(contexto)
      const fatura = rotativos.reduce((a, c) => a + -c.saldo, 0)
      const passivos = contexto.itensPatrimoniais
        .filter((i) => i.tipo === 'passivo')
        .reduce((a, i) => a + i.valor, 0)
      if (fatura <= 0 && passivos <= 0) {
        return {
          texto: 'Nenhuma fatura em aberto nem dívida cadastrada agora — o próximo real da casa pode ir para reserva, proteção e metas, nessa ordem.',
          resolvida: true,
          cta: { label: 'Ver Metas', to: '/metas' },
        }
      }
      const partes: string[] = []
      if (fatura > 0) partes.push(`fatura de cartão em aberto de ${formatBRL(fatura)}`)
      if (passivos > 0) partes.push(`dívidas cadastradas de ${formatBRL(passivos)}`)
      return {
        texto: `Hoje a casa tem ${partes.join(' e ')}. Sua missão a dois: inventariem as dívidas dos dois sem julgamento, marquem a de juro maior e combinem teto de ajuda do comum e travas (sem emprestar nome, sem parcelamento novo) até ela acabar.`,
        resolvida: false,
        cta: { label: 'Abrir Planejador de Dívidas', to: '/planejador-dividas' },
      }
    }
    case 'casal-reserva-da-casa': {
      const reserva = contexto.metas.find((m) => m.tipo === 'reserva_emergencia')
      if (!reserva) {
        return {
          texto: 'A casa ainda não tem meta de reserva cadastrada. Sua missão a dois: calculem o gasto essencial mensal, escolham quantos meses cobrir e criem a meta — o primeiro alvo pode ser um mês.',
          resolvida: false,
          cta: { label: 'Criar meta de reserva', to: '/metas' },
        }
      }
      const progresso = calcularProgressoMeta(reserva, contexto.contas, contexto.lancamentos)
      if (progresso.percentual >= 100) {
        return {
          texto: `A reserva da casa já cobre a meta de ${formatBRL(reserva.valorAlvo)}. Façam o teste de perder uma renda por três meses para confirmar se o tamanho continua certo.`,
          resolvida: true,
          cta: { label: 'Ver Metas', to: '/metas' },
        }
      }
      return {
        texto: `A reserva da casa está em ${progresso.percentual.toFixed(0)}% da meta; faltam ${formatBRL(progresso.faltam)}. Sua missão a dois: combinem o aporte automático do dia do pagamento até completar.`,
        resolvida: false,
        cta: { label: 'Ver progresso em Metas', to: '/metas' },
      }
    }
    case 'casal-protecao-e-filhos':
    case 'casal-aposentadoria-a-dois': {
      const texto =
        slug === 'casal-protecao-e-filhos'
          ? 'Sua missão a dois: respondam quem depende de cada renda e por quanto tempo, listem seguros e beneficiários e confiram se os dois sabem onde estão os documentos.'
          : 'Sua missão a dois: consultem a estimativa do INSS de cada um, combinem a renda mensal desejada na aposentadoria e calculem a lacuna que o aporte mensal precisa cobrir.'
      return { texto, resolvida: false, cta: { label: 'Ver Metas', to: '/metas' } }
    }
    default:
      return null
  }
}
