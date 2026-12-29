import { formatBRL } from './format'

/**
 * Snapshot mínimo e versionado para os widgets Android (frente 1.4.0).
 *
 * Contrato de privacidade (aplicado AQUI, antes de qualquer gravação):
 * - Padrão seguro: `discreto` (sem valores, sem nomes de conta/cartão/
 *   assinatura/titular; só contagens, percentuais, prazos e faixas).
 * - `completo`: valores e rótulos, mas item marcado `privado`/
 *   `contaPrivada` NUNCA entra (nem no total, nem na lista) e titular
 *   marcado `titularOculto` NUNCA entra (nem o nome, nem o valor dele).
 * - `oculto`: nenhum dado — só título e convite para abrir o app.
 * - Resumo agregado que o chamador sabe que mistura item privado deve
 *   vir com `contemPrivado: true`: ele é descartado inteiro, porque não
 *   há como separar a parte privada de um total já somado. Quem integra
 *   deve preferir passar `itens` (o filtro roda item a item) ou calcular
 *   o resumo já excluindo privados/ocultos.
 * - Demonstração nunca vira widget: `demonstracao: true` gera snapshot
 *   vazio (a ponte também limpa o gravado ao entrar/sair da demo).
 *
 * O snapshot guarda só texto pronto para exibir + números mínimos
 * (centavos inteiros, percentual). Nada de ids de conta, login, token,
 * descrição completa de lançamento ou observação.
 */

export const VERSAO_SNAPSHOT_WIDGETS = 1 as const

export type ModoPrivacidadeWidget = 'completo' | 'discreto' | 'oculto'
export const PRIVACIDADE_WIDGET_PADRAO: ModoPrivacidadeWidget = 'discreto'

export type FonteWidget = 'pluggy' | 'notificacao' | 'manual' | 'misto' | 'desconhecida'

export const IDS_WIDGETS = [
  'livreHoje',
  'contasMes',
  'proximaFatura',
  'assinaturas',
  'acoesRapidas',
  'casalFamilia',
  'folego',
  'meta',
  'meuTrabalho',
  'orcamento',
  'movimentoHoje',
  'possoComprar',
] as const
export type IdWidget = (typeof IDS_WIDGETS)[number]

export interface DefinicaoWidget {
  id: IdWidget
  titulo: string
  descricao: string
  /** Deep link estável; a rota interna é resolvida em src/nativo/widgets.ts. */
  deepLink: string
  /** Tamanho inicial sugerido em células da tela inicial. */
  celulas: { largura: number; altura: number }
}

export const DEFINICOES_WIDGETS: readonly DefinicaoWidget[] = [
  { id: 'livreHoje', titulo: 'Livre hoje', descricao: 'Quanto dá para usar hoje sem apertar o mês.', deepLink: 'financasfamilia://abrir/hoje', celulas: { largura: 2, altura: 2 } },
  { id: 'contasMes', titulo: 'Contas do mês', descricao: 'Progresso das contas do mês e a próxima a vencer.', deepLink: 'financasfamilia://abrir/vencimentos', celulas: { largura: 4, altura: 2 } },
  { id: 'proximaFatura', titulo: 'Próxima fatura', descricao: 'Valor e vencimento da fatura de cartão mais próxima.', deepLink: 'financasfamilia://abrir/cartoes', celulas: { largura: 2, altura: 2 } },
  { id: 'assinaturas', titulo: 'Assinaturas', descricao: 'Total mensal e próxima cobrança de assinaturas.', deepLink: 'financasfamilia://abrir/assinaturas', celulas: { largura: 4, altura: 2 } },
  { id: 'acoesRapidas', titulo: 'Ações rápidas', descricao: 'Lançar por voz, foto ou boleto e bater o ponto.', deepLink: 'financasfamilia://abrir/acoes', celulas: { largura: 4, altura: 2 } },
  { id: 'casalFamilia', titulo: 'Casal e família', descricao: 'Acerto do casal e pendências da casa.', deepLink: 'financasfamilia://abrir/casal-e-familia', celulas: { largura: 4, altura: 2 } },
  { id: 'folego', titulo: 'Fôlego', descricao: 'Dias de custo essencial guardados.', deepLink: 'financasfamilia://abrir/folego', celulas: { largura: 2, altura: 2 } },
  { id: 'meta', titulo: 'Meta', descricao: 'Progresso da meta escolhida.', deepLink: 'financasfamilia://abrir/metas', celulas: { largura: 4, altura: 2 } },
  { id: 'meuTrabalho', titulo: 'Meu trabalho', descricao: 'Ponto, horas e estimativa do trabalho.', deepLink: 'financasfamilia://abrir/meu-trabalho', celulas: { largura: 4, altura: 2 } },
  { id: 'orcamento', titulo: 'Orçamento escolhido', descricao: 'Gasto do mês na categoria escolhida.', deepLink: 'financasfamilia://abrir/orcamento', celulas: { largura: 2, altura: 2 } },
  { id: 'movimentoHoje', titulo: 'Movimento de hoje', descricao: 'Entradas e saídas de hoje.', deepLink: 'financasfamilia://abrir/lancamentos', celulas: { largura: 4, altura: 2 } },
  { id: 'possoComprar', titulo: 'Posso comprar?', descricao: 'Limite de hoje para uma compra sem apertar.', deepLink: 'financasfamilia://abrir/posso-comprar', celulas: { largura: 2, altura: 2 } },
] as const

