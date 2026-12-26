import { db } from '../db/db'
import {
  marcarEmpresaAtual,
  type AjustesTrabalho,
  type EmpresaTrabalho,
} from '../domain/ponto'

/**
 * Operações das empresas do Meu trabalho (Dexie; os hooks de sync
 * sobem para a nuvem como as outras tabelas).
 *
 * A tabela ajustesTrabalho (linha única) é o espelho dos ajustes da
 * empresa atual: é dela que saem receita prevista, livre por dia e
 * fôlego. Trocar a atual troca o espelho junto, na mesma transação —
 * empresa antiga nunca alimenta a previsão.
 */

async function espelharAjustes(ajustes: Omit<AjustesTrabalho, 'id'>): Promise<void> {
  const existentes = await db.ajustesTrabalho.toArray()
  if (existentes[0]?.id != null) {
    await db.ajustesTrabalho.put({ ...ajustes, id: existentes[0].id })
  } else {
    await db.ajustesTrabalho.add({ ...ajustes })
  }
}

export async function tornarEmpresaAtual(id: number): Promise<EmpresaTrabalho> {
  return db.transaction('rw', [db.empresasTrabalho, db.ajustesTrabalho], async () => {
    const empresas = await db.empresasTrabalho.toArray()
    const alvo = empresas.find((e) => e.id === id)
    if (!alvo) throw new Error('Empresa não encontrada neste aparelho.')
    for (const empresa of marcarEmpresaAtual(empresas, id)) {
      if (empresa.id != null) await db.empresasTrabalho.put(empresa)
    }
    await espelharAjustes(alvo.ajustes)
    return { ...alvo, atual: true }
  })
}

export async function salvarEmpresa(
  empresa: EmpresaTrabalho,
  tornarAtual: boolean,
): Promise<EmpresaTrabalho> {
  return db.transaction('rw', [db.empresasTrabalho, db.ajustesTrabalho], async () => {
    const existentes = await db.empresasTrabalho.toArray()
    const primeira = existentes.length === 0
    const atual = tornarAtual || primeira || empresa.atual
    let id = empresa.id
    if (id != null) {
      await db.empresasTrabalho.put({ ...empresa, atual })
    } else {
      id = await db.empresasTrabalho.add({ ...empresa, atual })
    }
    if (atual) {
      for (const outra of existentes) {
        if (outra.id != null && outra.id !== id && outra.atual) {
          await db.empresasTrabalho.put({ ...outra, atual: false })
        }
      }
      await espelharAjustes(empresa.ajustes)
    }
    return { ...empresa, id, atual }
  })
}

/**
 * Exclui uma empresa do histórico. A atual não sai (troque antes) e
 * empresa com ponto/pagamento vinculado também não — o histórico de
 * fechamentos e holerites fica guardado.
 */
export async function excluirEmpresa(id: number): Promise<void> {
  const empresa = await db.empresasTrabalho.get(id)
  if (!empresa) return
  if (empresa.atual) throw new Error('Esta é a empresa atual. Torne outra atual antes de excluir.')
  const [registros, pagamentos] = await Promise.all([
    db.pontoRegistros.toArray(),
    db.pontoPagamentos.toArray(),
  ])
  const vinculados =
    registros.filter((r) => r.empresaId === id).length +
    pagamentos.filter((p) => p.empresaId === id).length
  if (vinculados > 0) {
    throw new Error(
      `${empresa.nome} tem ${vinculados} registro(s) de ponto/pagamento. O histórico fica guardado; para sair da lista, marque a data de fim.`,
    )
  }
  await db.empresasTrabalho.delete(id)
}

/** Ajustes editados na tela vão para a empresa dona deles (e para o espelho, se for a atual). */
export async function gravarAjustesDaEmpresa(
  empresaId: number | undefined,
  ajustes: AjustesTrabalho,
): Promise<void> {
  const { id: _id, ...semId } = ajustes
  await db.transaction('rw', [db.empresasTrabalho, db.ajustesTrabalho], async () => {
    if (empresaId != null) {
      const empresa = await db.empresasTrabalho.get(empresaId)
      if (empresa) {
        await db.empresasTrabalho.put({ ...empresa, ajustes: semId })
        if (!empresa.atual) return // empresa antiga: espelho (atual) não muda
      }
    }
    await espelharAjustes(semId)
  })
}
