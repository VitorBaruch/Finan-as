import { supabase } from './supabaseClient'
import { gerarCodigoConvite, normalizarCodigo } from './familia'
import { paraLocal, type TabelaNuvem } from './mapping'
import { exigirOnlineParaAcaoSensivel } from './offline'
import type {
  Categoria,
  ContaFinanceira,
  ItemPatrimonial,
  Lancamento,
  LancamentoRecorrente,
  Meta,
  OrcamentoCategoria,
} from '../domain/types'

/**
 * Painel do consultor: quem presta gestão financeira acompanha várias
 * famílias, com consentimento. O consultor NÃO vira membro da família
 * (membro é único por pessoa); é um vínculo separado no banco, criado
 * por código e revogável a qualquer momento pelos dois lados.
 *
 * Isolamento: os dados de cada família são lidos direto da nuvem para
 * a ficha (buscarDadosFamiliaRemota) e nunca gravados no Dexie pessoal
 * do consultor. Tarefas/plano/reuniões/honorários/notas vivem nas
 * tabelas consultor_* via funções consultor_* (ver migração
 * 20261225_consultor.sql).
 */

export type StatusVinculo = 'convidado' | 'ativo' | 'revogado'
export type AcessoConsultor = 'so_ver' | 'pode_lancar'

export interface VinculoConsultor {
  id: string
  nomeFamilia: string
  status: StatusVinculo
  acesso: AcessoConsultor
  donoUserId: string | null
  familiaId: string | null
  consentidoEm: string | null
  expiraEm: string | null
  criadoEm: string
  honorarioMensal: number | null
}

export interface PerfilConsultor {
  nomeEmpresa: string
  nomeConsultor: string
  logoUrl: string
  corPrimaria: string
  telefone: string
}

export interface TarefaConsultor {
  id: string
  vinculoId: string | null
  titulo: string
  descricao: string
  prazo: string | null
  status: 'aberta' | 'concluida' | 'adiada'
  origem: string
  alertaChave: string | null
  criadoEm: string
}

export interface PlanoAcao {
  id: string
  vinculoId: string
  titulo: string
  descricao: string
  categoriaNome: string
  tetoValor: number | null
  prazo: string | null
  status: 'combinado' | 'cumprido' | 'atrasado' | 'cancelado'
  criadoEm: string
}

export interface ReuniaoConsultor {
  id: string
  vinculoId: string
  quando: string
  pauta: string
  decisoes: string
  proximaData: string | null
  status: 'agendada' | 'realizada' | 'cancelada'
}

export interface Honorario {
  id: string
  vinculoId: string
  competencia: string
  valor: number
  vencimento: string
  pagoEm: string | null
}

export interface NotaConsultor {
  id: string
  vinculoId: string
  texto: string
  visivelFamilia: boolean
  criadoEm: string
}

export interface PainelConsultorDados {
  perfil: PerfilConsultor
  vinculos: VinculoConsultor[]
  tarefas: TarefaConsultor[]
  plano: PlanoAcao[]
  reunioes: ReuniaoConsultor[]
  honorarios: Honorario[]
  notas: NotaConsultor[]
}

/** Dados de uma família lidos da nuvem (nunca gravados no aparelho). */
export interface DadosFamiliaRemota {
  lancamentos: Lancamento[]
  contas: ContaFinanceira[]
  categorias: Categoria[]
  orcamentos: OrcamentoCategoria[]
  metas: Meta[]
  itensPatrimoniais: ItemPatrimonial[]
  recorrentes: LancamentoRecorrente[]
}

/** Lado da família: quem acompanha a gente e o que foi combinado. */
export interface MeuConsultor {
  vinculos: {
    id: string
    status: StatusVinculo
    acesso: AcessoConsultor
    nomeFamilia: string
    consentidoEm: string | null
    consultor: PerfilConsultor
  }[]
  plano: PlanoAcao[]
  reunioes: ReuniaoConsultor[]
  notas: NotaConsultor[]
}

export function gerarCodigoConsultor(): string {
  return gerarCodigoConvite()
}

