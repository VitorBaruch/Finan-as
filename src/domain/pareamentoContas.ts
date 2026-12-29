import { arredondarCentavos } from './dinheiro'
import {
  detectarAutoTransferencias,
  descricaoNucleo,
  ehMovimentoEntrePessoas,
  naturezaEntrePessoas,
  normalizarNome,
  pessoaCorrespondeTitular,
  pessoaDoPix,
} from './revisaoDados'
import type { ContaFinanceira, Lancamento, StatusLancamento } from './types'

/**
 * Pareamento entre contas próprias (plano 1.4.0, frente 3).
 *
 * Problema: mover dinheiro entre duas contas da própria família costuma
 * entrar no extrato como uma DESPESA na conta de origem e uma RECEITA na
 * conta de destino. Sem parear, o mês infla receita e despesa pelo mesmo
 * valor e o Pix ainda pode ser lido como acerto entre pessoas.
 *
 * Princípios deste módulo (domínio puro, sem tela/banco/rede):
 * - Detecção é só leitura e sugestão explicável: nada é alterado, apagado
 *   ou confirmado automaticamente. Ambiguidade é marcada, nunca chutada.
 * - Confirmação devolve um PLANO puro (alterações/tags ou um lançamento de
 *   transferência + ids a excluir) para a tela aplicar com confirmação
 *   específica da pessoa. Sem confirmação, os originais ficam intactos.
 * - Modo padrão 'tags': os dois lançamentos originais são preservados e só
 *   ganham tags sincronizáveis e reversíveis. O saldo já está certo nesse
 *   modo (despesa tira da origem, receita põe no destino) e nenhum
 *   lançamento novo é criado, então não há dupla contagem de saldo. Para
 *   ficar fora de receita/despesa/acerto, quem soma deve usar
 *   `entraEmReceitaDespesaOuAcerto` / `ehMovimentoInternoOuEntrePessoas`
 *   (integração nas telas/relatórios é da frente de UX).
 * - Modo 'transferencia': devolve UM lançamento `transferencia`
 *   origem→destino e os ids dos dois originais para excluir, tudo num
 *   plano atômico. Aplicado por inteiro, o saldo por conta é idêntico ao
 *   dos originais e a transferência já fica fora de receita/despesa/acerto
 *   nas regras atuais. Aplicar só metade duplicaria saldo — por isso o
 *   plano carrega `requerAplicacaoAtomica: true` e os snapshots originais
 *   para desfazer.
 * - Aprendizado de caminho contaOrigem→contaDestino mora nas próprias
 *   tags dos lançamentos confirmados (sincroniza, sem migração) e também
 *   pode vir por parâmetro. Desfazer remove as tags e, com isso, a
 *   contribuição daquele par ao aprendizado.
 * - Privacidade: candidato que toca conta/lançamento privado é marcado
 *   (`contemPrivado`, `privadoDe`) para a UI filtrar por usuário com
 *   `parVisivelPara`/`filtrarParesVisiveisPara` antes de mostrar.
 */

export type PapelPareamento = 'saida' | 'entrada' | 'transferencia'
export type NivelConfiancaPareamento = 'alta' | 'media' | 'baixa'

export interface CaminhoContasAprendido {
  contaOrigemId: number
  contaDestinoId: number
  /** Quantas confirmações desse caminho já houve (≥ 1 para valer). */
  confirmacoes: number
  /** Pares confirmados que ensinaram o caminho (quando veio das tags). */
  parIds?: string[]
}

export interface OpcoesPareamentoContas {
  /**
   * Janela temporal simétrica em dias (|entrada - saída|). Atalho que
   * define antes/depois de uma vez; `janelaDiasAntes`/`janelaDiasDepois`
   * têm precedência quando informados.
   */
  janelaDias?: number
  /** Quantos dias a entrada pode aparecer ANTES da saída (postagem). Padrão: 1. */
  janelaDiasAntes?: number
  /** Quantos dias a entrada pode aparecer DEPOIS da saída. Padrão: 3. */
  janelaDiasDepois?: number
  /** Titulares da família, para reconhecer contraparte própria no Pix. */
  titulares?: string[]
  /** Caminhos origem→destino já confirmados antes (aprendizado por parâmetro). */
  caminhosAprendidos?: readonly CaminhoContasAprendido[]
  /**
   * Aprender também das tags dos lançamentos recebidos (padrão: true).
   * Parâmetro e tags são combinados pelo MAIOR número de confirmações,
   * nunca somados, para o mesmo aprendizado não contar duas vezes quando
   * quem chama passa o que extraiu das tags.
   */
  aprenderDasTags?: boolean
  /** Incluir pares previstos+previstos (nunca mistura com realizado). Padrão: false. */
  incluirPrevistos?: boolean
  /** Incluir contas arquivadas (histórico continua sendo conta própria). Padrão: true. */
  incluirArquivadas?: boolean
  /** Confiança mínima (0–100) para um par virar candidato. Padrão: 50. */
  confiancaMinima?: number
  /** Diferença de confiança até a qual um concorrente torna o par ambíguo. Padrão: 10. */
  margemAmbiguidade?: number
  /** Confiança mínima para a seleção automática de não conflitantes. Padrão: 75. */
  confiancaMinimaSelecao?: number
}

export interface MotivoPareamento {
  codigo: string
  texto: string
  /** Pontos somados à confiança (negativo = evidência contra). */
  pontos: number
}

export interface CandidatoPareamento {
  /** Determinístico a partir dos ids: `${saidaId}-${entradaId}`. */
  id: string
  saida: Lancamento
  entrada: Lancamento
  contaOrigem: ContaFinanceira
  contaDestino: ContaFinanceira
  valor: number
  valorCentavos: number
  /** entrada.data - saida.data, em dias (negativo = entrada postou antes). */
  diferencaDias: number
  /** 0–99. Nunca 100: pareamento é sugestão para a pessoa confirmar. */
  confianca: number
  nivelConfianca: NivelConfiancaPareamento
  motivos: MotivoPareamento[]
  /**
   * Há outro candidato disputando a mesma saída ou a mesma entrada com
   * confiança parecida: a pessoa precisa escolher, o app não chuta.
   */
  ambiguo: boolean
  /** Ids dos candidatos que disputam um dos dois lançamentos. */
  candidatosConcorrentes: string[]
  contraparteSaida: string | null
  contraparteEntrada: string | null
  caminhoAprendido: boolean
  confirmacoesCaminho: number
  /** Toca conta ou lançamento privado: a UI deve filtrar por usuário. */
  contemPrivado: boolean
  contemContaPrivada: boolean
  /** Logins (auth) donos do privado envolvido; vazio = nada privado. */
  privadoDe: string[]
}

export interface ResultadoPareamentoContas {
  candidatos: CandidatoPareamento[]
  /** Subconjunto ambíguo (precisa de escolha da pessoa). */
  ambiguos: CandidatoPareamento[]
  /**
   * Pares não conflitantes e sem ambiguidade, prontos para a pessoa
   * confirmar em lote — ainda assim só sugestão, nada aplicado.
   */
  selecionados: CandidatoPareamento[]
}

