import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  normalizarEstadoCredito,
  type EstadoCreditoOficial,
} from '../domain/creditoOficial'
import { normalizarEstadoPj, type EstadoPjMei } from '../domain/pjMeiManual'

/**
 * Persistência do retrato Serasa/Registrato e do fechamento PJ/MEI manual.
 *
 * Reusa `preferencias_usuario` (Dexie + sincronização existente): nenhuma
 * tabela nova, nenhuma migração. No banco, essa tabela é só do dono
 * (RLS user_id = auth.uid(), ver 20261226_preferencias_usuario.sql), então
 * retrato de crédito privado não é lido por família nem consultor — cada
 * login guarda o seu. Modo local/demo funciona igual, no banco do aparelho
 * (a demonstração tem Dexie separado, com dados fictícios).
 *
 * Limite honesto: retrato marcado "família" aparece para quem usa esta
 * conta/aparelho; ele não viaja para o aparelho de outra pessoa da família,
 * porque a tabela é do dono. Compartilhar entre aparelhos exigiria tabela
 * própria com privado_de + RLS de família (migração auditada à parte).
 */

export const CHAVE_CREDITO_OFICIAL = 'credito-oficial-v1'
export const CHAVE_PJ_MEI_MANUAL = 'pj-mei-manual-v1'

async function salvarPreferencia(chave: string, valor: unknown): Promise<void> {
  const existente = await db.preferenciasUsuario.where('chave').equals(chave).first()
  const registro = valor as Record<string, unknown>
  if (existente?.id != null) {
    await db.preferenciasUsuario.put({ id: existente.id, chave, valor: registro })
  } else {
    await db.preferenciasUsuario.add({ chave, valor: registro })
  }
}

function usePreferencia<T>(chave: string, normalizar: (bruto: unknown) => T): T | undefined {
  const linha = useLiveQuery(
    async () => (await db.preferenciasUsuario.where('chave').equals(chave).first()) ?? null,
    [chave],
  )
  if (linha === undefined) return undefined
  return normalizar(linha?.valor)
}

/** Undefined enquanto carrega; sem nada salvo, devolve o estado vazio. */
export function useEstadoCreditoOficial(): EstadoCreditoOficial | undefined {
  return usePreferencia(CHAVE_CREDITO_OFICIAL, normalizarEstadoCredito)
}

export async function salvarEstadoCreditoOficial(
  estado: EstadoCreditoOficial,
): Promise<void> {
  await salvarPreferencia(CHAVE_CREDITO_OFICIAL, normalizarEstadoCredito(estado))
}

export function useEstadoPjMei(): EstadoPjMei | undefined {
  return usePreferencia(CHAVE_PJ_MEI_MANUAL, normalizarEstadoPj)
}

export async function salvarEstadoPjMei(estado: EstadoPjMei): Promise<void> {
  await salvarPreferencia(CHAVE_PJ_MEI_MANUAL, normalizarEstadoPj(estado))
}
