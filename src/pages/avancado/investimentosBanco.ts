import {
  rotuloTipoInvestimento,
  type EmprestimoBanco,
  type FaturaBanco,
  type InvestimentoBanco,
} from '../../cloud/bancoConectado'
import {
  ROTULO_TIPO_INVESTIMENTO,
  type InvestimentoAvancado,
} from '../../domain/avancadoEstado'
import { diasEntre } from '../../domain/format'

/**
 * Lógica pura da tela Investimentos: une a posição do banco (Pluggy,
 * só leitura) com o cadastro manual (complemento) sem contar duas vezes.
 *
 * Regras:
 * - Posição do banco é patrimônio lido, nunca lançamento.
 * - Manual que parece ser a mesma posição do banco vira "possível
 *   duplicidade": sai do total combinado (o banco manda) até a pessoa
 *   remover o manual ou marcar que são investimentos diferentes.
 * - Só BRL entra nos totais em reais; outra moeda aparece na lista com
 *   a moeda dela e fica fora da soma (sem câmbio inventado).
 */

export type OrigemPosicao = 'banco' | 'manual'
export type CriterioAgrupamento = 'tipo' | 'instituicao' | 'objetivo'

export interface PosicaoUnificada {
  chave: string
  origem: OrigemPosicao
  nome: string
  tipoRotulo: string
  instituicao: string
  /** Objetivo anotado à mão (manual ou atribuído à posição do banco). */
  objetivo: string
  /** Valor de hoje em BRL; null quando a moeda não é BRL ou o banco não mandou. */
  valor: number | null
  /** Valor na moeda original (para exibir quando não é BRL). */
  valorOriginal: number | null
  moeda: string
  /** Lucro (banco) ou ganho atual − aplicado (manual), quando conhecido. */
  lucro: number | null
  vencimento: string
  banco?: InvestimentoBanco
  manual?: InvestimentoAvancado
  /** Manual suspeito de repetir uma posição do banco (fora do total). */
  duplicidadeDe?: InvestimentoBanco
}

export interface TotaisBanco {
  quantidade: number
  liquido: number
  /** Soma do bruto conhecido; `brutoParcial` = alguma posição sem bruto. */
  bruto: number | null
  brutoParcial: boolean
  lucro: number | null
  lucroParcial: boolean
  impostos: number | null
  /** Posições presentes fora de BRL (fora dos totais acima). */
  outrasMoedas: number
  encerradas: InvestimentoBanco[]
}

const cent = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100)
const reais = (c: number) => c / 100
export const ehBRL = (moeda: string) => !moeda || moeda.toUpperCase() === 'BRL'

