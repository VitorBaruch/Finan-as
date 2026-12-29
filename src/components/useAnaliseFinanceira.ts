import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import { cacarVazamentos } from '../domain/cacaVazamentos'
import { detectarPareamentosContas, filtrarParesVisiveisPara, paresConfirmadosDasTags } from '../domain/pareamentoContas'
import { hojeISO } from '../domain/format'

export const CHAVE_LIMITES_CARTAO = 'financas-familia:limites-cartao'

export function lerLimitesCartao(): Record<number, number> {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_LIMITES_CARTAO) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(
      Object.entries(bruto)
        .map(([id, valor]) => [Number(id), Number(valor)])
        .filter(([id, valor]) => Number.isFinite(id) && Number.isFinite(valor) && valor > 0),
    )
  } catch {
    return {}
  }
}

export function salvarLimiteCartao(contaId: number, valor: number | null) {
  const limites = lerLimitesCartao()
  if (valor && valor > 0) limites[contaId] = valor
  else delete limites[contaId]
  try {
    localStorage.setItem(CHAVE_LIMITES_CARTAO, JSON.stringify(limites))
  } catch {
    // Vale só nesta visita quando o navegador bloqueia armazenamento.
  }
  return limites
}

/** Uma leitura só para Assinaturas, Cartões, Caça-vazamentos, Hoje e widgets. */
export function useAnaliseFinanceira() {
  const { usuario, demonstracao } = useAuthNuvem()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), [])
  const metas = useLiveQuery(() => db.metas.toArray(), [])
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), [])
  const titulares = useLiveQuery(() => db.titulares.toArray(), [])
  const carregando = !contas || !categorias || !lancamentos || !recorrentes || !orcamentos || !metas || !regras || !titulares

  return useMemo(() => {
    const dados = {
      contas: contas ?? [],
      categorias: categorias ?? [],
      lancamentos: lancamentos ?? [],
      recorrentes: recorrentes ?? [],
      orcamentos: orcamentos ?? [],
      metas: metas ?? [],
      regras: regras ?? [],
      titulares: titulares ?? [],
    }
    const limitesReais = lerLimitesCartao()
    const limitesCentavos = Object.fromEntries(
      Object.entries(limitesReais).map(([id, valor]) => [id, Math.round(valor * 100)]),
    )
    const analise = cacarVazamentos({
      ...dados,
      hoje: hojeISO(),
      limitesCentavosPorContaId: limitesCentavos,
    })
    const nomesTitulares = dados.titulares.map((t) => t.nome)
    const pareamentoBruto = detectarPareamentosContas(dados.lancamentos, dados.contas, {
      titulares: nomesTitulares,
    })
    const pareamento = usuario
      ? {
          ...pareamentoBruto,
          candidatos: filtrarParesVisiveisPara(pareamentoBruto.candidatos, usuario.id),
          ambiguos: filtrarParesVisiveisPara(pareamentoBruto.ambiguos, usuario.id),
          selecionados: filtrarParesVisiveisPara(pareamentoBruto.selecionados, usuario.id),
        }
      : pareamentoBruto
    return {
      ...dados,
      carregando,
      usuario,
      demonstracao,
      limitesReais,
      analise,
      assinaturas: analise.assinaturas,
      contasEsperadas: analise.contasEsperadas,
      centralCartoes: analise.centralCartoes,
      frescor: analise.frescor,
      pareamento,
      paresConfirmados: paresConfirmadosDasTags(dados.lancamentos),
    }
  }, [contas, categorias, lancamentos, recorrentes, orcamentos, metas, regras, titulares, carregando, usuario, demonstracao])
}