type Linha = Record<string, unknown>
const texto = (v: unknown): string => (typeof v === 'string' ? v : '')
const textoOuNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const numeroOuNull = (v: unknown): number | null =>
  v == null ? null : typeof v === 'number' ? v : Number(v)

function converterPerfil(bruto: Linha | null | undefined): PerfilConsultor {
  return {
    nomeEmpresa: texto(bruto?.nome_empresa),
    nomeConsultor: texto(bruto?.nome_consultor),
    logoUrl: texto(bruto?.logo_url),
    corPrimaria: texto(bruto?.cor_primaria) || '#7c3aed',
    telefone: texto(bruto?.telefone),
  }
}

function converterVinculo(v: Linha): VinculoConsultor {
  return {
    id: texto(v.id),
    nomeFamilia: texto(v.nome_familia),
    status: (texto(v.status) || 'convidado') as StatusVinculo,
    acesso: (texto(v.acesso) || 'so_ver') as AcessoConsultor,
    donoUserId: textoOuNull(v.dono_user_id),
    familiaId: textoOuNull(v.familia_id),
    consentidoEm: textoOuNull(v.consentido_em),
    expiraEm: textoOuNull(v.expira_em),
    criadoEm: texto(v.criado_em),
    honorarioMensal: numeroOuNull(v.honorario_mensal),
  }
}

function converterPlano(p: Linha): PlanoAcao {
  return {
    id: texto(p.id),
    vinculoId: texto(p.vinculo_id),
    titulo: texto(p.titulo),
    descricao: texto(p.descricao),
    categoriaNome: texto(p.categoria_nome),
    tetoValor: numeroOuNull(p.teto_valor),
    prazo: textoOuNull(p.prazo),
    status: (texto(p.status) || 'combinado') as PlanoAcao['status'],
    criadoEm: texto(p.criado_em),
  }
}

function converterReuniao(r: Linha): ReuniaoConsultor {
  return {
    id: texto(r.id),
    vinculoId: texto(r.vinculo_id),
    quando: texto(r.quando),
    pauta: texto(r.pauta),
    decisoes: texto(r.decisoes),
    proximaData: textoOuNull(r.proxima_data),
    status: (texto(r.status) || 'agendada') as ReuniaoConsultor['status'],
  }
}

function converterNota(n: Linha): NotaConsultor {
  return {
    id: texto(n.id),
    vinculoId: texto(n.vinculo_id),
    texto: texto(n.texto),
    visivelFamilia: !!n.visivel_familia,
    criadoEm: texto(n.criado_em),
  }
}

async function rpc<T>(nome: string, parametros?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('A nuvem não está configurada neste aparelho.')
  const { data, error } = await supabase.rpc(nome, parametros)
  if (error) throw new Error(traduzirErro(error.message))
  return data as T
}

function traduzirErro(mensagem: string): string {
  if (/could not find the function|schema cache/i.test(mensagem)) {
    return 'O painel do consultor ainda não está liberado no servidor. Tente de novo mais tarde.'
  }
  if (/jwt|not authenticated|auth/i.test(mensagem)) {
    return 'Entre na sua conta primeiro.'
  }
  return mensagem
}

export async function buscarPainelConsultor(): Promise<PainelConsultorDados> {
  const bruto = await rpc<Linha>('consultor_painel')
  const lista = (chave: string): Linha[] => (Array.isArray(bruto[chave]) ? (bruto[chave] as Linha[]) : [])
  return {
    perfil: converterPerfil(bruto.perfil as Linha),
    vinculos: lista('vinculos').map(converterVinculo),
    tarefas: lista('tarefas').map((t) => ({
      id: texto(t.id),
      vinculoId: textoOuNull(t.vinculo_id),
      titulo: texto(t.titulo),
      descricao: texto(t.descricao),
      prazo: textoOuNull(t.prazo),
      status: (texto(t.status) || 'aberta') as TarefaConsultor['status'],
      origem: texto(t.origem) || 'manual',
      alertaChave: textoOuNull(t.alerta_chave),
      criadoEm: texto(t.criado_em),
    })),
    plano: lista('plano').map(converterPlano),
    reunioes: lista('reunioes').map(converterReuniao),
    honorarios: lista('honorarios').map((h) => ({
      id: texto(h.id),
      vinculoId: texto(h.vinculo_id),
      competencia: texto(h.competencia),
      valor: numeroOuNull(h.valor) ?? 0,
      vencimento: texto(h.vencimento),
      pagoEm: textoOuNull(h.pago_em),
    })),
    notas: lista('notas').map(converterNota),
  }
}

