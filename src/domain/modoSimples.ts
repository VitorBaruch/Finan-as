/**
 * Modo simples: o padrão para quem só quer usar o app (ex.: a Nicole).
 *
 * Ligado, a tela mostra o uso do dia a dia em português comum e guarda
 * detalhe técnico/admin (onde os dados ficam por dentro, Pluggy,
 * servidor, registros/logs, auditoria) atrás de "Detalhes técnicos",
 * que a pessoa abre quando quiser. Nada some: função importante
 * continua visível ou nomeada no título do detalhe.
 *
 * A preferência é deste aparelho (localStorage): cada pessoa escolhe
 * no celular dela. Quem nunca mexeu fica no simples; só sai dele quem
 * desligou de propósito em Configurações.
 */

export const CHAVE_MODO_SIMPLES = 'financas-familia:modo-simples'

/** Evento para Layout/Configurações/cards reagirem sem recarregar. */
export const EVENTO_MODO_SIMPLES = 'financas-familia:modo-simples-mudou'

/** Padrão ligado: só o '0' gravado (desligou de propósito) desliga. */
export function interpretarModoSimples(valor: string | null | undefined): boolean {
  return valor !== '0'
}

export function valorModoSimples(simples: boolean): string {
  return simples ? '1' : '0'
}
