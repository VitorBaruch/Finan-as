import type { TabelaNuvem } from './mapping'

/**
 * Reparo autocurativo de referências órfãs do sync.
 *
 * Com a PK (user_id, id) e as FKs compostas, uma linha local cuja
 * referência (categoria_id, conta_id…) não existe para o dono no banco
 * quebra o upsert com 23503 para sempre — foi o caso das regras seed do
 * aparelho apontando para categoria que a migração de 25/12/2026 apagou
 * do banco (duplicata de outro dono) ou que a fusão de seed removeu do
 * aparelho. Em vez de erro vermelho permanente, antes de subir (e de
 * novo se vier 23503) planejamos o conserto:
 *
 * - alvo existe no aparelho mas não sabemos se está na nuvem: sobe o alvo
 *   primeiro (categoria/conta antes de quem a usa);
 * - alvo é cópia seed e existe equivalente (mesmo nome/tipo) já na nuvem:
 *   religa para o equivalente;
 * - alvo sumiu: regra seed religa/cria a categoria padrão da palavra-chave
 *   e regra desconhecida órfã é descartada (só a regra, nunca lançamento);
 *   lançamento/recorrente/orçamento/meta ganham categoria/conta de
 *   fallback visível ("A classificar"/"Conta a classificar");
 *   referência opcional (conta destino, recorrente) é anulada;
 *   array de categorias permitidas é filtrado para as que existem.
 *
 * Este módulo é puro (planeja); quem executa é o sync.ts.
 */

export interface ErroRemotoFk {
  code?: string
  message?: string
}

/** Violação de FK (23503): referência não existe para o dono no banco. */
export function ehErroReferenciaOrfa(erro: ErroRemotoFk | null | undefined): boolean {
  if (!erro) return false
  if (erro.code === '23503') return true
  return (erro.message ?? '').toLowerCase().includes('foreign key constraint')
}

export interface ReferenciaFk {
  campo: string
  alvo: TabelaNuvem
  obrigatoria: boolean
  array?: boolean
}

/** FKs remotas compostas (user_id, x_id) por tabela sincronizada. */
export const REFERENCIAS_FK: Partial<Record<TabelaNuvem, ReferenciaFk[]>> = {
  contas: [{ campo: 'categoriasPermitidasIds', alvo: 'categorias', obrigatoria: false, array: true }],
  recorrentes: [
    { campo: 'categoriaId', alvo: 'categorias', obrigatoria: true },
    { campo: 'contaId', alvo: 'contas', obrigatoria: true },
  ],
  lancamentos: [
    { campo: 'categoriaId', alvo: 'categorias', obrigatoria: false },
    { campo: 'contaId', alvo: 'contas', obrigatoria: true },
    { campo: 'contaDestinoId', alvo: 'contas', obrigatoria: false },
    { campo: 'recorrenteId', alvo: 'recorrentes', obrigatoria: false },
  ],
  orcamentos: [{ campo: 'categoriaId', alvo: 'categorias', obrigatoria: true }],
  metas: [{ campo: 'contaId', alvo: 'contas', obrigatoria: true }],
  regras_categorizacao: [{ campo: 'categoriaId', alvo: 'categorias', obrigatoria: true }],
}

export type AcaoReparo =
  | { tipo: 'subir-alvo'; alvo: TabelaNuvem; id: number; campo: string }
  | { tipo: 'religar'; campo: string; de: number | null; para: number; motivo: string }
  | {
      tipo: 'criar-categoria'
      campo: string
      nome: string
      tipoCategoria: 'receita' | 'despesa'
      grupo?: string
      cor?: string
      ordem?: number
      motivo: string
    }
  | { tipo: 'criar-conta'; campo: string; nome: string; motivo: string }
  | { tipo: 'anular'; campo: string; de: number; motivo: string }
  | { tipo: 'filtrar-array'; campo: string; manter: number[]; motivo: string }
  | { tipo: 'descartar-linha'; motivo: string }

