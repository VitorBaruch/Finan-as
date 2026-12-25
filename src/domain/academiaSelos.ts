import { AULAS } from './academiaConteudo'

export interface SeloCfo {
  id: string
  titulo: string
  descricao: string
  conquistado: boolean
}

/** Selos de conquista da Academia CFO — cada um exige ter concluído um conjunto específico de aulas. */
export function calcularSelosCfo(slugsConcluidos: Set<string>): SeloCfo[] {
  const cacadorDeJuros = slugsConcluidos.has('rotativo-do-cartao') && slugsConcluidos.has('sair-do-rotativo')
  const analistaDeCaixa = slugsConcluidos.has('reserva-de-emergencia') && slugsConcluidos.has('orcamento-por-categoria')
  const mestreDoOrcamento = AULAS.every((a) => slugsConcluidos.has(a.slug))

  return [
    {
      id: 'cacador-de-juros',
      titulo: 'Caçador de Juros',
      descricao: 'Concluiu as aulas sobre o rotativo do cartão e como sair dele.',
      conquistado: cacadorDeJuros,
    },
    {
      id: 'analista-de-caixa',
      titulo: 'Analista de Caixa',
      descricao: 'Concluiu as aulas de reserva de emergência e orçamento por categoria.',
      conquistado: analistaDeCaixa,
    },
    {
      id: 'mestre-do-orcamento',
      titulo: 'Mestre do Orçamento',
      descricao: `Concluiu toda a trilha da Academia CFO (${AULAS.length} de ${AULAS.length} aulas).`,
      conquistado: mestreDoOrcamento,
    },
  ]
}
