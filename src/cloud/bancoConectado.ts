import { supabase } from './supabaseClient'

/**
 * Banco conectado (Pluggy Passport, uso pessoal): o app só lê o estado
 * (conexões/contas/última sincronização, via RLS) e chama a Edge
 * Function `banco-conectado` para agir. A credencial do Passport é
 * enviada uma única vez, direto para a função, que grava no cofre do
 * servidor (Vault) — ela nunca fica neste aparelho (Dexie/localStorage)
 * e nunca volta para o navegador. Desenho em
 * docs/banco-conectado-pluggy.md.
 */

export type StatusConexaoBanco = 'pendente' | 'conectado' | 'erro' | 'desconectado'

export interface ConexaoBanco {
  id: string
  userId: string
  instituicao: string
  titular: string
  status: StatusConexaoBanco
  ultimaSincronizacao: string | null
  ultimoErro: string | null
  /** true quando a conexão é de quem está logado (só o dono age). */
  ehMinha: boolean
}

export interface ContaBanco {
  id: string
  conexaoId: string
  nome: string
  tipoPluggy: string
  numeroMascarado: string | null
  saldo: number | null
  moeda: string
  contaLocalId: number | null
  ehMinha: boolean
}

export interface UltimaSincronizacaoBanco {
  origem: 'conexao' | 'manual' | 'agendado'
  status: 'sucesso' | 'parcial' | 'erro'
  novas: number
  conciliadas: number
  erro: string | null
  iniciadaEm: string
}

export interface EstadoBancoConectado {
  conexoes: ConexaoBanco[]
  contas: ContaBanco[]
  ultimaSincronizacao: UltimaSincronizacaoBanco | null
  /** Há credencial guardada para quem está logado. */
  tenhoCredencial: boolean
}

export const ESTADO_BANCO_VAZIO: EstadoBancoConectado = {
  conexoes: [],
  contas: [],
  ultimaSincronizacao: null,
  tenhoCredencial: false,
}

/** Rótulo curto do status para a tela. */
export function rotuloStatusBanco(status: StatusConexaoBanco): string {
  switch (status) {
    case 'conectado':
      return 'Conectado'
    case 'pendente':
      return 'Aguardando primeira sincronização'
    case 'erro':
      return 'Precisa de atenção'
    case 'desconectado':
      return 'Desconectado'
  }
}

/**
 * Resumo para o card da Hoje: só aparece quando há conexão ativa ou
 * pendente/erro de alguém da família. Sem banco conectado, a Hoje não
 * ganha barulho novo.
 */
export function resumoBancoHoje(estado: EstadoBancoConectado | null): {
  mostrar: boolean
  titulo: string
  texto: string
  tom: 'good' | 'warn' | 'bad'
} {
  const ativas = (estado?.conexoes ?? []).filter((c) => c.status !== 'desconectado')
  if (ativas.length === 0) return { mostrar: false, titulo: '', texto: '', tom: 'good' }
  const comErro = ativas.find((c) => c.status === 'erro')
  if (comErro) {
    return {
      mostrar: true,
      titulo: 'Banco conectado precisa de atenção',
      texto:
        comErro.ultimoErro ??
        `${comErro.instituicao} não sincronizou. Abra Configurações → Banco conectado para ver o que fazer.`,
      tom: 'bad',
    }
  }
  const pendente = ativas.find((c) => c.status === 'pendente')
  if (pendente) {
    return {
      mostrar: true,
      titulo: 'Banco conectado sincronizando',
      texto: `${pendente.instituicao} está na primeira sincronização. Transação nova pode levar até 1 dia para aparecer.`,
      tom: 'warn',
    }
  }
  const ultima = estado?.ultimaSincronizacao
  const quando = ultima
    ? new Date(ultima.iniciadaEm).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null
  const bancos = [...new Set(ativas.map((c) => c.instituicao))].join(', ')
  return {
    mostrar: true,
    titulo: 'Banco conectado',
    texto:
      `${bancos} sincronizando sozinho todo dia` +
      (quando ? ` · última vez ${quando}` : '') +
      (ultima && ultima.novas > 0 ? ` · ${ultima.novas} lançamento(s) novo(s)` : '') +
      '. Transação nova pode levar até 1 dia para aparecer.',
    tom: 'good',
  }
}

/** ItemIds colados: um por linha, separados por vírgula/espaço, sem repetir. */
export function analisarItemIdsTexto(texto: string): string[] {
  return [...new Set(texto.split(/[\s,;]+/).map((v) => v.trim()).filter(Boolean))]
}

export function validarFormularioBanco(entrada: {
  clientId: string
  clientSecret: string
  itemIdsTexto: string
}): string | null {
  if (!entrada.clientId.trim()) return 'Cole o Client ID do Acesso via API do Passport.'
  if (!entrada.clientSecret.trim()) return 'Cole o Client Secret do Acesso via API do Passport.'
  const itemIds = analisarItemIdsTexto(entrada.itemIdsTexto)
  if (itemIds.length === 0) {
    return 'Cole o itemId de cada banco (em Acesso via API → Conexões na API, abaixo do nome do banco).'
  }
  if (itemIds.length > 5) return 'O Passport gratuito aceita até 5 conexões. Cole no máximo 5 itemIds.'
  return null
}

interface LinhaConexao {
  id: string
  user_id: string
  instituicao_nome: string
  titular_nome: string
  status: StatusConexaoBanco
  ultima_sincronizacao: string | null
  ultimo_erro: string | null
}

interface LinhaContaBanco {
  id: string
  conexao_id: string
  user_id: string
  nome: string
  tipo_pluggy: string
  numero_mascarado: string | null
  saldo: number | string | null
  moeda: string
  conta_local_id: number | string | null
}