export const ACOES_RAPIDAS_WIDGET = [
  { id: 'voz', rotulo: 'Voz', deepLink: 'financasfamilia://abrir/acao/voz' },
  { id: 'foto', rotulo: 'Foto', deepLink: 'financasfamilia://abrir/acao/foto' },
  { id: 'boleto', rotulo: 'Boleto', deepLink: 'financasfamilia://abrir/acao/boleto' },
  { id: 'ponto', rotulo: 'Ponto', deepLink: 'financasfamilia://abrir/acao/ponto' },
] as const
export type IdAcaoRapidaWidget = (typeof ACOES_RAPIDAS_WIDGET)[number]['id']

/** Origem/carimbo de um resumo. `provisorio` = ainda não conciliado (ex.: notificação). */
export interface MetaFonteWidget {
  atualizadoEm?: string | Date | null
  fonte?: FonteWidget
  provisorio?: boolean
}

/** Item monetário mínimo. Valor em reais (como o resto do domínio). */
export interface ItemWidget {
  rotulo?: string
  valor?: number | null
  /** ISO yyyy-MM-dd (vencimento/próxima cobrança). */
  data?: string | null
  detalhe?: string
  titular?: string
  /** Titular oculto: item inteiro fica fora do snapshot. */
  titularOculto?: boolean
  contaNome?: string
  /** Conta privada: item inteiro fica fora do snapshot. */
  contaPrivada?: boolean
  /** Lançamento/conta privada: item inteiro fica fora do snapshot. */
  privado?: boolean
  provisorio?: boolean
}

interface SecaoBase extends MetaFonteWidget {
  /** Resumo já somado incluindo privado/oculto: descartado por segurança. */
  contemPrivado?: boolean
  detalhe?: string
}

export interface EntradaWidgetsSnapshot extends MetaFonteWidget {
  privacidade?: ModoPrivacidadeWidget | string | null
  /** true quando a demonstração está ativa: snapshot sai vazio. */
  demonstracao?: boolean
  /** Nomes que nunca podem aparecer (defesa extra de quem integra). */
  titularesOcultos?: string[]
  contasPrivadasNomes?: string[]

  livreHoje?: SecaoBase & {
    valor?: number | null
    faixa?: 'tranquilo' | 'justo' | 'apertado' | 'negativo'
    diasRestantesMes?: number | null
  }
  contasMes?: SecaoBase & {
    pagas?: number | null
    total?: number | null
    valorPendente?: number | null
    valorVencido?: number | null
    qtdVencidas?: number | null
    proxima?: ItemWidget | null
    itens?: (ItemWidget & { status?: 'paga' | 'pendente' | 'vencida' })[]
  }
  proximaFatura?: SecaoBase & ItemWidget & { diasParaVencer?: number | null }
  assinaturas?: SecaoBase & {
    itens?: ItemWidget[]
    totalMensal?: number | null
    quantidade?: number | null
    proxima?: ItemWidget | null
  }
  acoesRapidas?: SecaoBase & { pontoAtivo?: boolean; pontoDesde?: string | null }
  casalFamilia?: SecaoBase & {
    /** Positivo = a receber no acerto; negativo = a pagar. */
    saldoAcerto?: number | null
    pendencias?: number | null
    membros?: (ItemWidget & { nome?: string })[]
  }
  folego?: SecaoBase & { dias?: number | null; falta?: number | null; custoMes?: number | null }
  meta?: SecaoBase & ItemWidget & { nome?: string; atual?: number | null; alvo?: number | null; dataAlvo?: string | null }
  meuTrabalho?: SecaoBase & {
    pontoAtivo?: boolean
    pontoDesde?: string | null
    horasHojeMin?: number | null
    horasSemanaMin?: number | null
    valorEstimado?: number | null
    proximoTurno?: string | null
  }
  orcamento?: SecaoBase & ItemWidget & { categoria?: string; gasto?: number | null; limite?: number | null }
  movimentoHoje?: SecaoBase & {
    entradas?: number | null
    saidas?: number | null
    quantidade?: number | null
    itens?: (ItemWidget & { tipo?: 'entrada' | 'saida' })[]
  }
  possoComprar?: SecaoBase & {
    limiteHoje?: number | null
    faixa?: 'tranquilo' | 'justo' | 'apertado' | 'negativo'
  }
}

