import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  normalizarModoGestao,
  normalizarPercentuaisDivisao,
  type ModoGestao,
} from '../domain/casalFamilia'

/**
 * Combinado da casa (modo de gestão + percentuais do acerto), guardado no
 * Dexie e sincronizado em preferencias_usuario, chave 'casal-familia'.
 * Modo local funciona igual.
 *
 * Diferente das preferências pessoais (segurança, apresentação), esta
 * é da família: a migração 20261226_casal_familia_modo.sql abre só
 * esta chave para membros verem e quem pode lançar alterar, para todo
 * mundo enxergar o mesmo combinado — inclusive o mesmo acerto, que
 * antes dependia de percentual guardado só no aparelho de cada um.
 * Quem é 'só vê' lê, mas não altera (o banco barra a escrita).
 */

const CHAVE = 'casal-familia'

type ValorCombinado = Record<string, unknown>

/** Grava um pedaço do combinado sem apagar o resto (modo × percentuais). */
async function salvarCombinado(parte: ValorCombinado): Promise<void> {
  const existente = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
  const valor = { ...((existente?.valor ?? {}) as ValorCombinado), ...parte }
  if (existente?.id != null) {
    await db.preferenciasUsuario.put({ id: existente.id, chave: CHAVE, valor })
  } else {
    await db.preferenciasUsuario.add({ chave: CHAVE, valor })
  }
}

function useCombinado(): ValorCombinado | null | undefined {
  return useLiveQuery(async () => {
    const linha = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
    return linha ? ((linha.valor ?? {}) as ValorCombinado) : null
  }, [])
}

export function useModoGestao(): ModoGestao | undefined {
  const combinado = useCombinado()
  if (combinado === undefined) return undefined
  return normalizarModoGestao(combinado?.modoGestao)
}

export async function salvarModoGestao(modo: ModoGestao): Promise<void> {
  await salvarCombinado({ modoGestao: modo })
}

/**
 * Percentuais combinados do acerto. `undefined` = ainda carregando;
 * `{}` = nada combinado ainda (a tela pode usar o que estava no aparelho).
 */
export function usePercentuaisDivisao(): Record<string, number> | undefined {
  const combinado = useCombinado()
  if (combinado === undefined) return undefined
  return normalizarPercentuaisDivisao(combinado?.percentuaisDivisao)
}

export async function salvarPercentuaisDivisao(
  percentuais: Record<string, number>,
): Promise<void> {
  await salvarCombinado({ percentuaisDivisao: normalizarPercentuaisDivisao(percentuais) })
}