export interface ContextoReparo {
  /** Linhas locais das tabelas alvo (categorias, contas, recorrentes). */
  locais: Partial<Record<TabelaNuvem, Record<string, unknown>[]>>
  /** Ids que já sabemos existir na nuvem, por tabela alvo. */
  idsNaNuvem: Partial<Record<TabelaNuvem, ReadonlySet<number>>>
  /** Regras seed: palavra-chave -> nome da categoria padrão. */
  seedRegras?: { palavraChave: string; categoriaNome: string }[]
  /** Categorias seed (para recriar a que faltar com grupo/cor/ordem). */
  seedCategorias?: {
    nome: string
    tipo: 'receita' | 'despesa'
    grupo: string
    cor: string
    ordem: number
  }[]
  /**
   * Forçado (depois de um 23503): trata a referência como inexistente na
   * nuvem mesmo se o alvo existe no aparelho — religa para equivalente
   * conhecido ou cria fallback, em vez de tentar subir o alvo de novo.
   */
  forcar?: boolean
}

const normalizar = (v: unknown) =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

export const NOME_CATEGORIA_FALLBACK = 'A classificar'
export const NOME_CONTA_FALLBACK = 'Conta a classificar'

function equivalenteConhecido(
  alvo: TabelaNuvem,
  linhaAlvo: Record<string, unknown>,
  ctx: ContextoReparo,
): number | null {
  if (alvo !== 'categorias' && alvo !== 'contas') return null
  const conhecidos = ctx.idsNaNuvem[alvo] ?? new Set<number>()
  const achado = (ctx.locais[alvo] ?? []).find(
    (l) =>
      Number(l.id) !== Number(linhaAlvo.id) &&
      conhecidos.has(Number(l.id)) &&
      normalizar(l.nome) === normalizar(linhaAlvo.nome) &&
      normalizar(l.tipo) === normalizar(linhaAlvo.tipo),
  )
  return achado ? Number(achado.id) : null
}

function categoriaLocalPorNome(
  nome: string,
  ctx: ContextoReparo,
  excluirId?: number | null,
): number | null {
  const achada = (ctx.locais.categorias ?? []).find(
    (c) => normalizar(c.nome) === normalizar(nome) && Number(c.id) !== excluirId,
  )
  return achada ? Number(achada.id) : null
}

/** Ação para referência obrigatória/opcional cujo alvo sumiu de vez. */
function acaoAlvoSumido(
  tabela: TabelaNuvem,
  linha: Record<string, unknown>,
  ref: ReferenciaFk,
  de: number | null,
  ctx: ContextoReparo,
): AcaoReparo | null {
  const motivo = `${tabela}.${ref.campo} apontava para ${ref.alvo} inexistente (${de ?? 'vazio'})`
  if (!ref.obrigatoria) {
    // Lançamento sem categoria é válido na nuvem; mas categoria órfã ganha
    // fallback visível ("A classificar") em vez de sumir em silêncio.
    if (de == null) return null
    if (tabela === 'lancamentos' && ref.campo === 'categoriaId' && linha.tipo !== 'transferencia') {
      return {
        tipo: 'criar-categoria',
        campo: ref.campo,
        nome: NOME_CATEGORIA_FALLBACK,
        tipoCategoria: linha.tipo === 'receita' ? 'receita' : 'despesa',
        motivo,
      }
    }
    return { tipo: 'anular', campo: ref.campo, de, motivo }
  }
  if (tabela === 'regras_categorizacao') {
    const palavra = normalizar(linha.palavraChave)
    const seed = (ctx.seedRegras ?? []).find((r) => normalizar(r.palavraChave) === palavra)
    if (!seed) {
      return {
        tipo: 'descartar-linha',
        motivo: `regra "${String(linha.palavraChave ?? '')}" órfã descartada: ${motivo}`,
      }
    }
    const existente = categoriaLocalPorNome(seed.categoriaNome, ctx, de)
    if (existente != null) {
      return { tipo: 'religar', campo: ref.campo, de, para: existente, motivo }
    }
    const spec = (ctx.seedCategorias ?? []).find(
      (c) => normalizar(c.nome) === normalizar(seed.categoriaNome),
    )
    return {
      tipo: 'criar-categoria',
      campo: ref.campo,
      nome: seed.categoriaNome,
      tipoCategoria: spec?.tipo ?? 'despesa',
      grupo: spec?.grupo,
      cor: spec?.cor,
      ordem: spec?.ordem,
      motivo,
    }
  }
  if (ref.alvo === 'contas') {
    return { tipo: 'criar-conta', campo: ref.campo, nome: NOME_CONTA_FALLBACK, motivo }
  }
  const tipoCategoria = linha.tipo === 'receita' ? 'receita' : 'despesa'
  return {
    tipo: 'criar-categoria',
    campo: ref.campo,
    nome: NOME_CATEGORIA_FALLBACK,
    tipoCategoria,
    motivo,
  }
}