export interface ItemSnapshotWidget {
  rotulo: string
  valorCentavos: number | null
  data: string | null
  detalhe: string | null
}

export interface WidgetSnapshot {
  id: IdWidget
  titulo: string
  deepLink: string
  estado: 'pronto' | 'sem-dado' | 'oculto'
  principal: string
  secundario: string
  rodape: string
  atualizadoEm: string | null
  fonte: FonteWidget
  provisorio: boolean
  /** Só no modo completo; discreto/oculto sempre null. */
  valorCentavos: number | null
  /** 0–100 quando faz sentido (contas/meta/orçamento); null no oculto. */
  percentual: number | null
  /** Só no modo completo, no máximo 3, já sem privado/oculto. */
  itens: ItemSnapshotWidget[]
  acoes: { id: IdAcaoRapidaWidget; rotulo: string; deepLink: string }[]
}

export interface SnapshotWidgets {
  versao: typeof VERSAO_SNAPSHOT_WIDGETS
  geradoEm: string
  atualizadoEm: string | null
  fonte: FonteWidget
  provisorio: boolean
  privacidade: ModoPrivacidadeWidget
  origem: 'real' | 'demonstracao-limpo' | 'vazio'
  widgets: Record<IdWidget, WidgetSnapshot>
}

// ---------------------------------------------------------------- util

export function normalizarPrivacidadeWidget(valor: unknown): ModoPrivacidadeWidget {
  return valor === 'completo' || valor === 'oculto' ? valor : PRIVACIDADE_WIDGET_PADRAO
}