/** Referência mínima de um par (um candidato satisfaz esta forma). */
export interface ReferenciaPareamento {
  saida: Lancamento
  entrada: Lancamento
  contaOrigem?: ContaFinanceira
  contaDestino?: ContaFinanceira
}

// ---------------------------------------------------------------------------
// Tags sincronizáveis e reversíveis
// ---------------------------------------------------------------------------

export const TAG_PAREAMENTO_CONTAS = 'pareamento-contas'
const PREFIXO_TAG_PAR = 'pareamento:'
const PREFIXO_TAG_PAPEL = 'pareamento-papel:'
const PREFIXO_TAG_CAMINHO = 'pareamento-caminho:'
const PREFIXO_TAG_CONTRAPARTE = 'pareamento-com:'
const PREFIXO_TAG_ORIGENS = 'pareamento-origens:'

export function idPareamento(saidaId: number, entradaId: number): string {
  return `${saidaId}-${entradaId}`
}

export function tagPareamento(parId: string): string {
  return `${PREFIXO_TAG_PAR}${parId}`
}

export function tagPapelPareamento(papel: PapelPareamento): string {
  return `${PREFIXO_TAG_PAPEL}${papel}`
}

/** Caminho aprendido, gravado nos dois lados: sincroniza e desfaz junto. */
export function tagCaminhoPareamento(contaOrigemId: number, contaDestinoId: number): string {
  return `${PREFIXO_TAG_CAMINHO}${contaOrigemId}-${contaDestinoId}`
}

export function tagContrapartePareamento(lancamentoId: number): string {
  return `${PREFIXO_TAG_CONTRAPARTE}${lancamentoId}`
}

function ehTagPareamento(tag: string): boolean {
  return (
    tag === TAG_PAREAMENTO_CONTAS ||
    tag.startsWith(PREFIXO_TAG_PAR) ||
    tag.startsWith(PREFIXO_TAG_PAPEL) ||
    tag.startsWith(PREFIXO_TAG_CAMINHO) ||
    tag.startsWith(PREFIXO_TAG_CONTRAPARTE) ||
    tag.startsWith(PREFIXO_TAG_ORIGENS)
  )
}

/** Remove só as tags de pareamento, preservando as demais na ordem. */
export function removerTagsPareamento(tags: readonly string[] | undefined): string[] {
  return [...new Set((tags ?? []).filter((t) => !ehTagPareamento(t)))]
}

export interface InfoPareamento {
  parId: string
  saidaId: number
  entradaId: number
  papel: PapelPareamento | null
  contaOrigemId: number | null
  contaDestinoId: number | null
  contraparteId: number | null
}

function parseParId(texto: string): { saidaId: number; entradaId: number } | null {
  const m = texto.match(/^(\d+)-(\d+)$/)
  if (!m) return null
  return { saidaId: Number(m[1]), entradaId: Number(m[2]) }
}

/** Lê o pareamento confirmado das tags; null se não há par válido gravado. */
export function infoPareamento(lancamento: Lancamento): InfoPareamento | null {
  const tags = lancamento.tags ?? []
  const tagPar = tags.find((t) => t.startsWith(PREFIXO_TAG_PAR))
  if (!tagPar) return null
  const par = parseParId(tagPar.slice(PREFIXO_TAG_PAR.length))
  if (!par) return null
  const papelBruto = tags.find((t) => t.startsWith(PREFIXO_TAG_PAPEL))?.slice(PREFIXO_TAG_PAPEL.length)
  const papel: PapelPareamento | null =
    papelBruto === 'saida' || papelBruto === 'entrada' || papelBruto === 'transferencia'
      ? papelBruto
      : null
  const caminho = parseParId(
    tags.find((t) => t.startsWith(PREFIXO_TAG_CAMINHO))?.slice(PREFIXO_TAG_CAMINHO.length) ?? '',
  )
  const contraparteBruta = tags
    .find((t) => t.startsWith(PREFIXO_TAG_CONTRAPARTE))
    ?.slice(PREFIXO_TAG_CONTRAPARTE.length)
  const contraparteId =
    contraparteBruta != null && /^\d+$/.test(contraparteBruta) ? Number(contraparteBruta) : null
  return {
    parId: idPareamento(par.saidaId, par.entradaId),
    saidaId: par.saidaId,
    entradaId: par.entradaId,
    papel,
    contaOrigemId: caminho?.saidaId ?? null,
    contaDestinoId: caminho?.entradaId ?? null,
    contraparteId,
  }
}

/**
 * Lançamento já confirmado como metade de um pareamento entre contas
 * próprias. É o predicado que tira o par de receita/despesa/acerto.
 */
export function ehPareamentoContasConfirmado(lancamento: Lancamento): boolean {
  const tags = lancamento.tags ?? []
  return tags.includes(TAG_PAREAMENTO_CONTAS) || infoPareamento(lancamento) != null
}

/**
 * Tags novas ao confirmar, preservando as tags alheias e substituindo
 * qualquer marcação de pareamento anterior deste lançamento.
 */
export function tagsConfirmacaoPareamento(
  lancamento: Lancamento,
  par: ReferenciaPareamento,
  papel: PapelPareamento,
): string[] {
  const parId = idPareamento(par.saida.id ?? 0, par.entrada.id ?? 0)
  const tags = [
    ...removerTagsPareamento(lancamento.tags),
    TAG_PAREAMENTO_CONTAS,
    tagPareamento(parId),
    tagPapelPareamento(papel),
    tagCaminhoPareamento(par.saida.contaId, par.entrada.contaId),
  ]
  if (papel === 'saida' && par.entrada.id != null) tags.push(tagContrapartePareamento(par.entrada.id))
  if (papel === 'entrada' && par.saida.id != null) tags.push(tagContrapartePareamento(par.saida.id))
  if (papel === 'transferencia') tags.push(`${PREFIXO_TAG_ORIGENS}${parId}`)
  return [...new Set(tags)]
}

/**
 * Aprendizado extraído das tags: cada par confirmado conta UMA vez por
 * caminho, mesmo com a tag gravada nos dois lançamentos (e conta mesmo
 * se só um lado já sincronizou). Par com caminho conflitante entre os
 * lados é ignorado — dado inconsistente não ensina nada.
 */
