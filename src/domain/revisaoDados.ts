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
  'para', 'de', 'do', 'da', 'compra', 'debito', 'credito', 'banco', 'conta',
])

function tokensDescricao(descricao: string): Set<string> {
  return new Set(
    normalizarNome(descricao)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !PALAVRAS_GENERICAS.has(t) && !/^\d+$/.test(t)),
  )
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
 * Critério (conservador, é sugestão para confirmar, não certeza):
 * mesmo tipo, mesmo valor ao centavo, datas a até 45 dias e pelo menos
 * um vínculo forte: mesma recorrência, mesma categoria com descrição
 * parecida, ou previsto+realizado na mesma categoria.
 * Recorrência mensal legítima (dois realizados da mesma recorrência em
 * meses diferentes) não entra: realizado+realizado exige mesmo mês.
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
      if (dias > 45) continue
      const mesmoMes = a.data.slice(0, 7) === b.data.slice(0, 7)
      const ambosRealizados = a.status === 'realizado' && b.status === 'realizado'
      if (ambosRealizados && !mesmoMes) continue
      const mesmaRecorrencia = a.recorrenteId != null && a.recorrenteId === b.recorrenteId
      const mesmaCategoria = a.categoriaId != null && a.categoriaId === b.categoriaId
      const tokensA = tokensDescricao(a.descricao)
      const descricaoParecida = [...tokensDescricao(b.descricao)].some((t) => tokensA.has(t))
      const previstoERealizado = a.status !== b.status

      if (mesmaRecorrencia) unir(a.id!, b.id!, 'mesma recorrência')
      else if (previstoERealizado && mesmaCategoria) unir(a.id!, b.id!, 'previsto aberto com realizado do mesmo valor na categoria')
      else if (mesmaCategoria && descricaoParecida) unir(a.id!, b.id!, 'mesmo valor, categoria e descrição parecida')
      else if (previstoERealizado && descricaoParecida) unir(a.id!, b.id!, 'previsto aberto com realizado de descrição parecida')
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

/**
 * Nome da pessoa numa descrição de Pix/transferência, quando dá para ler:
 * "Pix recebido de Nicole", "Transferência enviada para Celia Maria",
 * "Pix - Nicole Bassi". Sem padrão reconhecível, null (não chuta).
 */
export function pessoaDoPix(descricao: string): string | null {
  const texto = String(descricao ?? '').trim()
  if (!/\bpix\b|transfer/i.test(texto)) return null
  const padroes = [
    /(?:recebid[oa]|enviad[oa]|transferid[oa])\s+(?:de|para|por)\s+(.+)$/i,
    /(?:pix|transfer[êe]ncia)\s*(?:de|para)\s+(.+)$/i,
    /^(?:pix|transfer[êe]ncia)\s*[-–:]\s*(.+)$/i,
  ]
  for (const padrao of padroes) {
    const achado = texto.match(padrao)?.[1]?.trim().replace(/\s+/g, ' ')
    if (achado && achado.length >= 3 && !/^\d/.test(achado)) {
      return achado.replace(/\b\w/g, (c) => c.toUpperCase())
    }
  }
  return null
}

export interface PixEntrePessoas {
  pessoa: string
  recebido: number
  enviado: number
  /** recebido - enviado: positivo = a pessoa colocou mais do que tirou. */
  liquido: number
  lancamentoIds: number[]
  jaMarcados: number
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
      { chave, pessoa, recebido: 0, enviado: 0, liquido: 0, lancamentoIds: [], jaMarcados: 0 }
    if (l.tipo === 'receita') atual.recebido = arredondarCentavos(atual.recebido + l.valor)
    else atual.enviado = arredondarCentavos(atual.enviado + l.valor)
    atual.lancamentoIds.push(l.id)
    if (ehAcertoEntrePessoas(l)) atual.jaMarcados++
    porPessoa.set(chave, atual)
  }
  return [...porPessoa.values()]
    .filter((p) => p.recebido > 0 && p.enviado > 0)
    .map(({ chave: _chave, ...p }) => ({ ...p, liquido: arredondarCentavos(p.recebido - p.enviado) }))
    .sort((a, b) => b.recebido + b.enviado - (a.recebido + a.enviado))
}

export interface RevisaoDados {
  categoriasDuplicadas: GrupoDuplicado<Categoria>[]
  contasDuplicadas: GrupoDuplicado<ContaFinanceira>[]
  lancamentosProvaveisDuplicados: GrupoLancamentosDuplicados[]
  pixEntrePessoas: PixEntrePessoas[]
  totalAchados: number
}

export function revisarDados(
  contas: ContaFinanceira[],
  categorias: Categoria[],
  lancamentos: Lancamento[],
): RevisaoDados {
  const categoriasDuplicadas = detectarCategoriasDuplicadas(categorias)
  const contasDuplicadas = detectarContasDuplicadas(contas)
  const lancamentosProvaveisDuplicados = detectarLancamentosProvaveisDuplicados(lancamentos)
  const pixEntrePessoas = detectarPixEntrePessoas(lancamentos)
  return {
    categoriasDuplicadas,
    contasDuplicadas,
    lancamentosProvaveisDuplicados,
    pixEntrePessoas,
    totalAchados:
      categoriasDuplicadas.length +
      contasDuplicadas.length +
      lancamentosProvaveisDuplicados.length +
      pixEntrePessoas.length,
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

/** Acerto/empréstimo/devolução entre pessoas: fora de receita/despesa nova. */
export function ehMovimentoEntrePessoas(l: Lancamento): boolean {
  return naturezaEntrePessoas(l) != null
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