export async function criarConviteConsultor(codigo: string, nomeFamilia: string): Promise<void> {
  exigirOnlineParaAcaoSensivel('convidar consultor')
  await rpc('consultor_criar_convite', {
    p_codigo: normalizarCodigo(codigo),
    p_nome_familia: nomeFamilia,
  })
}

export async function cancelarConviteConsultor(id: string): Promise<void> {
  exigirOnlineParaAcaoSensivel('cancelar convite de consultor')
  await rpc('consultor_revogar', { p_id: id })
}

export async function revogarVinculoConsultor(id: string): Promise<void> {
  exigirOnlineParaAcaoSensivel('revogar o consultor')
  await rpc('consultor_revogar', { p_id: id })
}

export async function salvarPerfilConsultor(perfil: PerfilConsultor): Promise<void> {
  await rpc('consultor_salvar_perfil', {
    p: {
      nome_empresa: perfil.nomeEmpresa,
      nome_consultor: perfil.nomeConsultor,
      logo_url: perfil.logoUrl,
      cor_primaria: perfil.corPrimaria,
      telefone: perfil.telefone,
    },
  })
}

async function salvarRegistro(tipo: string, registro: Linha): Promise<void> {
  await rpc('consultor_salvar_registro', { p_tipo: tipo, p: registro })
}

export async function salvarTarefaConsultor(
  tarefa: Partial<TarefaConsultor> & { titulo: string },
): Promise<void> {
  await salvarRegistro('tarefa', {
    id: tarefa.id ?? null,
    vinculo_id: tarefa.vinculoId ?? null,
    titulo: tarefa.titulo,
    descricao: tarefa.descricao ?? '',
    prazo: tarefa.prazo ?? null,
    status: tarefa.status ?? 'aberta',
    origem: tarefa.origem ?? 'manual',
    alerta_chave: tarefa.alertaChave ?? null,
  })
}

export async function salvarPlanoAcao(
  plano: Partial<PlanoAcao> & { vinculoId: string; titulo: string },
): Promise<void> {
  await salvarRegistro('plano', {
    id: plano.id ?? null,
    vinculo_id: plano.vinculoId,
    titulo: plano.titulo,
    descricao: plano.descricao ?? '',
    categoria_nome: plano.categoriaNome ?? '',
    teto_valor: plano.tetoValor ?? null,
    prazo: plano.prazo ?? null,
    status: plano.status ?? 'combinado',
  })
}

export async function salvarReuniaoConsultor(
  reuniao: Partial<ReuniaoConsultor> & { vinculoId: string; quando: string },
): Promise<void> {
  await salvarRegistro('reuniao', {
    id: reuniao.id ?? null,
    vinculo_id: reuniao.vinculoId,
    quando: reuniao.quando,
    pauta: reuniao.pauta ?? '',
    decisoes: reuniao.decisoes ?? '',
    proxima_data: reuniao.proximaData ?? null,
    status: reuniao.status ?? 'agendada',
  })
}

export async function salvarHonorario(
  honorario: Partial<Honorario> & {
    vinculoId: string
    competencia: string
    valor: number
    vencimento: string
  },
): Promise<void> {
  await salvarRegistro('honorario', {
    id: honorario.id ?? null,
    vinculo_id: honorario.vinculoId,
    competencia: honorario.competencia,
    valor: honorario.valor,
    vencimento: honorario.vencimento,
    pago_em: honorario.pagoEm ?? null,
  })
}

export async function salvarNotaConsultor(
  nota: Partial<NotaConsultor> & { vinculoId: string; texto: string },
): Promise<void> {
  await salvarRegistro('nota', {
    id: nota.id ?? null,
    vinculo_id: nota.vinculoId,
    texto: nota.texto,
    visivel_familia: nota.visivelFamilia ?? false,
  })
}

