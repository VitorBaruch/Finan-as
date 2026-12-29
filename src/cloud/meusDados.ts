import { createClient } from '@supabase/supabase-js'
import { supabase } from './supabaseClient'
import { exigirOnlineParaAcaoSensivel } from './offline'

/**
 * Meus dados no servidor (Edge Function `meus-dados`): exportação completa
 * gerada no servidor e exclusão de conta orquestrada (Pluggy primeiro,
 * cascata depois). Desenho em docs/privacidade-exportacao-exclusao.md.
 *
 * A exportação local (db/backup) e a planilha continuam existindo; esta é
 * a cópia do que está sincronizado no servidor, incluindo o espaço
 * familiar visível e o banco conectado próprio, sem segredos/hashes.
 *
 * Excluir exige a senha atual: ela é conferida num cliente Supabase
 * isolado (persistSession: false), que nunca substitui a sessão do app.
 * Só o token fresco dessa conferência vai para a função, que valida
 * usuário, idade do token e método 'password' e revoga essa sessão
 * temporária. A senha em si nunca é enviada para a função nem guardada.
 */

export interface ResultadoExportacaoServidor {
  totalLinhas: number
  completo: boolean
  nomeArquivo: string
}

export interface ResultadoExclusaoServidor {
  itensPluggyExcluidos: number
  chavesMcpRevogadas: number
}

/** Erro da função com código/etapa para a tela reagir (ex.: Pluggy pendente). */
export class ErroMeusDados extends Error {
  codigo: string | null
  etapa: string | null
  itensPendentes: number

  constructor(mensagem: string, codigo: string | null, etapa: string | null, itensPendentes = 0) {
    super(mensagem)
    this.name = 'ErroMeusDados'
    this.codigo = codigo
    this.etapa = etapa
    this.itensPendentes = itensPendentes
  }

  /** Pluggy não confirmou: conta intacta, dá para tentar de novo. */
  get pluggyPendente(): boolean {
    return this.codigo === 'pluggy_pendente' || this.etapa === 'pluggy'
  }
}

export function nomeArquivoExportacao(dataIso: string): string {
  const dia = /^\d{4}-\d{2}-\d{2}/.test(dataIso) ? dataIso.slice(0, 10) : new Date().toISOString().slice(0, 10)
  return `meus-dados-financas-da-familia-${dia}.json`
}

export function confirmacaoExclusaoValida(confirmacao: string, entendi: boolean): boolean {
  return entendi && confirmacao.trim().toUpperCase() === 'EXCLUIR'
}

async function chamarFuncao(corpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error('Nuvem não configurada neste aparelho.')
  const { data, error } = await supabase.functions.invoke('meus-dados', { body: corpo })
  if (error) {
    let mensagem = 'Não foi possível falar com o servidor agora. Tente de novo em alguns minutos.'
    let codigo: string | null = null
    let etapa: string | null = null
    let itensPendentes = 0
    try {
      const contexto = (error as { context?: Response }).context
      if (contexto) {
        const resposta = (await contexto.clone().json()) as {
          erro?: string
          codigo?: string
          etapa?: string
          itensPendentes?: number
        }
        if (resposta?.erro) mensagem = resposta.erro
        codigo = resposta?.codigo ?? null
        etapa = resposta?.etapa ?? null
        itensPendentes = Number(resposta?.itensPendentes ?? 0)
      }
    } catch {
      // mantém a mensagem genérica
    }
    throw new ErroMeusDados(mensagem, codigo, etapa, itensPendentes)
  }
  return (data ?? {}) as Record<string, unknown>
}

function baixarJson(dados: unknown, nomeArquivo: string): void {
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = nomeArquivo
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    // Revoga depois do clique para o navegador conseguir iniciar o download.
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}

/** Exportação completa do servidor, baixada como JSON neste aparelho. */
export async function exportarMeusDadosServidor(): Promise<ResultadoExportacaoServidor> {
  exigirOnlineParaAcaoSensivel('exportar seus dados')
  const resposta = await chamarFuncao({ acao: 'exportar' })
  const exportacao = resposta.exportacao as Record<string, unknown> | undefined
  if (!exportacao || typeof exportacao !== 'object') {
    throw new Error('O servidor não devolveu a cópia dos dados. Tente de novo.')
  }
  const nomeArquivo = nomeArquivoExportacao(String(exportacao.exportado_em ?? ''))
  baixarJson(exportacao, nomeArquivo)
  return {
    totalLinhas: Number(exportacao.total_linhas ?? 0),
    completo: exportacao.completo !== false,
    nomeArquivo,
  }
}

/**
 * Confere a senha atual sem tocar na sessão do app: cliente isolado, sem
 * persistir nada. Devolve só o token fresco da conferência.
 */
async function reautenticarComSenha(email: string, senha: string, captchaToken?: string | null): Promise<string> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (!url || !anonKey) throw new Error('Nuvem não configurada neste aparelho.')
  const isolado = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
  const { data, error } = await isolado.auth.signInWithPassword({
    email,
    password: senha,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  })
  if (error || !data.session?.access_token) {
    throw new ErroMeusDados(
      'Senha atual incorreta. Confira e tente de novo.',
      'reautenticacao_necessaria',
      null,
    )
  }
  return data.session.access_token
}

export interface PedidoExclusao {
  email: string
  senhaAtual: string
  confirmacao: string
  entendi: boolean
  /**
   * Só depois de a Pluggy não confirmar e a pessoa marcar explicitamente
   * que revoga a conexão no Passport/banco por conta própria.
   */
  seguirSemPluggy?: boolean
  /** Token do captcha, quando ligado (src/cloud/captcha.ts). */
  captchaToken?: string | null
}

/**
 * Exclui a conta no servidor: reautentica com a senha, a função revoga as
 * conexões Pluggy e só então apaga conta e dados. Se a Pluggy não
 * confirmar, lança ErroMeusDados com pluggyPendente e nada é apagado.
 */
export async function excluirMinhaContaServidor(
  pedido: PedidoExclusao,
): Promise<ResultadoExclusaoServidor> {
  exigirOnlineParaAcaoSensivel('excluir sua conta')
  if (!confirmacaoExclusaoValida(pedido.confirmacao, pedido.entendi)) {
    throw new ErroMeusDados(
      'Para confirmar, digite EXCLUIR e marque que entendeu.',
      'confirmacao',
      null,
    )
  }
  if (!pedido.senhaAtual) {
    throw new ErroMeusDados(
      'Digite sua senha atual para excluir a conta.',
      'reautenticacao_necessaria',
      null,
    )
  }
  const tokenReautenticacao = await reautenticarComSenha(pedido.email, pedido.senhaAtual, pedido.captchaToken)
  const resposta = await chamarFuncao({
    acao: 'excluir-conta',
    confirmacao: 'EXCLUIR',
    entendi: true,
    tokenReautenticacao,
    seguirSemPluggy: pedido.seguirSemPluggy === true,
  })
  return {
    itensPluggyExcluidos: Number(resposta.itensPluggyExcluidos ?? 0),
    chavesMcpRevogadas: Number(resposta.chavesMcpRevogadas ?? 0),
  }
}
