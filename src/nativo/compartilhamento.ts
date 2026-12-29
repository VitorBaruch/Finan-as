import { Capacitor, registerPlugin } from '@capacitor/core'
import {
  normalizarConteudoCompartilhado,
  type ConteudoCompartilhado,
} from '../domain/compartilhamento'

/**
 * Ponte do "Compartilhar para o Finanças da Família".
 *
 * - PWA instalado (Android/Chrome): o manifest declara share_target
 *   POST /compartilhar; o service worker (public/sw.js) guarda texto e
 *   arquivos no Cache Storage DESTE aparelho e redireciona para
 *   #/entrada-semana. Aqui lemos e apagamos depois da confirmação.
 * - Android (Capacitor): intent ACTION_SEND/SEND_MULTIPLE cai no
 *   CompartilhamentoPlugin.java, que copia o arquivo para a pasta
 *   privada do app e entrega texto/metadados; o arquivo em si vem em
 *   base64 sob demanda. Exige APK novo (ver docs/compartilhar-para-o-app.md).
 * - Navegador comum/iPhone: não há share target; a tela de entrada
 *   aceita colar texto ou escolher o arquivo manualmente.
 *
 * Nada aqui grava lançamento: só entrega o conteúdo para a prévia.
 * O pendente fica só no aparelho e é apagado ao confirmar/descartar.
 */

export const CACHE_COMPARTILHADO = 'financas-familia-compartilhado-v1'
const CHAVE_META = '/compartilhado/meta.json'
const chaveArquivo = (indice: number) => `/compartilhado/arquivo-${indice}`

export interface CompartilhamentoPendente {
  conteudo: ConteudoCompartilhado
  /** Arquivos de verdade, na mesma ordem de conteudo.arquivos. */
  arquivos: File[]
  origem: 'pwa' | 'android' | 'manual'
}

interface CompartilhamentoPluginInterface {
  obterPendente(): Promise<{ pendente: boolean; conteudo?: unknown }>
  lerArquivo(opcoes: { indice: number }): Promise<{ base64: string; tipoMime: string; nome: string }>
  limparPendente(): Promise<void>
  addListener(
    evento: 'compartilhadoRecebido',
    ouvinte: () => void,
  ): Promise<{ remove: () => Promise<void> }>
}

const CompartilhamentoNativo = registerPlugin<CompartilhamentoPluginInterface>(
  'FinancasCompartilhamento',
)

function ehNativo(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

function base64ParaArquivo(base64: string, nome: string, tipoMime: string): File {
  const binario = atob(base64)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return new File([bytes], nome, { type: tipoMime })
}

async function lerPendentePwa(): Promise<CompartilhamentoPendente | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(CACHE_COMPARTILHADO)
    const respostaMeta = await cache.match(CHAVE_META)
    if (!respostaMeta) return null
    const conteudo = normalizarConteudoCompartilhado(await respostaMeta.json())
    if (!conteudo) return null
    const arquivos: File[] = []
    for (let i = 0; i < conteudo.arquivos.length; i++) {
      const resposta = await cache.match(chaveArquivo(i))
      // Arquivo grande demais não foi guardado: placeholder vazio para
      // os índices continuarem batendo com os metadados (a prévia avisa).
      if (!resposta) {
        arquivos.push(new File([], conteudo.arquivos[i].nome, { type: conteudo.arquivos[i].tipoMime }))
        continue
      }
      const blob = await resposta.blob()
      const meta = conteudo.arquivos[i]
      arquivos.push(new File([blob], meta.nome, { type: meta.tipoMime || blob.type }))
    }
    return { conteudo, arquivos, origem: 'pwa' }
  } catch {
    return null
  }
}

async function lerPendenteAndroid(): Promise<CompartilhamentoPendente | null> {
  try {
    const { pendente, conteudo: bruto } = await CompartilhamentoNativo.obterPendente()
    if (!pendente) return null
    const conteudo = normalizarConteudoCompartilhado(bruto)
    if (!conteudo) return null
    const arquivos: File[] = []
    for (let i = 0; i < conteudo.arquivos.length; i++) {
      const lido = await CompartilhamentoNativo.lerArquivo({ indice: i })
      arquivos.push(base64ParaArquivo(lido.base64, lido.nome, lido.tipoMime))
    }
    return { conteudo, arquivos, origem: 'android' }
  } catch {
    return null
  }
}

/** Conteúdo compartilhado aguardando prévia, se houver. */
export async function lerCompartilhadoPendente(): Promise<CompartilhamentoPendente | null> {
  if (ehNativo()) return lerPendenteAndroid()
  return lerPendentePwa()
}

/** Apaga o pendente do aparelho (depois de confirmar ou descartar). */
export async function limparCompartilhadoPendente(): Promise<void> {
  if (ehNativo()) {
    await CompartilhamentoNativo.limparPendente().catch(() => undefined)
    return
  }
  if (typeof caches !== 'undefined') {
    await caches.delete(CACHE_COMPARTILHADO).catch(() => false)
  }
}

let listenerIniciado = false

/**
 * Android com o app já aberto: compartilhar de novo dispara o evento e
 * a pessoa cai na prévia. Na abertura fria, o plugin guarda o pendente
 * e esta função também navega se já houver algo esperando.
 * Chamado uma vez de iniciarNativo (src/nativo/capacitor.ts).
 */
export async function iniciarCompartilhamentoNativo(): Promise<void> {
  if (!ehNativo() || listenerIniciado) return
  listenerIniciado = true
  const irParaPrevia = () => {
    if (!window.location.hash.startsWith('#/entrada-semana')) {
      window.location.hash = '#/entrada-semana'
    }
  }
  try {
    await CompartilhamentoNativo.addListener('compartilhadoRecebido', irParaPrevia)
    const { pendente } = await CompartilhamentoNativo.obterPendente()
    if (pendente) irParaPrevia()
  } catch {
    // APK antigo sem o plugin: compartilhar simplesmente não aparece.
  }
}

/*
 * Arquivo compartilhado a caminho da tela de importação: fica só em
 * memória (nunca em disco novo) e a Importar consome uma vez. Se a
 * pessoa fechar o app no meio, o pendente original continua guardado
 * na ponte acima até confirmar/descartar na prévia.
 */
let arquivoParaImportar: File | null = null

export function guardarArquivoParaImportar(arquivo: File): void {
  arquivoParaImportar = arquivo
}

export function consumirArquivoParaImportar(): File | null {
  const arquivo = arquivoParaImportar
  arquivoParaImportar = null
  return arquivo
}
