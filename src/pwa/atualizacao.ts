/**
 * Lógica pura da atualização do PWA (testável sem navegador).
 *
 * O problema que isto resolve: o app aberto (ou retomado da tela
 * inicial) nunca percebia deploy novo — ninguém checava update, o
 * sw.js não mudava entre versões e a navegação podia vir do cache
 * HTTP. Agora: checagem ao abrir/voltar à aba, aviso discreto
 * "nova versão disponível" e recarregamento só com o toque da
 * pessoa (nunca no meio de um formulário sem avisar).
 */

/** Evento disparado em `window` quando há versão nova pronta. */
export const EVENTO_NOVA_VERSAO = 'financas:nova-versao'

/** Mensagem que o SW manda quando um chunk com hash sumiu do servidor. */
export const MSG_CHUNK_AUSENTE = 'chunk-ausente'

/** Intervalo mínimo entre checagens de update (evita martelar a rede). */
export const INTERVALO_CHECAGEM_MS = 60_000

/** Janela da trava anti-loop do recarregamento por chunk ausente. */
export const JANELA_RECARGA_MS = 60_000

/**
 * Deve avisar que há versão nova? Só quando já existia um SW
 * controlando a página (senão é a primeira instalação, não
 * atualização) e o worker novo terminou de instalar.
 */
export function deveAvisarNovaVersao(fatos: {
  tinhaControlador: boolean
  estadoNovo: string | null
}): boolean {
  return fatos.tinhaControlador && fatos.estadoNovo === 'installed'
}

/** Já passou tempo suficiente desde a última checagem de update? */
export function podeChecarAtualizacao(ultimaChecagem: number | null, agora: number): boolean {
  if (ultimaChecagem === null) return true
  return agora - ultimaChecagem >= INTERVALO_CHECAGEM_MS
}

/**
 * Pode recarregar sozinho porque um chunk sumiu (index velho
 * apontando para arquivo apagado no deploy novo)? No máximo uma
 * vez por janela — se recarregar não resolveu, não entra em loop;
 * o erro aparece para a pessoa em vez de piscar a tela sem parar.
 */
export function podeRecarregarPorChunkAusente(
  ultimaRecarga: number | null,
  agora: number,
): boolean {
  if (ultimaRecarga === null) return true
  return agora - ultimaRecarga >= JANELA_RECARGA_MS
}
