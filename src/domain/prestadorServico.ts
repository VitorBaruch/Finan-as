/**
 * Modo prestador de serviço (marceneiro, diarista, autônomo).
 *
 * Mesma base do freelance, sem cadastro duplicado: serviço planejado é
 * um Freelance não pago (a receber), serviço feito/pago é o mesmo
 * registro marcado pago. Nada aqui cria lançamento nem segunda receita:
 * o livre por dia já enxerga o freelance a receber uma única vez via
 * useReceitasTrabalho. Esta camada só planeja por cima dos registros.
 */
import { freelanceAReceber, freelanceLiquido, type Freelance } from './ponto'
import { arredondarCentavos } from './dinheiro'

export type RegimePrestador = 'mei' | 'carne-leao' | 'nenhum'

export interface PerfilPrestador {
  /** Meta líquida do mês em R$. */
  metaMes: number
  regime: RegimePrestador
  /** DAS mensal do MEI (editável; padrão aproximado 2026). */
  dasMensal: number
  /** Alíquota estimada do carnê-leão sobre o recebido (%). */
  aliquotaCarneLeaoPct: number
  /** Serviços por dia que a pessoa consegue fazer. */
  servicosPorDia: number
  /** Só CPF (custos da casa) ou com empresa (custos fixos manuais). */
  modo: 'cpf' | 'empresa'
  diasTrabalhaveisMes: number
  /** Ocupação realista da agenda (% dos dias que viram serviço pago). */
  ocupacaoPct: number
  horasPorServico: number
  deslocamentoMinPadrao: number
  materialMedio: number
  transporteMedio: number
  alimentacaoMedia: number
  /** Margem desejada sobre o preço (%). */
  margemPct: number
  /** Reserva extra por mês além das metas do app (R$). */
  reservaMensal: number
  /** Empresa: retirada mensal desejada; 0 = sugerir pelo custo da casa. */
  proLaboreMensal: number
  /** Empresa: o custo da casa já está dentro do pró-labore (não somar de novo). */
  casaIncluidaNoProLabore: boolean
  custosEmpresa: {
    aluguel: number
    funcionario: number
    /** DAS e outros impostos da empresa (neste modo o DAS não entra de novo). */
    impostos: number
    ferramentas: number
    depreciacao: number
    outros: number
  }
}

export const PERFIL_PRESTADOR_PADRAO: PerfilPrestador = {
  metaMes: 4000,
  regime: 'mei',
  dasMensal: 86.05,
  aliquotaCarneLeaoPct: 0,
  servicosPorDia: 1,
  modo: 'cpf',
  diasTrabalhaveisMes: 20,
  ocupacaoPct: 70,
  horasPorServico: 8,
  deslocamentoMinPadrao: 60,
  materialMedio: 0,
  transporteMedio: 20,
  alimentacaoMedia: 0,
  margemPct: 20,
  reservaMensal: 0,
  proLaboreMensal: 0,
  casaIncluidaNoProLabore: true,
  custosEmpresa: { aluguel: 0, funcionario: 0, impostos: 0, ferramentas: 0, depreciacao: 0, outros: 0 },
}

/** Custos extras por freelance que não vivem na tabela (material etc.). */
export interface ExtraServico {
  material: number
  deslocamentoMin: number
}

export const extraVazio = (): ExtraServico => ({ material: 0, deslocamentoMin: 0 })

/** Líquido real do serviço: freelance líquido − material. */
export function servicoLiquido(f: Freelance, extra: ExtraServico = extraVazio()): number {
  return freelanceLiquido(f) - (extra.material || 0)
}

function diasUteisRestantes(hoje: string): number {
  const [ano, mes, dia] = hoje.split('-').map(Number)
  const ultimo = new Date(ano, mes, 0).getDate()
  let uteis = 0
  for (let d = dia; d <= ultimo; d++) {
    const semana = new Date(ano, mes - 1, d).getDay()
    if (semana >= 1 && semana <= 5) uteis++
  }
  return uteis
}

export interface MetaServicos {
  meta: number
  jaLiquidoMes: number
  aReceberMes: number
  faltam: number
  diariaMediaLiquida: number
  servicosNecessarios: number
  servicosPorSemana: number
  diasUteisRestantes: number
  cabeNaAgenda: boolean
  impostoMesEstimado: number
}

/**
 * Meta do mês em serviços: alvo líquido ÷ diária média líquida real
 * (histórico pago; sem histórico usa o mês atual, depois R$ 0 honesto).
 */
