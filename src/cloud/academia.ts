import { supabase } from './supabaseClient'
import { buscarMinhaFamilia, type MinhaFamilia } from './familia'

/**
 * Academia CFO na nuvem: progresso das aulas (modos 'casa' e 'zero') e
 * histórico de diagnósticos, nas tabelas academia_progresso /
 * academia_diagnosticos (migração 20261225_academia.sql).
 *
 * Contrato com a tela da Academia:
 * - Sem login (ou sem nuvem configurada), carregar devolve [] / null e
 *   salvar é um no-op silencioso: a tela guarda o progresso local
 *   (Dexie) e nada quebra no modo local.
 * - Erro de rede/servidor também nunca estoura para a tela: carregar
 *   devolve vazio e salvar desiste em silêncio (o local continua valendo;
 *   o próximo salvamento tenta de novo).
 * - O progresso é por pessoa: cada membro da família tem as próprias
 *   linhas (membroNome diz de quem é), mas todos leem o progresso da
 *   família inteira (dono_user_id = dono dos dados). Quem não tem
 *   família é o próprio dono.
 * - salvarProgressoAcademia é upsert idempotente por
 *   usuário + modo + aula: salvar de novo atualiza a mesma linha.
 */

export interface RegistroProgressoAcademia {
  modo: 'casa' | 'zero'
  aulaSlug: string
  status: 'em-andamento' | 'concluida' | 'missao-concluida'
  xp: number
  quizPontos?: number | null
  missaoStatus?: string | null
  membroNome?: string | null
  concluidaEm?: string | null
}

export interface DiagnosticoAcademia {
  nota: number | null
  faixa: string
  motivos: string[]
  proximoPasso: string
  criadoEm: string
}

interface Contexto {
  usuarioId: string
  donoId: string
  familiaId: string | null
  meuNome: string | null
}

// A família muda raramente; um cache curto evita uma chamada extra a
// cada aula salva (a tela pode salvar várias em sequência).
let cacheFamilia: { usuarioId: string; familia: MinhaFamilia | null; quando: number } | null = null

async function contexto(): Promise<Contexto | null> {
  if (!supabase) return null
  try {
    const { data } = await supabase.auth.getSession()
    const usuario = data.session?.user
    if (!usuario) return null

    let familia: MinhaFamilia | null = null
    if (
      cacheFamilia &&
      cacheFamilia.usuarioId === usuario.id &&
      Date.now() - cacheFamilia.quando < 60_000
    ) {
      familia = cacheFamilia.familia
    } else {
      try {
        familia = await buscarMinhaFamilia()
      } catch {
        familia = null
      }
      cacheFamilia = { usuarioId: usuario.id, familia, quando: Date.now() }
    }

    const euNaFamilia = familia?.membros.find((m) => m.ehVoce)
    const nomePerfil =
      (usuario.user_metadata?.full_name as string | undefined) ||
      (usuario.user_metadata?.name as string | undefined) ||
      null
    return {
      usuarioId: usuario.id,
      donoId: familia?.donoUserId ?? usuario.id,
      familiaId: familia?.familiaId ?? null,
      meuNome: euNaFamilia?.nome?.trim() || nomePerfil,
    }
  } catch {
    return null
  }
}

type Linha = Record<string, unknown>

function converterProgresso(linha: Linha): RegistroProgressoAcademia {
  return {
    modo: linha.modo === 'zero' ? 'zero' : 'casa',
    aulaSlug: typeof linha.aula_slug === 'string' ? linha.aula_slug : '',
    status:
      linha.status === 'concluida' || linha.status === 'missao-concluida'
        ? linha.status
        : 'em-andamento',
    xp: typeof linha.xp === 'number' ? linha.xp : Number(linha.xp ?? 0) || 0,
    quizPontos: linha.quiz_pontos == null ? null : Number(linha.quiz_pontos),
    missaoStatus: typeof linha.missao_status === 'string' ? linha.missao_status : null,
    membroNome: typeof linha.membro_nome === 'string' ? linha.membro_nome : null,
    concluidaEm: typeof linha.concluida_em === 'string' ? linha.concluida_em : null,
  }
}

async function lerProgressoDoDono(donoId: string): Promise<RegistroProgressoAcademia[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('academia_progresso')
    .select('modo, aula_slug, status, xp, quiz_pontos, missao_status, membro_nome, concluida_em')
    .eq('dono_user_id', donoId)
    .order('atualizado_em', { ascending: true })
    .limit(1000)
  if (error || !data) return []
  return (data as Linha[]).map(converterProgresso).filter((r) => r.aulaSlug)
}

/** Progresso da família inteira (todos os membros), ou [] sem login/erro. */
export async function carregarProgressoAcademia(): Promise<RegistroProgressoAcademia[]> {
  try {
    const ctx = await contexto()
    if (!ctx) return []
    return await lerProgressoDoDono(ctx.donoId)
  } catch {
    return []
  }
}

/**
 * Salva (upsert) o progresso de uma aula do usuário logado.
 * Sem login é no-op silencioso — a tela guarda local.
 */
