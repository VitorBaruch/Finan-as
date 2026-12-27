import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { ESTADO_CASAL_PADRAO, type EstadoCasalProsperar } from '../domain/casalProsperarEstado'

/** Estado do Casal que prospera: Dexie linha única + sync casal_prosperar (jsonb). */
function normalizar(dados: EstadoCasalProsperar | undefined): EstadoCasalProsperar {
  const d = dados ?? ({} as EstadoCasalProsperar)
  return {
    ...ESTADO_CASAL_PADRAO,
    ...d,
    protecao: { ...ESTADO_CASAL_PADRAO.protecao, ...(d.protecao ?? {}) },
    aposentadoria: { ...ESTADO_CASAL_PADRAO.aposentadoria, ...(d.aposentadoria ?? {}) },
    eventoVida: { ...ESTADO_CASAL_PADRAO.eventoVida, ...(d.eventoVida ?? {}) },
    preCompromisso: { ...ESTADO_CASAL_PADRAO.preCompromisso, ...(d.preCompromisso ?? {}) },
    cuidado: { ...ESTADO_CASAL_PADRAO.cuidado, ...(d.cuidado ?? {}) },
  }
}

export function useEstadoCasalProsperar(): EstadoCasalProsperar | undefined {
  const linha = useLiveQuery(async () => (await db.casalProsperar.toCollection().first()) ?? null, [])
  if (linha === undefined) return undefined
  return normalizar(linha?.dados)
}

export async function salvarEstadoCasalProsperar(estado: EstadoCasalProsperar): Promise<void> {
  const comData = { ...estado, atualizadoEm: new Date().toISOString() }
  const existente = await db.casalProsperar.toCollection().first()
  if (existente?.id != null) await db.casalProsperar.put({ id: existente.id, dados: comData })
  else await db.casalProsperar.add({ dados: comData })
}
