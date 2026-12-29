import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  normalizarAtalhos,
  type AtalhoPersonalizado,
} from '../domain/atalhosLancamento'

/**
 * Atalhos personalizáveis guardados no Dexie e sincronizados em
 * preferencias_usuario, chave pessoal 'atalhos-lancamento-v1'.
 *
 * Privacidade: diferente da chave 'casal-familia', esta chave é só do
 * dono no RLS (migração 20261226_preferencias_usuario.sql; a abertura
 * para a família vale só para 'casal-familia'). Atalho de conta privada
 * não aparece para família/consultor/MCP/widgets. O escopo
 * família/pessoa aqui é entre os titulares da casa neste cadastro,
 * não um compartilhamento entre logins.
 *
 * Demonstração usa outro banco Dexie, então atalho fictício nunca
 * encosta no real (e vice-versa).
 */

const CHAVE = 'atalhos-lancamento-v1'

export function useAtalhosPersonalizados(): AtalhoPersonalizado[] | undefined {
  return useLiveQuery(async () => {
    const linha = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
    return normalizarAtalhos(linha?.valor)
  }, [])
}

export async function salvarAtalhosPersonalizados(
  atalhos: AtalhoPersonalizado[],
): Promise<AtalhoPersonalizado[]> {
  const limpos = normalizarAtalhos(atalhos)
  const valor = { atalhos: limpos } as unknown as Record<string, unknown>
  const existente = await db.preferenciasUsuario.where('chave').equals(CHAVE).first()
  if (existente?.id != null) {
    await db.preferenciasUsuario.put({ id: existente.id, chave: CHAVE, valor })
  } else {
    await db.preferenciasUsuario.add({ chave: CHAVE, valor })
  }
  return limpos
}
