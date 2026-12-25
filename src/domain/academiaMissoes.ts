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
    default:
      return null
  }
}
