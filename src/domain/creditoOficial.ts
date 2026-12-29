import { similaridadeDescricao } from './categorizacao'
import { arredondarCentavos } from './dinheiro'
import { diasEntre, formatBRL, hojeISO } from './format'

/**
 * Serasa / Registrato (SCR do Banco Central) — versão segura, sem conexão.
 *
 * O app NUNCA pede senha da Serasa/Registrato, nunca acessa essas contas,
 * nunca faz scraping nem chama endpoint privado. A pessoa baixa o relatório
 * oficial no canal oficial (ou tira foto/print) e traz o arquivo/texto para
 * cá; a leitura acontece no aparelho, com prévia editável e confirmação.
 *
 * O que entra é uma POSIÇÃO (retrato com data), não um lançamento: importar
 * não cria despesa, não mexe em saldo e não duplica dívida que já está no
 * Planejador de Dívidas. Serve para acompanhar score, enxergar negativação
 * ou dívida esquecida e conferir se o que o banco/Serasa mostra bate com o
 * que a casa já sabe.
 *
 * Privacidade: CPF/CNPJ/e-mail/telefone são removidos do texto antes da
 * leitura e nunca são guardados. Cada retrato tem titular e visibilidade;
 * o padrão é privado (só quem importou, no login dele). A persistência usa
 * `preferencias_usuario` (sincronizável e, no banco, só do dono — ver
 * src/cloud/creditoOficial.ts), então retrato privado não viaja para a
 * família nem para o consultor.
 */

export type FonteCredito = 'serasa' | 'registrato' | 'manual'
export type MetodoImportacaoCredito = 'manual' | 'texto' | 'pdf' | 'foto'
export type VisibilidadeCredito = 'privado' | 'familia'
export type SituacaoItemCredito =
  | 'negativada'
  | 'vencida'
  | 'a_vencer'
  | 'em_dia'
  | 'desconhecida'

export interface ItemCredito {
  id: string
  credor: string
  descricao?: string
  /** Saldo/valor que a fonte mostra. É posição, nunca lançamento. */
  valor: number
  vencimento?: string // ISO yyyy-MM-dd
  situacao: SituacaoItemCredito
  modalidade?: string
}

export interface ResumoRegistrato {
  totalDividas?: number
  aVencer?: number
  vencidas?: number
  limiteCredito?: number
  coobrigacoes?: number
}

export interface RetratoCredito {
  id: string
  fonte: FonteCredito
  titular: string
  /** Login (auth) de quem importou; ausente em importação só local. */
  donoLoginId?: string
  visibilidade: VisibilidadeCredito
  /** Data a que o relatório se refere (não a do clique). */
  dataReferencia: string // ISO yyyy-MM-dd
  importadoEm: string // ISO datetime
  metodo: MetodoImportacaoCredito
  score?: { valor: number; data: string }
  itens: ItemCredito[]
  resumo?: ResumoRegistrato
}

export interface EstadoCreditoOficial {
  versao: 1
  retratos: RetratoCredito[]
  atualizadoEm?: string
}

export const ESTADO_CREDITO_PADRAO: EstadoCreditoOficial = { versao: 1, retratos: [] }

export const ROTULO_FONTE_CREDITO: Record<FonteCredito, string> = {
  serasa: 'Serasa',
  registrato: 'Registrato (Banco Central)',
  manual: 'Informado por você',
}

export const ROTULO_SITUACAO_CREDITO: Record<SituacaoItemCredito, string> = {
  negativada: 'Negativada / nome sujo',
  vencida: 'Vencida',
  a_vencer: 'A vencer',
  em_dia: 'Em dia',
  desconhecida: 'Situação não informada',
}

const MAX_RETRATOS = 60
const MAX_ITENS_POR_RETRATO = 200

