import { supabase } from './supabaseClient'
import { novoIdSeguro } from './remap'
import type { AcessoConsultor } from './consultor'
import type {
  Categoria,
  ContaFinanceira,
  Lancamento,
  StatusLancamento,
  TipoLancamento,
} from '../domain/types'

/**
 * Consultor lançando pela ficha da família (item 7).
 *
 * A escrita vai DIRETO para a tabela `lancamentos` do Supabase, com
 * `user_id` do dono da família — nunca passa pelo Dexie pessoal do
 * consultor (isolamento igual ao da leitura em buscarDadosFamiliaRemota).
 * Quem barra de verdade é o RLS (migração 20261225_consultor.sql): só
 * vínculo ativo com acesso 'pode_lancar' insere/edita/exclui, e o trigger
 * de auditoria registra cada escrita. Aqui a gente também confere o
 * acesso antes de tentar, para 'so_ver' receber uma mensagem clara em
 * vez de um erro cru do banco.
 *
 * Formulário simples: descrição, valor, tipo (receita/despesa), data,
 * categoria, conta e status. Editar uma transferência existente mantém
 * o tipo e a conta de destino (só os campos do formulário mudam; o
 * resto da linha — observação, titular, tags, divisão — fica intacto).
 * Criar transferência pela ficha não é oferecido.
 */

export interface EntradaLancamentoConsultor {
  descricao: string
  /** Sempre positivo; o sinal vem do tipo. */
  valor: number
  tipo: TipoLancamento
  /** ISO yyyy-MM-dd. */
  data: string
  /** Obrigatória em receita/despesa; null em transferência. */
  categoriaId: number | null
  contaId: number | null
  status: StatusLancamento
}

/** O mínimo do vínculo para escrever: acesso + dono dos dados. */
export interface AlvoLancamentoConsultor {
  acesso: AcessoConsultor
  donoUserId: string | null
}

/** Contas/categorias da família (lidas da nuvem) para validar referências. */
export interface ReferenciasFamilia {
  contas: ContaFinanceira[]
  categorias: Categoria[]
}

type Linha = Record<string, unknown>

export const MENSAGEM_SO_VER =
  'Esta família autorizou você só a ver os dados — lançar, editar e excluir por ela está barrado. Peça para ela mudar o acesso em Configurações > Meu consultor.'

/** Barra 'so_ver' (e vínculo sem dono) antes de qualquer ida ao banco. */
export function exigirPodeLancar(alvo: AlvoLancamentoConsultor): string {
  if (alvo.acesso !== 'pode_lancar') throw new Error(MENSAGEM_SO_VER)
  if (!alvo.donoUserId) {
    throw new Error(
      'Esta família ainda não liberou os dados para você. Peça para ela conferir em Configurações > Meu consultor.',
    )
  }
  return alvo.donoUserId
}

function dataReal(data: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return false
  const [ano, mes, dia] = data.split('-').map(Number)
  const d = new Date(ano, mes - 1, dia)
  return d.getFullYear() === ano && d.getMonth() === mes - 1 && d.getDate() === dia
}

/**
 * Valida a entrada contra as contas/categorias da família.
 * Retorna a mensagem de erro (pronta para mostrar) ou null se está tudo certo.
 * `editando` é o lançamento original quando é edição (libera manter
 * transferência e confere a conta de destino dela).
 */
