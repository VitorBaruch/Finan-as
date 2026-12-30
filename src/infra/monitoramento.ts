import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Monitoramento de erros SEM dado pessoal e sem custo.
 *
 * Hoje: os erros do app (window.onerror, promessas rejeitadas e a
 * tela de erro) são sanitizados e guardados só neste aparelho
 * (últimos 50, sem e-mail, sem valor, sem descrição de lançamento,
 * sem token). A pessoa pode baixar esse diagnóstico em
 * Configurações → Backup e mandar para quem for ajudar — é o
 * substituto gratuito de um Sentry nesta escala.
 *
 * Pronto para depois: se um dia `VITE_MONITORAMENTO_ENDPOINT`
 * (https) for definido no build, cada erro sanitizado também é
 * enviado para lá (sendBeacon, no máximo 20 por abertura). Sem a
 * variável — o padrão — NADA sai do aparelho. Antes de ligar um
 * serviço de verdade (Sentry etc.), seguir o checklist de scrubbing
 * em docs/escala-seguranca-prontidao.md; a sanitização daqui é a
 * primeira camada, não a única.
 *
 * Na demonstração nada é gravado nem enviado: erro da família
 * fictícia não mistura com o diagnóstico da conta real.
 */

export interface ErroRegistrado {
  /** Quando aconteceu (ISO). */
  em: string
  /** De onde veio: 'janela' | 'promessa' | 'tela' | outro rótulo curto. */
  origem: string
  /** Nome da classe do erro (TypeError, ErroAuth…), sem a mensagem crua. */
  nome: string
  /** Mensagem sanitizada e truncada — nunca a original. */
  mensagem: string
  /** Rota do app sem query e sem ids (ex.: '#/lancamentos'). */
  rota: string
  /** Quantas vezes o mesmo erro se repetiu em seguida. */
  repeticoes: number
}

const CHAVE = 'financas-familia:diagnostico-erros:v1'
const MAXIMO = 50
const MAXIMO_ENVIO_POR_ABERTURA = 20
let enviadosNestaAbertura = 0

/**
 * Tira da mensagem tudo que pode identificar pessoa ou dinheiro:
 * e-mail, CPF/CNPJ/telefone, UUID, JWT/token, URL com query, valores e
 * sequências longas de dígitos. O que sobra é o formato do erro.
 */
export function sanitizarMensagem(bruta: string): string {
  return bruta
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[token]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '[documento]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[documento]')
    .replace(/(?:\+?55[\s-]?)?\(?\d{2}\)?[\s-]?9?\d{4}[-\s]\d{4}\b/g, '[telefone]')
    .replace(/https?:\/\/[^\s'")]+/g, (url) => {
      try {
        const u = new URL(url)
        return `${u.origin}${u.pathname.replace(/\/[0-9a-f-]{8,}/gi, '/[id]')}`
      } catch {
        return '[url]'
      }
    })
    .replace(/R\$\s?[\d.,]+/g, '[valor]')
    .replace(/\b\d{4,}\b/g, '[numero]')
    .replace(/\b[A-Za-z0-9+/=_-]{32,}\b/g, '[token]')
    .slice(0, 300)
}

/** Rota atual sem query/hash de parâmetros e sem ids numéricos/UUID. */
export function sanitizarRota(hash: string): string {
  const caminho = hash.split('?')[0] ?? ''
  return caminho
    .replace(/\/\d+/g, '/[id]')
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/[id]')
    .slice(0, 120)
}

function lerBuffer(): ErroRegistrado[] {
  try {
    const bruto = localStorage.getItem(CHAVE)
    const lista = bruto ? (JSON.parse(bruto) as unknown) : []
    return Array.isArray(lista) ? (lista as ErroRegistrado[]) : []
  } catch {
    return []
  }
}

function endpointMonitoramento(): string | null {
  const url = (import.meta.env.VITE_MONITORAMENTO_ENDPOINT as string | undefined)?.trim()
  // Só https: diagnóstico nunca sai em texto puro nem para endereço
  // relativo disfarçado. Sem variável = desligado (padrão).
  return url && url.startsWith('https://') ? url : null
}

function enviarSeConfigurado(erro: ErroRegistrado) {
  const endpoint = endpointMonitoramento()
  if (!endpoint || enviadosNestaAbertura >= MAXIMO_ENVIO_POR_ABERTURA) return
  enviadosNestaAbertura++
  try {
    const corpo = JSON.stringify({ tipo: 'erro-app', ...erro })
    if (navigator.sendBeacon?.(endpoint, new Blob([corpo], { type: 'application/json' }))) return
    void fetch(endpoint, { method: 'POST', body: corpo, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => undefined)
  } catch {
    // Monitoramento nunca pode quebrar o app.
  }
}

/** Registra um erro sanitizado neste aparelho (e envia, se um dia ligado). */
export function registrarErro(origem: string, erro: unknown): void {
  try {
    if (demonstracaoAtiva()) return
    const nome = erro instanceof Error ? erro.name : typeof erro
    const mensagemBruta = erro instanceof Error ? erro.message : String(erro ?? '')
    const registro: ErroRegistrado = {
      em: new Date().toISOString(),
      origem: origem.slice(0, 40),
      nome: nome.slice(0, 80),
      mensagem: sanitizarMensagem(mensagemBruta),
      rota: sanitizarRota(typeof location === 'undefined' ? '' : location.hash),
      repeticoes: 1,
    }
    const buffer = lerBuffer()
    const ultimo = buffer[buffer.length - 1]
    if (
      ultimo &&
      ultimo.origem === registro.origem &&
      ultimo.nome === registro.nome &&
      ultimo.mensagem === registro.mensagem &&
      ultimo.rota === registro.rota
    ) {
      ultimo.repeticoes++
      ultimo.em = registro.em
    } else {
      buffer.push(registro)
      enviarSeConfigurado(registro)
    }
    localStorage.setItem(CHAVE, JSON.stringify(buffer.slice(-MAXIMO)))
  } catch {
    // Sem espaço/sem permissão: diagnóstico é opcional, app não para.
  }
}

/** Erros guardados neste aparelho (para a tela de diagnóstico). */
export function listarErrosRegistrados(): ErroRegistrado[] {
  return demonstracaoAtiva() ? [] : lerBuffer()
}

export function limparErrosRegistrados(): void {
  try {
    localStorage.removeItem(CHAVE)
  } catch {
    /* segue */
  }
}

/** JSON do diagnóstico para baixar e compartilhar com quem ajuda. */
export function montarDiagnostico(): string {
  return JSON.stringify(
    {
      app: 'Finanças da Família',
      geradoEm: new Date().toISOString(),
      observacao:
        'Erros sanitizados neste aparelho: sem e-mail, sem valores, sem descrições e sem tokens.',
      erros: listarErrosRegistrados(),
    },
    null,
    2,
  )
}

let instalado = false

/** Liga os ouvintes globais uma vez (chamado na abertura do app). */
export function instalarMonitoramento(): void {
  if (instalado || typeof window === 'undefined') return
  instalado = true
  window.addEventListener('error', (evento) => {
    registrarErro('janela', evento.error ?? evento.message)
  })
  window.addEventListener('unhandledrejection', (evento) => {
    registrarErro('promessa', evento.reason)
  })
}