export function metaEmServicos(
  freelances: Freelance[],
  extras: Record<number, ExtraServico>,
  perfil: PerfilPrestador,
  competencia: string,
  hoje: string,
): MetaServicos {
  const doMes = freelances.filter((f) => f.data.slice(0, 7) === competencia)
  const extraDe = (f: Freelance) => (f.id != null ? extras[f.id] ?? extraVazio() : extraVazio())
  const jaLiquidoMes = doMes.filter((f) => f.pago).reduce((s, f) => s + servicoLiquido(f, extraDe(f)), 0)
  const aReceberMes = doMes.filter((f) => !f.pago).reduce((s, f) => s + freelanceAReceber(f), 0)
  const historicoPago = freelances.filter((f) => f.pago)
  const base = historicoPago.length ? historicoPago : doMes
  const diariaMediaLiquida = base.length
    ? base.reduce((s, f) => s + servicoLiquido(f, extraDe(f)), 0) / base.length
    : 0
  const impostoMesEstimado =
    perfil.regime === 'mei'
      ? perfil.dasMensal
      : perfil.regime === 'carne-leao'
        ? (jaLiquidoMes + aReceberMes) * (perfil.aliquotaCarneLeaoPct / 100)
        : 0
  const faltam = Math.max(0, perfil.metaMes + impostoMesEstimado - jaLiquidoMes - aReceberMes)
  const servicosNecessarios =
    faltam > 0 && diariaMediaLiquida > 0 ? Math.ceil(faltam / diariaMediaLiquida) : 0
  const uteis = diasUteisRestantes(hoje)
  const semanasRestantes = Math.max(uteis / 5, 0.2)
  return {
    meta: perfil.metaMes,
    jaLiquidoMes,
    aReceberMes,
    faltam,
    diariaMediaLiquida,
    servicosNecessarios,
    servicosPorSemana: servicosNecessarios ? Math.ceil(servicosNecessarios / semanasRestantes) : 0,
    diasUteisRestantes: uteis,
    cabeNaAgenda: servicosNecessarios <= uteis * Math.max(1, perfil.servicosPorDia),
    impostoMesEstimado,
  }
}

export interface PrecoServico {
  preco: number
  custos: number
  imposto: number
  liquido: number
  horasTotais: number
  liquidoPorHora: number
}

/** Preço certo: material + deslocamento + alimentação + imposto, tempo total. */
export function precoCerto(
  entrada: { preco: number; material: number; transporte: number; alimentacao: number; horasServico: number; deslocamentoMin: number },
  perfil: PerfilPrestador,
  servicosNoMes = 20,
): PrecoServico {
  const imposto =
    perfil.regime === 'mei'
      ? perfil.dasMensal / Math.max(1, servicosNoMes)
      : perfil.regime === 'carne-leao'
        ? entrada.preco * (perfil.aliquotaCarneLeaoPct / 100)
        : 0
  const custos = entrada.material + entrada.transporte + entrada.alimentacao
  const liquido = entrada.preco - custos - imposto
  const horasTotais = entrada.horasServico + entrada.deslocamentoMin / 60
  return {
    preco: entrada.preco,
    custos,
    imposto,
    liquido,
    horasTotais,
    liquidoPorHora: horasTotais > 0 ? liquido / horasTotais : 0,
  }
}

/** Compara dois serviços pelo líquido por hora (o que decide de verdade). */
export function compararServicos(a: PrecoServico, b: PrecoServico): 'a' | 'b' | 'empate' {
  if (Math.abs(a.liquidoPorHora - b.liquidoPorHora) < 0.01) return 'empate'
  return a.liquidoPorHora > b.liquidoPorHora ? 'a' : 'b'
}

export interface ClienteResumo {
  cliente: string
  servicos: number
  liquidoTotal: number
  materialTotal: number
  aReceber: number
  atrasados: number
}

export function resumoClientes(
  freelances: Freelance[],
  extras: Record<number, ExtraServico>,
  hoje: string,
): ClienteResumo[] {
  const mapa = new Map<string, ClienteResumo>()
  for (const f of freelances) {
    const nome = f.cliente || 'Cliente'
    const atual = mapa.get(nome) ?? { cliente: nome, servicos: 0, liquidoTotal: 0, materialTotal: 0, aReceber: 0, atrasados: 0 }
    const extra = f.id != null ? extras[f.id] ?? extraVazio() : extraVazio()
    atual.servicos++
    atual.liquidoTotal += servicoLiquido(f, extra)
    atual.materialTotal += extra.material || 0
    atual.aReceber += freelanceAReceber(f)
    if (!f.pago && f.data < hoje) atual.atrasados++
    mapa.set(nome, atual)
  }
  return [...mapa.values()].sort((a, b) => b.liquidoTotal - a.liquidoTotal)
}

