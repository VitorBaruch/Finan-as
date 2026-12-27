import { supabase } from './supabaseClient'
import { normalizarCodigo } from './familia'
import {
  PERFIL_PRO_PADRAO,
  type ConfirmacaoReuniao,
  type EtapaInteressado,
  type PerfilPro,
  type Periodicidade,
  type StatusProposta,
  type TipoAtuacao,
} from '../domain/consultorPro'

/**
 * Frente "consultor profissional" na nuvem: perfil/escopo, proposta
 * com aceite registrado, CRM de interessados, agenda com link e
 * confirmação, preparação salva e recomendação (trava CVM também no
 * banco). Tudo pelas funções consultor_pro_* da migração
 * 20261227_consultor_pro.sql — nenhum acesso direto às tabelas.
 */

export interface PropostaConsultor {
  id: string
  vinculoId: string
  escopo: string
  valor: number
  periodicidade: Periodicidade
  diaVencimento: number
  versao: number
  status: StatusProposta
  aceitoEm: string | null
  criadoEm: string
}

export interface Interessado {
  id: string
  nome: string
  contato: string
  origem: string
  etapa: EtapaInteressado
  diagnosticoEm: string | null
  observacao: string
  vinculoId: string | null
  criadoEm: string
  atualizadoEm: string
}

export interface Recomendacao {
  id: string
  vinculoId: string
  texto: string
  registroCvm: string
  criadoEm: string
}

/** Campos novos da reunião (o resto vem de consultor.ts). */
export interface ReuniaoPro {
  id: string
  vinculoId: string
  linkVideo: string
  confirmacao: ConfirmacaoReuniao
  confirmadaEm: string | null
  preparacao: string
  preparacaoEm: string | null
}

export interface PainelProDados {
  perfil: PerfilPro
  propostas: PropostaConsultor[]
  interessados: Interessado[]
  recomendacoes: Recomendacao[]
  reunioes: ReuniaoPro[]
}

/** Lado da família: quem é o consultor, proposta, reuniões, recomendações. */
export interface MeuConsultorPro {
  vinculos: {
    id: string
    nomeFamilia: string
    consultor: {
      nomeEmpresa: string
      nomeConsultor: string
      telefone: string
    } & PerfilPro
  }[]
  propostas: PropostaConsultor[]
  reunioes: {
    id: string
    vinculoId: string
    quando: string
    pauta: string
    status: 'agendada' | 'realizada' | 'cancelada'
    linkVideo: string
    confirmacao: ConfirmacaoReuniao
    confirmadaEm: string | null
  }[]
  recomendacoes: Recomendacao[]
}

type Linha = Record<string, unknown>
const texto = (v: unknown): string => (typeof v === 'string' ? v : '')
const textoOuNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const numero = (v: unknown): number => (typeof v === 'number' ? v : Number(v) || 0)

function converterPerfil(bruto: Linha | null | undefined): PerfilPro {
  const tipo = texto(bruto?.tipo_atuacao)
  return {
    tipoAtuacao: (['educador', 'planejador', 'consultor_cvm', 'assessor'].includes(tipo)
      ? tipo
      : PERFIL_PRO_PADRAO.tipoAtuacao) as TipoAtuacao,
    registroCvm: texto(bruto?.registro_cvm),
    escopo: texto(bruto?.escopo),
    remuneracao: texto(bruto?.remuneracao),
    conflitos: texto(bruto?.conflitos),
  }
}

function converterProposta(p: Linha): PropostaConsultor {
  return {
    id: texto(p.id),
    vinculoId: texto(p.vinculo_id),
    escopo: texto(p.escopo),
    valor: numero(p.valor),
    periodicidade: (texto(p.periodicidade) || 'mensal') as Periodicidade,
    diaVencimento: numero(p.dia_vencimento) || 10,
    versao: numero(p.versao) || 1,
    status: (texto(p.status) || 'rascunho') as StatusProposta,
    aceitoEm: textoOuNull(p.aceito_em),
    criadoEm: texto(p.criado_em),
  }
}

