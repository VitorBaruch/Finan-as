/**
 * Backup externo agendado NESTE aparelho (sem custo, sem conta nova).
 *
 * O que dá para fazer sem serviço externo: a pessoa escolhe a
 * frequência (semanal/mensal), o app lembra quando vence e oferece
 * salvar a cópia fora do app — em pasta do computador (File System
 * Access, Chrome/Edge) ou pelo compartilhamento do celular (Drive,
 * e-mail para si etc.). O que NÃO dá: o navegador/app fechado não
 * exporta sozinho para uma pasta externa sem permissão nova; por
 * isso o agendamento é lembrete + um toque, não mágica silenciosa.
 * O backup automático do servidor (diário, mesmo projeto) continua
 * existindo; esta cópia é a que sai de lá.
 *
 * Só a preferência e a data do último backup ficam no aparelho —
 * nenhum dado financeiro novo é guardado aqui.
 */

export type FrequenciaBackup = 'desligado' | 'semanal' | 'mensal'

export interface AgendamentoBackup {
  frequencia: FrequenciaBackup
  /** Último backup externo feito por aqui (ISO) ou null. */
  ultimoEm: string | null
}

const CHAVE = 'financas-familia:backup-agendado:v1'
const DIAS: Record<Exclude<FrequenciaBackup, 'desligado'>, number> = {
  semanal: 7,
  mensal: 30,
}

export function lerAgendamentoBackup(): AgendamentoBackup {
  try {
    const bruto = localStorage.getItem(CHAVE)
    if (!bruto) return { frequencia: 'desligado', ultimoEm: null }
    const parsed = JSON.parse(bruto) as Partial<AgendamentoBackup>
    const frequencia =
      parsed.frequencia === 'semanal' || parsed.frequencia === 'mensal'
        ? parsed.frequencia
        : 'desligado'
    return {
      frequencia,
      ultimoEm: typeof parsed.ultimoEm === 'string' ? parsed.ultimoEm : null,
    }
  } catch {
    return { frequencia: 'desligado', ultimoEm: null }
  }
}

export function salvarAgendamentoBackup(agendamento: AgendamentoBackup): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(agendamento))
  } catch {
    /* preferência opcional: não quebra o backup */
  }
}

/** Registra que a cópia externa foi feita agora (qualquer caminho). */
export function registrarBackupExternoFeito(agora: Date = new Date()): AgendamentoBackup {
  const atual = lerAgendamentoBackup()
  const novo = { ...atual, ultimoEm: agora.toISOString() }
  salvarAgendamentoBackup(novo)
  return novo
}

/** Próxima data devida, ou null se desligado/nunca fez (vence já). */
export function proximoBackupDevido(agendamento: AgendamentoBackup): Date | null {
  if (agendamento.frequencia === 'desligado' || !agendamento.ultimoEm) return null
  const ultimo = new Date(agendamento.ultimoEm)
  if (Number.isNaN(ultimo.getTime())) return null
  return new Date(ultimo.getTime() + DIAS[agendamento.frequencia] * 24 * 60 * 60 * 1000)
}

/** Está na hora de fazer a cópia externa? (Ligado e vencido/nunca fez.) */
export function backupExternoDevido(
  agendamento: AgendamentoBackup,
  agora: Date = new Date(),
): boolean {
  if (agendamento.frequencia === 'desligado') return false
  const proximo = proximoBackupDevido(agendamento)
  return proximo === null || agora >= proximo
}

/** Este navegador deixa salvar direto numa pasta escolhida? */
export function suportaSalvarEmPasta(): boolean {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window
}

/** Este aparelho deixa compartilhar o arquivo (Drive, e-mail…)? */
export function suportaCompartilharArquivo(): boolean {
  try {
    if (typeof navigator === 'undefined' || !navigator.canShare) return false
    return navigator.canShare({
      files: [new File(['{}'], 'teste.json', { type: 'application/json' })],
    })
  } catch {
    return false
  }
}

interface JanelaComSeletorArquivo {
  showSaveFilePicker: (opcoes: {
    suggestedName: string
    types: { description: string; accept: Record<string, string[]> }[]
  }) => Promise<{
    createWritable: () => Promise<{
      write: (dados: Blob) => Promise<void>
      close: () => Promise<void>
    }>
  }>
}

/**
 * Salva a cópia na pasta/arquivo que a pessoa escolher (computador).
 * Devolve false se ela cancelar — cancelar não é erro.
 */
export async function salvarBackupEmPasta(blob: Blob, nomeArquivo: string): Promise<boolean> {
  const seletor = (window as unknown as JanelaComSeletorArquivo).showSaveFilePicker
  try {
    const arquivo = await seletor({
      suggestedName: nomeArquivo,
      types: [{ description: 'Backup do Finanças da Família', accept: { 'application/json': ['.json'] } }],
    })
    const gravador = await arquivo.createWritable()
    await gravador.write(blob)
    await gravador.close()
    return true
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === 'AbortError') return false
    throw erro
  }
}

/** Compartilha a cópia pelo menu do aparelho. False = cancelou. */
export async function compartilharBackup(blob: Blob, nomeArquivo: string): Promise<boolean> {
  const arquivo = new File([blob], nomeArquivo, { type: 'application/json' })
  try {
    await navigator.share({
      files: [arquivo],
      title: 'Backup do Finanças da Família',
      text: 'Cópia de segurança dos meus dados. Guarde em lugar seguro.',
    })
    return true
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === 'AbortError') return false
    throw erro
  }
}