export async function salvarProgressoAcademia(r: RegistroProgressoAcademia): Promise<void> {
  try {
    const ctx = await contexto()
    if (!ctx || !supabase || !r.aulaSlug) return
    const agora = new Date().toISOString()
    await supabase.from('academia_progresso').upsert(
      {
        user_id: ctx.usuarioId,
        dono_user_id: ctx.donoId,
        familia_id: ctx.familiaId,
        modo: r.modo,
        aula_slug: r.aulaSlug,
        status: r.status,
        xp: Math.max(0, Math.round(r.xp || 0)),
        quiz_pontos: r.quizPontos == null ? null : Math.max(0, Math.round(r.quizPontos)),
        missao_status: r.missaoStatus ?? null,
        membro_nome: r.membroNome?.trim() || ctx.meuNome,
        concluida_em:
          r.concluidaEm ?? (r.status === 'em-andamento' ? null : agora),
        atualizado_em: agora,
      },
      { onConflict: 'user_id,modo,aula_slug' },
    )
  } catch {
    // Silencioso de propósito: o progresso local continua valendo.
  }
}

/** Diagnóstico mais recente da família, ou null sem login/erro/nenhum. */
export async function carregarDiagnosticoAnterior(): Promise<DiagnosticoAcademia | null> {
  try {
    const ctx = await contexto()
    if (!ctx || !supabase) return null
    const { data, error } = await supabase
      .from('academia_diagnosticos')
      .select('nota, faixa, motivos, proximo_passo, criado_em')
      .eq('dono_user_id', ctx.donoId)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error || !data) return null
    const linha = data as Linha
    return {
      nota: linha.nota == null ? null : Number(linha.nota),
      faixa: typeof linha.faixa === 'string' ? linha.faixa : '',
      motivos: Array.isArray(linha.motivos)
        ? linha.motivos.filter((m): m is string => typeof m === 'string')
        : [],
      proximoPasso: typeof linha.proximo_passo === 'string' ? linha.proximo_passo : '',
      criadoEm: typeof linha.criado_em === 'string' ? linha.criado_em : '',
    }
  } catch {
    return null
  }
}

/** Registra um diagnóstico no histórico. Sem login é no-op silencioso. */
export async function salvarDiagnosticoAcademia(d: {
  nota: number | null
  faixa: string
  motivos: string[]
  proximoPasso: string
}): Promise<void> {
  try {
    const ctx = await contexto()
    if (!ctx || !supabase) return
    await supabase.from('academia_diagnosticos').insert({
      user_id: ctx.usuarioId,
      dono_user_id: ctx.donoId,
      familia_id: ctx.familiaId,
      nota: d.nota,
      faixa: d.faixa ?? '',
      motivos: Array.isArray(d.motivos) ? d.motivos : [],
      proximo_passo: d.proximoPasso ?? '',
    })
  } catch {
    // Silencioso de propósito: o diagnóstico local continua valendo.
  }
}

/**
 * Progresso de uma família atendida, para o painel do consultor.
 * O RLS só libera com vínculo ativo; sem acesso devolve [].
 */
export async function carregarProgressoFamiliaConsultor(
  familiaDonoId: string,
): Promise<RegistroProgressoAcademia[]> {
  try {
    if (!supabase || !familiaDonoId) return []
    const { data } = await supabase.auth.getSession()
    if (!data.session?.user) return []
    return await lerProgressoDoDono(familiaDonoId)
  } catch {
    return []
  }
}

/**
 * Lista curta de aulas que o consultor pode atribuir pelo plano de ação.
 * Duplicada de propósito (sem importar src/domain/academia*) para não
 * acoplar o painel ao conteúdo; slugs alinhados às trilhas casa (academiaPersonalizada) e zero (academiaConteudo).
 */
export const AULAS_ATRIBUIVEIS: { modo: 'casa' | 'zero'; slug: string; titulo: string }[] = [
  { modo: 'casa', slug: 'casa-comecar', titulo: 'Sua casa, seus números: por onde começar' },
  { modo: 'casa', slug: 'casa-folego', titulo: 'Quantos dias a casa aguenta sem entrar dinheiro' },
  { modo: 'casa', slug: 'casa-livre-por-dia', titulo: 'Quanto dá para gastar por dia sem quebrar o mês' },
  { modo: 'casa', slug: 'casa-para-onde-foi', titulo: 'Para onde foi o dinheiro este mês' },
  { modo: 'casa', slug: 'casa-orcamento', titulo: 'Orçamento com os seus limites reais' },
  { modo: 'casa', slug: 'casa-cartao-dividas', titulo: 'Cartão e dívidas: sair do buraco primeiro' },
  { modo: 'casa', slug: 'casa-reserva', titulo: 'Reserva da casa: quantos dias você já cobre' },
  { modo: 'casa', slug: 'casa-casal-divisao', titulo: 'Dinheiro do casal sem briga: divisão e acerto' },
  { modo: 'casa', slug: 'casa-salario-ponto', titulo: 'Salário, ponto e próximo pagamento' },
  { modo: 'zero', slug: 'zero-entra-sai-sobra', titulo: 'Entra, sai, sobra: as três perguntas de todo mês' },
  { modo: 'zero', slug: 'sair-do-rotativo', titulo: 'Como sair do cartão de crédito rotativo' },
  { modo: 'zero', slug: 'reserva-de-emergencia', titulo: 'O que é uma reserva de emergência e quanto guardar' },
  { modo: 'zero', slug: 'zero-casal-conversa', titulo: 'Conversar sobre dinheiro em casal sem virar briga' },
  { modo: 'zero', slug: 'zero-holerite', titulo: 'Ler o holerite sem medo' },
]