export function validarLancamentoConsultor(
  entrada: EntradaLancamentoConsultor,
  referencias: ReferenciasFamilia,
  editando?: Lancamento,
): string | null {
  const descricao = entrada.descricao.trim()
  if (!descricao) return 'Escreva a descrição do lançamento (ex.: Mercado, Salário).'
  if (descricao.length > 500) return 'A descrição ficou longa demais (máximo de 500 letras).'

  if (!Number.isFinite(entrada.valor) || entrada.valor <= 0) {
    return 'Informe um valor maior que zero.'
  }
  if (entrada.valor > 999_999_999.99) return 'Esse valor parece grande demais. Confira os zeros.'

  if (!dataReal(entrada.data)) return 'Informe uma data válida.'

  if (entrada.status !== 'previsto' && entrada.status !== 'realizado') {
    return 'Escolha se já aconteceu (realizado) ou ainda vai acontecer (previsto).'
  }

  const ehTransferencia = entrada.tipo === 'transferencia'
  if (ehTransferencia && editando?.tipo !== 'transferencia') {
    return 'Pela ficha dá para lançar receita e despesa. Transferência entre contas a família faz no app dela.'
  }
  if (!ehTransferencia && entrada.tipo !== 'receita' && entrada.tipo !== 'despesa') {
    return 'Escolha se é receita (entrou) ou despesa (saiu).'
  }

  if (entrada.contaId == null) return 'Escolha a conta deste lançamento.'
  const conta = referencias.contas.find((c) => c.id === entrada.contaId)
  if (!conta) {
    return 'Essa conta não existe mais nos dados da família. Feche, recarregue a ficha e tente de novo.'
  }
  if (ehTransferencia && editando?.contaDestinoId != null && entrada.contaId === editando.contaDestinoId) {
    return 'A conta de origem não pode ser a mesma que recebe a transferência.'
  }

  if (ehTransferencia) return null

  if (entrada.categoriaId == null) return 'Escolha a categoria deste lançamento.'
  const categoria = referencias.categorias.find((c) => c.id === entrada.categoriaId)
  if (!categoria) {
    return 'Essa categoria não existe mais nos dados da família. Feche, recarregue a ficha e tente de novo.'
  }
  if (categoria.tipo !== entrada.tipo) {
    return entrada.tipo === 'receita'
      ? `A categoria "${categoria.nome}" é de despesa. Escolha uma categoria de receita.`
      : `A categoria "${categoria.nome}" é de receita. Escolha uma categoria de despesa.`
  }

  // Conta de uso restrito (ex.: VR só vira despesa em Alimentação).
  const permitidas = conta.categoriasPermitidasIds
  if (
    entrada.tipo === 'despesa' &&
    permitidas &&
    permitidas.length > 0 &&
    !permitidas.includes(entrada.categoriaId)
  ) {
    return `A conta "${conta.nome}" é de uso restrito e não aceita despesa em "${categoria.nome}". Escolha outra conta ou outra categoria.`
  }

  return null
}

/**
 * Linha remota (snake_case) pronta para insert/update em `lancamentos`.
 * Só os campos do formulário: numa edição, observação/titular/tags/
 * divisão/conta de destino que já estavam lá continuam intactos.
 */
export function montarPayloadLancamentoConsultor(
  entrada: EntradaLancamentoConsultor,
  donoUserId: string,
  id?: number,
): Linha {
  const payload: Linha = {
    user_id: donoUserId,
    data: entrada.data,
    descricao: entrada.descricao.trim(),
    valor: Math.round(entrada.valor * 100) / 100,
    tipo: entrada.tipo,
    categoria_id: entrada.tipo === 'transferencia' ? null : entrada.categoriaId,
    conta_id: entrada.contaId,
    status: entrada.status,
  }
  if (id != null) payload.id = id
  return payload
}

/** Erro do Supabase -> mensagem que o consultor entende e sabe resolver. */
export function traduzirErroLancamentoConsultor(erro: {
  code?: string
  message?: string
}): string {
  const mensagem = erro.message ?? ''
  if (erro.code === '42501' || /row-level security/i.test(mensagem)) {
    return 'O banco barrou a escrita: esta família não autorizou lançar (só ver), o acesso foi revogado ou expirou. Confira o vínculo com ela.'
  }
  if (erro.code === '23503' || /foreign key/i.test(mensagem)) {
    return 'A conta ou a categoria escolhida não existe mais nos dados da família. Recarregue a ficha e tente de novo.'
  }
  if (erro.code === '23514' || /check constraint/i.test(mensagem)) {
    return 'Algum dado do lançamento não passou nas regras do banco. Confira descrição, valor e data.'
  }
  if (/jwt|not authenticated|auth/i.test(mensagem)) {
    return 'Entre na sua conta primeiro.'
  }
  if (/fetch|network|failed to fetch/i.test(mensagem)) {
    return 'Sem conexão com a nuvem agora. Confira a internet e tente de novo — nada foi salvo.'
  }
  return mensagem || 'Algo deu errado ao salvar. Tente de novo.'
}