export interface MesFraco {
  mediaMensalLiquida: number
  piorMes: number
  melhorMes: number
  mesesComHistorico: number
  reservaSugerida: number
}

/** Mês fraco: média histórica, pior mês e reserva para atravessar. */
export function mesFraco(freelances: Freelance[], extras: Record<number, ExtraServico>): MesFraco {
  const porMes = new Map<string, number>()
  for (const f of freelances.filter((x) => x.pago)) {
    const extra = f.id != null ? extras[f.id] ?? extraVazio() : extraVazio()
    const chave = f.data.slice(0, 7)
    porMes.set(chave, (porMes.get(chave) ?? 0) + servicoLiquido(f, extra))
  }
  const valores = [...porMes.values()]
  if (!valores.length) return { mediaMensalLiquida: 0, piorMes: 0, melhorMes: 0, mesesComHistorico: 0, reservaSugerida: 0 }
  const media = valores.reduce((s, v) => s + v, 0) / valores.length
  const pior = Math.min(...valores)
  return {
    mediaMensalLiquida: media,
    piorMes: pior,
    melhorMes: Math.max(...valores),
    mesesComHistorico: valores.length,
    // Reserva: cobrir a diferença média→pior por 2 meses fracos seguidos.
    reservaSugerida: Math.max(0, (media - pior) * 2),
  }
}

/** Encaixes livres: dias úteis dos próximos N dias sem serviço agendado. */
export function encaixesLivres(freelances: Freelance[], hoje: string, dias = 14): string[] {
  const ocupados = new Set(freelances.map((f) => f.data))
  const [ano, mes, dia] = hoje.split('-').map(Number)
  const livres: string[] = []
  for (let i = 0; i < dias; i++) {
    const data = new Date(ano, mes - 1, dia + i)
    const semana = data.getDay()
    if (semana === 0 || semana === 6) continue
    const iso = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
    if (!ocupados.has(iso)) livres.push(iso)
  }
  return livres
}

/**
 * Recorrência semanal idempotente: gera as próximas datas do cliente
 * que ainda não existem (mesmo cliente+data), sem duplicar.
 */
export function datasRecorrentes(
  freelances: Freelance[],
  cliente: string,
  diaSemana: number,
  hoje: string,
  semanas = 4,
): string[] {
  const existentes = new Set(
    freelances.filter((f) => f.cliente === cliente).map((f) => f.data),
  )
  const [ano, mes, dia] = hoje.split('-').map(Number)
  const datas: string[] = []
  for (let i = 0; i < (semanas + 8) * 7 && datas.length < semanas; i++) {
    const data = new Date(ano, mes - 1, dia + i)
    if (data.getDay() !== diaSemana) continue
    const iso = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
    if (!existentes.has(iso)) datas.push(iso)
  }
  return datas
}

/** Orçamento simples para copiar/compartilhar com o cliente. */
export function textoOrcamento(entrada: {
  cliente: string
  descricao: string
  preco: number
  materialIncluso: boolean
  validadeDias: number
  formaPagamento: string
}): string {
  const valor = entrada.preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  return [
    `Orçamento para ${entrada.cliente || 'você'}`,
    entrada.descricao,
    `Valor: ${valor}${entrada.materialIncluso ? ' (material incluso)' : ' (material por conta do cliente)'}`,
    `Pagamento: ${entrada.formaPagamento}`,
    `Validade: ${entrada.validadeDias} dias.`,
    'Qualquer dúvida, me chama por aqui.',
  ].join('\n')
}

/* ---------- precificação sugerida integrada ---------- */

/** Custos reais da casa vindos do app (fôlego + metas), sem duplicar. */
export interface CustoCasaPrestador {
  contasFixasMes: number
  variavelEssencialMes: number
  custoMes: number
  fonteVariavel: 'media-essencial' | 'orcamento' | 'nenhuma'
  /** Quanto guardar por mês para as metas/reserva cadastradas no app. */
  metasMensal: number
}

export interface LinhaPrecificacao {
  rotulo: string
  valor: number
  detalhe?: string
}

export interface PrecificacaoSugerida {
  modo: 'cpf' | 'empresa'
  /** Necessidade líquida mensal só para não perder (casa/empresa + imposto fixo). */
  necessidadeMinima: number
  /** Necessidade com metas/reserva do app e reserva extra. */
  necessidadeMeta: number
  custosEmpresaMes: number
  proLaboreEfetivo: number
  impostoFixoMes: number
  custoVariavelPorServico: number
  servicosCapacidade: number
  servicosOcupacao: number
  faturamentoMinimo: number
  faturamentoMeta: number
  precoMinimo: number
  precoMeta: number
  precoComMargem: number
  precoHoraMeta: number
  diariaMeta: number
  horasPorServicoTotal: number
  sensibilidade: { ocupacaoPct: number; servicos: number; precoMeta: number }[]
  linhas: LinhaPrecificacao[]
  avisos: string[]
}