/** Estado visível para quem está logado (o RLS decide o que aparece). */
export async function buscarEstadoBanco(): Promise<EstadoBancoConectado | null> {
  if (!supabase) return null
  const { data: sessao } = await supabase.auth.getSession()
  const usuario = sessao.session?.user
  if (!usuario) return null

  const [conexoesResp, contasResp, syncResp, credencialResp] = await Promise.all([
    supabase
      .from('banco_conexoes')
      .select('id,user_id,instituicao_nome,titular_nome,status,ultima_sincronizacao,ultimo_erro')
      .order('criada_em', { ascending: true }),
    supabase
      .from('banco_contas')
      .select('id,conexao_id,user_id,nome,tipo_pluggy,numero_mascarado,saldo,moeda,conta_local_id')
      .order('criada_em', { ascending: true }),
    supabase
      .from('banco_sincronizacoes')
      .select('origem,status,novas,conciliadas,erro,iniciada_em')
      .order('iniciada_em', { ascending: false })
      .limit(1),
    supabase.from('banco_credenciais').select('user_id').eq('user_id', usuario.id).maybeSingle(),
  ])

  // Tabela ainda não liberada no servidor: trata como "sem banco conectado".
  if (conexoesResp.error) return ESTADO_BANCO_VAZIO

  const conexoes = ((conexoesResp.data ?? []) as LinhaConexao[]).map((linha) => ({
    id: linha.id,
    userId: linha.user_id,
    instituicao: linha.instituicao_nome || 'Banco',
    titular: linha.titular_nome,
    status: linha.status,
    ultimaSincronizacao: linha.ultima_sincronizacao,
    ultimoErro: linha.ultimo_erro,
    ehMinha: linha.user_id === usuario.id,
  }))
  const contas = ((contasResp.data ?? []) as LinhaContaBanco[]).map((linha) => ({
    id: linha.id,
    conexaoId: linha.conexao_id,
    nome: linha.nome,
    tipoPluggy: linha.tipo_pluggy,
    numeroMascarado: linha.numero_mascarado,
    saldo: linha.saldo == null ? null : Number(linha.saldo),
    moeda: linha.moeda,
    contaLocalId: linha.conta_local_id == null ? null : Number(linha.conta_local_id),
    ehMinha: linha.user_id === usuario.id,
  }))
  const ultima = (syncResp.data ?? [])[0] as
    | {
        origem: UltimaSincronizacaoBanco['origem']
        status: UltimaSincronizacaoBanco['status']
        novas: number
        conciliadas: number
        erro: string | null
        iniciada_em: string
      }
    | undefined

  return {
    conexoes,
    contas,
    ultimaSincronizacao: ultima
      ? {
          origem: ultima.origem,
          status: ultima.status,
          novas: ultima.novas,
          conciliadas: ultima.conciliadas,
          erro: ultima.erro,
          iniciadaEm: ultima.iniciada_em,
        }
      : null,
    tenhoCredencial: Boolean(credencialResp.data),
  }
}

async function chamarFuncao(corpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error('Nuvem não configurada neste aparelho.')
  const { data, error } = await supabase.functions.invoke('banco-conectado', { body: corpo })
  if (error) {
    let mensagem = 'Não foi possível falar com o servidor do banco conectado.'
    try {
      const contexto = (error as { context?: Response }).context
      if (contexto) {
        const resposta = (await contexto.clone().json()) as { erro?: string }
        if (resposta?.erro) mensagem = resposta.erro
      }
    } catch {
      // mantém a mensagem genérica
    }
    throw new Error(mensagem)
  }
  return (data ?? {}) as Record<string, unknown>
}

export interface ResultadoSyncBanco {
  ok: boolean
  novas: number
  conciliadas: number
  atualizadas: number
  ignoradas: number
  erros: string[]
}

function converterResultado(resposta: Record<string, unknown>): ResultadoSyncBanco {
  return {
    ok: Boolean(resposta.ok),
    novas: Number(resposta.novas ?? 0),
    conciliadas: Number(resposta.conciliadas ?? 0),
    atualizadas: Number(resposta.atualizadas ?? 0),
    ignoradas: Number(resposta.ignoradas ?? 0),
    erros: Array.isArray(resposta.erros) ? resposta.erros.map(String) : [],
  }
}

/**
 * Envia a credencial direto para a Edge Function (que testa na Pluggy e
 * guarda no cofre do servidor) e já roda a primeira sincronização.
 * Quem chama deve apagar o secret da tela logo em seguida.
 */
export async function conectarBanco(entrada: {
  clientId: string
  clientSecret: string
  itemIds: string[]
  titularNome?: string
}): Promise<ResultadoSyncBanco> {
  return converterResultado(
    await chamarFuncao({
      acao: 'conectar',
      clientId: entrada.clientId.trim(),
      clientSecret: entrada.clientSecret.trim(),
      itemIds: entrada.itemIds,
      titularNome: entrada.titularNome?.trim() || undefined,
    }),
  )
}

export async function sincronizarBancoAgora(): Promise<ResultadoSyncBanco> {
  return converterResultado(await chamarFuncao({ acao: 'sincronizar' }))
}

/** Apaga a credencial do cofre e para a sincronização (lançamentos ficam). */
export async function desconectarBanco(): Promise<void> {
  await chamarFuncao({ acao: 'desconectar' })
}

export async function vincularContaBanco(bancoContaId: string, contaLocalId: number): Promise<number> {
  const resposta = await chamarFuncao({ acao: 'vincular-conta', bancoContaId, contaLocalId })
  return Number(resposta.movidos ?? 0)
}
