import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  ESTADO_PLANO_PADRAO,
  type EstadoPlanoDividas,
} from '../domain/planejadorDividas'

/**
 * Estado do Planejador de Dívidas, guardado no Dexie (linha única em
 * planoDividas) e sincronizado (plano_dividas, coluna jsonb `dados`):
 * montar o plano num aparelho vale nos outros. Modo local funciona igual.
 */

function normalizar(dados: EstadoPlanoDividas | undefined): EstadoPlanoDividas {
  return { ...ESTADO_PLANO_PADRAO, ...(dados ?? {}) }
}

/** Undefined enquanto carrega; sem linha salva, devolve o padrão. */
export function useEstadoPlanoDividas(): EstadoPlanoDividas | undefined {
  const linha = useLiveQuery(
    async () => (await db.planoDividas.toCollection().first()) ?? null,
    [],
  )
  if (linha === undefined) return undefined
  return normalizar(linha?.dados)
}

export async function salvarEstadoPlanoDividas(
  estado: EstadoPlanoDividas,
): Promise<void> {
  const existente = await db.planoDividas.toCollection().first()
  if (existente?.id != null) {
    await db.planoDividas.put({ id: existente.id, dados: estado })
  } else {
    await db.planoDividas.add({ dados: estado })
  }
}