const cent = arredondarCentavos
const naoNeg = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0)

/**
 * Sugestão de preço a partir dos custos reais — nunca ordem, sempre
 * editável. CPF: custo de vida da casa (fôlego) + metas/reserva do app.
 * Empresa: custos fixos manuais + pró-labore; o custo da casa só soma
 * de novo se a pessoa disser que ele NÃO está no pró-labore.
 * Imposto: MEI/DAS fixo (no modo empresa ele já está nos custos
 * manuais, não entra duas vezes); carnê-leão por alíquota sobre o
 * faturamento, com gross-up. Material/transporte/comida por serviço
 * entram no faturamento necessário, não no líquido.
 */
export function precificacaoSugerida(
  perfil: PerfilPrestador,
  casa: CustoCasaPrestador,
): PrecificacaoSugerida {
  const avisos: string[] = []
  const linhas: LinhaPrecificacao[] = []
  const custoCasa = naoNeg(casa.custoMes)
  const metasMensal = naoNeg(casa.metasMensal)
  const reserva = naoNeg(perfil.reservaMensal)
  const ce = perfil.custosEmpresa ?? PERFIL_PRESTADOR_PADRAO.custosEmpresa
  const custosEmpresaMes = cent(
    naoNeg(ce.aluguel) + naoNeg(ce.funcionario) + naoNeg(ce.impostos) +
    naoNeg(ce.ferramentas) + naoNeg(ce.depreciacao) + naoNeg(ce.outros),
  )

  let base = 0
  let proLaboreEfetivo = 0
  if (perfil.modo === 'empresa') {
    proLaboreEfetivo = perfil.proLaboreMensal > 0
      ? perfil.proLaboreMensal
      : perfil.casaIncluidaNoProLabore ? custoCasa : 0
    base = custosEmpresaMes + proLaboreEfetivo + (perfil.casaIncluidaNoProLabore ? 0 : custoCasa)
    linhas.push({ rotulo: 'Custos fixos da empresa', valor: custosEmpresaMes, detalhe: 'aluguel, funcionário, impostos/DAS, ferramentas, depreciação e outros que você informou' })
    linhas.push({ rotulo: 'Pró-labore (sua retirada)', valor: cent(proLaboreEfetivo), detalhe: perfil.proLaboreMensal > 0 ? 'valor que você informou' : 'sugerido pelo custo da sua casa no app' })
    if (!perfil.casaIncluidaNoProLabore && custoCasa > 0) {
      linhas.push({ rotulo: 'Custo da casa (fora do pró-labore)', valor: custoCasa, detalhe: 'somado porque você marcou que ele não está no pró-labore' })
    } else if (custoCasa > 0) {
      linhas.push({ rotulo: 'Custo da casa', valor: 0, detalhe: 'já está dentro do pró-labore, não soma de novo' })
    }
    if (custosEmpresaMes === 0) avisos.push('Informe os custos fixos da empresa para a sugestão ficar completa.')
  } else {
    base = custoCasa
    if (custoCasa > 0) {
      linhas.push({ rotulo: 'Contas fixas da casa', valor: cent(naoNeg(casa.contasFixasMes)), detalhe: 'recorrentes do app (aluguel, contas, faculdade…)' })
      linhas.push({
        rotulo: 'Gasto essencial variável',
        valor: cent(naoNeg(casa.variavelEssencialMes)),
        detalhe: casa.fonteVariavel === 'media-essencial'
          ? 'média real dos últimos meses fechados, das categorias essenciais'
          : casa.fonteVariavel === 'orcamento'
            ? 'teto do seu orçamento, porque ainda não há média real'
            : 'sem marca de essencial nem orçamento no app',
      })
    } else {
      base = naoNeg(perfil.metaMes)
      linhas.push({ rotulo: 'Sua meta informada', valor: cent(base), detalhe: 'o app ainda não conhece os custos da sua casa' })
      avisos.push('Sem custos da casa no app, a sugestão usa sua meta informada. Lance contas fixas e marque categorias essenciais para ela usar seus custos reais.')
    }
  }

  // Imposto fixo: DAS só no CPF; na empresa ele já está nos custos manuais.
  const impostoFixoMes = perfil.modo === 'cpf' && perfil.regime === 'mei' ? naoNeg(perfil.dasMensal) : 0
  if (impostoFixoMes > 0) linhas.push({ rotulo: 'DAS do MEI', valor: cent(impostoFixoMes), detalhe: 'valor mensal que você informou' })
  if (perfil.regime === 'nenhum') avisos.push('Sem formalização, nenhum imposto entrou na conta. Se formalizar, o preço precisa subir.')

  const necessidadeMinima = cent(base + impostoFixoMes)
  const necessidadeMeta = cent(necessidadeMinima + metasMensal + reserva)
  if (metasMensal > 0) linhas.push({ rotulo: 'Metas e reserva do app', valor: cent(metasMensal), detalhe: 'quanto guardar por mês para chegar nas metas cadastradas no prazo' })
  if (reserva > 0) linhas.push({ rotulo: 'Reserva extra que você pediu', valor: cent(reserva) })

  const dias = Math.max(1, Math.min(31, perfil.diasTrabalhaveisMes || 20))
  const porDia = Math.max(0.1, perfil.servicosPorDia || 1)
  const ocupacao = Math.max(5, Math.min(100, perfil.ocupacaoPct || 70)) / 100
  const servicosCapacidade = dias * porDia
  const servicosOcupacao = Math.max(0.1, servicosCapacidade * ocupacao)
  const custoVariavelPorServico = cent(
    naoNeg(perfil.materialMedio) + naoNeg(perfil.transporteMedio) + naoNeg(perfil.alimentacaoMedia),
  )
  const aliquota = perfil.regime === 'carne-leao'
    ? Math.max(0, Math.min(60, perfil.aliquotaCarneLeaoPct || 0)) / 100
    : 0

  const faturamentoPara = (necessidade: number, servicos: number) =>
    cent((necessidade + custoVariavelPorServico * servicos) / (1 - aliquota))
  const precoPara = (necessidade: number, servicos: number) =>
    servicos > 0 ? cent(faturamentoPara(necessidade, servicos) / servicos) : 0

  const faturamentoMinimo = faturamentoPara(necessidadeMinima, servicosOcupacao)
  const faturamentoMeta = faturamentoPara(necessidadeMeta, servicosOcupacao)
  const precoMinimo = precoPara(necessidadeMinima, servicosOcupacao)
  const precoMeta = precoPara(necessidadeMeta, servicosOcupacao)
  const margem = Math.max(0, Math.min(90, perfil.margemPct || 0)) / 100
  const precoComMargem = margem > 0 ? cent(precoMeta / (1 - margem)) : precoMeta
  const horasPorServicoTotal = Math.max(0.1, (perfil.horasPorServico || 8) + naoNeg(perfil.deslocamentoMinPadrao) / 60)

  linhas.push({
    rotulo: 'Serviços que viram dinheiro',
    valor: cent(servicosOcupacao),
    detalhe: `${dias} dias trabalháveis × ${porDia} serviço(s)/dia × ${Math.round(ocupacao * 100)}% de ocupação realista`,
  })
  if (custoVariavelPorServico > 0) {
    linhas.push({ rotulo: 'Custo por serviço', valor: custoVariavelPorServico, detalhe: 'material + transporte + comida médios que você informou' })
  }
  if (aliquota > 0) {
    linhas.push({ rotulo: 'Carnê-leão estimado', valor: cent(faturamentoMeta * aliquota), detalhe: `${perfil.aliquotaCarneLeaoPct}% sobre o faturamento, já embutido no preço` })
  }

  return {
    modo: perfil.modo,
    necessidadeMinima,
    necessidadeMeta,
    custosEmpresaMes,
    proLaboreEfetivo: cent(proLaboreEfetivo),
    impostoFixoMes: cent(impostoFixoMes),
    custoVariavelPorServico,
    servicosCapacidade: cent(servicosCapacidade),
    servicosOcupacao: cent(servicosOcupacao),
    faturamentoMinimo,
    faturamentoMeta,
    precoMinimo,
    precoMeta,
    precoComMargem,
    precoHoraMeta: cent(precoMeta / horasPorServicoTotal),
    diariaMeta: cent(precoMeta * porDia),
    horasPorServicoTotal: cent(horasPorServicoTotal),
    sensibilidade: [50, 70, 90].map((pct) => {
      const servicos = Math.max(0.1, servicosCapacidade * (pct / 100))
      return { ocupacaoPct: pct, servicos: cent(servicos), precoMeta: precoPara(necessidadeMeta, servicos) }
    }),
    linhas,
    avisos,
  }
}