function textoCurto(valor: unknown, max = 120): string {
  return typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

function numeroPositivo(valor: unknown): number {
  const n = typeof valor === 'number' ? valor : Number(valor)
  return Number.isFinite(n) && n > 0 ? arredondarCentavos(n) : 0
}

function dataIsoValida(valor: unknown): string | undefined {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return undefined
  const [ano, mes, dia] = valor.split('-').map(Number)
  const data = new Date(ano, mes - 1, dia)
  return data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia
    ? valor
    : undefined
}

export function normalizarTextoCredito(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * Remove do texto o que o app não precisa nem deve guardar: CPF, CNPJ,
 * e-mail e telefone. Devolve também o que foi removido, para a tela avisar
 * com transparência ("removi um CPF do texto; ele não foi guardado").
 */
export function sanitizarTextoCredito(texto: string): { texto: string; removidos: string[] } {
  const removidos: string[] = []
  let limpo = texto
  const aplicar = (padrao: RegExp, rotulo: string) => {
    if (padrao.test(limpo)) {
      removidos.push(rotulo)
      limpo = limpo.replace(padrao, ' ')
    }
  }
  aplicar(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, 'CPF')
  aplicar(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, 'CNPJ')
  aplicar(/[\w.+-]+@[\w-]+\.[\w.]+/g, 'e-mail')
  // CPF/CNPJ corridos: o parser não precisa de número longo nenhum.
  aplicar(/\b(cpf|cnpj)\s*[:nº.]*\s*\d{11,14}\b/gi, 'documento')
  aplicar(/\b\d{11}\b|\b\d{14}\b/g, 'documento')
  aplicar(/\(\d{2}\)\s*9?\d{4}[- ]\d{4}\b/g, 'telefone')
  return { texto: limpo, removidos }
}

function parseValorBR(bruto: string): number | null {
  const limpo = bruto.replace(/[^\d.,-]/g, '')
  if (!limpo) return null
  let normalizado: string
  if (limpo.includes(',')) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.')
  } else if (/^\d+\.\d{2}$/.test(limpo)) {
    normalizado = limpo
  } else {
    normalizado = limpo.replace(/\./g, '')
  }
  const valor = Number(normalizado)
  return Number.isFinite(valor) ? arredondarCentavos(Math.abs(valor)) : null
}

function parseDataBR(bruto: string): string | undefined {
  const m = bruto.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (!m) return undefined
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return dataIsoValida(iso)
}

function situacaoDaLinha(linhaNormalizada: string): SituacaoItemCredito {
  if (/negativ|nome sujo|protesto|inadimpl/.test(linhaNormalizada)) return 'negativada'
  if (/vencid|atrasad|em atraso/.test(linhaNormalizada)) return 'vencida'
  if (/a vencer|a vencer|parcelas futuras/.test(linhaNormalizada)) return 'a_vencer'
  if (/em dia|regular|quitad|paga\b/.test(linhaNormalizada)) return 'em_dia'
  return 'desconhecida'
}

const PALAVRAS_TOTAL =
  /^(total|subtotal|soma|limite|score|pontuacao|resumo|saldo total|total de|valor total)/

function limparCredor(bruto: string): string {
  return bruto
    .replace(/^[\s•\-*·|]+/, '')
    .replace(/\b(credor|empresa|instituicao|banco|financeira)\s*:\s*/i, '')
    .replace(/\b(vencida|vencido|negativada|negativado|em atraso|a vencer|em dia)\b.*$/i, '')
    .replace(/\d{1,2}[/-]\d{1,2}[/-]\d{4}.*$/, '')
    .replace(/[-–—|:;,\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90)
}

export interface PreviaCredito {
  fonte: FonteCredito
  dataReferencia?: string
  score?: { valor: number; data: string }
  itens: ItemCredito[]
  resumo?: ResumoRegistrato
  avisos: string[]
  removidos: string[]
}

let sequenciaId = 0
export function novoIdCredito(prefixo = 'cred'): string {
  sequenciaId += 1
  const aleatorio =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${sequenciaId}`
  return `${prefixo}-${aleatorio}`
}

function extrairResumoRegistrato(linhas: string[]): ResumoRegistrato | undefined {
  const resumo: ResumoRegistrato = {}
  const regras: [keyof ResumoRegistrato, RegExp][] = [
    ['totalDividas', /total (de )?(dividas|emprestimos|operacoes|saldo)/],
    ['aVencer', /(total )?a vencer/],
    ['vencidas', /(total )?vencid/],
    ['limiteCredito', /limite(s)? de credito/],
    ['coobrigacoes', /coobrigac/],
  ]
  for (const linha of linhas) {
    const normalizada = normalizarTextoCredito(linha)
    const valorMatch = linha.match(/R\$\s*([\d.]+,\d{2}|\d+(?:\.\d{2})?)/)
    if (!valorMatch) continue
    for (const [campo, padrao] of regras) {
      if (resumo[campo] == null && padrao.test(normalizada)) {
        const valor = parseValorBR(valorMatch[1])
        if (valor != null) resumo[campo] = valor
      }
    }
  }
  return Object.keys(resumo).length ? resumo : undefined
}

/**
 * Lê o texto de um relatório oficial (colado, extraído do PDF ou via OCR da
 * foto) e monta uma PRÉVIA. Nada é salvo aqui: a tela mostra, a pessoa
 * corrige/apaga linhas e só então confirma.
 *
 * A leitura é propositalmente conservadora: linha de total/limite/score não
 * vira dívida; sem valor em R$ não nasce item; CPF/CNPJ são removidos antes.
 */
export function analisarTextoCredito(
  textoBruto: string,
  opcoes: { fonteSugerida?: FonteCredito; hoje?: string } = {},
): PreviaCredito {
  const hoje = opcoes.hoje ?? hojeISO()
  const { texto, removidos } = sanitizarTextoCredito(textoBruto.slice(0, 200_000))
  const normalizado = normalizarTextoCredito(texto)
  const avisos: string[] = []
  if (removidos.length) {
    avisos.push(
      `Removi ${[...new Set(removidos)].join(', ')} do texto antes de ler. Documento não é guardado no app.`,
    )
  }

  let fonte: FonteCredito = opcoes.fonteSugerida ?? 'manual'
  if (/serasa/.test(normalizado)) fonte = 'serasa'
  else if (/registrato|banco central|relatorio de emprestimos|\bscr\b/.test(normalizado)) {
    fonte = 'registrato'
  }

  // Data do relatório: a que vem rotulada; senão a primeira data plausível.
  let dataReferencia: string | undefined
  const rotulada = texto.match(
    /(?:atualizado|atualização|consulta|gerado|emitido|referência|referencia|data)[^\d]{0,30}(\d{1,2}[/-]\d{1,2}[/-]\d{4})/i,
  )
  if (rotulada) dataReferencia = parseDataBR(rotulada[1])
  if (!dataReferencia) {
    for (const m of texto.matchAll(/\d{1,2}[/-]\d{1,2}[/-]\d{4}/g)) {
      const candidata = parseDataBR(m[0])
      if (candidata && candidata <= hoje) {
        dataReferencia = candidata
        break
      }
    }
  }

  // Score (Serasa: 0–1000). Aceita "score 742", "pontuação: 742 de 1000".
  let score: PreviaCredito['score']
  const scoreMatch =
    normalizado.match(/score[^0-9]{0,40}(\d{2,4})\b/) ??
    normalizado.match(/pontuacao[^0-9]{0,40}(\d{2,4})\b/)
  if (scoreMatch) {
    const valor = Number(scoreMatch[1])
    if (valor >= 0 && valor <= 1000) {
      score = { valor, data: dataReferencia ?? hoje }
    }
  }

  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const itens: ItemCredito[] = []
  const chavesVistas = new Set<string>()
  const empurrar = (item: Omit<ItemCredito, 'id'>) => {
    if (!item.credor || item.valor <= 0 || itens.length >= MAX_ITENS_POR_RETRATO) return
    const chave = chaveItemCredito(item)
    if (chavesVistas.has(chave)) return
    chavesVistas.add(chave)
    itens.push({ ...item, id: novoIdCredito('item') })
  }

  // Blocos rotulados (Credor:/Valor:/Vencimento:/Situação:), comuns no
  // relatório baixado e no texto copiado da tela oficial.
  let bloco: Partial<Omit<ItemCredito, 'id'>> = {}
  const fecharBloco = () => {
    if (bloco.credor && bloco.valor) {
      empurrar({
        credor: bloco.credor,
        descricao: bloco.descricao,
        valor: bloco.valor,
        vencimento: bloco.vencimento,
        situacao: bloco.situacao ?? 'desconhecida',
        modalidade: bloco.modalidade,
      })
    }
    bloco = {}
  }
  for (const linha of linhas) {
    const rotulo = linha.match(/^([^:]{2,30}):\s*(.+)$/)
    if (!rotulo) continue
    const chave = normalizarTextoCredito(rotulo[1])
    const valorTexto = rotulo[2].trim()
    if (/^(credor|empresa|instituicao|financeira)$/.test(chave)) {
      fecharBloco()
      bloco.credor = limparCredor(valorTexto)
    } else if (/^(valor|saldo|valor da divida|saldo devedor)$/.test(chave)) {
      const valor = parseValorBR(valorTexto)
      if (valor != null) bloco.valor = valor
    } else if (/^(vencimento|data de vencimento|vence em)$/.test(chave)) {
      bloco.vencimento = parseDataBR(valorTexto)
    } else if (/^(situacao|status)$/.test(chave)) {
      bloco.situacao = situacaoDaLinha(normalizarTextoCredito(valorTexto))
    } else if (/^(modalidade|tipo|contrato|produto)$/.test(chave)) {
      bloco.modalidade = textoCurto(valorTexto, 60)
    } else if (/^(descricao|detalhe)$/.test(chave)) {
      bloco.descricao = textoCurto(valorTexto, 90)
    }
  }
  fecharBloco()

  // Linhas corridas com R$: "Loja Exemplo — R$ 349,90 — vencida em 10/01/2026".
  for (const linha of linhas) {
    const valorMatch = linha.match(/R\$\s*([\d.]+,\d{2}|\d+(?:\.\d{2})?)/)
    if (!valorMatch) continue
    const normalizada = normalizarTextoCredito(linha)
    if (PALAVRAS_TOTAL.test(normalizada)) continue
    if (/limite de credito|score|pontuacao/.test(normalizada)) continue
    // Linha rotulada ("Saldo devedor: R$ …") já foi tratada no bloco acima.
    if (
      /^(credor|empresa|instituicao|financeira|valor( da divida)?|saldo( devedor)?|vencimento|data de vencimento|vence em|situacao|status|modalidade|tipo|contrato|produto|descricao|detalhe)\s*:/.test(
        normalizada,
      )
    ) {
      continue
    }
    const valor = parseValorBR(valorMatch[1])
    if (valor == null || valor <= 0) continue
    const antesDoValor = linha.slice(0, valorMatch.index)
    const credor = limparCredor(antesDoValor)
    if (credor.length < 2 || /^\d+$/.test(credor)) continue
    empurrar({
      credor,
      valor,
      vencimento: parseDataBR(linha),
      situacao: situacaoDaLinha(normalizada),
    })
  }

  const resumo = fonte === 'registrato' ? extrairResumoRegistrato(linhas) : undefined

  if (!score && itens.length === 0 && !resumo) {
    avisos.push(
      'Não encontrei score nem dívida nesse texto. Confira se colou o relatório inteiro, ou informe à mão aqui embaixo — nada foi salvo.',
    )
  }
  if (fonte === 'serasa' && !score) {
    avisos.push('Não achei o score no texto. Você pode informar o número na prévia, se quiser acompanhar.')
  }
  if (!dataReferencia) {
    avisos.push('Não achei a data do relatório; a prévia usa hoje. Corrija a data se o relatório for de outro dia.')
  }

  return { fonte, dataReferencia, score, itens, resumo, avisos, removidos }
}

/** Chave estável de um item, para não importar a mesma dívida duas vezes. */
export function chaveItemCredito(item: Pick<ItemCredito, 'credor' | 'valor' | 'vencimento'>): string {
  const credor = normalizarTextoCredito(item.credor)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return `${credor}|${Math.round(item.valor * 100)}|${item.vencimento ?? ''}`
}

export interface ReferenciaDividaApp {
  chave: string
  nome: string
  saldoDevedor: number
  vencimento?: string
  origem?: string
}

export type SituacaoConciliacao = 'nova' | 'ja_no_app' | 'ja_importada' | 'parecida'

/**
 * O que nasce marcado na prévia. Dívida que já estava no retrato anterior
 * CONTINUA marcada: o retrato novo é a posição daquela data, e tirar a
 * dívida que continua faria ela sumir da posição. Só a que o app já
 * acompanha como dívida nasce desmarcada, para não contar de novo.
 */
export function incluirPorPadrao(situacao: SituacaoConciliacao): boolean {
  return situacao !== 'ja_no_app'
}

export interface ItemConciliado {
  item: ItemCredito
  situacao: SituacaoConciliacao
  motivo: string
  referencia?: string
}

function valorParecido(a: number, b: number, toleranciaPct: number): boolean {
  return Math.abs(a - b) <= Math.max(1, (Math.max(a, b) * toleranciaPct) / 100)
}

/**
 * Conciliação anti-duplicidade: cada item da prévia é comparado com as
 * dívidas que o app já conhece (Planejador: cartão, parcelada, vencida,
 * manual, patrimônio) e com itens de retratos anteriores do mesmo titular.
 * "Já no app/importada" sai desmarcado na tela; "parecida" pede o olho da
 * pessoa. Importar nunca cria lançamento — isto é só para não contar a
 * mesma dívida duas vezes na posição.
 */
export function conciliarItensCredito(
  itens: ItemCredito[],
  contexto: {
    dividasDoApp: ReferenciaDividaApp[]
    retratosAnteriores: RetratoCredito[]
  },
): ItemConciliado[] {
  const itensAnteriores = contexto.retratosAnteriores.flatMap((r) =>
    r.itens.map((item) => ({ item, retrato: r })),
  )
  return itens.map((item) => {
    const chave = chaveItemCredito(item)
    const anterior = itensAnteriores.find(
      ({ item: outro }) =>
        chaveItemCredito(outro) === chave ||
        (similaridadeDescricao(item.credor, outro.credor) >= 0.6 &&
          valorParecido(item.valor, outro.valor, 2) &&
          (item.vencimento ?? '') === (outro.vencimento ?? '')),
    )
    if (anterior) {
      return {
        item,
        situacao: 'ja_importada' as const,
        motivo: `já estava no retrato de ${anterior.retrato.dataReferencia} (${ROTULO_FONTE_CREDITO[anterior.retrato.fonte]}), pelo mesmo valor`,
        referencia: anterior.item.credor,
      }
    }

    let melhor: { divida: ReferenciaDividaApp; pontos: number } | null = null
    for (const divida of contexto.dividasDoApp) {
      const similaridade = similaridadeDescricao(item.credor, divida.nome)
      const mesmoVencimento =
        !!item.vencimento && !!divida.vencimento && item.vencimento === divida.vencimento
      let pontos = similaridade * 2
      if (valorParecido(item.valor, divida.saldoDevedor, 2)) pontos += 1
      else if (valorParecido(item.valor, divida.saldoDevedor, 20)) pontos += 0.4
      if (mesmoVencimento) pontos += 0.5
      if (!melhor || pontos > melhor.pontos) melhor = { divida, pontos }
    }
    if (melhor) {
      const { divida } = melhor
      const similaridade = similaridadeDescricao(item.credor, divida.nome)
      if (similaridade >= 0.45 && valorParecido(item.valor, divida.saldoDevedor, 2)) {
        return {
          item,
          situacao: 'ja_no_app' as const,
          motivo: `parece a dívida "${divida.nome}" que o app já acompanha (${formatBRL(divida.saldoDevedor)}) — não conta de novo`,
          referencia: divida.nome,
        }
      }
      if (
        (similaridade >= 0.45 && valorParecido(item.valor, divida.saldoDevedor, 20)) ||
        (item.vencimento &&
          item.vencimento === divida.vencimento &&
          valorParecido(item.valor, divida.saldoDevedor, 2))
      ) {
        return {
          item,
          situacao: 'parecida' as const,
          motivo: `pode ser a dívida "${divida.nome}" do app (${formatBRL(divida.saldoDevedor)}), mas nome ou valor não batem exatamente — confira`,
          referencia: divida.nome,
        }
      }
    }
    return {
      item,
      situacao: 'nova' as const,
      motivo: 'não encontrei essa dívida no app — entra só como posição/alerta, sem virar lançamento',
    }
  })
}

/** Quem pode ver o retrato neste aparelho/conta. Privado falha fechado. */
export function retratoVisivelPara(
  retrato: Pick<RetratoCredito, 'visibilidade' | 'donoLoginId'>,
  usuarioId: string | null | undefined,
): boolean {
  if (retrato.visibilidade === 'familia') return true
  if (!retrato.donoLoginId) return true // importado só local, sem login dono
  return !!usuarioId && retrato.donoLoginId === usuarioId
}

export function retratosVisiveis(
  estado: EstadoCreditoOficial,
  usuarioId: string | null | undefined,
): RetratoCredito[] {
  return estado.retratos.filter((r) => retratoVisivelPara(r, usuarioId))
}

/**
 * Acrescenta o retrato confirmado. Reimportar o mesmo relatório (mesma
 * fonte, titular, data, score e itens) não duplica: devolve `duplicado`.
 */
export function mesclarRetratoCredito(
  estado: EstadoCreditoOficial,
  retrato: RetratoCredito,
): { estado: EstadoCreditoOficial; duplicado: boolean } {
  const assinatura = (r: RetratoCredito) =>
    [
      r.fonte,
      normalizarTextoCredito(r.titular),
      r.dataReferencia,
      r.score?.valor ?? '',
      r.itens.map(chaveItemCredito).sort().join(';'),
      JSON.stringify(r.resumo ?? {}),
    ].join('|')
  if (estado.retratos.some((r) => assinatura(r) === assinatura(retrato))) {
    return { estado, duplicado: true }
  }
  const retratos = [...estado.retratos.filter((r) => r.id !== retrato.id), retrato]
    .sort((a, b) => a.dataReferencia.localeCompare(b.dataReferencia))
    .slice(-MAX_RETRATOS)
  return {
    estado: { versao: 1, retratos, atualizadoEm: new Date().toISOString() },
    duplicado: false,
  }
}

export interface PontoScore {
  data: string
  valor: number
  variacao: number | null
}

/** Histórico de score do titular (um ponto por data; o mais novo vence). */
export function historicoScore(retratos: RetratoCredito[], titular: string): PontoScore[] {
  const porData = new Map<string, { valor: number; importadoEm: string }>()
  for (const retrato of retratos) {
    if (!retrato.score) continue
    if (normalizarTextoCredito(retrato.titular) !== normalizarTextoCredito(titular)) continue
    const atual = porData.get(retrato.score.data)
    if (!atual || retrato.importadoEm > atual.importadoEm) {
      porData.set(retrato.score.data, { valor: retrato.score.valor, importadoEm: retrato.importadoEm })
    }
  }
  const ordenado = [...porData.entries()].sort(([a], [b]) => a.localeCompare(b))
  return ordenado.map(([data, ponto], i) => ({
    data,
    valor: ponto.valor,
    variacao: i === 0 ? null : ponto.valor - ordenado[i - 1][1].valor,
  }))
}

export interface PosicaoCredito {
  titular: string
  scoreAtual?: PontoScore
  totalItens: number
  totalNegativadoVencido: number
  totalAVencer: number
  quantidadeNegativadas: number
  quantidadeVencidas: number
  ultimoRetratoPorFonte: Partial<Record<FonteCredito, RetratoCredito>>
  alertas: string[]
}

/**
 * Posição atual do titular a partir do retrato mais novo de cada fonte.
 * Itens repetidos entre Serasa e Registrato contam uma vez só (mesma chave
 * ou credor+valor parecidos): as duas fontes enxergam a mesma dívida.
 */
export function posicaoCredito(
  retratos: RetratoCredito[],
  titular: string,
  hoje = hojeISO(),
): PosicaoCredito {
  const doTitular = retratos.filter(
    (r) => normalizarTextoCredito(r.titular) === normalizarTextoCredito(titular),
  )
  const ultimoRetratoPorFonte: PosicaoCredito['ultimoRetratoPorFonte'] = {}
  for (const retrato of doTitular) {
    const atual = ultimoRetratoPorFonte[retrato.fonte]
    if (
      !atual ||
      retrato.dataReferencia > atual.dataReferencia ||
      (retrato.dataReferencia === atual.dataReferencia && retrato.importadoEm > atual.importadoEm)
    ) {
      ultimoRetratoPorFonte[retrato.fonte] = retrato
    }
  }

  const itensUnicos: ItemCredito[] = []
  for (const retrato of Object.values(ultimoRetratoPorFonte)) {
    for (const item of retrato.itens) {
      const repetido = itensUnicos.some(
        (outro) =>
          chaveItemCredito(outro) === chaveItemCredito(item) ||
          (similaridadeDescricao(outro.credor, item.credor) >= 0.6 &&
            valorParecido(outro.valor, item.valor, 2)),
      )
      if (!repetido) itensUnicos.push(item)
    }
  }

  const negativadas = itensUnicos.filter((i) => i.situacao === 'negativada')
  const vencidas = itensUnicos.filter((i) => i.situacao === 'vencida')
  const aVencer = itensUnicos.filter((i) => i.situacao === 'a_vencer' || i.situacao === 'em_dia')
  const historico = historicoScore(doTitular, titular)
  const scoreAtual = historico[historico.length - 1]

  const alertas: string[] = []
  if (negativadas.length) {
    alertas.push(
      `${negativadas.length} dívida(s) negativada(s) somando ${formatBRL(negativadas.reduce((s, i) => s + i.valor, 0))}. Negociar com o credor costuma sair mais barato que esperar.`,
    )
  }
  const vencidaAntiga = vencidas.find(
    (i) => i.vencimento && diasEntre(i.vencimento, hoje) > 30,
  )
  if (vencidaAntiga) {
    alertas.push(
      `"${vencidaAntiga.credor}" está vencida há mais de 30 dias (${formatBRL(vencidaAntiga.valor)}) e pode negativar se continuar atrasando.`,
    )
  }
  if (scoreAtual?.variacao != null && scoreAtual.variacao <= -30) {
    alertas.push(
      `O score caiu ${Math.abs(scoreAtual.variacao)} pontos desde a última consulta. Vale conferir se entrou dívida nova ou atraso.`,
    )
  }
  for (const retrato of Object.values(ultimoRetratoPorFonte)) {
    const idade = diasEntre(retrato.dataReferencia, hoje)
    if (idade > 60) {
      alertas.push(
        `O retrato da ${ROTULO_FONTE_CREDITO[retrato.fonte]} é de ${idade} dias atrás — pode já não refletir a situação de hoje.`,
      )
    }
  }

  return {
    titular,
    scoreAtual,
    totalItens: arredondarCentavos(itensUnicos.reduce((s, i) => s + i.valor, 0)),
    totalNegativadoVencido: arredondarCentavos(
      [...negativadas, ...vencidas].reduce((s, i) => s + i.valor, 0),
    ),
    totalAVencer: arredondarCentavos(aVencer.reduce((s, i) => s + i.valor, 0)),
    quantidadeNegativadas: negativadas.length,
    quantidadeVencidas: vencidas.length,
    ultimoRetratoPorFonte,
    alertas,
  }
}

/**
 * Valida/sanitiza o estado vindo da persistência (nuvem, backup antigo,
 * edição manual): documento nunca sobrevive, score fica em 0–1000, listas
 * têm teto e item sem credor/valor cai fora.
 */
export function normalizarEstadoCredito(bruto: unknown): EstadoCreditoOficial {
  if (!bruto || typeof bruto !== 'object') return { ...ESTADO_CREDITO_PADRAO, retratos: [] }
  const dados = bruto as Partial<EstadoCreditoOficial>
  const retratosBrutos = Array.isArray(dados.retratos) ? dados.retratos : []
  const retratos: RetratoCredito[] = []
  for (const r of retratosBrutos.slice(-MAX_RETRATOS)) {
    if (!r || typeof r !== 'object') continue
    const titular = textoCurto(r.titular, 60)
    const dataReferencia = dataIsoValida(r.dataReferencia)
    if (!titular || !dataReferencia) continue
    const itens: ItemCredito[] = []
    for (const item of (Array.isArray(r.itens) ? r.itens : []).slice(0, MAX_ITENS_POR_RETRATO)) {
      const credor = textoCurto(item?.credor, 90)
      const valor = numeroPositivo(item?.valor)
      if (!credor || valor <= 0) continue
      itens.push({
        id: textoCurto(item.id, 80) || novoIdCredito('item'),
        credor,
        descricao: textoCurto(item.descricao, 90) || undefined,
        valor,
        vencimento: dataIsoValida(item.vencimento),
        situacao: (
          ['negativada', 'vencida', 'a_vencer', 'em_dia', 'desconhecida'] as const
        ).includes(item.situacao)
          ? item.situacao
          : 'desconhecida',
        modalidade: textoCurto(item.modalidade, 60) || undefined,
      })
    }
    const scoreValor =
      r.score && Number.isFinite(r.score.valor)
        ? Math.max(0, Math.min(1000, Math.round(r.score.valor)))
        : undefined
    const resumoBruto = r.resumo
    const resumo: ResumoRegistrato | undefined = resumoBruto
      ? {
          totalDividas: numeroPositivo(resumoBruto.totalDividas) || undefined,
          aVencer: numeroPositivo(resumoBruto.aVencer) || undefined,
          vencidas: numeroPositivo(resumoBruto.vencidas) || undefined,
          limiteCredito: numeroPositivo(resumoBruto.limiteCredito) || undefined,
          coobrigacoes: numeroPositivo(resumoBruto.coobrigacoes) || undefined,
        }
      : undefined
    retratos.push({
      id: textoCurto(r.id, 80) || novoIdCredito('retrato'),
      fonte: (['serasa', 'registrato', 'manual'] as const).includes(r.fonte) ? r.fonte : 'manual',
      titular,
      donoLoginId: textoCurto(r.donoLoginId, 80) || undefined,
      visibilidade: r.visibilidade === 'familia' ? 'familia' : 'privado',
      dataReferencia,
      importadoEm: textoCurto(r.importadoEm, 40) || new Date().toISOString(),
      metodo: (['manual', 'texto', 'pdf', 'foto'] as const).includes(r.metodo)
        ? r.metodo
        : 'manual',
      score:
        scoreValor != null
          ? { valor: scoreValor, data: dataIsoValida(r.score?.data) ?? dataReferencia }
          : undefined,
      itens,
      resumo: resumo && Object.values(resumo).some((v) => v != null) ? resumo : undefined,
    })
  }
  return {
    versao: 1,
    retratos,
    atualizadoEm: textoCurto(dados.atualizadoEm, 40) || undefined,
  }
}
