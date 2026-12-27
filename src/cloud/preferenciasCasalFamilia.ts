import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { normalizarModoGestao, type ModoGestao } from '../domain/casalFamilia'

/**
 * Modo de gestão da casa (tudo junto / cada um com acerto / híbrido),
 * guardado no Dexie e sincronizado em preferencias_usuario, chave
 * 'casal-familia'. Modo local funciona igual.
 *
 * Diferente das preferências pessoais (segurança, apresentação), esta
 * é da família: a migração 20261226_casal_familia_modo.sql abre só
 * esta chave para membros verem e quem pode lançar alterar, para todo
 * mundo enxergar o mesmo combinado.
 */

const CHAVE = 'casal-familia'

export function useModoGestao(): ModoGestao | undefined {
  const linha = useLiveQuery(
    async () => (await db.preferenciasUsuario.where('chave').equals(CHAVE).first()) ?? null,
    [],
  )
  if (linha === undefined) return undefined
  return normalizarModoGestao(linha?.valor?.modoGestao)
}

export async function salvarModoGestao(modo: ModoGestao): Promise<void> {
  const existente = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
  const valor = { modoGestao: modo }
  if (existente?.id != null) {
    await db.preferenciasUsuario.put({ id: existente.id, chave: CHAVE, valor })
  } else {
    await db.preferenciasUsuario.add({ chave: CHAVE, valor })
  }
}
