/** Paginação de downloads: o PostgREST corta em 1.000 linhas por padrão;
 * sem paginar, conta com mais de 1.000 lançamentos sincronizava truncada. */
export const TAMANHO_PAGINA = 1000

export async function baixarPaginado<T>(
  buscarPagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  tamanho = TAMANHO_PAGINA,
): Promise<T[]> {
  const todas: T[] = []
  for (let de = 0; ; de += tamanho) {
    const { data, error } = await buscarPagina(de, de + tamanho - 1)
    if (error) throw new Error(error.message)
    const pagina = data ?? []
    todas.push(...pagina)
    if (pagina.length < tamanho) return todas
  }
}
