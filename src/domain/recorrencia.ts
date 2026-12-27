import { db } from '../db/db'
import type { Lancamento, LancamentoRecorrente } from './types'
import { privadoDeLancamento } from './casalFamilia'

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function primeiroDiaDoMes(data: Date): Date {
  return new Date(data.getFullYear(), data.getMonth(), 1)
}

export interface OcorrenciaRecorrencia {
  data: string // yyyy-MM-dd
  numeroParcela?: number
}

/**
 * Calcula as próximas ocorrências de uma recorrência a partir de hoje (não gera o passado),
 * respeitando o total de parcelas quando é uma compra parcelada.
 */
export function proximasOcorrencias(
  rec: LancamentoRecorrente,
  horizonteMeses: number,
  hoje = new Date(),
): OcorrenciaRecorrencia[] {
  const inicio = new Date(rec.dataInicio + 'T00:00:00')
  const hojeMes = primeiroDiaDoMes(hoje)

  let cursor = primeiroDiaDoMes(inicio)
  let numeroParcela = 1

  while (cursor < hojeMes) {
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    numeroParcela++
  }

  const ocorrencias: OcorrenciaRecorrencia[] = []
  for (let i = 0; i < horizonteMeses; i++) {
    if (rec.totalParcelas && numeroParcela > rec.totalParcelas) break

    const ultimoDia = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
    const dia = Math.min(rec.diaDoMes, ultimoDia)
    const data = `${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}-${pad(dia)}`
    ocorrencias.push({ data, numeroParcela: rec.totalParcelas ? numeroParcela : undefined })

    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
    numeroParcela++
  }

  return ocorrencias
}

const HORIZONTE_MESES = 3

/**
 * Garante que existam lançamentos (status "previsto") para as próximas ocorrências de cada
 * recorrência ativa, sem duplicar o que já foi gerado antes. Roda toda vez que o app abre.
 */
export async function gerarLancamentosPendentes(hoje = new Date()): Promise<number> {
  const contas = await db.contas.toArray()
  const todasRecorrentes = await db.recorrentes.toArray()
  const recorrentes = todasRecorrentes.filter((r) => r.ativo)
  let criados = 0

  for (const rec of recorrentes) {
    const ocorrencias = proximasOcorrencias(rec, HORIZONTE_MESES, hoje)
    const existentes = await db.lancamentos.where('recorrenteId').equals(rec.id!).toArray()
    const datasExistentes = new Set(existentes.map((l) => l.data))

    for (const oc of ocorrencias) {
      if (datasExistentes.has(oc.data)) continue

      const descricao = oc.numeroParcela && rec.totalParcelas ? `${rec.descricao} (${oc.numeroParcela}/${rec.totalParcelas})` : rec.descricao

      const novo: Omit<Lancamento, 'id'> = {
        data: oc.data,
        descricao,
        valor: rec.valor,
        tipo: rec.tipo,
        categoriaId: rec.categoriaId,
        contaId: rec.contaId,
        status: 'previsto',
        titular: rec.titular,
        // Recorrência em conta privada gera lançamento privado.
        privadoDe: privadoDeLancamento(contas, { contaId: rec.contaId }),
        recorrenteId: rec.id,
        numeroParcela: oc.numeroParcela,
      }
      await db.lancamentos.add(novo)
      criados++
    }
  }

  return criados
}