function numero(valor: number | null | undefined): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null
}
function centavos(valor: number | null | undefined): number | null {
  const n = numero(valor)
  return n === null ? null : Math.round(n * 100)
}
function inteiro(valor: number | null | undefined): number | null {
  const n = numero(valor)
  return n === null ? null : Math.max(0, Math.round(n))
}
function percentual(parte: number | null, todo: number | null): number | null {
  if (parte === null || todo === null || todo <= 0) return null
  return Math.min(100, Math.max(0, Math.round((parte / todo) * 100)))
}
function dataISO(valor: string | Date | null | undefined): string | null {
  if (!valor) return null
  const d = valor instanceof Date ? valor : new Date(valor)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
function dataCurta(iso: string | null | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null
  const [, mes, dia] = iso.slice(0, 10).split('-')
  return `${dia}/${mes}`
}
function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Texto exibível: sem controles, truncado e sem nenhum nome proibido. */
function limparTexto(
  texto: string | null | undefined,
  proibidos: readonly string[],
  max = 64,
): string | null {
  if (!texto) return null
  let limpo = [...String(texto)]
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  for (const proibido of proibidos) {
    const nome = proibido.trim()
    if (nome.length >= 2) limpo = limpo.replace(new RegExp(escaparRegex(nome), 'gi'), '•••')
  }
  limpo = limpo.replace(/(•••[\s·—-]*)+/g, '•••').trim()
  if (!limpo || /^•••$/.test(limpo)) return null
  return limpo.length > max ? `${limpo.slice(0, max - 1).trimEnd()}…` : limpo
}

function itemExcluido(item: ItemWidget | null | undefined): boolean {
  return !item || item.privado === true || item.contaPrivada === true || item.titularOculto === true
}
function itensSeguros<T extends ItemWidget>(itens: T[] | undefined): T[] {
  return (itens ?? []).filter((item) => !itemExcluido(item))
}

/** Nomes que não podem vazar nem dentro de um detalhe livre no modo completo. */
function coletarProibidos(entrada: EntradaWidgetsSnapshot): string[] {
  const proibidos = new Set<string>()
  const registrar = (item: ItemWidget | null | undefined) => {
    if (!item) return
    if (item.titularOculto && item.titular) proibidos.add(item.titular)
    if (item.privado || item.contaPrivada) {
      if (item.contaNome) proibidos.add(item.contaNome)
      if (item.titular) proibidos.add(item.titular)
      if (item.rotulo) proibidos.add(item.rotulo)
    }
  }
  for (const nome of entrada.titularesOcultos ?? []) if (nome?.trim()) proibidos.add(nome)
  for (const nome of entrada.contasPrivadasNomes ?? []) if (nome?.trim()) proibidos.add(nome)
  registrar(entrada.contasMes?.proxima)
  entrada.contasMes?.itens?.forEach(registrar)
  registrar(entrada.proximaFatura)
  registrar(entrada.assinaturas?.proxima)
  entrada.assinaturas?.itens?.forEach(registrar)
  entrada.casalFamilia?.membros?.forEach((m) => {
    registrar(m)
    if ((m.titularOculto || m.privado || m.contaPrivada) && m.nome) proibidos.add(m.nome)
  })
  registrar(entrada.meta)
  registrar(entrada.orcamento)
  entrada.movimentoHoje?.itens?.forEach(registrar)
  return [...proibidos]
}

const ROTULO_FONTE: Record<FonteWidget, string> = {
  pluggy: 'Banco conectado',
  notificacao: 'Notificação do banco',
  manual: 'Lançado à mão',
  misto: 'Banco + manual',
  desconhecida: 'Fonte não informada',
}

interface Contexto {
  privacidade: ModoPrivacidadeWidget
  proibidos: readonly string[]
  fusoHorario?: string
  global: MetaFonteWidget
}

function metaDaSecao(secao: MetaFonteWidget | undefined, ctx: Contexto) {
  const fonte = secao?.fonte ?? ctx.global.fonte ?? 'desconhecida'
  const provisorio = secao?.provisorio ?? ctx.global.provisorio ?? fonte === 'notificacao'
  const atualizadoEm = dataISO(secao?.atualizadoEm ?? ctx.global.atualizadoEm)
  return { fonte, provisorio: provisorio === true, atualizadoEm }
}

function rodape(meta: ReturnType<typeof metaDaSecao>, ctx: Contexto): string {
  if (ctx.privacidade === 'oculto') return 'Toque para abrir'
  const partes: string[] = []
  if (meta.atualizadoEm) {
    const quando = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
      ...(ctx.fusoHorario ? { timeZone: ctx.fusoHorario } : {}),
    }).format(new Date(meta.atualizadoEm))
    partes.push(`Atualizado ${quando.replace(',', '')}`)
  } else {
    partes.push('Sem carimbo de atualização')
  }
  partes.push(ROTULO_FONTE[meta.fonte])
  if (meta.provisorio) partes.push('provisório')
  return partes.join(' · ')
}

type ParcialWidget = Partial<Pick<WidgetSnapshot,
  'estado' | 'principal' | 'secundario' | 'valorCentavos' | 'percentual' | 'itens' | 'acoes'>>

function montarWidget(
  definicao: DefinicaoWidget,
  secao: MetaFonteWidget | undefined,
  ctx: Contexto,
  parcial: ParcialWidget,
): WidgetSnapshot {
  const meta = metaDaSecao(secao, ctx)
  const oculto = ctx.privacidade === 'oculto'
  const completo = ctx.privacidade === 'completo'
  const estado = oculto ? 'oculto' : (parcial.estado ?? 'pronto')
  return {
    id: definicao.id,
    titulo: definicao.titulo,
    deepLink: definicao.deepLink,
    estado,
    principal: oculto ? 'Oculto' : (parcial.principal ?? 'Sem resumo ainda'),
    secundario: oculto ? 'Toque para abrir com segurança' : (parcial.secundario ?? 'Abra o app para atualizar'),
    rodape: rodape(meta, ctx),
    atualizadoEm: oculto ? null : meta.atualizadoEm,
    fonte: oculto ? 'desconhecida' : meta.fonte,
    provisorio: oculto ? false : meta.provisorio,
    valorCentavos: completo && estado === 'pronto' ? (parcial.valorCentavos ?? null) : null,
    percentual: oculto ? null : (parcial.percentual ?? null),
    itens: completo && estado === 'pronto' ? (parcial.itens ?? []).slice(0, 3) : [],
    acoes: definicao.id === 'acoesRapidas'
      ? ACOES_RAPIDAS_WIDGET.map((a) => ({ ...a }))
      : [],
  }
}

function semDado(): ParcialWidget {
  return { estado: 'sem-dado', principal: 'Sem resumo ainda', secundario: 'Abra o app para atualizar' }
}

