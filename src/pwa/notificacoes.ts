import { adicionarDias, formatBRL, hojeISO } from '../domain/format'
import type { Lancamento } from '../domain/types'
import { detectarAssinaturas, reaisDe } from '../domain/assinaturas'
import type { ContaFinanceira, Categoria } from '../domain/types'

/**
 * Avisos locais de vencimento (reserva, sem servidor).
 *
 * O aviso com o app fechado é o Web Push de avisosPush.ts. Este
 * arquivo é a reserva para quem não ativou (ou está sem login): ao
 * abrir o app (e a cada 6h com ele aberto, e ao voltar para a aba),
 * contas vencidas / vencendo hoje / vencendo amanhã viram no máximo
 * 3 notificações locais, sem repetir o mesmo aviso no mesmo dia.
 * Com o push ativo neste aparelho a tela não liga esta vigia, para
 * não avisar duas vezes.
 *
 * No iPhone, Notification só existe com o app adicionado à tela
 * inicial (iOS 16.4+); no Safari comum o estado é 'unsupported'.
 */

export type EstadoPermissao = 'granted' | 'denied' | 'default' | 'unsupported'

export function estadoPermissaoNotificacao(): EstadoPermissao {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

/**
 * Pede a permissão de notificação ao navegador.
 *
 * SÓ chame a partir de um gesto do usuário (clique/toque num botão).
 * Pedir sem gesto é bloqueado ou punido pelos navegadores (o Chrome
 * pode silenciar pedidos futuros) e é péssima experiência. Nunca
 * chame isto ao montar uma tela ou num timer.
 */
export async function pedirPermissaoNotificacao(): Promise<EstadoPermissao> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  if (Notification.permission !== 'default') return Notification.permission
  try {
    return await Notification.requestPermission()
  } catch {
    return estadoPermissaoNotificacao()
  }
}

export interface AvisoVencimento {
  titulo: string
  corpo: string
  tag: string
}

function resumoGrupo(itens: Lancamento[]): string {
  const total = itens.reduce((soma, l) => soma + l.valor, 0)
  const nomes = itens
    .slice(0, 3)
    .map((l) => `${l.descricao} (${formatBRL(l.valor)})`)
    .join(', ')
  const resto = itens.length > 3 ? ` e mais ${itens.length - 3}` : ''
  const conta = itens.length === 1 ? '1 conta' : `${itens.length} contas`
  return `${conta} · ${formatBRL(total)} no total: ${nomes}${resto}.`
}

/**
 * Monta até 3 avisos (um por grupo, sem spam): despesas previstas
 * vencidas, vencendo hoje e vencendo amanhã. Receita prevista e
 * despesa já realizada não avisam. Função pura — não mostra nada.
 */
export function avisosDeVencimento(lancamentos: Lancamento[], hoje: Date = new Date()): AvisoVencimento[] {
  const hojeIso = hojeISO(hoje)
  const amanhaIso = adicionarDias(hojeIso, 1)

  const previstas = lancamentos
    .filter((l) => l.tipo === 'despesa' && l.status === 'previsto')
    .sort((a, b) => a.data.localeCompare(b.data))

  const grupos: { tag: string; titulo: string; itens: Lancamento[] }[] = [
    {
      tag: 'vencimento-vencidas',
      titulo: 'Contas vencidas',
      itens: previstas.filter((l) => l.data < hojeIso),
    },
    {
      tag: 'vencimento-hoje',
      titulo: 'Contas vencem hoje',
      itens: previstas.filter((l) => l.data === hojeIso),
    },
    {
      tag: 'vencimento-amanha',
      titulo: 'Contas vencem amanhã',
      itens: previstas.filter((l) => l.data === amanhaIso),
    },
  ]

  return grupos
    .filter((g) => g.itens.length > 0)
    .map((g) => ({ titulo: g.titulo, corpo: resumoGrupo(g.itens), tag: g.tag }))
}

const CHAVE_DEDUP = 'financas-familia:avisos-mostrados'

function jaMostradoHoje(tag: string, hojeIso: string): boolean {
  try {
    const bruto = localStorage.getItem(CHAVE_DEDUP)
    if (!bruto) return false
    const mapa: unknown = JSON.parse(bruto)
    return (
      typeof mapa === 'object' &&
      mapa !== null &&
      (mapa as Record<string, unknown>)[tag] === hojeIso
    )
  } catch {
    return false
  }
}

function marcarMostradoHoje(tag: string, hojeIso: string): void {
  try {
    const bruto = localStorage.getItem(CHAVE_DEDUP)
    const mapa: Record<string, string> = {}
    if (bruto) {
      const parsed: unknown = JSON.parse(bruto)
      if (typeof parsed === 'object' && parsed !== null) {
        for (const [chave, valor] of Object.entries(parsed)) {
          // Só mantém marcas de hoje: o mapa não cresce para sempre.
          if (valor === hojeIso) mapa[chave] = hojeIso
        }
      }
    }
    mapa[tag] = hojeIso
    localStorage.setItem(CHAVE_DEDUP, JSON.stringify(mapa))
  } catch {
    // Sem localStorage (modo privado etc.) o aviso pode repetir;
    // nunca bloquear a notificação por causa da deduplicação.
  }
}