function paraInteressado(i: Linha): Interessado {
  return {
    id: texto(i.id),
    nome: texto(i.nome),
    contato: texto(i.contato),
    origem: texto(i.origem) || 'Outro',
    etapa: (texto(i.etapa) || 'novo') as EtapaInteressado,
    diagnosticoEm: textoOuNull(i.diagnostico_em),
    observacao: texto(i.observacao),
    vinculoId: textoOuNull(i.vinculo_id),
    criadoEm: texto(i.criado_em),
    atualizadoEm: texto(i.atualizado_em),
  }
}

function converterRecomendacao(r: Linha): Recomendacao {
  return {
    id: texto(r.id),
    vinculoId: texto(r.vinculo_id),
    texto: texto(r.texto),
    registroCvm: texto(r.registro_cvm),
    criadoEm: texto(r.criado_em),
  }
}

async function rpc<T>(nome: string, parametros?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('A nuvem não está configurada neste aparelho.')
  const { data, error } = await supabase.rpc(nome, parametros)
  if (error) {
    if (/could not find the function|schema cache/i.test(error.message)) {
      throw new Error('Esta parte do painel ainda não está liberada no servidor. Tente de novo mais tarde.')
    }
    throw new Error(error.message)
  }
  return data as T
}

const lista = (bruto: Linha, chave: string): Linha[] =>
  Array.isArray(bruto[chave]) ? (bruto[chave] as Linha[]) : []

export async function buscarPainelPro(): Promise<PainelProDados> {
  const bruto = await rpc<Linha>('consultor_pro_painel')
  return {
    perfil: converterPerfil(bruto.perfil as Linha),
    propostas: lista(bruto, 'propostas').map(converterProposta),
    interessados: lista(bruto, 'interessados').map(paraInteressado),
    recomendacoes: lista(bruto, 'recomendacoes').map(converterRecomendacao),
    reunioes: lista(bruto, 'reunioes').map((r) => ({
      id: texto(r.id),
      vinculoId: texto(r.vinculo_id),
      linkVideo: texto(r.link_video),
      confirmacao: (texto(r.confirmacao) || 'pendente') as ConfirmacaoReuniao,
      confirmadaEm: textoOuNull(r.confirmada_em),
      preparacao: texto(r.preparacao),
      preparacaoEm: textoOuNull(r.preparacao_em),
    })),
  }
}

export async function buscarMeuConsultorPro(): Promise<MeuConsultorPro> {
  const bruto = await rpc<Linha>('consultor_pro_meu')
  return {
    vinculos: lista(bruto, 'vinculos').map((v) => {
      const c = (v.consultor ?? {}) as Linha
      return {
        id: texto(v.id),
        nomeFamilia: texto(v.nome_familia),
        consultor: {
          nomeEmpresa: texto(c.nome_empresa),
          nomeConsultor: texto(c.nome_consultor),
          telefone: texto(c.telefone),
          ...converterPerfil(c),
        },
      }
    }),
    propostas: lista(bruto, 'propostas').map(converterProposta),
    reunioes: lista(bruto, 'reunioes').map((r) => ({
      id: texto(r.id),
      vinculoId: texto(r.vinculo_id),
      quando: texto(r.quando),
      pauta: texto(r.pauta),
      status: (texto(r.status) || 'agendada') as 'agendada' | 'realizada' | 'cancelada',
      linkVideo: texto(r.link_video),
      confirmacao: (texto(r.confirmacao) || 'pendente') as ConfirmacaoReuniao,
      confirmadaEm: textoOuNull(r.confirmada_em),
    })),
    recomendacoes: lista(bruto, 'recomendacoes').map(converterRecomendacao),
  }
}

export async function salvarPerfilPro(perfil: PerfilPro): Promise<void> {
  await rpc('consultor_pro_salvar_perfil', {
    p: {
      tipo_atuacao: perfil.tipoAtuacao,
      registro_cvm: perfil.registroCvm.trim(),
      escopo: perfil.escopo.trim(),
      remuneracao: perfil.remuneracao.trim(),
      conflitos: perfil.conflitos.trim(),
    },
  })
}