function exigirNuvem() {
  if (!supabase) throw new Error('A nuvem não está configurada neste aparelho.')
  return supabase
}

/**
 * Cria o lançamento direto nos dados da família. O id é alto/único
 * (novoIdSeguro, mesmo padrão do sync) para nunca colidir com os ids
 * que o aparelho da família gera localmente; se ainda assim colidir
 * no banco, tenta de novo com outro id.
 */
export async function criarLancamentoFamilia(
  alvo: AlvoLancamentoConsultor,
  entrada: EntradaLancamentoConsultor,
  referencias: ReferenciasFamilia & { idsExistentes: Iterable<number> },
): Promise<number> {
  const donoUserId = exigirPodeLancar(alvo)
  const erroValidacao = validarLancamentoConsultor(entrada, referencias)
  if (erroValidacao) throw new Error(erroValidacao)
  const cliente = exigirNuvem()

  const ocupados = new Set(referencias.idsExistentes)
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const id = novoIdSeguro(ocupados, Date.now() + tentativa)
    const { error } = await cliente
      .from('lancamentos')
      .insert(montarPayloadLancamentoConsultor(entrada, donoUserId, id))
    if (!error) return id
    if (error.code === '23505') {
      ocupados.add(id)
      continue
    }
    throw new Error(traduzirErroLancamentoConsultor(error))
  }
  throw new Error('Não consegui gerar um código livre para o lançamento. Tente de novo.')
}

/** Edita só os campos do formulário, na linha do dono (user_id + id). */
export async function editarLancamentoFamilia(
  alvo: AlvoLancamentoConsultor,
  lancamento: Lancamento,
  entrada: EntradaLancamentoConsultor,
  referencias: ReferenciasFamilia,
): Promise<void> {
  const donoUserId = exigirPodeLancar(alvo)
  if (lancamento.id == null) throw new Error('Esse lançamento não tem código. Recarregue a ficha.')
  const erroValidacao = validarLancamentoConsultor(entrada, referencias, lancamento)
  if (erroValidacao) throw new Error(erroValidacao)
  const cliente = exigirNuvem()

  const { data, error } = await cliente
    .from('lancamentos')
    .update(montarPayloadLancamentoConsultor(entrada, donoUserId))
    .eq('user_id', donoUserId)
    .eq('id', lancamento.id)
    .select('id')
  if (error) throw new Error(traduzirErroLancamentoConsultor(error))
  if (!data || data.length === 0) {
    throw new Error(
      'Não encontrei esse lançamento nos dados da família — ele pode ter sido excluído, ou o acesso mudou para só ver. Recarregue a ficha.',
    )
  }
}

/** Exclui a linha do dono (user_id + id); 0 linhas = barrado ou já sumiu. */
export async function excluirLancamentoFamilia(
  alvo: AlvoLancamentoConsultor,
  lancamentoId: number,
): Promise<void> {
  const donoUserId = exigirPodeLancar(alvo)
  const cliente = exigirNuvem()

  const { data, error } = await cliente
    .from('lancamentos')
    .delete()
    .eq('user_id', donoUserId)
    .eq('id', lancamentoId)
    .select('id')
  if (error) throw new Error(traduzirErroLancamentoConsultor(error))
  if (!data || data.length === 0) {
    throw new Error(
      'Não consegui excluir: esse lançamento já não está lá, ou o acesso mudou para só ver. Recarregue a ficha.',
    )
  }
}