function itensSnapshot(itens: ItemWidget[], ctx: Contexto): ItemSnapshotWidget[] {
  return itensSeguros(itens).slice(0, 3).map((item) => ({
    rotulo: limparTexto(item.rotulo, ctx.proibidos) ?? 'Item',
    valorCentavos: centavos(item.valor),
    data: dataCurta(item.data),
    detalhe: limparTexto(item.detalhe, ctx.proibidos),
  }))
}

function faixaTexto(faixa: string | undefined, valor: number | null): string {
  if (faixa === 'tranquilo') return 'Hoje está tranquilo'
  if (faixa === 'justo') return 'Hoje está justo'
  if (faixa === 'apertado') return 'Hoje está apertado'
  if (faixa === 'negativo') return 'Hoje passou do limite'
  if (valor === null) return 'Sem resumo ainda'
  if (valor > 0) return 'Há margem hoje'
  if (valor < 0) return 'Hoje está apertado'
  return 'Sem margem hoje'
}

function horasTexto(minutos: number | null): string | null {
  if (minutos === null) return null
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

// ------------------------------------------------------------- builders

function construirWidgets(entrada: EntradaWidgetsSnapshot, ctx: Contexto): Record<IdWidget, WidgetSnapshot> {
  const completo = ctx.privacidade === 'completo'
  const def = (id: IdWidget) => DEFINICOES_WIDGETS.find((d) => d.id === id)!
  const widgets = {} as Record<IdWidget, WidgetSnapshot>

  // Livre hoje
  {
    const s = entrada.livreHoje
    const valor = s && !s.contemPrivado ? numero(s.valor) : null
    widgets.livreHoje = montarWidget(def('livreHoje'), s, ctx, !s || s.contemPrivado || (valor === null && !s.faixa) ? semDado() : {
      principal: completo && valor !== null ? formatBRL(valor) : faixaTexto(s?.faixa, valor),
      secundario: completo
        ? (limparTexto(s?.detalhe, ctx.proibidos) ?? 'livre para usar hoje')
        : (inteiro(s?.diasRestantesMes) !== null
          ? `${inteiro(s?.diasRestantesMes)} dia(s) restantes no mês`
          : 'Toque para ver o detalhe'),
      valorCentavos: centavos(valor),
    })
  }

  // Contas do mês
  {
    const s = entrada.contasMes
    const itens = itensSeguros(s?.itens)
    const temItens = (s?.itens?.length ?? 0) > 0
    const pagas = temItens ? itens.filter((i) => i.status === 'paga').length : inteiro(s?.pagas)
    const total = temItens ? itens.length : inteiro(s?.total)
    const vencidas = temItens ? itens.filter((i) => i.status === 'vencida').length : inteiro(s?.qtdVencidas)
    const pendente = temItens
      ? itens.filter((i) => i.status !== 'paga').reduce((acc, i) => acc + (numero(i.valor) ?? 0), 0)
      : numero(s?.valorPendente)
    const proxima = itemExcluido(s?.proxima) ? null : (s?.proxima ?? null)
    const descartado = !s || s.contemPrivado === true || total === null || total === 0
    widgets.contasMes = montarWidget(def('contasMes'), s, ctx, descartado ? semDado() : {
      principal: completo && pendente !== null
        ? `${formatBRL(pendente)} a pagar`
        : `${pagas ?? 0} de ${total} contas pagas`,
      secundario: [
        vencidas ? `${vencidas} vencida(s)` : null,
        proxima?.data ? `próxima vence ${dataCurta(proxima.data)}` : null,
        completo && proxima ? limparTexto(proxima.rotulo, ctx.proibidos) : null,
      ].filter(Boolean).join(' · ') || 'Tudo em dia por aqui',
      valorCentavos: centavos(pendente),
      percentual: percentual(pagas, total),
      itens: itensSnapshot(itens.filter((i) => i.status !== 'paga'), ctx),
    })
  }

  // Próxima fatura
  {
    const s = entrada.proximaFatura
    const valor = s && !s.contemPrivado && !itemExcluido(s) ? numero(s.valor) : null
    const dias = inteiro(s?.diasParaVencer)
    widgets.proximaFatura = montarWidget(def('proximaFatura'), s, ctx, !s || s.contemPrivado || itemExcluido(s) || (valor === null && !s.data) ? semDado() : {
      principal: completo && valor !== null
        ? formatBRL(valor)
        : dias !== null ? (dias === 0 ? 'Vence hoje' : `Vence em ${dias} dia(s)`) : 'Fatura a caminho',
      secundario: [
        s?.data ? `vencimento ${dataCurta(s.data)}` : null,
        completo ? limparTexto(s?.rotulo ?? s?.contaNome, ctx.proibidos) : null,
      ].filter(Boolean).join(' · ') || 'Toque para ver o cartão',
      valorCentavos: centavos(valor),
    })
  }

  // Assinaturas
  {
    const s = entrada.assinaturas
    const itens = itensSeguros(s?.itens)
    const temItens = (s?.itens?.length ?? 0) > 0
    const totalMensal = temItens
      ? itens.reduce((acc, i) => acc + (numero(i.valor) ?? 0), 0)
      : numero(s?.totalMensal)
    const quantidade = temItens ? itens.length : inteiro(s?.quantidade)
    const proxima = itemExcluido(s?.proxima) ? null : (s?.proxima ?? null)
    const descartado = !s || s.contemPrivado === true || (totalMensal === null && quantidade === null)
    widgets.assinaturas = montarWidget(def('assinaturas'), s, ctx, descartado ? semDado() : {
      principal: completo && totalMensal !== null
        ? `${formatBRL(totalMensal)}/mês`
        : `${quantidade ?? 0} assinatura(s) ativa(s)`,
      secundario: [
        proxima?.data ? `próxima cobrança ${dataCurta(proxima.data)}` : null,
        completo && proxima ? limparTexto(proxima.rotulo, ctx.proibidos) : null,
        completo && totalMensal !== null ? `${formatBRL(totalMensal * 12)}/ano` : null,
      ].filter(Boolean).join(' · ') || 'Toque para revisar',
      valorCentavos: centavos(totalMensal),
      itens: itensSnapshot(itens, ctx),
    })
  }

  // Ações rápidas (sem dado financeiro; ponto só como estado)
  {
    const s = entrada.acoesRapidas
    widgets.acoesRapidas = montarWidget(def('acoesRapidas'), s, ctx, {
      principal: 'Lançar agora',
      secundario: s?.pontoAtivo
        ? `Ponto aberto${s.pontoDesde ? ` desde ${limparTexto(s.pontoDesde, ctx.proibidos, 16) ?? ''}`.trimEnd() : ''}`
        : 'Voz, foto, boleto ou ponto',
    })
  }

  // Casal e família
  {
    const s = entrada.casalFamilia
    const membros = itensSeguros(s?.membros)
    const saldo = s && !s.contemPrivado ? numero(s.saldoAcerto) : null
    const pendencias = inteiro(s?.pendencias)
    const descartado = !s || s.contemPrivado === true || (saldo === null && pendencias === null && membros.length === 0)
    widgets.casalFamilia = montarWidget(def('casalFamilia'), s, ctx, descartado ? semDado() : {
      principal: completo && saldo !== null
        ? saldo === 0 ? 'Acerto zerado' : `${formatBRL(Math.abs(saldo))} ${saldo > 0 ? 'a receber' : 'a pagar'}`
        : saldo === null ? 'Acerto da casa' : saldo === 0 ? 'Acerto zerado' : 'Há acerto pendente',
      secundario: pendencias
        ? `${pendencias} pendência(s) da casa`
        : 'Toque para ver o acerto',
      valorCentavos: centavos(saldo),
      itens: membros.slice(0, 3).map((m) => ({
        rotulo: limparTexto(m.nome ?? m.rotulo ?? m.titular, ctx.proibidos) ?? 'Membro da casa',
        valorCentavos: centavos(m.valor),
        data: null,
        detalhe: limparTexto(m.detalhe, ctx.proibidos),
      })),
    })
  }

  // Fôlego
  {
    const s = entrada.folego
    const dias = s && !s.contemPrivado ? inteiro(s.dias) : null
    const falta = numero(s?.falta)
    widgets.folego = montarWidget(def('folego'), s, ctx, dias === null ? semDado() : {
      principal: `${dias} dia(s) de fôlego`,
      secundario: completo && falta !== null && falta > 0
        ? `faltam ${formatBRL(falta)} para o mês`
        : dias >= 30 ? 'Um mês ou mais guardado' : 'Toque para ver como aumentar',
      valorCentavos: completo ? centavos(falta) : null,
      percentual: Math.min(100, Math.round((dias / 90) * 100)),
    })
  }

  // Meta
  {
    const s = entrada.meta
    const atual = s && !s.contemPrivado && !itemExcluido(s) ? numero(s.atual ?? s.valor) : null
    const alvo = numero(s?.alvo)
    const pct = percentual(atual, alvo)
    widgets.meta = montarWidget(def('meta'), s, ctx, atual === null && pct === null ? semDado() : {
      principal: completo && atual !== null && alvo !== null
        ? `${formatBRL(atual)} de ${formatBRL(alvo)}`
        : pct !== null ? `${pct}% da meta` : 'Meta em andamento',
      secundario: [
        completo ? limparTexto(s?.nome ?? s?.rotulo, ctx.proibidos) : null,
        s?.dataAlvo ? `até ${dataCurta(s.dataAlvo)}` : null,
      ].filter(Boolean).join(' · ') || 'Toque para acompanhar',
      valorCentavos: centavos(atual),
      percentual: pct,
    })
  }

  // Meu trabalho
  {
    const s = entrada.meuTrabalho
    const hoje = horasTexto(inteiro(s?.horasHojeMin))
    const semana = horasTexto(inteiro(s?.horasSemanaMin))
    const estimado = numero(s?.valorEstimado)
    const descartado = !s || s.contemPrivado === true ||
      (!hoje && !semana && estimado === null && !s.pontoAtivo && !s.proximoTurno)
    widgets.meuTrabalho = montarWidget(def('meuTrabalho'), s, ctx, descartado ? semDado() : {
      principal: s?.pontoAtivo
        ? `Ponto aberto${hoje ? ` · ${hoje} hoje` : ''}`
        : hoje ? `${hoje} trabalhadas hoje` : 'Meu trabalho',
      secundario: [
        semana ? `${semana} na semana` : null,
        completo && estimado !== null ? `estimativa ${formatBRL(estimado)}` : null,
        limparTexto(s?.proximoTurno, ctx.proibidos),
      ].filter(Boolean).join(' · ') || 'Toque para abrir o ponto',
      valorCentavos: completo ? centavos(estimado) : null,
    })
  }

  // Orçamento escolhido
  {
    const s = entrada.orcamento
    const gasto = s && !s.contemPrivado && !itemExcluido(s) ? numero(s.gasto ?? s.valor) : null
    const limite = numero(s?.limite)
    const pct = percentual(gasto, limite)
    widgets.orcamento = montarWidget(def('orcamento'), s, ctx, gasto === null && pct === null ? semDado() : {
      principal: completo && gasto !== null && limite !== null
        ? `${formatBRL(gasto)} de ${formatBRL(limite)}`
        : pct !== null ? `${pct}% do orçamento` : 'Orçamento do mês',
      secundario: completo
        ? (limparTexto(s?.categoria ?? s?.rotulo, ctx.proibidos) ?? 'categoria escolhida')
        : pct !== null && pct >= 100 ? 'Limite alcançado' : 'Toque para ver a categoria',
      valorCentavos: centavos(gasto),
      percentual: pct,
    })
  }

  // Movimento de hoje
  {
    const s = entrada.movimentoHoje
    const itens = itensSeguros(s?.itens)
    const temItens = (s?.itens?.length ?? 0) > 0
    const entradas = temItens
      ? itens.filter((i) => i.tipo === 'entrada').reduce((a, i) => a + (numero(i.valor) ?? 0), 0)
      : numero(s?.entradas)
    const saidas = temItens
      ? itens.filter((i) => i.tipo !== 'entrada').reduce((a, i) => a + (numero(i.valor) ?? 0), 0)
      : numero(s?.saidas)
    const quantidade = temItens ? itens.length : inteiro(s?.quantidade)
    const descartado = !s || s.contemPrivado === true || (entradas === null && saidas === null && quantidade === null)
    const saldo = entradas !== null || saidas !== null ? (entradas ?? 0) - (saidas ?? 0) : null
    widgets.movimentoHoje = montarWidget(def('movimentoHoje'), s, ctx, descartado ? semDado() : {
      principal: completo && saldo !== null
        ? `${saldo >= 0 ? '+' : '−'}${formatBRL(Math.abs(saldo))} hoje`
        : `${quantidade ?? 0} movimento(s) hoje`,
      secundario: completo && (entradas !== null || saidas !== null)
        ? `entrou ${formatBRL(entradas ?? 0)} · saiu ${formatBRL(saidas ?? 0)}`
        : 'Toque para ver os lançamentos',
      valorCentavos: centavos(saldo),
      itens: itensSnapshot(itens, ctx),
    })
  }

  // Posso comprar?
  {
    const s = entrada.possoComprar
    const limite = s && !s.contemPrivado ? numero(s.limiteHoje) : null
    widgets.possoComprar = montarWidget(def('possoComprar'), s, ctx, !s || s.contemPrivado || (limite === null && !s.faixa) ? semDado() : {
      principal: completo && limite !== null
        ? `Até ${formatBRL(Math.max(0, limite))} hoje`
        : faixaTexto(s?.faixa, limite),
      secundario: limite !== null && limite <= 0
        ? 'Melhor esperar ou simular no app'
        : 'Toque para simular uma compra',
      valorCentavos: centavos(limite),
    })
  }

  return widgets
}

export interface OpcoesSnapshotWidgets {
  agora?: Date
  /** Só para formatar o carimbo; padrão: fuso do aparelho. */
  fusoHorario?: string
}

export function criarSnapshotWidgets(
  entrada: EntradaWidgetsSnapshot = {},
  opcoes: OpcoesSnapshotWidgets = {},
): SnapshotWidgets {
  const privacidade = normalizarPrivacidadeWidget(entrada.privacidade)
  const agora = opcoes.agora ?? new Date()
  const demonstracao = entrada.demonstracao === true
  const ctx: Contexto = {
    privacidade,
    proibidos: coletarProibidos(entrada),
    fusoHorario: opcoes.fusoHorario,
    global: demonstracao ? {} : entrada,
  }
  const widgets = construirWidgets(demonstracao ? { privacidade } : entrada, ctx)
  const meta = metaDaSecao(demonstracao ? undefined : entrada, ctx)
  const algumProvisorio = Object.values(widgets).some((w) => w.provisorio)
  return {
    versao: VERSAO_SNAPSHOT_WIDGETS,
    geradoEm: agora.toISOString(),
    atualizadoEm: privacidade === 'oculto' || demonstracao ? null : meta.atualizadoEm,
    fonte: privacidade === 'oculto' || demonstracao ? 'desconhecida' : meta.fonte,
    provisorio: privacidade === 'oculto' || demonstracao ? false : meta.provisorio || algumProvisorio,
    privacidade,
    origem: demonstracao ? 'demonstracao-limpo' : 'real',
    widgets,
  }
}

/** Snapshot vazio seguro (logout, demo, limpar): nenhum valor, nenhum nome. */
export function criarSnapshotWidgetsVazio(
  privacidade: ModoPrivacidadeWidget = PRIVACIDADE_WIDGET_PADRAO,
  agora: Date = new Date(),
): SnapshotWidgets {
  const snapshot = criarSnapshotWidgets({ privacidade }, { agora })
  return { ...snapshot, origem: 'vazio' }
}

const DEEP_LINKS_PERMITIDOS = new Set<string>([
  ...DEFINICOES_WIDGETS.map((d) => d.deepLink),
  ...ACOES_RAPIDAS_WIDGET.map((a) => a.deepLink),
])

/**
 * Validação defensiva do que vai ser gravado nativamente. Recusa versão
 * desconhecida, deep link fora da lista e qualquer vazamento de valor
 * em modo discreto/oculto ou de marcador de privacidade.
 */
export function validarSnapshotWidgetsSeguro(snapshot: unknown): snapshot is SnapshotWidgets {
  if (!snapshot || typeof snapshot !== 'object') return false
  const s = snapshot as Partial<SnapshotWidgets>
  if (s.versao !== VERSAO_SNAPSHOT_WIDGETS) return false
  if (s.privacidade !== 'completo' && s.privacidade !== 'discreto' && s.privacidade !== 'oculto') return false
  if (!s.widgets || typeof s.widgets !== 'object') return false
  const json = JSON.stringify(snapshot)
  if (json.length > 65_536) return false
  if (/"(privadoDe|contaPrivada|titularOculto|privado)"\s*:/.test(json)) return false
  for (const id of IDS_WIDGETS) {
    const w = s.widgets[id]
    if (!w || w.id !== id || !DEEP_LINKS_PERMITIDOS.has(w.deepLink)) return false
    if (typeof w.principal !== 'string' || typeof w.secundario !== 'string') return false
    if (s.privacidade !== 'completo') {
      if (w.valorCentavos !== null || (w.itens?.length ?? 0) > 0) return false
      if (/R\$\s*[0-9]/.test(w.principal) || /R\$\s*[0-9]/.test(w.secundario)) return false
    }
    if (s.privacidade === 'oculto' && (w.percentual !== null || w.atualizadoEm !== null)) return false
    for (const acao of w.acoes ?? []) {
      if (!DEEP_LINKS_PERMITIDOS.has(acao.deepLink)) return false
    }
  }
  return true
}
