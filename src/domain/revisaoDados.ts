import type { Categoria, ContaFinanceira, Lancamento, OrcamentoCategoria } from './types'
import { arredondarCentavos } from './dinheiro'

/**
 * Revisão assistida de dados (auditoria Gemini 27/12/2026, 2ª rodada).
 *
 * Detecta provável duplicidade e Pix vai-e-vem entre pessoas para a
 * pessoa confirmar. Nada aqui apaga nem altera lançamento: detecção é
 * leitura; qualquer limpeza é ação explícita na tela, com confirmação.
 */

export function normalizarNome(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

export interface GrupoDuplicado<T> {
  chave: string
  nome: string
  itens: T[]
}

function agruparDuplicados<T extends { nome: string }>(
  itens: T[],
  chaveDe: (item: T) => string,
): GrupoDuplicado<T>[] {
  const grupos = new Map<string, T[]>()
  for (const item of itens) {
    const chave = chaveDe(item)
    grupos.set(chave, [...(grupos.get(chave) ?? []), item])
  }
  return [...grupos.entries()]
    .filter(([, lista]) => lista.length > 1)
    .map(([chave, lista]) => ({ chave, nome: lista[0].nome.trim(), itens: lista }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

/** Duas categorias "Alimentação" (ids diferentes) são uma só para a pessoa. */
export function detectarCategoriasDuplicadas(categorias: Categoria[]): GrupoDuplicado<Categoria>[] {
  return agruparDuplicados(categorias, (c) => `${normalizarNome(c.nome)}|${c.tipo}`)
}

/**
 * Contas de seed duplicadas (Carteira id 1 e 27, Conta Corrente id 2 e 28):
 * mesmo nome/tipo/moeda/titular, ativas. Conta arquivada não confunde
 * lançamento novo, então fica fora.
 */
export function detectarContasDuplicadas(contas: ContaFinanceira[]): GrupoDuplicado<ContaFinanceira>[] {
  return agruparDuplicados(
    contas.filter((c) => !c.arquivada),
    (c) => `${normalizarNome(c.nome)}|${c.tipo}|${c.moeda ?? 'BRL'}|${normalizarNome(c.titular)}`,
  )
}

/**
 * Conta principal para receber salário/receita virtual: conta bancária
 * ativa em reais, preferindo corrente/poupança à Carteira de seed,
 * a do titular principal e a mais usada nos lançamentos. Sem isto o
 * salário virtual caía na "Carteira" (primeira conta sem titular)
 * mesmo havendo Nubank em uso (auditoria Gemini 27/12/2026, 3ª rodada).
 */
export function escolherContaPrincipal(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[] = [],
  titularPrincipalNome?: string | null,
): ContaFinanceira | undefined {
  const elegiveis = contas.filter(
    (c) => c.id != null && !c.arquivada && c.tipo !== 'cartao' && (c.moeda ?? 'BRL') === 'BRL',
  )
  const uso = new Map<number, number>()
  for (const l of lancamentos) uso.set(l.contaId, (uso.get(l.contaId) ?? 0) + 1)
  const pesoTipo: Record<string, number> = { corrente: 100, poupanca: 80, investimento: 40, carteira: 0 }
  const pontuar = (c: ContaFinanceira) =>
    (pesoTipo[c.tipo] ?? 0) +
    Math.min(uso.get(c.id!) ?? 0, 30) +
    (titularPrincipalNome && normalizarNome(c.titular) === normalizarNome(titularPrincipalNome) ? 20 : 0) +
    (!c.titular ? 5 : 0)
  return [...elegiveis].sort((a, b) => pontuar(b) - pontuar(a) || a.id! - b.id!)[0]
}

export interface CategoriaSemLimite {
  categoria: string
  categoriaIds: number[]
  duplicada: boolean
  gasto: number
  previsto: number
  projetado: number
}

/**
 * Gasto fora do orçamento agrupado pelo NOME normalizado: categoria
 * duplicada no cadastro não aparece duas vezes com o mesmo nome.
 * Se qualquer cópia tem limite, o grupo inteiro está no orçamento.
 */
export function agruparCategoriasSemLimite(
  categorias: Categoria[],
  orcamentos: OrcamentoCategoria[],
  lancamentos: Lancamento[],
  mes: string,
): CategoriaSemLimite[] {
  const comLimite = new Set(orcamentos.map((o) => o.categoriaId))
  const grupos = new Map<string, Categoria[]>()
  for (const c of categorias.filter((x) => x.tipo === 'despesa')) {
    const chave = normalizarNome(c.nome)
    grupos.set(chave, [...(grupos.get(chave) ?? []), c])
  }
  const resultado: CategoriaSemLimite[] = []
  for (const lista of grupos.values()) {
    if (lista.some((c) => c.id != null && comLimite.has(c.id))) continue
    const ids = new Set(lista.map((c) => c.id))
    const doMes = lancamentos.filter(
      (l) => l.tipo === 'despesa' && l.categoriaId != null && ids.has(l.categoriaId) && l.data.startsWith(mes) && !ehMovimentoEntrePessoas(l),
    )
    const gasto = arredondarCentavos(
      doMes.filter((l) => l.status === 'realizado').reduce((a, l) => a + l.valor, 0),
    )
    const previsto = arredondarCentavos(
      doMes.filter((l) => l.status === 'previsto').reduce((a, l) => a + l.valor, 0),
    )
    if (gasto + previsto <= 0) continue
    resultado.push({
      categoria: lista[0].nome.trim(),
      categoriaIds: lista.map((c) => c.id!).filter((id) => id != null),
      duplicada: lista.length > 1,
      gasto,
      previsto,
      projetado: arredondarCentavos(gasto + previsto),
    })
  }
  return resultado.sort((a, b) => b.projetado - a.projetado)
}

const PALAVRAS_GENERICAS = new Set([
  'pix', 'pagamento', 'pago', 'transferencia', 'recebido', 'recebida', 'enviado', 'enviada',
  'para', 'de', 'do', 'da', 'compra', 'debito', 'credito', 'banco', 'conta', 'pelo', 'pela',
])

/**
 * Núcleo da descrição, sem o prefixo do banco: o extrato Nubank escreve
 * "Transferência enviada pelo Pix|Fulano" e "Compra no débito|LOJA".
 * Comparar a descrição inteira fazia pessoas/lojas diferentes parecerem
 * iguais pelo prefixo longo e idêntico (auditoria Gemini, 3ª rodada).
 */
export function descricaoNucleo(descricao: string): string {
  let texto = String(descricao ?? '').trim()
  if (texto.includes('|')) texto = texto.split('|').slice(1).join('|').trim()
  return normalizarNome(texto)
    .replace(/^(transferencia (recebida|enviada)( pelo pix)?|pix (recebido|enviado)?|compra no (debito|credito)|pagamento|transferencia|pix)\b\s*(de|para|por|pelo|pela|[-–:])?\s*/, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokensDescricao(descricao: string): Set<string> {
  return new Set(
    descricaoNucleo(descricao)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !PALAVRAS_GENERICAS.has(t) && !/^\d+$/.test(t)),
  )
}

/** Igualdade forte do núcleo: igual, ou um contido no outro sem sobrar muito. */
function descricaoParecidaForte(a: string, b: string): boolean {
  const nucleoA = descricaoNucleo(a)
  const nucleoB = descricaoNucleo(b)
  if (!nucleoA || !nucleoB) return false
  if (nucleoA === nucleoB) return true
  const ta = tokensDescricao(a)
  const tb = tokensDescricao(b)
  if (!ta.size || !tb.size) return false
  const [menor, maior] = ta.size <= tb.size ? [ta, tb] : [tb, ta]
  return [...menor].every((t) => maior.has(t)) && maior.size - menor.size <= 2
}

function diasEntreDatas(a: string, b: string): number {
  return Math.abs(
    Math.round((new Date(`${a}T12:00:00`).getTime() - new Date(`${b}T12:00:00`).getTime()) / 86400000),
  )
}

export interface GrupoLancamentosDuplicados {
  lancamentos: Lancamento[]
  valor: number
  motivos: string[]
  /** Previsto aberto + realizado parecido: provável baixa pendente. */
  temPrevistoERealizado: boolean
}

/**
 * Provável duplicidade de lançamento — o caso do aluguel triplicado:
 * Pix realizado para a locadora + realizado da recorrência + previsto
 * da mesma recorrência ainda aberto, todos do mesmo valor no mês.
 *
 * Critério conservador (sugestão para confirmar, não certeza), apertado
 * na 3ª rodada da auditoria Gemini porque a janela larga gerava ~90%
 * de falso positivo:
 * - mesma recorrência: só na MESMA competência (yyyy-MM). Recorrência
 *   mensal legítima em meses diferentes nunca entra, nem por encadeamento
 *   via previsto de outro mês;
 * - realizado + realizado sem recorrência: mesmo valor, núcleo da
 *   descrição igual (sem prefixo do banco) e MESMO dia — compra repetida
 *   na mesma loja em dias diferentes é gasto real, e janela de ±1 dia
 *   encadeava 01/10–02/10–03/10 num grupo só (4ª rodada);
 * - previsto + previsto: mesma competência, categoria e núcleo igual;
 * - previsto + realizado: mesma competência, até 15 dias, mesma
 *   categoria e (núcleo igual ou datas a até 2 dias, caso do Pix do
 *   aluguel no dia do vencimento com descrição diferente).
 */
export function detectarLancamentosProvaveisDuplicados(
  lancamentos: Lancamento[],
): GrupoLancamentosDuplicados[] {
  const candidatos = lancamentos.filter((l) => l.tipo !== 'transferencia' && l.id != null)
  const pai = new Map<number, number>()
  const motivosPorPar = new Map<string, string[]>()
  const achar = (id: number): number => {
    let raiz = id
    while (pai.get(raiz) !== raiz) raiz = pai.get(raiz)!
    return raiz
  }
  for (const l of candidatos) pai.set(l.id!, l.id!)
  const unir = (a: number, b: number, motivo: string) => {
    const ra = achar(a)
    const rb = achar(b)
    if (ra !== rb) pai.set(rb, ra)
    const chave = [Math.min(a, b), Math.max(a, b)].join(':')
    motivosPorPar.set(chave, [...(motivosPorPar.get(chave) ?? []), motivo])
  }

  for (let i = 0; i < candidatos.length; i++) {
    for (let j = i + 1; j < candidatos.length; j++) {
      const a = candidatos[i]
      const b = candidatos[j]
      if (a.tipo !== b.tipo) continue
      if (Math.round(a.valor * 100) !== Math.round(b.valor * 100)) continue
      const dias = diasEntreDatas(a.data, b.data)
      const mesmoMes = a.data.slice(0, 7) === b.data.slice(0, 7)
      const mesmaRecorrencia = a.recorrenteId != null && a.recorrenteId === b.recorrenteId
      const mesmaCategoria = a.categoriaId != null && a.categoriaId === b.categoriaId
      const nucleoIgual = descricaoParecidaForte(a.descricao, b.descricao)
      const ambosRealizados = a.status === 'realizado' && b.status === 'realizado'
      const ambosPrevistos = a.status === 'previsto' && b.status === 'previsto'
      const previstoERealizado = a.status !== b.status

      if (mesmaRecorrencia) {
        // Competências diferentes da mesma recorrência são meses legítimos.
        if (mesmoMes) unir(a.id!, b.id!, 'mesma recorrência na mesma competência')
      } else if (ambosRealizados) {
        if (dias === 0 && nucleoIgual) unir(a.id!, b.id!, 'mesmo valor e descrição no mesmo dia')
      } else if (ambosPrevistos) {
        if (mesmoMes && mesmaCategoria && nucleoIgual) unir(a.id!, b.id!, 'dois previstos iguais na mesma competência')
      } else if (previstoERealizado) {
        if (mesmoMes && dias <= 15 && mesmaCategoria && (nucleoIgual || dias <= 2)) {
          unir(a.id!, b.id!, 'previsto aberto com realizado do mesmo valor na categoria')
        } else if (mesmoMes && dias <= 15 && nucleoIgual && tokensDescricao(a.descricao).size >= 2) {
          unir(a.id!, b.id!, 'previsto aberto com realizado de mesma descrição')
        }
      }
    }
  }

  const grupos = new Map<number, Lancamento[]>()
  for (const l of candidatos) {
    const raiz = achar(l.id!)
    grupos.set(raiz, [...(grupos.get(raiz) ?? []), l])
  }
  return [...grupos.values()]
    .filter((lista) => lista.length > 1)
    .map((lista) => {
      const ordenada = [...lista].sort((x, y) => x.data.localeCompare(y.data) || x.id! - y.id!)
      const ids = new Set(ordenada.map((l) => l.id!))
      const motivos = [
        ...new Set(
          [...motivosPorPar.entries()]
            .filter(([chave]) => chave.split(':').every((id) => ids.has(Number(id))))
            .flatMap(([, m]) => m),
        ),
      ]
      return {
        lancamentos: ordenada,
        valor: ordenada[0].valor,
        motivos,
        temPrevistoERealizado:
          ordenada.some((l) => l.status === 'previsto') && ordenada.some((l) => l.status === 'realizado'),
      }
    })
    .sort((a, b) => b.valor - a.valor)
}

export const TAG_ACERTO_ENTRE_PESSOAS = 'acerto-entre-pessoas'

export function ehAcertoEntrePessoas(l: Lancamento): boolean {
  return (l.tags ?? []).includes(TAG_ACERTO_ENTRE_PESSOAS)
}

const TOKENS_PESSOA_JURIDICA = new Set([
  'ltda', 'sa', 's/a', 'eireli', 'mei', 'tecnologia', 'pagamentos', 'pagamento',
  'servicos', 'comercio', 'industria', 'distribuidora', 'logistica', 'transportes',
  'financeira', 'instituicao', 'supermercado', 'mercado', 'farmacia', 'posto',
])

function tituloPessoa(nome: string): string {
  const minusculas = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
  return nome
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .split(' ')
    .map((palavra, i) =>
      i > 0 && minusculas.has(palavra) ? palavra : palavra.charAt(0).toUpperCase() + palavra.slice(1),
    )
    .join(' ')
}

/**
 * Nome da pessoa numa transferência/Pix, quando dá para ler. Formatos
 * reais do extrato Nubank (auditoria Gemini, 3ª rodada — vários sem a
 * palavra "Pix", com separador pipe e capitalização variável):
 * "Transferência Recebida|Nicole Alexia Bassi Lucas",
 * "Transferência enviada pelo Pix|Nicole Alexia Bassi Lucas",
 * "Transferência enviada|Aline Marcela...", "CELIA MARIA SIRINO".
 * Também os manuais: "Pix recebido de Nicole", "Pix - Nicole Bassi".
 * Contraparte jurídica (LTDA, S/A, TECNOLOGIA, PAGAMENTOS...) não é
 * pessoa da família: devolve null. Sem padrão reconhecível, null.
 */
export function pessoaDoPix(descricao: string): string | null {
  const texto = String(descricao ?? '').trim()
  if (!texto) return null
  let candidato: string | null = null
  if (texto.includes('|')) {
    const [prefixo, ...resto] = texto.split('|')
    // Só transferência/Pix tem pessoa do outro lado; "Compra no débito|LOJA" é loja.
    if (!/transfer|pix/i.test(prefixo)) return null
    candidato = resto.join('|').trim()
  } else {
    const padroes = [
      /(?:recebid[oa]|enviad[oa]|transferid[oa])(?:\s+pelo\s+pix)?\s+(?:de|para|por)\s+(.+)$/i,
      /(?:pix|transfer[êe]ncia)\s+(?:de|para)\s+(.+)$/i,
      /^(?:pix|transfer[êe]ncia)\s*[-–:]\s*(.+)$/i,
    ]
    for (const padrao of padroes) {
      candidato = texto.match(padrao)?.[1]?.trim() ?? null
      if (candidato) break
    }
  }
  if (!candidato) return null
  // Tira documento/agência que alguns extratos colam depois do nome.
  candidato = candidato
    .replace(/\s*[-–]\s*[\d.\-/ ]+$/, '')
    .replace(/\s+\d[\d.\-/]*$/, '')
    .trim()
  if (candidato.length < 3 || /^\d/.test(candidato) || candidato.includes('@')) return null
  const tokens = normalizarNome(candidato).split(/[^a-z0-9/]+/).filter(Boolean)
  if (!tokens.length || tokens.some((t) => TOKENS_PESSOA_JURIDICA.has(t))) return null
  if (tokens.every((t) => PALAVRAS_GENERICAS.has(t))) return null
  return tituloPessoa(candidato)
}

export interface PixEntrePessoas {
  pessoa: string
  recebido: number
  enviado: number
  /** recebido - enviado: positivo = a pessoa colocou mais do que tirou. */
  liquido: number
  lancamentoIds: number[]
  /** Já classificados em qualquer natureza: acerto, empréstimo ou devolução. */
  jaMarcados: number
  /** lancamentoIds.length - jaMarcados: o que ainda pede confirmação. */
  pendentes: number
  /** Totalmente classificada: continua visível para conferência, fora dos achados. */
  resolvido: boolean
}

/**
 * Vai-e-vem de Pix com a mesma pessoa nos dois sentidos. Isso costuma
 * ser acerto/divisão, não receita e despesa de verdade — infla os dois
 * lados do DRE e distorce o acerto do casal. Só detecta e soma; marcar
 * como acerto é confirmação da pessoa na tela.
 */
export function detectarPixEntrePessoas(lancamentos: Lancamento[]): PixEntrePessoas[] {
  const porPessoa = new Map<string, PixEntrePessoas & { chave: string }>()
  for (const l of lancamentos) {
    if (l.status !== 'realizado' || l.tipo === 'transferencia' || l.id == null) continue
    const pessoa = pessoaDoPix(l.descricao)
    if (!pessoa) continue
    const chave = normalizarNome(pessoa)
    const atual =
      porPessoa.get(chave) ??
      {
        chave, pessoa, recebido: 0, enviado: 0, liquido: 0,
        lancamentoIds: [], jaMarcados: 0, pendentes: 0, resolvido: false,
      }
    if (l.tipo === 'receita') atual.recebido = arredondarCentavos(atual.recebido + l.valor)
    else atual.enviado = arredondarCentavos(atual.enviado + l.valor)
    atual.lancamentoIds.push(l.id)
    // Acerto, empréstimo e devolução são classificação feita: contar só
    // acerto fazia Celia/Aline já classificadas parecerem pendentes
    // (auditoria Gemini pós-limpeza, 27/12/2026).
    if (ehMovimentoEntrePessoas(l)) atual.jaMarcados++
    porPessoa.set(chave, atual)
  }
  return [...porPessoa.values()]
    .filter((p) => p.recebido > 0 && p.enviado > 0)
    .map(({ chave: _chave, ...p }) => {
      const pendentes = p.lancamentoIds.length - p.jaMarcados
      return {
        ...p,
        liquido: arredondarCentavos(p.recebido - p.enviado),
        pendentes,
        resolvido: pendentes === 0,
      }
    })
    .sort((a, b) => b.recebido + b.enviado - (a.recebido + a.enviado))
}

/** "Nicole Alexia Bassi Lucas" corresponde ao titular "Nicole"; "Vitor Baruch dos Santos" a "Vitor Baruch". */
export function pessoaCorrespondeTitular(pessoa: string, titular: string): boolean {
  const p = normalizarNome(pessoa)
  const t = normalizarNome(titular)
  if (!p || !t || t === 'casal') return false
  return p === t || p.startsWith(`${t} `) || t.startsWith(`${p} `)
}

/**
 * Pix cuja contraparte é um titular da família (classificado ou não):
 * é repasse/acerto entre vocês, não gasto novo. O acerto do casal usa
 * isto para abater o que já foi repassado, mesmo antes de a pessoa
 * confirmar a classificação em Revisão de dados (4ª rodada).
 */
export function titularDoPix(l: Lancamento, titulares: string[]): string | null {
  if (l.status !== 'realizado' || l.tipo === 'transferencia') return null
  const pessoa = pessoaDoPix(l.descricao)
  if (!pessoa) return null
  return titulares.find((t) => pessoaCorrespondeTitular(pessoa, t)) ?? null
}

export interface RepasseTitular {
  titular: string
  /**
   * Perspectiva simétrica (5ª rodada): os dois lados do par aparecem
   * espelhados, não só quem é contraparte no extrato de quem lançou.
   * Ex.: Nicole mandou 1610 e recebeu 832 de volta ⇒ linha da Nicole
   * enviadoPeloTitular 1610 / recebidoPeloTitular 832, e a do Vitor o
   * espelho (832 / 1610), com líquidos opostos somando zero.
   */
  /** Quanto o titular mandou para o outro. */
  enviadoPeloTitular: number
  /** Quanto o titular recebeu do outro. */
  recebidoPeloTitular: number
  /** Mesmo fluxo, nomeado do ponto de vista de quem lê a linha: enviado para o titular = recebidoPeloTitular. */
  enviadoParaOTitular: number
  /** Mesmo fluxo: recebido do titular = enviadoPeloTitular. */
  recebidoDoTitular: number
  /** enviadoPeloTitular - recebidoPeloTitular: positivo = titular já contribuiu líquido. */
  liquidoContribuido: number
}

/**
 * Repasses do mês entre os dois titulares, a partir dos Pix detectados
 * (classificados como acerto ou ainda não). Quem lança é o dono da
 * conta do extrato: receita Pix de Nicole = Nicole contribuiu; despesa
 * Pix para Nicole = contribuição devolvida. O líquido abate o acerto:
 * sem isto o escopo "tudo" cobrava da Nicole sem contar os Pix dela.
 * Com dois titulares as linhas são espelhadas (o que um mandou é o que
 * o outro recebeu), então quem consome soma o líquido de cada um sem
 * subtrair do outro de novo. Limite conhecido: pressupõe um extrato
 * só; dois extratos espelhados contariam o mesmo Pix duas vezes.
 */
export function repassesEntreTitulares(
  lancamentos: Lancamento[],
  titulares: string[],
  mes: string,
): RepasseTitular[] {
  // Bruto por contraparte: despesa Pix para T = fluxo outro→T visto no
  // extrato de quem lançou; receita Pix de T = fluxo T→outro.
  const bruto = new Map<string, { paraTitular: number; doTitular: number }>(
    titulares.map((t) => [t, { paraTitular: 0, doTitular: 0 }]),
  )
  for (const l of lancamentos) {
    if (!l.data.startsWith(mes)) continue
    const contraparte = titularDoPix(l, titulares)
    if (!contraparte) continue
    // Empréstimo/devolução classificado não é repasse de acerto.
    const natureza = naturezaEntrePessoas(l)
    if (natureza === 'emprestimo' || natureza === 'devolucao') continue
    const atual = bruto.get(contraparte)!
    if (l.tipo === 'receita') atual.doTitular = arredondarCentavos(atual.doTitular + l.valor)
    else if (l.tipo === 'despesa') atual.paraTitular = arredondarCentavos(atual.paraTitular + l.valor)
  }
  return titulares.map((titular) => {
    const meu = bruto.get(titular)!
    const outro = titulares.length === 2 ? bruto.get(titulares.find((t) => t !== titular)!)! : null
    // Espelho do par: fluxo outro→titular também aparece como receita
    // de contraparte "outro" no extrato do titular (e vice-versa).
    const recebidoPeloTitular = arredondarCentavos(meu.paraTitular + (outro?.doTitular ?? 0))
    const enviadoPeloTitular = arredondarCentavos(meu.doTitular + (outro?.paraTitular ?? 0))
    return {
      titular,
      enviadoPeloTitular,
      recebidoPeloTitular,
      enviadoParaOTitular: recebidoPeloTitular,
      recebidoDoTitular: enviadoPeloTitular,
      liquidoContribuido: arredondarCentavos(enviadoPeloTitular - recebidoPeloTitular),
    }
  })
}

export interface AutoTransferencia {
  lancamentoId: number
  data: string
  descricao: string
  valor: number
  titular: string
  sugestao: string
}

/**
 * Pix para si mesmo lançado como despesa/receita (ex.: "Transferência
 * enviada pelo Pix|Vitor Baruch dos Santos" em Outras Despesas): é
 * transferência entre contas próprias, não gasto. Só saída ou só
 * entrada, por isso o vai-e-vem não pegava (4ª rodada).
 */
export function detectarAutoTransferencias(
  lancamentos: Lancamento[],
  titulares: string[],
  contas: ContaFinanceira[] = [],
): AutoTransferencia[] {
  const contaPorId = new Map(contas.map((c) => [c.id, c]))
  const resultado: AutoTransferencia[] = []
  for (const l of lancamentos) {
    if (l.id == null || l.tipo === 'transferencia' || ehMovimentoEntrePessoas(l)) continue
    const pessoa = pessoaDoPix(l.descricao)
    if (!pessoa) continue
    // Auto-Pix: contraparte é o titular da conta/lançamento (ou o único
    // titular quando o lançamento não diz de quem é).
    const dono = l.titular?.trim() || contaPorId.get(l.contaId)?.titular?.trim()
    const titular = dono
      ? titulares.find((t) => pessoaCorrespondeTitular(pessoa, t) && pessoaCorrespondeTitular(dono, t))
      : titulares.length === 1
        ? titulares.find((t) => pessoaCorrespondeTitular(pessoa, t))
        : undefined
    if (!titular) continue
    resultado.push({
      lancamentoId: l.id,
      data: l.data,
      descricao: String(l.descricao ?? '').trim(),
      valor: l.valor,
      titular,
      sugestao: 'Parece Pix para você mesmo: reclassifique como transferência entre suas contas, não como despesa/receita.',
    })
  }
  return resultado.sort((a, b) => a.data.localeCompare(b.data))
}

export interface EstornoPareado {
  data: string
  valor: number
  creditoId: number
  creditoDescricao: string
  despesaId: number
  despesaDescricao: string
  sugestao: string
}

/**
 * Estorno pareado no mesmo dia: crédito/estorno/reembolso entrando e
 * despesa do mesmo valor saindo (ex.: "Crédito em conta" +19,99 e
 * "Google Brasil Pagamentos" -19,99). Sugestão de leitura: os dois se
 * anulam; não inflar receita nem despesa do mês.
 */
export function detectarEstornosPareados(lancamentos: Lancamento[]): EstornoPareado[] {
  const creditos = lancamentos.filter(
    (l) =>
      l.id != null &&
      l.status === 'realizado' &&
      l.tipo === 'receita' &&
      /credito|estorno|reembolso|devolucao|cancelamento/.test(normalizarNome(l.descricao)),
  )
  const usados = new Set<number>()
  const resultado: EstornoPareado[] = []
  for (const credito of creditos) {
    const despesa = lancamentos.find(
      (l) =>
        l.id != null &&
        !usados.has(l.id) &&
        l.status === 'realizado' &&
        l.tipo === 'despesa' &&
        l.data === credito.data &&
        Math.round(l.valor * 100) === Math.round(credito.valor * 100),
    )
    if (!despesa) continue
    usados.add(despesa.id!)
    resultado.push({
      data: credito.data,
      valor: credito.valor,
      creditoId: credito.id!,
      creditoDescricao: String(credito.descricao ?? '').trim(),
      despesaId: despesa.id!,
      despesaDescricao: String(despesa.descricao ?? '').trim(),
      sugestao: 'Crédito e despesa do mesmo valor no mesmo dia se anulam: confira se é estorno antes de contar os dois no mês.',
    })
  }
  return resultado.sort((a, b) => a.data.localeCompare(b.data))
}

export interface RevisaoDados {
  categoriasDuplicadas: GrupoDuplicado<Categoria>[]
  contasDuplicadas: GrupoDuplicado<ContaFinanceira>[]
  lancamentosProvaveisDuplicados: GrupoLancamentosDuplicados[]
  pixEntrePessoas: PixEntrePessoas[]
  autoTransferencias: AutoTransferencia[]
  estornosPareados: EstornoPareado[]
  totalAchados: number
}

export function revisarDados(
  contas: ContaFinanceira[],
  categorias: Categoria[],
  lancamentos: Lancamento[],
  titulares: string[] = [],
): RevisaoDados {
  const categoriasDuplicadas = detectarCategoriasDuplicadas(categorias)
  const contasDuplicadas = detectarContasDuplicadas(contas)
  const lancamentosProvaveisDuplicados = detectarLancamentosProvaveisDuplicados(lancamentos)
  const pixEntrePessoas = detectarPixEntrePessoas(lancamentos)
  const autoTransferencias = detectarAutoTransferencias(lancamentos, titulares, contas)
  const estornosPareados = detectarEstornosPareados(lancamentos)
  return {
    categoriasDuplicadas,
    contasDuplicadas,
    lancamentosProvaveisDuplicados,
    pixEntrePessoas,
    autoTransferencias,
    estornosPareados,
    // Só pendente real conta como achado: pessoa totalmente classificada
    // (acerto/empréstimo/devolução) é conferência resolvida, não problema.
    totalAchados:
      categoriasDuplicadas.length +
      contasDuplicadas.length +
      lancamentosProvaveisDuplicados.length +
      pixEntrePessoas.filter((p) => p.pendentes > 0).length +
      autoTransferencias.length +
      estornosPareados.length,
  }
}

/**
 * Pix entre pessoas da família — modelo (contexto do Vitor, 27/12/2026):
 * - Nicole ↔ Vitor para transporte/comida: ACERTO. Mover dinheiro para
 *   gasto compartilhado não é receita nem despesa nova; o gasto de
 *   verdade é o lançamento da compra, e o acerto do casal cuida dele.
 * - Mãe/Aline emprestam e ele devolve: EMPRÉSTIMO FAMILIAR. Entrada é
 *   dívida a devolver (passivo), devolução abate a dívida. Nenhum dos
 *   dois lados é receita/despesa do mês nem entra no acerto do casal.
 * A classificação mora em tags (sincroniza, reversível, sem migração):
 * natureza + pessoa. Só entra com confirmação na tela.
 */
export type NaturezaEntrePessoas = 'acerto' | 'emprestimo' | 'devolucao'

export const TAG_EMPRESTIMO_FAMILIAR = 'emprestimo-familiar'
export const TAG_DEVOLUCAO_EMPRESTIMO = 'devolucao-emprestimo'
const TAGS_NATUREZA: Record<NaturezaEntrePessoas, string> = {
  acerto: TAG_ACERTO_ENTRE_PESSOAS,
  emprestimo: TAG_EMPRESTIMO_FAMILIAR,
  devolucao: TAG_DEVOLUCAO_EMPRESTIMO,
}

export function naturezaEntrePessoas(l: Lancamento): NaturezaEntrePessoas | null {
  const tags = l.tags ?? []
  if (tags.includes(TAG_EMPRESTIMO_FAMILIAR)) return 'emprestimo'
  if (tags.includes(TAG_DEVOLUCAO_EMPRESTIMO)) return 'devolucao'
  if (tags.includes(TAG_ACERTO_ENTRE_PESSOAS)) return 'acerto'
  return null
}

export const TAG_PAREAMENTO_CONTAS_PROPRIAS = 'pareamento-contas'

/**
 * Acerto/empréstimo/devolução entre pessoas e transferência pareada entre
 * contas próprias: fora de receita/despesa nova e do acerto. O nome antigo
 * fica por compatibilidade dos consumidores; o pareamento entra aqui para
 * DRE, orçamento, fôlego e relatórios não contarem o mesmo dinheiro.
 */
export function ehMovimentoEntrePessoas(l: Lancamento): boolean {
  return naturezaEntrePessoas(l) != null || (l.tags ?? []).includes(TAG_PAREAMENTO_CONTAS_PROPRIAS)
}

function slugPessoa(pessoa: string): string {
  return normalizarNome(pessoa).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function pessoaClassificada(l: Lancamento): string | null {
  const tag = (l.tags ?? []).find((t) => t.startsWith('pessoa:'))
  return tag ? tag.slice('pessoa:'.length) : null
}

/** Tags novas ao classificar, preservando as demais e trocando a natureza anterior. */
export function tagsClassificacaoEntrePessoas(
  l: Lancamento,
  natureza: NaturezaEntrePessoas,
  pessoa: string,
): string[] {
  const restantes = (l.tags ?? []).filter(
    (t) => !Object.values(TAGS_NATUREZA).includes(t) && !t.startsWith('pessoa:'),
  )
  return [...restantes, TAGS_NATUREZA[natureza], `pessoa:${slugPessoa(pessoa)}`]
}

export interface SaldoComPessoa {
  pessoa: string
  /** Acerto: quanto entrou / saiu (informativo, não é dívida por si só). */
  acertoRecebido: number
  acertoEnviado: number
  /** Empréstimo: quanto a família ainda deve para a pessoa. */
  deveParaPessoa: number
  /** Empréstimo feito pela família: quanto a pessoa ainda deve. */
  pessoaDeve: number
  /** pessoaDeve - deveParaPessoa. Positivo: pessoa deve; negativo: família deve. */
  saldoEmprestimo: number
  texto: string
}

/**
 * Saldo por pessoa só dos lançamentos JÁ classificados (confirmados).
 * Empréstimo recebido (receita) aumenta o que deve; devolução (despesa)
 * abate. Empréstimo feito (despesa) vira a receber; devolução recebida
 * (receita) abate. Acerto não cria dívida aqui.
 */
export function saldosComPessoas(lancamentos: Lancamento[]): SaldoComPessoa[] {
  const porPessoa = new Map<string, SaldoComPessoa>()
  for (const l of lancamentos) {
    const natureza = naturezaEntrePessoas(l)
    if (!natureza || l.status !== 'realizado') continue
    const slug = pessoaClassificada(l) ?? slugPessoa(pessoaDoPix(l.descricao) ?? 'pessoa')
    const nome = pessoaDoPix(l.descricao) ?? slug.replace(/-/g, ' ')
    const atual =
      porPessoa.get(slug) ??
      { pessoa: nome, acertoRecebido: 0, acertoEnviado: 0, deveParaPessoa: 0, pessoaDeve: 0, saldoEmprestimo: 0, texto: '' }
    if (natureza === 'acerto') {
      if (l.tipo === 'receita') atual.acertoRecebido = arredondarCentavos(atual.acertoRecebido + l.valor)
      else if (l.tipo === 'despesa') atual.acertoEnviado = arredondarCentavos(atual.acertoEnviado + l.valor)
    } else if (natureza === 'emprestimo') {
      if (l.tipo === 'receita') atual.deveParaPessoa = arredondarCentavos(atual.deveParaPessoa + l.valor)
      else if (l.tipo === 'despesa') atual.pessoaDeve = arredondarCentavos(atual.pessoaDeve + l.valor)
    } else {
      if (l.tipo === 'despesa') atual.deveParaPessoa = arredondarCentavos(atual.deveParaPessoa - l.valor)
      else if (l.tipo === 'receita') atual.pessoaDeve = arredondarCentavos(atual.pessoaDeve - l.valor)
    }
    porPessoa.set(slug, atual)
  }
  return [...porPessoa.values()]
    .map((s) => {
      const saldoEmprestimo = arredondarCentavos(s.pessoaDeve - s.deveParaPessoa)
      const texto =
        saldoEmprestimo > 0
          ? `${s.pessoa} deve para a família`
          : saldoEmprestimo < 0
            ? `A família deve para ${s.pessoa}`
            : 'Empréstimo quitado / só acerto'
      return { ...s, saldoEmprestimo, texto }
    })
    .sort((a, b) => Math.abs(b.saldoEmprestimo) - Math.abs(a.saldoEmprestimo))
}

/**
 * Sugestão automática, sempre para confirmar: Pix recorrente com
 * titular da família (ex.: Nicole) tende a acerto de gasto
 * compartilhado. Pessoa fora dos titulares pode ser empréstimo —
 * quem decide é a pessoa, o app só pergunta do jeito certo.
 */
export function sugerirNaturezaPix(
  pix: PixEntrePessoas,
  titularesFamilia: string[],
): { natureza: NaturezaEntrePessoas; motivo: string } {
  const ehTitular = titularesFamilia.some(
    (t) => normalizarNome(t) === normalizarNome(pix.pessoa) ||
      normalizarNome(t).startsWith(`${normalizarNome(pix.pessoa)} `) ||
      normalizarNome(pix.pessoa).startsWith(`${normalizarNome(t)} `),
  )
  if (ehTitular) {
    return {
      natureza: 'acerto',
      motivo: `${pix.pessoa} é titular da família: Pix recorrente entre vocês costuma ser dinheiro para gasto compartilhado (transporte, comida), não receita nova.`,
    }
  }
  return {
    natureza: 'emprestimo',
    motivo: `${pix.pessoa} não é titular: se empresta e vocês devolvem, classifique como empréstimo familiar; se é só divisão de gasto, acerto.`,
  }
}
