import { db, type CasalProsperarLocal, type PlanoDividasLocal } from './db'
import type {
  Categoria,
  ConfiguracaoImpostos,
  ContaFinanceira,
  Cotacao,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
  Meta,
  OrcamentoCategoria,
  RegraCategorizacao,
  TitularCadastro,
} from '../domain/types'
import type { AjustesTrabalho, EmpresaTrabalho, Freelance, PagamentoConfirmado, RegistroPonto } from '../domain/ponto'

const VERSAO_BACKUP = 2

/** Anexo serializado para JSON: o Blob vira base64, já que Blob não é serializável diretamente. */
export interface AnexoBackup {
  id?: number
  lancamentoId: number
  nomeArquivo: string
  tipoMime: string
  tamanho: number
  criadoEm: string
  dadosBase64: string
}

export interface BackupDados {
  versaoBackup: number
  exportadoEm: string
  contas: ContaFinanceira[]
  categorias: Categoria[]
  lancamentos: Lancamento[]
  metas: Meta[]
  itensPatrimoniais: ItemPatrimonial[]
  configuracoesImpostos?: ConfiguracaoImpostos[]
  recorrentes?: LancamentoRecorrente[]
  orcamentos?: OrcamentoCategoria[]
  regrasCategorizacao?: RegraCategorizacao[]
  anexos?: AnexoBackup[]
  cotacoes?: Cotacao[]
  pontoRegistros?: RegistroPonto[]
  freelances?: Freelance[]
  ajustesTrabalho?: AjustesTrabalho[]
  pontoPagamentos?: PagamentoConfirmado[]
  titulares?: TitularCadastro[]
  empresasTrabalho?: EmpresaTrabalho[]
  planoDividas?: PlanoDividasLocal[]
  casalProsperar?: CasalProsperarLocal[]
  // Não inclui "auditoria" de propósito: a trilha de auditoria é um histórico local desse navegador, e restaurar
  // um backup já é, em si, um evento novo — não faz sentido herdar (nem duplicar) o histórico de outro momento/navegador.
}

async function blobParaBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binario = ''
  const tamanhoBloco = 0x8000
  for (let i = 0; i < bytes.length; i += tamanhoBloco) {
    binario += String.fromCharCode(...bytes.subarray(i, i + tamanhoBloco))
  }
  return btoa(binario)
}

function base64ParaBlob(base64: string, tipoMime: string): Blob {
  const binario = atob(base64)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return new Blob([bytes], { type: tipoMime })
}

export async function montarBackup(): Promise<BackupDados> {
  const [
    contas,
    categorias,
    lancamentos,
    metas,
    itensPatrimoniais,
    configuracoesImpostos,
    recorrentes,
    orcamentos,
    regrasCategorizacao,
    anexosBrutos,
    cotacoes,
    pontoRegistros,
    freelances,
    ajustesTrabalho,
    pontoPagamentos,
    titulares,
    empresasTrabalho,
    planoDividas,
    casalProsperar,
  ] = await Promise.all([
    db.contas.toArray(),
    db.categorias.toArray(),
    db.lancamentos.toArray(),
    db.metas.toArray(),
    db.itensPatrimoniais.toArray(),
    db.configuracoesImpostos.toArray(),
    db.recorrentes.toArray(),
    db.orcamentos.toArray(),
    db.regrasCategorizacao.toArray(),
    db.anexos.toArray(),
    db.cotacoes.toArray(),
    db.pontoRegistros.toArray(),
    db.freelances.toArray(),
    db.ajustesTrabalho.toArray(),
    db.pontoPagamentos.toArray(),
    db.titulares.toArray(),
    db.empresasTrabalho.toArray(),
    db.planoDividas.toArray(),
    db.casalProsperar.toArray(),
  ])

  const anexos: AnexoBackup[] = await Promise.all(
    anexosBrutos.map(async (a) => ({
      id: a.id,
      lancamentoId: a.lancamentoId,
      nomeArquivo: a.nomeArquivo,
      tipoMime: a.tipoMime,
      tamanho: a.tamanho,
      criadoEm: a.criadoEm,
      dadosBase64: await blobParaBase64(a.dados),
    })),
  )

  return {
    versaoBackup: VERSAO_BACKUP,
    exportadoEm: new Date().toISOString(),
    contas,
    categorias,
    lancamentos,
    metas,
    itensPatrimoniais,
    configuracoesImpostos,
    recorrentes,
    orcamentos,
    regrasCategorizacao,
    anexos,
    cotacoes,
    pontoRegistros,
    freelances,
    ajustesTrabalho,
    pontoPagamentos,
    titulares,
    empresasTrabalho,
    planoDividas,
    casalProsperar,
  }
}

