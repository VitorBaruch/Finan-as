import type { Table } from 'dexie'
import { db } from './db'
import { obterOperadorAtual } from '../domain/operador'
import { formatBRL } from '../domain/format'
import type { EntidadeAuditoria } from '../domain/types'

type ObjetoQualquer = Record<string, unknown>

const RESUMO: Record<EntidadeAuditoria, (obj: ObjetoQualquer) => string> = {
  lancamento: (obj) => `${obj.descricao} — ${formatBRL(Number(obj.valor ?? 0))}`,
  conta: (obj) => String(obj.nome ?? ''),
  meta: (obj) => String(obj.nome ?? ''),
  itemPatrimonial: (obj) => String(obj.nome ?? ''),
}

function registrarHooks(entidade: EntidadeAuditoria, table: Table) {
  table.hook('creating', function (this: { onsuccess?: (id: unknown) => void }, _primKey, obj, transaction) {
    this.onsuccess = (id) => {
      transaction.table('auditoria').add({
        quando: new Date().toISOString(),
        acao: 'criar',
        entidade,
        entidadeId: id,
        resumo: RESUMO[entidade](obj as ObjetoQualquer),
        valoresDepois: obj as ObjetoQualquer,
        operador: obterOperadorAtual(),
      })
    }
  })

  table.hook('updating', function (modifications, primKey, obj, transaction) {
    const campos = Object.keys(modifications as ObjetoQualquer)
    if (campos.length === 0) return
    const depois = { ...(obj as ObjetoQualquer), ...(modifications as ObjetoQualquer) }
    transaction.table('auditoria').add({
      quando: new Date().toISOString(),
      acao: 'editar',
      entidade,
      entidadeId: primKey,
      resumo: RESUMO[entidade](depois),
      camposAlterados: campos,
      valoresAntes: obj as ObjetoQualquer,
      valoresDepois: depois,
      operador: obterOperadorAtual(),
    })
  })

  table.hook('deleting', function (primKey, obj, transaction) {
    transaction.table('auditoria').add({
      quando: new Date().toISOString(),
      acao: 'excluir',
      entidade,
      entidadeId: primKey,
      resumo: RESUMO[entidade](obj as ObjetoQualquer),
      valoresAntes: obj as ObjetoQualquer,
      operador: obterOperadorAtual(),
    })
  })
}

/**
 * Liga a trilha de auditoria via hooks do Dexie: toda vez que um lançamento, conta, meta ou item de patrimônio é
 * criado, editado ou excluído — não importa de qual tela — um registro é gravado em "auditoria" dentro da mesma
 * transação. Chamado na inicialização do app (App.tsx); idempotente porque o React StrictMode roda o efeito de
 * inicialização duas vezes em desenvolvimento, e sem essa guarda cada ação seria registrada duas vezes.
 */
let ativada = false
export function ativarAuditoria() {
  if (ativada) return
  ativada = true
  registrarHooks('lancamento', db.lancamentos)
  registrarHooks('conta', db.contas)
  registrarHooks('meta', db.metas)
  registrarHooks('itemPatrimonial', db.itensPatrimoniais)
}