export async function salvarProposta(
  proposta: Partial<PropostaConsultor> & {
    vinculoId: string
    escopo: string
    valor: number
    periodicidade: Periodicidade
    diaVencimento: number
    status: 'rascunho' | 'enviada' | 'cancelada'
  },
): Promise<void> {
  await rpc('consultor_pro_salvar_proposta', {
    p: {
      id: proposta.id ?? null,
      vinculo_id: proposta.vinculoId,
      escopo: proposta.escopo,
      valor: proposta.valor,
      periodicidade: proposta.periodicidade,
      dia_vencimento: proposta.diaVencimento,
      status: proposta.status,
    },
  })
}

/** Família aceita/recusa a versão que está vendo. */
export async function responderProposta(
  id: string,
  versao: number,
  resposta: 'aceita' | 'recusada',
): Promise<void> {
  await rpc('consultor_pro_responder_proposta', { p_id: id, p_versao: versao, p_resposta: resposta })
}

/** Gera as próximas cobranças nos honorários. Retorna quantas criou. */
export async function gerarCobrancas(propostaId: string, quantidade = 3): Promise<number> {
  const bruto = await rpc<Linha>('consultor_pro_gerar_cobrancas', {
    p_proposta_id: propostaId,
    p_quantidade: quantidade,
  })
  return numero(bruto.criadas)
}

export async function salvarInteressado(
  interessado: Partial<Interessado> & { nome: string },
): Promise<void> {
  await rpc('consultor_pro_salvar_interessado', {
    p: {
      id: interessado.id ?? null,
      nome: interessado.nome,
      contato: interessado.contato ?? '',
      origem: interessado.origem ?? 'Outro',
      etapa: interessado.etapa ?? 'novo',
      diagnostico_em: interessado.diagnosticoEm ?? null,
      observacao: interessado.observacao ?? '',
    },
  })
}

/** Converte em convite do fluxo existente (código de 7 dias, uso único). */
export async function converterInteressado(id: string, codigo: string): Promise<void> {
  await rpc('consultor_pro_converter_interessado', { p_id: id, p_codigo: normalizarCodigo(codigo) })
}

export async function salvarReuniaoPro(reuniao: {
  id?: string
  vinculoId: string
  quando: string
  pauta?: string
  decisoes?: string
  proximaData?: string | null
  status?: 'agendada' | 'realizada' | 'cancelada'
  linkVideo?: string
}): Promise<void> {
  await rpc('consultor_pro_salvar_reuniao', {
    p: {
      id: reuniao.id ?? null,
      vinculo_id: reuniao.vinculoId,
      quando: reuniao.quando,
      pauta: reuniao.pauta ?? '',
      decisoes: reuniao.decisoes ?? '',
      proxima_data: reuniao.proximaData ?? null,
      status: reuniao.status ?? 'agendada',
      link_video: reuniao.linkVideo ?? '',
    },
  })
}

/** Família confirma ou diz que não pode. */
export async function confirmarReuniao(
  id: string,
  resposta: 'confirmada' | 'recusada',
): Promise<void> {
  await rpc('consultor_pro_confirmar_reuniao', { p_id: id, p_resposta: resposta })
}

export async function salvarPreparacao(
  reuniaoId: string,
  preparacao: string,
  pauta?: string,
): Promise<void> {
  await rpc('consultor_pro_salvar_preparacao', {
    p_reuniao_id: reuniaoId,
    p_preparacao: preparacao,
    p_pauta: pauta ?? null,
  })
}

/** Trava CVM conferida de novo no banco; erro vem em linguagem simples. */
export async function salvarRecomendacao(vinculoId: string, textoRecomendacao: string): Promise<void> {
  await rpc('consultor_pro_salvar_recomendacao', {
    p: { vinculo_id: vinculoId, texto: textoRecomendacao },
  })
}

export async function excluirPro(
  tipo: 'interessado' | 'proposta' | 'recomendacao',
  id: string,
): Promise<void> {
  await rpc('consultor_pro_excluir', { p_tipo: tipo, p_id: id })
}