/**
 * Planeja o reparo das referências de uma linha local antes do upsert.
 * Lista vazia = referências íntegras, pode subir.
 */
export function planejarReparo(
  tabela: TabelaNuvem,
  linha: Record<string, unknown>,
  ctx: ContextoReparo,
): AcaoReparo[] {
  const acoes: AcaoReparo[] = []
  for (const ref of REFERENCIAS_FK[tabela] ?? []) {
    const valor = linha[ref.campo]
    const locaisAlvo = ctx.locais[ref.alvo] ?? []
    const conhecidos = ctx.idsNaNuvem[ref.alvo] ?? new Set<number>()

    if (ref.array) {
      if (!Array.isArray(valor) || valor.length === 0) continue
      const idsLocais = new Set(locaisAlvo.map((l) => Number(l.id)))
      const manter = valor.map(Number).filter((id) => idsLocais.has(id) || conhecidos.has(id))
      if (manter.length !== valor.length) {
        acoes.push({
          tipo: 'filtrar-array',
          campo: ref.campo,
          manter,
          motivo: `${tabela}.${ref.campo} tinha categoria inexistente`,
        })
      }
      // As que existem no aparelho mas não sabemos da nuvem sobem antes.
      for (const id of manter) {
        if (!conhecidos.has(id) && idsLocais.has(id) && !ctx.forcar) {
          acoes.push({ tipo: 'subir-alvo', alvo: ref.alvo, id, campo: ref.campo })
        }
      }
      continue
    }

    const de = valor == null ? null : Number(valor)
    if (de == null || !Number.isFinite(de)) {
      const acao = acaoAlvoSumido(tabela, linha, ref, null, ctx)
      if (acao) acoes.push(acao)
      continue
    }
    const alvoLocal = locaisAlvo.find((l) => Number(l.id) === de)
    if (alvoLocal && conhecidos.has(de) && !ctx.forcar) continue // íntegra
    if (alvoLocal && !ctx.forcar) {
      const equivalente = equivalenteConhecido(ref.alvo, alvoLocal, ctx)
      if (equivalente != null) {
        acoes.push({
          tipo: 'religar',
          campo: ref.campo,
          de,
          para: equivalente,
          motivo: `${tabela}.${ref.campo} religada para ${ref.alvo} equivalente já na nuvem`,
        })
      } else {
        acoes.push({ tipo: 'subir-alvo', alvo: ref.alvo, id: de, campo: ref.campo })
      }
      continue
    }
    if (alvoLocal && ctx.forcar) {
      const equivalente = equivalenteConhecido(ref.alvo, alvoLocal, ctx)
      if (equivalente != null) {
        acoes.push({
          tipo: 'religar',
          campo: ref.campo,
          de,
          para: equivalente,
          motivo: `${tabela}.${ref.campo} religada após erro de referência`,
        })
        continue
      }
      // Sem equivalente: cai para fallback/descartar como se tivesse sumido.
    }
    const acao = acaoAlvoSumido(tabela, linha, ref, de, ctx)
    if (acao) acoes.push(acao)
  }
  // Descartar a linha torna as demais ações inúteis.
  const descarte = acoes.find((a) => a.tipo === 'descartar-linha')
  return descarte ? [descarte] : acoes
}
