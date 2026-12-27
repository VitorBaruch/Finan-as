/**
 * Estado dos cards recolhíveis de Configurações.
 *
 * Card extenso e de uso ocasional (segurança, família, titulares…)
 * nasce fechado: título, resumo curto e ícone de abrir. Quem abre ou
 * fecha deixa a escolha salva neste aparelho; a busca de
 * Configurações abre o card encontrado, mesmo que ele estivesse
 * fechado. Ação do dia a dia não entra aqui — sincronizar banco,
 * avisos e backup continuam visíveis.
 */

export const PREFIXO_CARD_RECOLHIVEL = 'financas-familiares:card-recolhivel:'

export function chaveCardRecolhivel(id: string): string {
  return `${PREFIXO_CARD_RECOLHIVEL}${id}`
}

/** Sem escolha salva, fechado. Só "aberto" abre. */
export function interpretarEstadoCard(valor: string | null | undefined): boolean {
  return valor === 'aberto'
}

export function valorEstadoCard(aberto: boolean): string {
  return aberto ? 'aberto' : 'fechado'
}

export function estadoInicialCards(
  ids: readonly string[],
  ler: (chave: string) => string | null,
): Record<string, boolean> {
  return Object.fromEntries(
    ids.map((id) => {
      try {
        return [id, interpretarEstadoCard(ler(chaveCardRecolhivel(id)))]
      } catch {
        return [id, false]
      }
    }),
  )
}

/** Busca/índice/link direto: o card encontrado abre, sem fechar os outros. */
export function abrirCardRecolhivel(
  estado: Record<string, boolean>,
  id: string,
): Record<string, boolean> {
  return estado[id] ? estado : { ...estado, [id]: true }
}

export function alternarCardRecolhivel(
  estado: Record<string, boolean>,
  id: string,
): Record<string, boolean> {
  return { ...estado, [id]: !estado[id] }
}
