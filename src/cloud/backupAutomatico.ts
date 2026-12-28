import { supabase } from './supabaseClient'
import { exigirOnlineParaAcaoSensivel } from './offline'

/**
 * Backup automático na nuvem (Edge Function `backup-automatico` +
 * bucket privado; desenho em docs/backup-e-restauracao.md).
 *
 * Só o administrador do backup (tabela `backup_administradores`, na
 * prática o dono) enxerga o registro e baixa cópia: o arquivo tem os
 * dados de todos os usuários do projeto. Para os demais, o card nem
 * aparece em Configurações.
 */

export interface UltimaExecucaoBackup {
  executadoEm: string
  origem: 'agendado' | 'manual'
  status: 'sucesso' | 'erro'
  arquivo: string | null
  tamanhoBytes: number | null
  totalTabelas: number | null
  totalLinhas: number | null
  erro: string | null
}

export interface EstadoBackupAutomatico {
  ehAdministrador: boolean
  ultima: UltimaExecucaoBackup | null
  /** Última execução com sucesso (pode ser anterior a um erro recente). */
  ultimoSucesso: UltimaExecucaoBackup | null
}

/** "1,2 MB", "340 KB", "512 B" — tamanho legível do arquivo de backup. */
export function formatarTamanho(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0).replace('.', ',')} KB`
  const mb = kb / 1024
  return `${mb.toFixed(mb < 10 ? 1 : 0).replace('.', ',')} MB`
}

interface LinhaExecucao {
  executado_em: string
  origem: 'agendado' | 'manual'
  status: 'sucesso' | 'erro'
  arquivo: string | null
  tamanho_bytes: number | null
  total_tabelas: number | null
  total_linhas: number | null
  erro: string | null
}

function converter(linha: LinhaExecucao): UltimaExecucaoBackup {
  return {
    executadoEm: linha.executado_em,
    origem: linha.origem,
    status: linha.status,
    arquivo: linha.arquivo,
    tamanhoBytes: linha.tamanho_bytes,
    totalTabelas: linha.total_tabelas,
    totalLinhas: linha.total_linhas,
    erro: linha.erro,
  }
}

/** Null sem nuvem/login; senão diz se é administrador e como foi a última execução. */
export async function buscarEstadoBackupAutomatico(): Promise<EstadoBackupAutomatico | null> {
  if (!supabase) return null
  const { data: sessao } = await supabase.auth.getSession()
  const usuario = sessao.session?.user
  if (!usuario) return null

  const { data: admin, error: erroAdmin } = await supabase
    .from('backup_administradores')
    .select('user_id')
    .eq('user_id', usuario.id)
    .maybeSingle()
  if (erroAdmin || !admin) {
    return { ehAdministrador: false, ultima: null, ultimoSucesso: null }
  }

  const { data: linhas } = await supabase
    .from('backup_execucoes')
    .select('executado_em,origem,status,arquivo,tamanho_bytes,total_tabelas,total_linhas,erro')
    .order('executado_em', { ascending: false })
    .limit(10)
  const execucoes = ((linhas ?? []) as LinhaExecucao[]).map(converter)
  return {
    ehAdministrador: true,
    ultima: execucoes[0] ?? null,
    ultimoSucesso: execucoes.find((e) => e.status === 'sucesso') ?? null,
  }
}

async function chamarFuncao(acao: 'executar' | 'baixar'): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error('Nuvem não configurada neste aparelho.')
  const { data, error } = await supabase.functions.invoke('backup-automatico', {
    body: { acao },
  })
  if (error) {
    // A função responde { erro: '...' } em pt-BR; tenta aproveitar.
    let mensagem = 'Não foi possível falar com o servidor de backup.'
    try {
      const contexto = (error as { context?: Response }).context
      if (contexto) {
        const corpo = (await contexto.clone().json()) as { erro?: string }
        if (corpo?.erro) mensagem = corpo.erro
      }
    } catch {
      // mantém a mensagem genérica
    }
    throw new Error(mensagem)
  }
  return (data ?? {}) as Record<string, unknown>
}

/** "Fazer backup agora": roda a mesma exportação do agendamento, na hora. */
export async function executarBackupAgora(): Promise<{ totalLinhas: number; tamanhoBytes: number }> {
  exigirOnlineParaAcaoSensivel('fazer backup no servidor')
  const resposta = await chamarFuncao('executar')
  return {
    totalLinhas: Number(resposta.totalLinhas ?? 0),
    tamanhoBytes: Number(resposta.tamanhoBytes ?? 0),
  }
}

/**
 * "Baixar cópia": pede URL assinada (5 min) do backup mais recente e
 * baixa o arquivo para o aparelho — é a cópia que sai do Supabase.
 */
export async function baixarCopiaBackup(): Promise<string> {
  exigirOnlineParaAcaoSensivel('baixar a cópia do servidor')
  const resposta = await chamarFuncao('baixar')
  const url = String(resposta.url ?? '')
  const arquivo = String(resposta.arquivo ?? 'backup.json')
  const nomeDownload = arquivo.split('/').pop() || 'backup.json'
  if (!url) throw new Error('O servidor não devolveu o endereço do arquivo.')

  try {
    const download = await fetch(url)
    if (!download.ok) throw new Error('download falhou')
    const blob = await download.blob()
    const urlLocal = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = urlLocal
    a.download = nomeDownload
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(urlLocal)
  } catch {
    // Se o navegador barrar o download direto, abre a URL assinada.
    window.open(url, '_blank', 'noopener')
  }
  return nomeDownload
}