export function baixarBackup(backup: BackupDados) {
  const conteudo = JSON.stringify(backup, null, 2)
  const blob = new Blob([conteudo], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const dataArquivo = backup.exportadoEm.slice(0, 10)
  a.href = url
  a.download = `financas-familiares-backup-${dataArquivo}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function validarBackup(json: unknown): json is BackupDados {
  if (!json || typeof json !== 'object') return false
  const b = json as Partial<BackupDados>
  return (
    Array.isArray(b.contas) &&
    Array.isArray(b.categorias) &&
    Array.isArray(b.lancamentos) &&
    Array.isArray(b.metas ?? []) &&
    Array.isArray(b.itensPatrimoniais ?? [])
  )
}

async function restaurarTabelaOpcional<T>(tabela: { clear: () => Promise<void>; bulkAdd: (itens: T[]) => Promise<unknown> }, itens?: T[]) {
  // Backups antigos (de antes desta tabela existir) mantêm o que já está no app.
  if (!itens || itens.length === 0) return
  await tabela.clear()
  await tabela.bulkAdd(itens)
}

/** Substitui todos os dados atuais pelos do backup, preservando os IDs originais (para manter os vínculos entre tabelas). */
export async function restaurarBackup(json: unknown): Promise<void> {
  if (!validarBackup(json)) {
    throw new Error('Arquivo de backup inválido: não tem o formato esperado.')
  }

  // Propositalmente NÃO inclui "auditoria" nesta transação: os hooks de auditoria de lancamentos/contas/metas/
  // itensPatrimoniais tentam gravar em "auditoria" a cada criação, mas como essa tabela não faz parte do escopo
  // desta transação, essas gravações falham silenciosamente — de propósito, pra restaurar um backup não gerar
  // centenas de registros de "criar" no histórico de auditoria (ver comentário em BackupDados).
  const tabelas = [
    db.contas,
    db.categorias,
    db.lancamentos,
    db.metas,
    db.itensPatrimoniais,
    db.configuracoesImpostos,
    db.recorrentes,
    db.orcamentos,
    db.regrasCategorizacao,
    db.anexos,
    db.cotacoes,
    db.pontoRegistros,
    db.freelances,
    db.ajustesTrabalho,
    db.pontoPagamentos,
    db.titulares,
    db.empresasTrabalho,
    db.planoDividas,
    db.casalProsperar,
  ]

  await db.transaction('rw', tabelas, async () => {
    await Promise.all([
      db.contas.clear(),
      db.categorias.clear(),
      db.lancamentos.clear(),
      db.metas.clear(),
      db.itensPatrimoniais.clear(),
    ])
    await Promise.all([
      db.contas.bulkAdd(json.contas),
      db.categorias.bulkAdd(json.categorias),
      db.lancamentos.bulkAdd(json.lancamentos),
      db.metas.bulkAdd(json.metas ?? []),
      db.itensPatrimoniais.bulkAdd(json.itensPatrimoniais ?? []),
    ])
    await Promise.all([
      restaurarTabelaOpcional(db.configuracoesImpostos, json.configuracoesImpostos),
      restaurarTabelaOpcional(db.recorrentes, json.recorrentes),
      restaurarTabelaOpcional(db.orcamentos, json.orcamentos),
      restaurarTabelaOpcional(db.regrasCategorizacao, json.regrasCategorizacao),
      restaurarTabelaOpcional(db.cotacoes, json.cotacoes),
      restaurarTabelaOpcional(db.pontoRegistros, json.pontoRegistros),
      restaurarTabelaOpcional(db.freelances, json.freelances),
      restaurarTabelaOpcional(db.ajustesTrabalho, json.ajustesTrabalho),
      restaurarTabelaOpcional(db.pontoPagamentos, json.pontoPagamentos),
      restaurarTabelaOpcional(db.titulares, json.titulares),
      restaurarTabelaOpcional(db.empresasTrabalho, json.empresasTrabalho),
      restaurarTabelaOpcional(db.planoDividas, json.planoDividas),
      restaurarTabelaOpcional(db.casalProsperar, json.casalProsperar),
    ])
    // Sempre limpa (mesmo sem anexos no backup): como os lançamentos são recriados com os IDs originais do
    // backup, manter anexos antigos aqui os deixaria "grudados" em lançamentos errados que calharem de reusar o mesmo ID.
    await db.anexos.clear()
    if (json.anexos && json.anexos.length > 0) {
      await db.anexos.bulkAdd(
        json.anexos.map((a) => ({
          id: a.id,
          lancamentoId: a.lancamentoId,
          nomeArquivo: a.nomeArquivo,
          tipoMime: a.tipoMime,
          tamanho: a.tamanho,
          criadoEm: a.criadoEm,
          dados: base64ParaBlob(a.dadosBase64, a.tipoMime),
        })),
      )
    }
  })
}

export async function limparTodosOsDados(): Promise<void> {
  const tabelas = [
    db.contas,
    db.categorias,
    db.lancamentos,
    db.metas,
    db.itensPatrimoniais,
    db.configuracoesImpostos,
    db.recorrentes,
    db.orcamentos,
    db.regrasCategorizacao,
    db.anexos,
    db.cotacoes,
    db.pontoRegistros,
    db.freelances,
    db.ajustesTrabalho,
    db.pontoPagamentos,
    db.auditoria,
    db.titulares,
    db.empresasTrabalho,
    db.planoDividas,
    db.casalProsperar,
  ]

  await db.transaction('rw', tabelas, async () => {
    await Promise.all([
      db.contas.clear(),
      db.categorias.clear(),
      db.lancamentos.clear(),
      db.metas.clear(),
      db.itensPatrimoniais.clear(),
      db.configuracoesImpostos.clear(),
      db.recorrentes.clear(),
      db.orcamentos.clear(),
      db.regrasCategorizacao.clear(),
      db.anexos.clear(),
      db.cotacoes.clear(),
      db.pontoRegistros.clear(),
      db.freelances.clear(),
      db.ajustesTrabalho.clear(),
      db.pontoPagamentos.clear(),
      db.auditoria.clear(),
      db.titulares.clear(),
    db.empresasTrabalho.clear(),
      db.planoDividas.clear(),
      db.casalProsperar.clear(),
    ])
  })
}
