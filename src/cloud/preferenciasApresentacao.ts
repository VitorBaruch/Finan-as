import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  normalizarEstadoApresentacao,
  type EstadoApresentacao,
} from '../domain/apresentacao'

/**
 * Estado da apresentação/primeiros passos, guardado no Dexie e
 * sincronizado (preferencias_usuario, chave 'apresentacao'): ver ou
 * pular num aparelho vale nos outros. Modo local funciona igual e
 * sobe quando a pessoa entrar na conta.
 */

const CHAVE = 'apresentacao'

/** undefined = ainda lendo; depois, sempre um estado válido. */
export function useEstadoApresentacao(): EstadoApresentacao | undefined {
  const linha = useLiveQuery(
    async () => (await db.preferenciasUsuario.where('chave').equals(CHAVE).first()) ?? null,
    [],
  )
  if (linha === undefined) return undefined
  return normalizarEstadoApresentacao(linha?.valor)
}

export async function salvarEstadoApresentacao(estado: EstadoApresentacao): Promise<void> {
  const existente = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
  const valor = estado as unknown as Record<string, unknown>
  if (existente?.id != null) {
    await db.preferenciasUsuario.put({ id: existente.id, chave: CHAVE, valor })
  } else {
    await db.preferenciasUsuario.add({ chave: CHAVE, valor })
  }
}

export async function atualizarEstadoApresentacao(
  mudanca: (atual: EstadoApresentacao) => EstadoApresentacao,
): Promise<EstadoApresentacao> {
  const existente = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
  const novo = mudanca(normalizarEstadoApresentacao(existente?.valor))
  await salvarEstadoApresentacao(novo)
  return novo
}
