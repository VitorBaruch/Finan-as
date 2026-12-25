import { db } from './db'
import { AJUSTES_TRABALHO_PADRAO, type AjustesTrabalho } from '../domain/ponto'

/**
 * Garante a linha unica de ajustes do trabalho: se a tabela estiver
 * vazia, cria com o padrao do dominio e devolve; senao devolve a
 * existente (a primeira, se por algum motivo houver mais de uma).
 * Quem chama e a UI do ponto; o sync sobe/baixa como qualquer tabela.
 * Se a nuvem ja tiver ajustes com o mesmo id, o download vence o
 * padrao local (ver sincronizarInicial), entao chamar antes do login
 * nao sobrescreve o que esta na nuvem.
 */
export async function garantirAjustesTrabalho(): Promise<AjustesTrabalho> {
  const existentes = await db.ajustesTrabalho.toArray()
  if (existentes.length > 0) return existentes[0]
  const id = await db.ajustesTrabalho.add({ ...AJUSTES_TRABALHO_PADRAO })
  return { ...AJUSTES_TRABALHO_PADRAO, id }
}