/**
 * Mostra os avisos como notificações locais e retorna quantos foram
 * mostrados. Respeita a permissão (sem 'granted', mostra 0 e não
 * pede permissão) e deduplica por tag+dia via localStorage: o mesmo
 * grupo não avisa duas vezes no mesmo dia, mesmo reabrindo o app.
 *
 * Prefere registration.showNotification (funciona no Android/PWA
 * instalado, onde `new Notification` é proibido); sem SW, cai para
 * `new Notification` (desktop).
 */
export async function mostrarAvisos(avisos: AvisoVencimento[]): Promise<number> {
  if (estadoPermissaoNotificacao() !== 'granted') return 0

  const hojeIso = hojeISO()
  const pendentes = avisos.filter((a) => !jaMostradoHoje(a.tag, hojeIso))
  if (pendentes.length === 0) return 0

  let registro: ServiceWorkerRegistration | undefined
  if ('serviceWorker' in navigator) {
    try {
      registro = await navigator.serviceWorker.getRegistration()
    } catch {
      registro = undefined
    }
  }

  let mostrados = 0
  for (const aviso of pendentes) {
    const opcoes: NotificationOptions = {
      body: aviso.corpo,
      tag: aviso.tag,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      lang: 'pt-BR',
      data: { url: '/#/vencimentos' },
    }
    try {
      if (registro) {
        await registro.showNotification(aviso.titulo, opcoes)
      } else {
        new Notification(aviso.titulo, opcoes)
      }
      marcarMostradoHoje(aviso.tag, hojeIso)
      mostrados += 1
    } catch {
      // Um aviso que falhou não impede os outros nem quebra a tela.
    }
  }
  return mostrados
}

const SEIS_HORAS_MS = 6 * 60 * 60 * 1000

/**
 * Vigia os vencimentos enquanto o app estiver aberto: verifica ao
 * iniciar, a cada 6h e quando a aba volta a ficar visível.
 * Retorna a função de parar (chame no cleanup do useEffect).
 *
 * Nunca pede permissão sozinho: sem permissão concedida, a
 * verificação simplesmente não mostra nada.
 */
export function iniciarVigiaVencimentos(
  obterLancamentos: () => Promise<Lancamento[]>,
  obterContexto?: () => Promise<{ contas: ContaFinanceira[]; categorias: Categoria[] }>,
): () => void {
  let ativo = true

  const verificar = () => {
    if (!ativo || estadoPermissaoNotificacao() !== 'granted') return
    Promise.all([obterLancamentos(), obterContexto?.() ?? Promise.resolve({ contas: [], categorias: [] })])
      .then(([lancamentos, contexto]) => mostrarAvisos([...avisosDeVencimento(lancamentos), ...avisosDeAssinaturas(lancamentos, contexto.contas, contexto.categorias)]))
      .catch(() => {
        // Falha ao ler o banco local não pode derrubar a vigia.
      })
  }

  verificar()
  const timer = window.setInterval(verificar, SEIS_HORAS_MS)
  const aoMudarVisibilidade = () => {
    if (document.visibilityState === 'visible') verificar()
  }
  document.addEventListener('visibilitychange', aoMudarVisibilidade)

  return () => {
    ativo = false
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', aoMudarVisibilidade)
  }
}

/**
 * Avisos significativos de assinaturas (frente 1.4.0), só locais e
 * opt-in pela mesma permissão dos vencimentos: renovação anual próxima,
 * cobrança depois de marcar cancelar e revisão mensal no dia 1º.
 * Sem prometer push com app fechado (Firebase pendente).
 */
export function avisosDeAssinaturas(
  lancamentos: Lancamento[],
  contas: ContaFinanceira[] = [],
  categorias: Categoria[] = [],
  hoje: Date = new Date(),
): AvisoVencimento[] {
  const hojeIso = hojeISO(hoje)
  const limite = adicionarDias(hojeIso, 7)
  const assinaturas = detectarAssinaturas(lancamentos, { hoje: hojeIso, contas, categorias })
  const avisos: AvisoVencimento[] = []
  const aposCancelamento = assinaturas.filter((a) => a.sinais.some((sinal) => sinal.tipo === 'cobranca_apos_cancelamento'))
  if (aposCancelamento.length > 0) {
    avisos.push({
      tag: 'assinatura-apos-cancelamento',
      titulo: 'Cobrança depois do cancelamento',
      corpo: `${aposCancelamento.map((a) => a.nome).slice(0, 3).join(', ')} cobrou de novo depois de você marcar cancelar. Confira em Assinaturas.`,
    })
  }
  const renovacoes = assinaturas.filter(
    (a) => a.ativaProvavel && a.proximaCobrancaProvavelISO && a.proximaCobrancaProvavelISO >= hojeIso && a.proximaCobrancaProvavelISO <= limite && a.cadencia === 'anual',
  )
  if (renovacoes.length > 0) {
    avisos.push({
      tag: 'assinatura-renovacao-anual',
      titulo: 'Renovação anual chegando',
      corpo: renovacoes.slice(0, 3).map((a) => `${a.nome} (${formatBRL(reaisDe(a.ultimoValorCentavos))})`).join(', ') + '. Decida antes de renovar em Assinaturas.',
    })
  }
  if (hoje.getDate() === 1) {
    avisos.push({
      tag: 'revisao-caca-vazamentos-mensal',
      titulo: 'Revisão do mês: caça-vazamentos',
      corpo: 'Dia 1º é um bom momento para olhar assinaturas, aumentos e contas que não chegaram.',
    })
  }
  return avisos
}