export function aprenderCaminhosPareamento(
  lancamentos: readonly Lancamento[],
): CaminhoContasAprendido[] {
  const porPar = new Map<string, { contaOrigemId: number; contaDestinoId: number } | 'conflito'>()
  for (const l of lancamentos) {
    const info = infoPareamento(l)
    if (!info || info.contaOrigemId == null || info.contaDestinoId == null) continue
    const atual = porPar.get(info.parId)
    const caminho = { contaOrigemId: info.contaOrigemId, contaDestinoId: info.contaDestinoId }
    if (atual == null) porPar.set(info.parId, caminho)
    else if (
      atual !== 'conflito' &&
      (atual.contaOrigemId !== caminho.contaOrigemId || atual.contaDestinoId !== caminho.contaDestinoId)
    ) {
      porPar.set(info.parId, 'conflito')
    }
  }
  const porCaminho = new Map<string, CaminhoContasAprendido>()
  for (const [parId, caminho] of porPar) {
    if (caminho === 'conflito') continue
    const chave = `${caminho.contaOrigemId}->${caminho.contaDestinoId}`
    const atual = porCaminho.get(chave) ?? { ...caminho, confirmacoes: 0, parIds: [] }
    atual.confirmacoes += 1
    atual.parIds = [...(atual.parIds ?? []), parId]
    porCaminho.set(chave, atual)
  }
  return [...porCaminho.values()].sort(
    (a, b) => a.contaOrigemId - b.contaOrigemId || a.contaDestinoId - b.contaDestinoId,
  )
}

/** Alias descritivo de `aprenderCaminhosPareamento`. */
export const caminhosAprendidosDasTags = aprenderCaminhosPareamento

export interface ParConfirmadoDasTags {
  parId: string
  saida: Lancamento | null
  entrada: Lancamento | null
  transferencia: Lancamento | null
  /** Os dois lados (ou a transferência única) estão presentes. */
  completo: boolean
  contaOrigemId: number | null
  contaDestinoId: number | null
}

/** Reconstrói os pares já confirmados a partir das tags (para UI/desfazer). */
export function paresConfirmadosDasTags(
  lancamentos: readonly Lancamento[],
): ParConfirmadoDasTags[] {
  const porPar = new Map<string, ParConfirmadoDasTags>()
  for (const l of lancamentos) {
    const info = infoPareamento(l)
    if (!info) continue
    const atual =
      porPar.get(info.parId) ??
      {
        parId: info.parId,
        saida: null,
        entrada: null,
        transferencia: null,
        completo: false,
        contaOrigemId: info.contaOrigemId,
        contaDestinoId: info.contaDestinoId,
      }
    if (info.papel === 'transferencia' || l.tipo === 'transferencia') atual.transferencia = l
    else if (info.papel === 'saida' || l.id === info.saidaId) atual.saida = l
    else if (info.papel === 'entrada' || l.id === info.entradaId) atual.entrada = l
    if (atual.contaOrigemId == null) atual.contaOrigemId = info.contaOrigemId
    if (atual.contaDestinoId == null) atual.contaDestinoId = info.contaDestinoId
    porPar.set(info.parId, atual)
  }
  return [...porPar.values()]
    .map((p) => ({ ...p, completo: p.transferencia != null || (p.saida != null && p.entrada != null) }))
    .sort((a, b) => a.parId.localeCompare(b.parId))
}

// ---------------------------------------------------------------------------
// Fora de receita/despesa/acerto, sem duplicar saldo
// ---------------------------------------------------------------------------

/**
 * Movimento que NÃO é receita/despesa nova nem acerto entre pessoas:
 * transferência, acerto/empréstimo/devolução classificado e pareamento
 * entre contas próprias confirmado. Quem soma receita, despesa ou acerto
 * deve excluir estes lançamentos.
 */
export function ehMovimentoInternoOuEntrePessoas(lancamento: Lancamento): boolean {
  return (
    lancamento.tipo === 'transferencia' ||
    ehMovimentoEntrePessoas(lancamento) ||
    ehPareamentoContasConfirmado(lancamento)
  )
}

/** O lançamento entra nas somas de receita, despesa ou acerto? */
export function entraEmReceitaDespesaOuAcerto(lancamento: Lancamento): boolean {
  return !ehMovimentoInternoOuEntrePessoas(lancamento)
}

export function lancamentosParaReceitaDespesaEAcerto(
  lancamentos: readonly Lancamento[],
): Lancamento[] {
  return lancamentos.filter(entraEmReceitaDespesaOuAcerto)
}

export interface TotaisSemPareamento {
  receitas: number
  despesas: number
  resultado: number
  /** Quantos lançamentos de pareamento confirmado ficaram fora das somas. */
  excluidosPareamento: number
}

/**
 * Totais de receita/despesa já sem pareamento entre contas próprias (e sem
 * transferência/acerto/empréstimo), em centavos exatos.
 */
export function totaisReceitaDespesaSemPareamento(
  lancamentos: readonly Lancamento[],
  opcoes: { mes?: string; status?: StatusLancamento } = {},
): TotaisSemPareamento {
  const status = opcoes.status ?? 'realizado'
  let receitasCentavos = 0
  let despesasCentavos = 0
  let excluidosPareamento = 0
  for (const l of lancamentos) {
    if (l.status !== status) continue
    if (opcoes.mes && !l.data.startsWith(opcoes.mes)) continue
    if (ehPareamentoContasConfirmado(l)) {
      excluidosPareamento += 1
      continue
    }
    if (!entraEmReceitaDespesaOuAcerto(l)) continue
    const centavos = Math.round(l.valor * 100)
    if (l.tipo === 'receita') receitasCentavos += centavos
    else if (l.tipo === 'despesa') despesasCentavos += centavos
  }
  return {
    receitas: receitasCentavos / 100,
    despesas: despesasCentavos / 100,
    resultado: (receitasCentavos - despesasCentavos) / 100,
    excluidosPareamento,
  }
}

/**
 * Efeito do par no saldo de cada conta: sai da origem, entra no destino,
 * total zero. É o mesmo efeito dos dois originais e o da transferência
 * única do modo 'transferencia' — confirmar nunca duplica saldo.
 */
export function efeitoPareamentoNoSaldo(par: ReferenciaPareamento): {
  contaOrigemId: number
  contaDestinoId: number
  efeitoOrigemCentavos: number
  efeitoDestinoCentavos: number
  efeitoTotalCentavos: number
} {
  const centavos = Math.round(par.saida.valor * 100)
  return {
    contaOrigemId: par.saida.contaId,
    contaDestinoId: par.entrada.contaId,
    efeitoOrigemCentavos: -centavos,
    efeitoDestinoCentavos: centavos,
    efeitoTotalCentavos: 0,
  }
}

// ---------------------------------------------------------------------------
// Privacidade para a UI filtrar
// ---------------------------------------------------------------------------

/**
 * O par pode ser mostrado para este login? Par que toca privado de outro
 * usuário nunca aparece; sem login, só par sem nada privado.
 */
export function parVisivelPara(
  par: Pick<CandidatoPareamento, 'privadoDe'>,
  usuarioId: string | null | undefined,
): boolean {
  return par.privadoDe.every((dono) => dono === usuarioId)
}

export function filtrarParesVisiveisPara(
  candidatos: readonly CandidatoPareamento[],
  usuarioId: string | null | undefined,
): CandidatoPareamento[] {
  return candidatos.filter((c) => parVisivelPara(c, usuarioId))
}

// ---------------------------------------------------------------------------
// Detecção
// ---------------------------------------------------------------------------

