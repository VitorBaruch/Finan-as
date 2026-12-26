import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { hojeISO } from '../domain/format'
import {
  PREFERENCIAS_SEGURANCA_PADRAO,
  type PreferenciasSeguranca,
} from '../domain/segurancaDicas'

/**
 * Preferências dos avisos de segurança, guardadas no Dexie e
 * sincronizadas (preferencias_usuario, chave 'seguranca'): dispensar
 * uma dica num aparelho vale nos outros. Modo local funciona igual.
 */

const CHAVE = 'seguranca'

function normalizar(valor: Record<string, unknown> | undefined): PreferenciasSeguranca {
  return {
    ...PREFERENCIAS_SEGURANCA_PADRAO,
    ...(valor as Partial<PreferenciasSeguranca> | undefined),
    dispensadas: (valor?.dispensadas as PreferenciasSeguranca['dispensadas']) ?? {},
    checklistManual: (valor?.checklistManual as Record<string, boolean>) ?? {},
  }
}

export function usePreferenciasSeguranca(): PreferenciasSeguranca | undefined {
  const linha = useLiveQuery(
    async () => (await db.preferenciasUsuario.where('chave').equals(CHAVE).first()) ?? null,
    [],
  )
  if (linha === undefined) return undefined
  return normalizar(linha?.valor)
}

export async function salvarPreferenciasSeguranca(
  prefs: PreferenciasSeguranca,
): Promise<void> {
  const existente = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
  const valor = prefs as unknown as Record<string, unknown>
  if (existente?.id != null) {
    await db.preferenciasUsuario.put({ id: existente.id, chave: CHAVE, valor })
  } else {
    await db.preferenciasUsuario.add({ chave: CHAVE, valor })
  }
}

export async function atualizarPreferenciasSeguranca(
  mudanca: Partial<PreferenciasSeguranca>,
): Promise<void> {
  const existente = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
  await salvarPreferenciasSeguranca({ ...normalizar(existente?.valor), ...mudanca })
}

/** Estado real para o checklist: senha trocada pelo app. */
export async function registrarSenhaTrocada(): Promise<void> {
  await atualizarPreferenciasSeguranca({ senhaTrocadaEm: hojeISO() })
}

/** Estado real para o checklist: cópia de segurança baixada pelo app. */
export async function registrarBackupBaixado(): Promise<void> {
  await atualizarPreferenciasSeguranca({ backupBaixadoEm: hojeISO() })
}
