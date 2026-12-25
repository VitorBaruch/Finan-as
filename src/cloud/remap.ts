/**
 * Resiliência do sync à colisão de ids.
 *
 * A PK remota é só `id` (global entre usuários). Linhas seed locais têm ids
 * baixos (1, 2, 3…) que podem já pertencer a outro usuário no banco; o
 * upsert então tenta atualizar linha alheia e o RLS barra
 * ("new row violates row-level security policy"). A saída no cliente é
 * reatribuir um id novo alto/único à linha local e tentar de novo, sem
 * perder o dado e sem travar as outras tabelas.
 */

export interface ErroRemoto {
  code?: string
  message?: string
}

/** Erro de colisão de id: RLS (42501), unique violation (23505) ou conflito HTTP 409. */
export function ehErroColisao(erro: ErroRemoto | null | undefined): boolean {
  if (!erro) return false
  if (erro.code === '42501' || erro.code === '23505' || erro.code === '409') return true
  const msg = (erro.message ?? '').toLowerCase()
  return (
    msg.includes('row-level security') ||
    msg.includes('duplicate key') ||
    msg.includes('unique constraint')
  )
}

/**
 * Novo id alto e único: baseado no relógio (ms desde epoch, ~1,7e12 — cabe
 * no bigint remoto e no inteiro seguro do JS) e acima de qualquer id local
 * existente, pulando os já ocupados.
 */
export function novoIdSeguro(idsExistentes: Iterable<number>, agora: number = Date.now()): number {
  const ocupados = new Set(idsExistentes)
  let candidato = Math.max(agora, 1)
  for (const id of ocupados) {
    if (id >= candidato) candidato = id + 1
  }
  while (ocupados.has(candidato)) candidato += 1
  return candidato
}

/**
 * Executa `fn` para cada item em sequência, isolando falhas: o erro de um
 * item não impede os demais. Retorna sucessos e falhas para o status final
 * refletir o resultado real (não o primeiro erro).
 */
export async function processarIsolado<T>(
  itens: readonly T[],
  fn: (item: T) => Promise<void>,
): Promise<{ sucessos: T[]; falhas: { item: T; erro: string }[] }> {
  const sucessos: T[] = []
  const falhas: { item: T; erro: string }[] = []
  for (const item of itens) {
    try {
      await fn(item)
      sucessos.push(item)
    } catch (e) {
      falhas.push({ item, erro: e instanceof Error ? e.message : String(e) })
    }
  }
  return { sucessos, falhas }
}