export async function excluirRegistroConsultor(
  tipo: 'tarefa' | 'plano' | 'reuniao' | 'honorario' | 'nota',
  id: string,
): Promise<void> {
  await rpc('consultor_excluir_registro', { p_tipo: tipo, p_id: id })
}

/**
 * Lê os dados de uma família direto da nuvem (o RLS só libera com
 * vínculo ativo). Nada é gravado no aparelho do consultor.
 */
export async function buscarDadosFamiliaRemota(donoUserId: string): Promise<DadosFamiliaRemota> {
  if (!supabase) throw new Error('A nuvem não está configurada neste aparelho.')
  async function ler<T>(tabela: TabelaNuvem): Promise<T[]> {
    const { data, error } = await supabase!
      .from(tabela)
      .select('*')
      .eq('user_id', donoUserId)
      .limit(5000)
    if (error) throw new Error(traduzirErro(error.message))
    return (data ?? []).map((linha) => paraLocal(tabela, linha as Linha) as T)
  }
  const [lancamentos, contas, categorias, orcamentos, metas, itensPatrimoniais, recorrentes] =
    await Promise.all([
      ler<Lancamento>('lancamentos'),
      ler<ContaFinanceira>('contas'),
      ler<Categoria>('categorias'),
      ler<OrcamentoCategoria>('orcamentos'),
      ler<Meta>('metas'),
      ler<ItemPatrimonial>('itens_patrimoniais'),
      ler<LancamentoRecorrente>('recorrentes'),
    ])
  return { lancamentos, contas, categorias, orcamentos, metas, itensPatrimoniais, recorrentes }
}

// ---------- Lado da família ----------

export async function buscarMeuConsultor(): Promise<MeuConsultor> {
  const bruto = await rpc<Linha>('consultor_meu')
  const lista = (chave: string): Linha[] => (Array.isArray(bruto[chave]) ? (bruto[chave] as Linha[]) : [])
  return {
    vinculos: lista('vinculos').map((v) => ({
      id: texto(v.id),
      status: (texto(v.status) || 'ativo') as StatusVinculo,
      acesso: (texto(v.acesso) || 'so_ver') as AcessoConsultor,
      nomeFamilia: texto(v.nome_familia),
      consentidoEm: textoOuNull(v.consentido_em),
      consultor: converterPerfil(v.consultor as Linha),
    })),
    plano: lista('plano').map(converterPlano),
    reunioes: lista('reunioes').map(converterReuniao),
    notas: lista('notas').map(converterNota),
  }
}

export async function aceitarConsultor(
  codigo: string,
  acesso: AcessoConsultor,
  nomeFamilia: string,
): Promise<void> {
  exigirOnlineParaAcaoSensivel('aceitar o consultor')
  await rpc('consultor_aceitar', {
    p_codigo: normalizarCodigo(codigo),
    p_acesso: acesso,
    p_nome_familia: nomeFamilia,
  })
}

export async function revogarMeuConsultor(id: string): Promise<void> {
  exigirOnlineParaAcaoSensivel('revogar o consultor')
  await rpc('consultor_revogar', { p_id: id })
}

/** Prévia do convite do consultor para quem abre o link ainda sem conta. */
export interface PreviaConviteConsultor {
  estado: 'valido' | 'expirado' | 'usado' | 'revogado' | 'inexistente'
  nomeConsultor: string
  nomeEmpresa: string
  nomeFamilia: string
  expiraEm: string | null
}

export async function previaConviteConsultor(codigo: string): Promise<PreviaConviteConsultor> {
  const bruto = await rpc<Linha>('consultor_convite_previa', {
    p_codigo: normalizarCodigo(codigo),
  })
  return {
    estado: (texto(bruto.estado) || 'inexistente') as PreviaConviteConsultor['estado'],
    nomeConsultor: texto(bruto.nome_consultor),
    nomeEmpresa: texto(bruto.nome_empresa),
    nomeFamilia: texto(bruto.nome_familia),
    expiraEm: textoOuNull(bruto.expira_em),
  }
}