function centavosExatos(valor: number): number | null {
  if (!Number.isFinite(valor) || valor <= 0) return null
  const centavos = Math.round(valor * 100)
  // Valor com fração de centavo não é dinheiro de extrato: fora do pareamento.
  if (Math.abs(valor * 100 - centavos) > 1e-6) return null
  return centavos
}

/** Dias desde a época para uma data yyyy-MM-dd válida; null se inválida. */
function diaDaData(data: string): number | null {
  const m = String(data ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const ms = Date.UTC(ano, mes - 1, dia)
  const d = new Date(ms)
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  return Math.round(ms / 86400000)
}

function titularEfetivoDaConta(
  lancamento: Lancamento,
  conta: ContaFinanceira | undefined,
): string | undefined {
  const nome = (lancamento.titular?.trim() || conta?.titular?.trim() || '').trim()
  if (!nome || normalizarNome(nome) === 'casal') return undefined
  return nome
}

function correspondeAAlgumTitular(pessoa: string, titulares: readonly (string | undefined)[]): boolean {
  return titulares.some((t) => t != null && pessoaCorrespondeTitular(pessoa, t))
}

const RE_TRANSFERENCIA =
  /\b(pix|transferencia|ted|doc|resgate|aplicacao|deposito|saque|aporte)\b/
const RE_NAO_TRANSFERENCIA =
  /\b(compra|salario|proventos|folha de pagamento|boleto|aluguel|condominio|fatura|cartao de credito)\b/

function descricaoDeTransferencia(lancamento: Lancamento): boolean {
  return RE_TRANSFERENCIA.test(normalizarNome(lancamento.descricao))
}

function descricaoContraTransferencia(lancamento: Lancamento): boolean {
  const texto = normalizarNome(lancamento.descricao)
  // "Pagamento de fatura" é transferência para o cartão nas regras atuais;
  // só pesa contra quando não há sinal nenhum de transferência.
  return RE_NAO_TRANSFERENCIA.test(texto) && !descricaoDeTransferencia(lancamento)
}

type ClasseContraparte = 'esperada' | 'propria' | 'familia' | 'terceiro' | 'desconhecida'

function classificarContraparte(
  pessoa: string | null,
  titularesEsperados: readonly (string | undefined)[],
  outraContraparte: string | null,
  titularesConhecidos: readonly string[],
): ClasseContraparte {
  if (!pessoa) return 'desconhecida'
  if (correspondeAAlgumTitular(pessoa, titularesEsperados)) return 'esperada'
  // Mesmo nome dos dois lados (Pix para si mesmo), mesmo sem cadastro.
  if (
    outraContraparte &&
    (pessoaCorrespondeTitular(pessoa, outraContraparte) ||
      pessoaCorrespondeTitular(outraContraparte, pessoa))
  ) {
    return 'propria'
  }
  if (correspondeAAlgumTitular(pessoa, titularesConhecidos)) return 'familia'
  return 'terceiro'
}

function nivelDaConfianca(confianca: number): NivelConfiancaPareamento {
  if (confianca >= 80) return 'alta'
  if (confianca >= 55) return 'media'
  return 'baixa'
}

function inteiroLimitado(valor: number | undefined, padrao: number, min: number, max: number): number {
  if (valor == null || !Number.isFinite(valor)) return padrao
  return Math.min(max, Math.max(min, Math.floor(valor)))
}

/**
 * Detecta pares saída (despesa) / entrada (receita) de mesmo valor em
 * centavos entre contas próprias diferentes, dentro da janela temporal.
 *
 * Ficam fora, sem exceção: mesmo lançamento/conta, moeda diferente, valor
 * com fração de centavo, data inválida, transferência já lançada,
 * acerto/empréstimo/devolução já classificado, par já confirmado, parcela
 * de compra e despesa com divisão personalizada (gasto compartilhado).
 * Contraparte conhecida de terceiro pesa fortemente contra: mesmo valor
 * de/para terceiros não vira pareamento só por coincidir.
 */
export function detectarPareamentosContas(
  lancamentos: readonly Lancamento[],
  contas: readonly ContaFinanceira[],
  opcoes: OpcoesPareamentoContas = {},
): ResultadoPareamentoContas {
  const janelaAntes = inteiroLimitado(opcoes.janelaDiasAntes ?? opcoes.janelaDias, 1, 0, 62)
  const janelaDepois = inteiroLimitado(opcoes.janelaDiasDepois ?? opcoes.janelaDias, 3, 0, 62)
  const confiancaMinima = inteiroLimitado(opcoes.confiancaMinima, 50, 0, 100)
  const margemAmbiguidade = inteiroLimitado(opcoes.margemAmbiguidade, 10, 0, 100)

  const contaPorId = new Map<number, ContaFinanceira>()
  for (const conta of contas) if (conta.id != null) contaPorId.set(conta.id, conta)

  const titularesConhecidos = [
    ...new Set(
      [
        ...(opcoes.titulares ?? []),
        ...contas.map((c) => c.titular?.trim()),
      ].filter((t): t is string => !!t && normalizarNome(t) !== 'casal'),
    ),
  ]

  // Aprendizado: parâmetro + tags, combinado pelo maior nº de confirmações.
  const aprendizado = new Map<string, CaminhoContasAprendido>()
  const registrarAprendizado = (caminho: CaminhoContasAprendido) => {
    if (!Number.isFinite(caminho.confirmacoes) || caminho.confirmacoes < 1) return
    const chave = `${caminho.contaOrigemId}->${caminho.contaDestinoId}`
    const atual = aprendizado.get(chave)
    if (!atual || caminho.confirmacoes > atual.confirmacoes) {
      aprendizado.set(chave, { ...caminho, confirmacoes: Math.floor(caminho.confirmacoes) })
    }
  }
  for (const caminho of opcoes.caminhosAprendidos ?? []) registrarAprendizado(caminho)
  if (opcoes.aprenderDasTags !== false) {
    for (const caminho of aprenderCaminhosPareamento(lancamentos)) registrarAprendizado(caminho)
  }

  // Auto-Pix já detectado pela revisão de dados (contraparte = dono).
  const autoPixIds = new Set(
    detectarAutoTransferencias([...lancamentos], titularesConhecidos, [...contas]).map(
      (a) => a.lancamentoId,
    ),
  )

  interface Elegivel {
    lancamento: Lancamento
    conta: ContaFinanceira
    centavos: number
    dia: number
    contraparte: string | null
    titular: string | undefined
  }
  const elegiveis: Elegivel[] = []
  for (const lancamento of lancamentos) {
    if (lancamento.id == null) continue
    if (lancamento.tipo !== 'despesa' && lancamento.tipo !== 'receita') continue
    if (lancamento.status !== 'realizado' && !(opcoes.incluirPrevistos && lancamento.status === 'previsto')) continue
    if (ehMovimentoEntrePessoas(lancamento) || ehPareamentoContasConfirmado(lancamento)) continue
    if (lancamento.numeroParcela != null) continue
    if ((lancamento.divisaoPersonalizada?.length ?? 0) > 0) continue
    const conta = contaPorId.get(lancamento.contaId)
    if (!conta) continue // conta desconhecida não é conta própria conhecida
    if (conta.arquivada && opcoes.incluirArquivadas === false) continue
    const centavos = centavosExatos(lancamento.valor)
    const dia = diaDaData(lancamento.data)
    if (centavos == null || dia == null) continue
    elegiveis.push({
      lancamento,
      conta,
      centavos,
      dia,
      contraparte: pessoaDoPix(lancamento.descricao),
      titular: titularEfetivoDaConta(lancamento, conta),
    })
  }

  const saidas = elegiveis.filter((e) => e.lancamento.tipo === 'despesa')
  const entradasPorCentavos = new Map<number, Elegivel[]>()
  for (const entrada of elegiveis.filter((e) => e.lancamento.tipo === 'receita')) {
    entradasPorCentavos.set(entrada.centavos, [
      ...(entradasPorCentavos.get(entrada.centavos) ?? []),
      entrada,
    ])
  }

  const candidatos: CandidatoPareamento[] = []
  for (const saida of saidas) {
    for (const entrada of entradasPorCentavos.get(saida.centavos) ?? []) {
      if (entrada.lancamento.contaId === saida.lancamento.contaId) continue
      if (entrada.lancamento.status !== saida.lancamento.status) continue
      if ((entrada.conta.moeda ?? 'BRL') !== (saida.conta.moeda ?? 'BRL')) continue
      const diferencaDias = entrada.dia - saida.dia
      if (diferencaDias < -janelaAntes || diferencaDias > janelaDepois) continue

      const motivos: MotivoPareamento[] = []
      const somar = (codigo: string, texto: string, pontos: number) => {
        motivos.push({ codigo, texto, pontos })
      }

      somar(
        'valor-e-contas',
        `Mesmo valor (${(saida.centavos / 100).toFixed(2).replace('.', ',')}) saindo de ${saida.conta.nome} e entrando em ${entrada.conta.nome}, contas próprias diferentes.`,
        28,
      )

      const pontosData =
        diferencaDias === 0 ? 18
        : diferencaDias === 1 ? 14
        : diferencaDias === 2 ? 9
        : diferencaDias >= 3 ? 5
        : diferencaDias === -1 ? 8
        : 2
      somar(
        'data',
        diferencaDias === 0
          ? 'Saída e entrada no mesmo dia.'
          : diferencaDias > 0
            ? `Entrada ${diferencaDias} dia(s) depois da saída, dentro da janela.`
            : `Entrada postou ${-diferencaDias} dia(s) antes da saída (diferença de postagem entre bancos).`,
        pontosData,
      )

      const saidaTransferencia = descricaoDeTransferencia(saida.lancamento)
      const entradaTransferencia = descricaoDeTransferencia(entrada.lancamento)
      if (saidaTransferencia && entradaTransferencia) {
        somar('descricao-transferencia', 'As duas descrições falam de Pix/transferência.', 12)
      } else if (saidaTransferencia || entradaTransferencia) {
        somar('descricao-transferencia', 'Uma das descrições fala de Pix/transferência.', 6)
      }
      for (const [lado, elegivel] of [
        ['saída', saida],
        ['entrada', entrada],
      ] as const) {
        if (descricaoContraTransferencia(elegivel.lancamento)) {
          somar(
            'descricao-contra',
            `A descrição da ${lado} ("${descricaoNucleo(elegivel.lancamento.descricao) || elegivel.lancamento.descricao}") parece compra/salário/boleto, não transferência entre contas.`,
            -30,
          )
        }
      }

      const classeSaida = classificarContraparte(
        saida.contraparte,
        [entrada.titular, saida.titular],
        entrada.contraparte,
        titularesConhecidos,
      )
      const classeEntrada = classificarContraparte(
        entrada.contraparte,
        [saida.titular, entrada.titular],
        saida.contraparte,
        titularesConhecidos,
      )
      const pontosContraparte: Record<ClasseContraparte, number> = {
        esperada: 14,
        propria: 12,
        familia: 6,
        desconhecida: 0,
        terceiro: -42,
      }
      const textoContraparte = (
        lado: 'saída' | 'entrada',
        pessoa: string | null,
        classe: ClasseContraparte,
      ): string | null => {
        if (!pessoa) return null
        switch (classe) {
          case 'esperada':
            return `Contraparte da ${lado} é ${pessoa}, titular da outra conta envolvida.`
          case 'propria':
            return `Contraparte da ${lado} é ${pessoa}, o mesmo nome dos dois lados (Pix para si mesmo).`
          case 'familia':
            return `Contraparte da ${lado} é ${pessoa}, titular da família.`
          case 'terceiro':
            return `Contraparte da ${lado} é ${pessoa}, que não é titular conhecido: parece dinheiro de/para terceiro, não entre contas próprias.`
          default:
            return null
        }
      }
      for (const [lado, pessoa, classe] of [
        ['saída', saida.contraparte, classeSaida],
        ['entrada', entrada.contraparte, classeEntrada],
      ] as const) {
        const texto = textoContraparte(lado, pessoa, classe)
        if (texto) somar(`contraparte-${lado}`, texto, pontosContraparte[classe])
      }

      if (saida.titular && entrada.titular) {
        if (pessoaCorrespondeTitular(saida.titular, entrada.titular) || pessoaCorrespondeTitular(entrada.titular, saida.titular)) {
          somar('mesmo-titular', `As duas contas são de ${saida.titular}.`, 14)
        } else {
          somar(
            'titulares-diferentes',
            `Contas de titulares diferentes (${saida.titular} → ${entrada.titular}): é movimento interno da família, mas confira se não é acerto entre vocês antes de confirmar.`,
            2,
          )
        }
      } else {
        somar('conta-compartilhada', 'Pelo menos uma das contas é compartilhada/sem titular individual.', 7)
      }

      const caminho = aprendizado.get(`${saida.lancamento.contaId}->${entrada.lancamento.contaId}`)
      if (caminho) {
        somar(
          'caminho-aprendido',
          `Você já confirmou ${caminho.confirmacoes} pareamento(s) de ${saida.conta.nome} para ${entrada.conta.nome}.`,
          Math.min(18, 8 + 5 * (caminho.confirmacoes - 1)),
        )
      }

      const autoSaida = autoPixIds.has(saida.lancamento.id!)
      const autoEntrada = autoPixIds.has(entrada.lancamento.id!)
      if (autoSaida || autoEntrada) {
        somar(
          'auto-pix',
          'A revisão de dados já reconhece Pix para o próprio titular neste par.',
          autoSaida && autoEntrada ? 6 : 4,
        )
      }

      if (saida.lancamento.status === 'previsto') {
        somar('previsto', 'Os dois lados ainda são previstos, não realizados.', -8)
      }
      if (saida.lancamento.recorrenteId != null || entrada.lancamento.recorrenteId != null) {
        somar('recorrente', 'Um dos lados vem de recorrência cadastrada, o que pede conferência extra.', -6)
      }

      const confianca = Math.max(
        0,
        Math.min(99, motivos.reduce((total, m) => total + m.pontos, 0)),
      )
      if (confianca < confiancaMinima) continue

      const privadoDe = [
        ...new Set(
          [
            saida.lancamento.privadoDe,
            entrada.lancamento.privadoDe,
            saida.conta.privadoDe,
            entrada.conta.privadoDe,
          ].filter((d): d is string => !!d),
        ),
      ]

      candidatos.push({
        id: idPareamento(saida.lancamento.id!, entrada.lancamento.id!),
        saida: saida.lancamento,
        entrada: entrada.lancamento,
        contaOrigem: saida.conta,
        contaDestino: entrada.conta,
        valor: saida.centavos / 100,
        valorCentavos: saida.centavos,
        diferencaDias,
        confianca,
        nivelConfianca: nivelDaConfianca(confianca),
        motivos,
        ambiguo: false,
        candidatosConcorrentes: [],
        contraparteSaida: saida.contraparte,
        contraparteEntrada: entrada.contraparte,
        caminhoAprendido: caminho != null,
        confirmacoesCaminho: caminho?.confirmacoes ?? 0,
        contemPrivado: privadoDe.length > 0,
        contemContaPrivada: !!(saida.conta.privadoDe || entrada.conta.privadoDe),
        privadoDe,
      })
    }
  }

  candidatos.sort(
    (a, b) =>
      b.confianca - a.confianca ||
      Math.abs(a.diferencaDias) - Math.abs(b.diferencaDias) ||
      b.valorCentavos - a.valorCentavos ||
      a.id.localeCompare(b.id),
  )

  // Ambiguidade: concorrente disputando um dos lançamentos com confiança
  // parecida (ou maior) impede qualquer escolha automática.
  for (const candidato of candidatos) {
    const concorrentes = candidatos.filter(
      (outro) =>
        outro.id !== candidato.id &&
        (outro.saida.id === candidato.saida.id || outro.entrada.id === candidato.entrada.id),
    )
    candidato.candidatosConcorrentes = concorrentes.map((c) => c.id)
    candidato.ambiguo = concorrentes.some(
      (outro) => outro.confianca >= candidato.confianca - margemAmbiguidade,
    )
  }

  return {
    candidatos,
    ambiguos: candidatos.filter((c) => c.ambiguo),
    selecionados: selecionarParesNaoConflitantes(candidatos, {
      confiancaMinima: opcoes.confiancaMinimaSelecao,
      margemMinima: margemAmbiguidade + 2,
    }),
  }
}

export interface OpcoesSelecaoPareamento {
  /** Confiança mínima para selecionar sem escolha manual. Padrão: 75. */
  confiancaMinima?: number
  /**
   * Vantagem mínima sobre qualquer concorrente que dispute um dos
   * lançamentos. Sem essa vantagem, nada é selecionado (sem chute).
   * Padrão: 12.
   */
  margemMinima?: number
}

/**
 * Seleção gananciosa de pares não conflitantes: cada lançamento entra em
 * no máximo um par, só entram pares confiantes e sem concorrente perto.
 * Par ambíguo ou disputado fica para a pessoa escolher na tela.
 */
export function selecionarParesNaoConflitantes(
  candidatos: readonly CandidatoPareamento[],
  opcoes: OpcoesSelecaoPareamento = {},
): CandidatoPareamento[] {
  const confiancaMinima = inteiroLimitado(opcoes.confiancaMinima, 75, 0, 100)
  const margemMinima = inteiroLimitado(opcoes.margemMinima, 12, 0, 100)
  const ordenados = [...candidatos].sort(
    (a, b) =>
      b.confianca - a.confianca ||
      Math.abs(a.diferencaDias) - Math.abs(b.diferencaDias) ||
      a.id.localeCompare(b.id),
  )
  const usados = new Set<number>()
  const selecionados: CandidatoPareamento[] = []
  for (const candidato of ordenados) {
    if (candidato.confianca < confiancaMinima || candidato.ambiguo) continue
    if (usados.has(candidato.saida.id!) || usados.has(candidato.entrada.id!)) continue
    const concorrentePerto = candidatos.some(
      (outro) =>
        outro.id !== candidato.id &&
        (outro.saida.id === candidato.saida.id || outro.entrada.id === candidato.entrada.id) &&
        outro.confianca > candidato.confianca - margemMinima,
    )
    if (concorrentePerto) continue
    usados.add(candidato.saida.id!)
    usados.add(candidato.entrada.id!)
    selecionados.push(candidato)
  }
  return selecionados
}

// ---------------------------------------------------------------------------
// Confirmação e desfazer (planos puros; quem grava é a tela, com confirmação)
// ---------------------------------------------------------------------------

export interface AlteracaoPareamento {
  lancamentoId: number
  papel: PapelPareamento
  tagsAntes: string[]
  tagsDepois: string[]
  /** Lançamento completo depois da alteração (cópia; original intacto). */
  depois: Lancamento
}

export type ModoConfirmacaoPareamento = 'tags' | 'transferencia'

export interface OpcoesConfirmacaoPareamento {
  /**
   * 'tags' (padrão): preserva os dois originais, só marca com tags.
   * 'transferencia': um lançamento de transferência substitui os dois
   * originais (exclusão só dentro deste plano confirmado e atômico).
   */
  modo?: ModoConfirmacaoPareamento
  /** Contas envolvidas, para privacidade/titular no modo transferência. */
  contas?: readonly ContaFinanceira[]
  descricaoTransferencia?: string
}

export type ConfirmacaoPareamento =
  | {
      ok: true
      modo: ModoConfirmacaoPareamento
      parId: string
      contaOrigemId: number
      contaDestinoId: number
      valorCentavos: number
      /** Alterações a gravar nos originais (modo 'tags'). */
      alteracoes: AlteracaoPareamento[]
      lancamentosAlterados: Lancamento[]
      /** Lançamento único a criar (modo 'transferencia'); null no modo 'tags'. */
      lancamentoTransferencia: Lancamento | null
      /** Ids a excluir — só no modo 'transferencia', após confirmação. */
      excluirIds: number[]
      /** Snapshots dos originais, para desfazer sem perder nada. */
      originais: { saida: Lancamento; entrada: Lancamento }
      /** Os dois lados já estavam marcados com este mesmo par. */
      jaEstavaConfirmado: boolean
      requerAplicacaoAtomica: boolean
      aviso: string
    }
  | {
      ok: false
      parId: string | null
      motivo: string
      erros: string[]
      alteracoes: []
      lancamentosAlterados: []
      lancamentoTransferencia: null
      excluirIds: []
    }

function clonarLancamento(lancamento: Lancamento): Lancamento {
  return {
    ...lancamento,
    tags: lancamento.tags ? [...lancamento.tags] : undefined,
    divisaoPersonalizada: lancamento.divisaoPersonalizada
      ? lancamento.divisaoPersonalizada.map((d) => ({ ...d }))
      : undefined,
  }
}

/** Erros que impedem confirmar o par; lista vazia = pode confirmar. */
export function validarParParaConfirmacao(par: ReferenciaPareamento): string[] {
  const erros: string[] = []
  const { saida, entrada } = par
  if (saida.id == null || entrada.id == null) erros.push('Os dois lançamentos precisam ter id.')
  if (saida.id != null && saida.id === entrada.id) erros.push('Saída e entrada são o mesmo lançamento.')
  if (saida.tipo !== 'despesa') erros.push('A saída precisa ser uma despesa.')
  if (entrada.tipo !== 'receita') erros.push('A entrada precisa ser uma receita.')
  if (saida.contaId === entrada.contaId) erros.push('Origem e destino precisam ser contas diferentes.')
  if (saida.status !== entrada.status) {
    erros.push('Saída e entrada precisam estar no mesmo status (os dois realizados ou os dois previstos).')
  }
  const centavosSaida = centavosExatos(saida.valor)
  const centavosEntrada = centavosExatos(entrada.valor)
  if (centavosSaida == null || centavosEntrada == null) {
    erros.push('Os valores precisam ser positivos e exatos em centavos.')
  } else if (centavosSaida !== centavosEntrada) {
    erros.push('Os valores precisam ser iguais em centavos.')
  }
  if (diaDaData(saida.data) == null || diaDaData(entrada.data) == null) {
    erros.push('As datas precisam ser válidas (yyyy-MM-dd).')
  }
  if (naturezaEntrePessoas(saida) || naturezaEntrePessoas(entrada)) {
    erros.push(
      'Um dos lados já está classificado como acerto/empréstimo/devolução entre pessoas; desfaça essa classificação antes de parear.',
    )
  }
  if (saida.id != null && entrada.id != null) {
    const parId = idPareamento(saida.id, entrada.id)
    for (const lancamento of [saida, entrada]) {
      const info = infoPareamento(lancamento)
      if (info && info.parId !== parId) {
        erros.push(`O lançamento ${lancamento.id} já está pareado com outro lançamento (${info.parId}).`)
      }
    }
  }
  return erros
}

/**
 * Plano puro de confirmação. Nada é gravado aqui e nenhum original é
 * apagado sem este plano ser aplicado após confirmação específica.
 */
export function confirmarPareamento(
  par: ReferenciaPareamento,
  opcoes: OpcoesConfirmacaoPareamento = {},
): ConfirmacaoPareamento {
  const modo = opcoes.modo ?? 'tags'
  const parId =
    par.saida.id != null && par.entrada.id != null
      ? idPareamento(par.saida.id, par.entrada.id)
      : null
  const erros = validarParParaConfirmacao(par)
  const contaOrigem =
    par.contaOrigem ?? opcoes.contas?.find((c) => c.id === par.saida.contaId)
  const contaDestino =
    par.contaDestino ?? opcoes.contas?.find((c) => c.id === par.entrada.contaId)
  if (contaOrigem && contaOrigem.id !== par.saida.contaId) {
    erros.push('A conta de origem informada não é a conta da saída.')
  }
  if (contaDestino && contaDestino.id !== par.entrada.contaId) {
    erros.push('A conta de destino informada não é a conta da entrada.')
  }
  if (
    contaOrigem &&
    contaDestino &&
    (contaOrigem.moeda ?? 'BRL') !== (contaDestino.moeda ?? 'BRL')
  ) {
    erros.push('Origem e destino precisam estar na mesma moeda.')
  }
  if (erros.length > 0 || parId == null) {
    return {
      ok: false,
      parId,
      motivo: erros[0] ?? 'Par inválido para confirmação.',
      erros,
      alteracoes: [],
      lancamentosAlterados: [],
      lancamentoTransferencia: null,
      excluirIds: [],
    }
  }

  const { saida, entrada } = par
  const valorCentavos = centavosExatos(saida.valor)!
  const originais = { saida: clonarLancamento(saida), entrada: clonarLancamento(entrada) }
  const jaEstavaConfirmado =
    infoPareamento(saida)?.parId === parId && infoPareamento(entrada)?.parId === parId
  const base = {
    ok: true as const,
    parId,
    contaOrigemId: saida.contaId,
    contaDestinoId: entrada.contaId,
    valorCentavos,
    originais,
    jaEstavaConfirmado,
  }

  if (modo === 'tags') {
    const alteracoes: AlteracaoPareamento[] = (
      [
        ['saida', saida],
        ['entrada', entrada],
      ] as const
    ).map(([papel, lancamento]) => {
      const tagsDepois = tagsConfirmacaoPareamento(lancamento, par, papel)
      return {
        lancamentoId: lancamento.id!,
        papel,
        tagsAntes: [...(lancamento.tags ?? [])],
        tagsDepois,
        depois: { ...clonarLancamento(lancamento), tags: tagsDepois },
      }
    })
    return {
      ...base,
      modo,
      alteracoes,
      lancamentosAlterados: alteracoes.map((a) => a.depois),
      lancamentoTransferencia: null,
      excluirIds: [],
      requerAplicacaoAtomica: false,
      aviso:
        'Os dois lançamentos originais são preservados; só as tags mudam. O saldo não muda e o par sai de receita/despesa/acerto pelo predicado de pareamento.',
    }
  }

  // Modo transferência: privacidade dos dois lados precisa caber num
  // registro só; privado de duas pessoas diferentes não cabe sem vazar.
  const donosPrivado = [
    ...new Set(
      [saida.privadoDe, entrada.privadoDe, contaOrigem?.privadoDe, contaDestino?.privadoDe].filter(
        (d): d is string => !!d,
      ),
    ),
  ]
  if (donosPrivado.length > 1) {
    const motivo =
      'Os dois lados são privados de pessoas diferentes: um lançamento único vazaria o privado de um para o outro. Use o modo tags.'
    return {
      ok: false,
      parId,
      motivo,
      erros: [motivo],
      alteracoes: [],
      lancamentosAlterados: [],
      lancamentoTransferencia: null,
      excluirIds: [],
    }
  }

  const titularOrigem = titularEfetivoDaConta(saida, contaOrigem)
  const titularDestino = titularEfetivoDaConta(entrada, contaDestino)
  const mesmoTitular =
    titularOrigem != null &&
    titularDestino != null &&
    (pessoaCorrespondeTitular(titularOrigem, titularDestino) ||
      pessoaCorrespondeTitular(titularDestino, titularOrigem))
  const observacaoOriginal = [saida.observacao, entrada.observacao].filter(Boolean).join(' | ')
  const lancamentoTransferencia: Lancamento = {
    data: saida.data,
    descricao: opcoes.descricaoTransferencia?.trim() || 'Transferência entre contas próprias',
    valor: arredondarCentavos(valorCentavos / 100),
    tipo: 'transferencia',
    contaId: saida.contaId,
    contaDestinoId: entrada.contaId,
    status: saida.status,
    titular: mesmoTitular ? titularOrigem : undefined,
    privadoDe: donosPrivado[0],
    observacao:
      `Pareamento confirmado dos lançamentos ${saida.id} (saída em ${saida.data}: "${saida.descricao}") ` +
      `e ${entrada.id} (entrada em ${entrada.data}: "${entrada.descricao}").` +
      (observacaoOriginal ? ` Observações originais: ${observacaoOriginal}` : ''),
    // Tags livres dos dois originais sobrevivem na transferência.
    tags: tagsConfirmacaoPareamento(
      {
        ...saida,
        tags: [
          ...removerTagsPareamento(saida.tags),
          ...removerTagsPareamento(entrada.tags),
        ],
      },
      par,
      'transferencia',
    ),
  }
  return {
    ...base,
    modo,
    alteracoes: [],
    lancamentosAlterados: [],
    lancamentoTransferencia,
    excluirIds: [saida.id!, entrada.id!],
    requerAplicacaoAtomica: true,
    aviso:
      'Aplique tudo de uma vez: criar a transferência E excluir os dois originais. Só metade duplicaria o saldo. Os snapshots em `originais` permitem desfazer.',
  }
}

export interface PlanoDesfazerPareamento {
  ok: boolean
  parId: string | null
  /** Alterações de tags a gravar (modo tags). */
  alteracoes: AlteracaoPareamento[]
  /** Lançamentos originais a recriar (modo transferência). */
  restaurar: Lancamento[]
  /** Ids a excluir (a transferência criada, no modo transferência). */
  excluirIds: number[]
  /**
   * false quando falta identificar a transferência já gravada (id ainda
   * desconhecido): restaurar sem excluir duplicaria o saldo.
   */
  completo: boolean
  motivo?: string
  aviso: string
}

export interface OpcoesDesfazerPareamento {
  /** Lançamentos atuais, para preservar tags/edições posteriores à confirmação. */
  lancamentosAtuais?: readonly Lancamento[]
  /** Id da transferência já gravada (modo transferência). */
  transferenciaAplicadaId?: number
}

/**
 * Plano puro de desfazer a partir da confirmação. No modo tags, remove só
 * as tags de pareamento (preservando o resto, inclusive edições feitas
 * depois, quando `lancamentosAtuais` é passado). No modo transferência,
 * restaura os snapshots originais e exclui a transferência criada.
 */
export function desfazerPareamento(
  confirmacao: ConfirmacaoPareamento,
  opcoes: OpcoesDesfazerPareamento = {},
): PlanoDesfazerPareamento {
  if (!confirmacao.ok) {
    return {
      ok: false,
      parId: confirmacao.parId,
      alteracoes: [],
      restaurar: [],
      excluirIds: [],
      completo: false,
      motivo: confirmacao.motivo,
      aviso: 'Nada foi confirmado, então não há o que desfazer.',
    }
  }

  if (confirmacao.modo === 'tags') {
    const atuaisPorId = new Map(
      (opcoes.lancamentosAtuais ?? []).filter((l) => l.id != null).map((l) => [l.id!, l]),
    )
    const alteracoes = confirmacao.alteracoes.map((alteracao) => {
      const atual = atuaisPorId.get(alteracao.lancamentoId) ?? alteracao.depois
      const tagsDepois = removerTagsPareamento(atual.tags)
      return {
        lancamentoId: alteracao.lancamentoId,
        papel: alteracao.papel,
        tagsAntes: [...(atual.tags ?? [])],
        tagsDepois,
        depois: { ...clonarLancamento(atual), tags: tagsDepois },
      }
    })
    return {
      ok: true,
      parId: confirmacao.parId,
      alteracoes,
      restaurar: [],
      excluirIds: [],
      completo: true,
      aviso:
        'Remove só as tags de pareamento dos dois originais (e, com elas, o aprendizado deste caminho). Saldo e demais dados não mudam.',
    }
  }

  const transferenciaAtual = (opcoes.lancamentosAtuais ?? []).find(
    (l) => l.tipo === 'transferencia' && infoPareamento(l)?.parId === confirmacao.parId,
  )
  const excluirId = opcoes.transferenciaAplicadaId ?? transferenciaAtual?.id
  return {
    ok: true,
    parId: confirmacao.parId,
    alteracoes: [],
    restaurar: [
      clonarLancamento(confirmacao.originais.saida),
      clonarLancamento(confirmacao.originais.entrada),
    ],
    excluirIds: excluirId != null ? [excluirId] : [],
    completo: excluirId != null,
    aviso:
      excluirId != null
        ? 'Recrie os dois originais e exclua a transferência, tudo de uma vez, para o saldo não duplicar.'
        : 'Falta o id da transferência já gravada: restaurar os originais sem excluí-la duplicaria o saldo. Informe `transferenciaAplicadaId` ou os lançamentos atuais.',
  }
}

/**
 * Desfazer a partir só das tags gravadas (sem guardar a confirmação).
 * Funciona no modo tags; no modo transferência os originais não podem ser
 * reconstruídos das tags, então o plano volta `ok: false` explicando —
 * desfazer esse modo exige os snapshots da confirmação.
 */
export function desfazerPareamentoPorTags(
  lancamentos: readonly Lancamento[],
  parId: string,
): PlanoDesfazerPareamento {
  const marcados = lancamentos.filter((l) => infoPareamento(l)?.parId === parId)
  if (marcados.length === 0) {
    return {
      ok: false,
      parId,
      alteracoes: [],
      restaurar: [],
      excluirIds: [],
      completo: false,
      motivo: 'Nenhum lançamento com este pareamento foi encontrado.',
      aviso: 'Nada a desfazer.',
    }
  }
  if (marcados.some((l) => l.tipo === 'transferencia')) {
    return {
      ok: false,
      parId,
      alteracoes: [],
      restaurar: [],
      excluirIds: [],
      completo: false,
      motivo:
        'Este pareamento virou um lançamento de transferência: os originais não podem ser reconstruídos só das tags. Desfaça com os snapshots da confirmação.',
      aviso: 'Nada foi alterado.',
    }
  }
  const alteracoes = marcados
    .filter((l) => l.id != null)
    .map((l) => {
      const info = infoPareamento(l)!
      const papel: PapelPareamento =
        info.papel === 'entrada' || l.id === info.entradaId ? 'entrada' : 'saida'
      const tagsDepois = removerTagsPareamento(l.tags)
      return {
        lancamentoId: l.id!,
        papel,
        tagsAntes: [...(l.tags ?? [])],
        tagsDepois,
        depois: { ...clonarLancamento(l), tags: tagsDepois },
      }
    })
  return {
    ok: true,
    parId,
    alteracoes,
    restaurar: [],
    excluirIds: [],
    completo: alteracoes.length === 2,
    aviso:
      alteracoes.length === 2
        ? 'Remove as tags de pareamento dos dois lados; os originais voltam a contar como receita/despesa.'
        : 'Só um lado do par foi encontrado (sincronização parcial?): a tag dele é removida mesmo assim.',
  }
}