/** Texto comparável: sem acento/caixa/pontuação, espaços únicos. */
export function normalizarTextoInvestimento(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

const PALAVRAS_GENERICAS = new Set([
  'cdb', 'lci', 'lca', 'fundo', 'fundos', 'investimento', 'investimentos',
  'aplicacao', 'renda', 'fixa', 'tesouro', 'direto', 'poupanca', 'conta',
  'banco', 'de', 'da', 'do', 'em', 'a', 'o',
])

function tokensSignificativos(texto: string): Set<string> {
  return new Set(
    normalizarTextoInvestimento(texto)
      .split(' ')
      .filter((t) => t.length >= 3 && !PALAVRAS_GENERICAS.has(t)),
  )
}

function valoresProximos(a: number, b: number): boolean {
  if (!(a > 0) || !(b > 0)) return false
  return Math.abs(a - b) <= Math.max(1, Math.max(a, b) * 0.02)
}

/**
 * O manual parece ser esta posição do banco?
 * - nome igual (normalizado) e valor próximo; ou
 * - código do banco citado no nome manual e valor próximo; ou
 * - nome bem parecido (tokens), mesma instituição e valor próximo.
 * Valor sozinho nunca basta (dois CDBs de R$ 1.000 são comuns).
 */
export function pareceMesmaPosicao(
  manual: InvestimentoAvancado,
  banco: InvestimentoBanco,
  instituicaoBanco: string,
): boolean {
  if (!banco.presente || !ehBRL(banco.moeda)) return false
  const valorBanco = banco.saldoLiquido
  if (valorBanco == null || !valoresProximos(manual.valorAtual, valorBanco)) return false

  const nomeManual = normalizarTextoInvestimento(manual.nome)
  const nomeBanco = normalizarTextoInvestimento(banco.nome)
  if (nomeManual && nomeManual === nomeBanco) return true

  const codigo = normalizarTextoInvestimento(banco.codigo ?? '')
  if (codigo.length >= 4 && nomeManual.split(' ').includes(codigo)) return true

  const tokensManual = tokensSignificativos(manual.nome)
  const tokensBanco = tokensSignificativos(banco.nome)
  if (tokensManual.size === 0 || tokensBanco.size === 0) return false
  const comuns = [...tokensManual].filter((t) => tokensBanco.has(t)).length
  const parecido = comuns >= 2 && comuns / Math.min(tokensManual.size, tokensBanco.size) >= 0.6
  if (!parecido) return false
  const instManual = normalizarTextoInvestimento(manual.instituicao)
  const instBanco = normalizarTextoInvestimento(instituicaoBanco || banco.emissor || '')
  // Sem instituição anotada no manual, nome parecido + valor próximo já avisa.
  return !instManual || !instBanco || instManual === instBanco ||
    instBanco.includes(instManual) || instManual.includes(instBanco)
}

export const chaveParDuplicidade = (manualId: string, bancoId: string) =>
  `${manualId}::${bancoId}`

/** Para cada manual, a posição do banco que ele parece repetir (se houver). */
export function detectarDuplicidades(
  manuais: InvestimentoAvancado[],
  banco: InvestimentoBanco[],
  instituicaoPorConexao: Record<string, string>,
  paresDistintos: string[] = [],
): Map<string, InvestimentoBanco> {
  const distintos = new Set(paresDistintos)
  const resultado = new Map<string, InvestimentoBanco>()
  for (const manual of manuais) {
    const achado = banco.find(
      (b) =>
        !distintos.has(chaveParDuplicidade(manual.id, b.id)) &&
        pareceMesmaPosicao(manual, b, instituicaoPorConexao[b.conexaoId] ?? ''),
    )
    if (achado) resultado.set(manual.id, achado)
  }
  return resultado
}

export function totaisBanco(investimentos: InvestimentoBanco[]): TotaisBanco {
  const presentes = investimentos.filter((i) => i.presente)
  const emBRL = presentes.filter((i) => ehBRL(i.moeda))
  const soma = (campo: (i: InvestimentoBanco) => number | null) => {
    const conhecidos = emBRL.filter((i) => campo(i) != null)
    return {
      valor: conhecidos.length
        ? reais(conhecidos.reduce((s, i) => s + cent(campo(i) as number), 0))
        : null,
      parcial: conhecidos.length < emBRL.length,
    }
  }
  const bruto = soma((i) => i.valorBruto)
  const lucro = soma((i) => i.lucro)
  const impostos = soma((i) => i.impostos)
  return {
    quantidade: presentes.length,
    liquido: reais(emBRL.reduce((s, i) => s + cent(i.saldoLiquido ?? 0), 0)),
    bruto: bruto.valor,
    brutoParcial: bruto.parcial,
    lucro: lucro.valor,
    lucroParcial: lucro.parcial,
    impostos: impostos.valor,
    outrasMoedas: presentes.length - emBRL.length,
    encerradas: investimentos.filter((i) => !i.presente),
  }
}

/** Posições do banco + manuais numa lista só, com origem marcada. */
export function unificarPosicoes(entrada: {
  banco: InvestimentoBanco[]
  manuais: InvestimentoAvancado[]
  instituicaoPorConexao: Record<string, string>
  /** Objetivo anotado à mão por id da posição do banco. */
  objetivosBanco: Record<string, string>
  duplicidades: Map<string, InvestimentoBanco>
}): PosicaoUnificada[] {
  const doBanco: PosicaoUnificada[] = entrada.banco
    .filter((i) => i.presente)
    .map((i) => ({
      chave: `banco:${i.id}`,
      origem: 'banco',
      nome: i.nome || 'Investimento',
      tipoRotulo: rotuloTipoInvestimento(i.tipoPluggy),
      instituicao:
        entrada.instituicaoPorConexao[i.conexaoId] || i.emissor || 'Banco conectado',
      objetivo: entrada.objetivosBanco[i.id]?.trim() || '',
      valor: ehBRL(i.moeda) ? i.saldoLiquido : null,
      valorOriginal: i.saldoLiquido,
      moeda: i.moeda || 'BRL',
      lucro: ehBRL(i.moeda) ? i.lucro : null,
      vencimento: i.dataVencimento?.slice(0, 10) ?? '',
      banco: i,
    }))
  const manuais: PosicaoUnificada[] = entrada.manuais.map((m) => ({
    chave: `manual:${m.id}`,
    origem: 'manual',
    nome: m.nome || 'Sem nome',
    tipoRotulo: ROTULO_TIPO_INVESTIMENTO[m.tipo] ?? m.tipo,
    instituicao: m.instituicao?.trim() || 'Sem instituição',
    objetivo: m.objetivo?.trim() || '',
    valor: m.valorAtual,
    valorOriginal: m.valorAtual,
    moeda: 'BRL',
    lucro: Math.round((m.valorAtual - m.valorAplicado) * 100) / 100,
    vencimento: m.vencimento || '',
    manual: m,
    duplicidadeDe: entrada.duplicidades.get(m.id),
  }))
  return [...doBanco, ...manuais].sort(
    (a, b) => (b.valor ?? b.valorOriginal ?? 0) - (a.valor ?? a.valorOriginal ?? 0),
  )
}

/** Posições que entram no total combinado (sem duplicidade suspeita). */
export function posicoesContadas(posicoes: PosicaoUnificada[]): PosicaoUnificada[] {
  return posicoes.filter((p) => !p.duplicidadeDe)
}

export function totalCombinado(posicoes: PosicaoUnificada[]): {
  total: number
  banco: number
  manual: number
  manualForaPorDuplicidade: number
} {
  let bancoCent = 0
  let manualCent = 0
  let foraCent = 0
  for (const p of posicoes) {
    if (p.valor == null) continue
    if (p.duplicidadeDe) foraCent += cent(p.valor)
    else if (p.origem === 'banco') bancoCent += cent(p.valor)
    else manualCent += cent(p.valor)
  }
  return {
    total: reais(bancoCent + manualCent),
    banco: reais(bancoCent),
    manual: reais(manualCent),
    manualForaPorDuplicidade: reais(foraCent),
  }
}

function rotuloGrupo(p: PosicaoUnificada, criterio: CriterioAgrupamento): string {
  if (criterio === 'tipo') return p.tipoRotulo
  if (criterio === 'instituicao') return p.instituicao || 'Sem instituição'
  return p.objetivo || 'Sem objetivo'
}

export interface GrupoPosicoes {
  rotulo: string
  total: number
  percentual: number
  posicoes: PosicaoUnificada[]
}

/** Agrupa as posições contadas; duplicidade suspeita fica fora do grupo. */
export function agruparPosicoes(
  posicoes: PosicaoUnificada[],
  criterio: CriterioAgrupamento,
): GrupoPosicoes[] {
  const contadas = posicoesContadas(posicoes)
  const totalCent = contadas.reduce((s, p) => s + cent(p.valor ?? 0), 0)
  const mapa = new Map<string, PosicaoUnificada[]>()
  for (const p of contadas) {
    const rotulo = rotuloGrupo(p, criterio)
    mapa.set(rotulo, [...(mapa.get(rotulo) ?? []), p])
  }
  return [...mapa.entries()]
    .map(([rotulo, lista]) => {
      const grupoCent = lista.reduce((s, p) => s + cent(p.valor ?? 0), 0)
      return {
        rotulo,
        total: reais(grupoCent),
        percentual: totalCent > 0 ? Math.round((grupoCent / totalCent) * 1000) / 10 : 0,
        posicoes: lista,
      }
    })
    .sort((a, b) => b.total - a.total)
}

/** Fatias de alocação no formato do ListaFatias da tela. */
export function alocacao(
  posicoes: PosicaoUnificada[],
  criterio: CriterioAgrupamento,
): { rotulo: string; valorAtual: number; percentual: number }[] {
  return agruparPosicoes(posicoes, criterio).map((g) => ({
    rotulo: g.rotulo,
    valorAtual: g.total,
    percentual: g.percentual,
  }))
}

export interface VencimentoCombinado {
  posicao: PosicaoUnificada
  diasParaVencer: number
}

/** Vencimentos (banco + manual) já vencidos ou dentro da janela. */
export function vencimentosCombinados(
  posicoes: PosicaoUnificada[],
  hoje: string,
  diasJanela = 180,
): VencimentoCombinado[] {
  return posicoesContadas(posicoes)
    .filter((p) => p.vencimento)
    .map((posicao) => ({
      posicao,
      diasParaVencer: diasEntre(hoje, posicao.vencimento),
    }))
    .filter((v) => v.diasParaVencer <= diasJanela)
    .sort((a, b) => a.diasParaVencer - b.diasParaVencer)
}

/** Rótulo simples do movimento que o banco mandou. */
export function rotuloMovimentoInvestimento(tipoPluggy: string): string {
  const t = tipoPluggy.toUpperCase()
  if (/(BUY|PURCHASE|APPLICATION|APLICACAO|SUBSCRIPTION)/.test(t)) return 'Aplicação'
  if (/(SELL|SALE|REDEMPTION|RESGATE|WITHDRAW)/.test(t)) return 'Resgate'
  if (/(DIVIDEND|PROVENTO|JCP|INTEREST|RENDIMENTO|YIELD)/.test(t)) return 'Provento'
  if (/(FEE|TAX|IMPOSTO|TAXA)/.test(t)) return 'Taxa/imposto'
  if (/(TRANSFER|TRANSFERENCIA)/.test(t)) return 'Transferência'
  return tipoPluggy ? tipoPluggy.replaceAll('_', ' ').toLowerCase() : 'Movimento'
}

export interface FaturaProxima {
  fatura: FaturaBanco
  /** Negativo = já venceu. Null sem vencimento. */
  diasParaVencer: number | null
  vencida: boolean
}

/**
 * Faturas não pagas, vencidas primeiro e depois a mais próxima.
 * O status gravado pode estar velho (sync diária): vencida é derivada
 * da data de hoje, não só do campo.
 */
export function faturasProximas(
  faturas: FaturaBanco[],
  hoje: string,
  limite = 4,
): FaturaProxima[] {
  return faturas
    .filter((f) => !f.paga)
    .map((fatura) => {
      const dias = fatura.vencimento
        ? diasEntre(hoje, fatura.vencimento.slice(0, 10))
        : null
      return { fatura, diasParaVencer: dias, vencida: dias != null && dias < 0 }
    })
    .sort((a, b) => {
      if (a.diasParaVencer == null) return 1
      if (b.diasParaVencer == null) return -1
      return a.diasParaVencer - b.diasParaVencer
    })
    .slice(0, limite)
}

export interface ResumoEmprestimosBanco {
  quantidade: number
  /** Soma só dos que informam saldo; null quando o banco não mandou nenhum. */
  saldoDevedor: number | null
  /** Quantos vieram sem saldo devedor (não é zero: é dado não compartilhado). */
  semSaldo: number
  /** Parcela somada dos que informam valor (null se nenhum informa). */
  parcelasMensais: number | null
  proximoVencimento: string | null
  lista: EmprestimoBanco[]
}

export function resumirEmprestimosBanco(
  emprestimos: EmprestimoBanco[],
): ResumoEmprestimosBanco {
  const lista = emprestimos
    .filter((e) => e.presente)
    .sort((a, b) => (b.saldoDevedor ?? 0) - (a.saldoDevedor ?? 0))
  const emBRL = lista.filter((e) => ehBRL(e.moeda))
  const comSaldo = emBRL.filter((e) => e.saldoDevedor != null)
  const comParcela = emBRL.filter((e) => e.valorParcela != null)
  const vencimentos = lista
    .map((e) => e.proximoVencimento?.slice(0, 10))
    .filter((v): v is string => Boolean(v))
    .sort()
  return {
    quantidade: lista.length,
    saldoDevedor: comSaldo.length
      ? reais(comSaldo.reduce((s, e) => s + cent(e.saldoDevedor as number), 0))
      : null,
    semSaldo: lista.filter((e) => e.saldoDevedor == null).length,
    parcelasMensais: comParcela.length
      ? reais(comParcela.reduce((s, e) => s + cent(e.valorParcela as number), 0))
      : null,
    proximoVencimento: vencimentos[0] ?? null,
    lista,
  }
}
