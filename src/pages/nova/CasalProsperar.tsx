import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { salvarEstadoCasalProsperar, useEstadoCasalProsperar } from '../../cloud/casalProsperar'
import { useEstadoPlanoDividas } from '../../cloud/planoDividas'
import {
  alocarProximoReal, avaliarCompraGrandeDuasChaves, calcularAposentadoriaCasal,
  calcularCompensacaoCuidado, calcularPgblPorCpf, calcularPreCompromisso,
  calcularProtecaoPorNecessidades, calcularReservaPorCenarios, gerarChecklistRevisaoAnualFiscal,
  gerarPautaReuniaoCasal, simularArranjosRateio, simularEventoDeVida,
  sugerirAulasPorMomento, sugerirDinheiroLivreIgual,
} from '../../domain/casalProsperar'
import {
  constituicaoPendente, constituicaoVigente, type ArranjoCasal,
  type CriterioRateio, type EstadoCasalProsperar,
} from '../../domain/casalProsperarEstado'
import { aplicarEstadoPlano, estimarEssenciais, listarDividas } from '../../domain/planejadorDividas'
import { saldoConta } from '../../domain/reports'
import { formatBRL, hojeISO } from '../../domain/format'
import { Selo, useDados } from './comum'

const TITULO_AULA: Record<string, string> = {
  'sair-do-rotativo': 'A ordem do próximo real',
  'reserva-de-emergencia': 'Reserva da casa',
  'zero-divisao-proporcional': 'Rateio proporcional entre o casal',
  'zero-casal-conversa': 'Junto no comum, livre no individual',
}
const uid = () => Math.random().toString(36).slice(2, 10)

function Campo({ rotulo, valor, aoMudar, passo = 'any' }: { rotulo: string; valor: number; aoMudar: (n: number) => void; passo?: string }) {
  return (
    <label className="block text-xs font-medium text-ink-secondary">
      {rotulo}
      <input type="number" inputMode="decimal" step={passo} value={Number.isFinite(valor) ? valor : 0}
        onChange={(e) => aoMudar(Number(e.target.value) || 0)}
        className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm text-ink dark:bg-white/5" />
    </label>
  )
}
function Secao({ titulo, apoio, children, aberta }: { titulo: string; apoio: string; children: React.ReactNode; aberta?: boolean }) {
  return (
    <details open={aberta} className="group rounded-3xl border border-hairline bg-surface p-4 shadow-sm sm:p-5">
      <summary className="cursor-pointer list-none">
        <span className="font-display text-lg font-semibold text-ink">{titulo}</span>
        <span className="mt-0.5 block text-sm text-ink-secondary">{apoio}</span>
      </summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  )
}
const btn = 'rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-white'
const btn2 = 'rounded-xl bg-surface-2 px-3 py-2 text-sm font-semibold text-ink'

export default function CasalProsperar({ titulares, rendas, despesasComuns, mes }: {
  titulares: string[]; rendas: Record<string, number>; despesasComuns: number; mes: string
}) {
  const { contas, categorias, lancamentos, metas } = useDados()
  const estadoBruto = useEstadoCasalProsperar()
  const plano = useEstadoPlanoDividas()
  const itens = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const [rendaA, setRendaA] = useState<number | null>(null)
  const [rendaB, setRendaB] = useState<number | null>(null)
  const [despesas, setDespesas] = useState<number | null>(null)
  const [valorAlocar, setValorAlocar] = useState(1000)
  const [compra, setCompra] = useState({ descricao: '', valor: 0, custoMensal: 0, pedidaPor: '' })
  const [itemMapa, setItemMapa] = useState({ pessoa: '', tipo: 'conta' as const, descricao: '', instituicao: '', visibilidade: 'total' as const, beneficiario: '', ondeEsta: '' })
  const [decisao, setDecisao] = useState('')
  const [quiz, setQuiz] = useState<Record<string, string>>({})

  const nomeA = titulares[0] ?? 'Pessoa 1'
  const nomeB = titulares[1] ?? 'Pessoa 2'
  const rA = rendaA ?? rendas[nomeA] ?? 0
  const rB = rendaB ?? rendas[nomeB] ?? 0
  const desp = despesas ?? despesasComuns
  const essencial = useMemo(() => estimarEssenciais(contas, lancamentos, categorias).valorMensal, [contas, lancamentos, categorias])
  const dividas = useMemo(() => (plano && itens ? aplicarEstadoPlano(
    listarDividas(contas, lancamentos, itens, cotacoes ?? [], saldoConta, recorrentes ?? [], plano.dividasManuais), plano) : []),
  [plano, itens, contas, lancamentos, cotacoes, recorrentes])
  const cetAnual = (taxaMensalPct: number) => (Math.pow(1 + taxaMensalPct / 100, 12) - 1) * 100
  const cetMaior = dividas.reduce((m, d) => Math.max(m, cetAnual(d.taxaJurosMensal)), 0)

  if (!estadoBruto) return null
  const estado = estadoBruto
  const salvar = (novo: EstadoCasalProsperar) => void salvarEstadoCasalProsperar(novo)
  const vigente = constituicaoVigente(estado)
  const pendente = constituicaoPendente(estado)
  const base = pendente ?? vigente
  const arranjos = simularArranjosRateio({ rendaMensalA: rA, rendaMensalB: rB, despesasCompartilhadas: desp, nomeA, nomeB })
  const livre = sugerirDinheiroLivreIgual({ rendaMensalA: rA, rendaMensalB: rB, despesasCompartilhadas: desp, fase: cetMaior > estado.retornoSeguroLiquidoAnualPct + estado.margemDividaPct ? 'divida' : 'estavel' })
  const proximo = alocarProximoReal({
    valorAAlocar: valorAlocar, despesasEssenciaisMensais: essencial || desp, reservaAtual: estado.reservaAtual,
    mesesAlvoReserva: estado.mesesReservaAlvo, matchEmpregadorFaltante: estado.matchEmpregadorMensal,
    dividas: dividas.map((d) => ({ id: d.chave, nome: d.nome, saldo: d.saldoDevedor, cetPercentualAnual: cetAnual(d.taxaJurosMensal) })),
    retornoSeguroLiquidoPercentualAnual: estado.retornoSeguroLiquidoAnualPct,
    margemDividaCaraPercentualPontos: estado.margemDividaPct,
    metas: metas.map((m) => ({ id: String(m.id), nome: m.nome, valorAlvo: m.valorAlvo })),
  })
  const reservaCenarios = calcularReservaPorCenarios({
    despesasEssenciaisMensais: essencial || desp, reservaAtual: estado.reservaAtual,
    rendaMensalA: rA, rendaMensalB: rB, mesesAlvo: estado.mesesReservaAlvo,
    licenca: { pessoa: 'A', percentualRendaMantido: 80 },
  })
  const protecao = calcularProtecaoPorNecessidades([nomeA, nomeB].map((nome, i) => ({
    nome, necessidadeAnualDaFamilia: estado.protecao.gastoReporMensal * 12,
    rendaAnualDeQuemFica: (i === 0 ? rB : rA) * 12, anosDeDependencia: estado.protecao.anos,
    dividasAQuitar: dividas.reduce((s, d) => s + d.saldoDevedor, 0),
    custosFinaisEObjetivos: estado.protecao.custosPontuais,
    recursosDisponiveis: estado.reservaAtual, coberturaVidaAtual: estado.protecao.segurosExistentes,
    invalidez: { necessidadeAnual: estado.protecao.gastoReporMensal * 12, anos: estado.protecao.anos },
  })))
  const apos = estado.aposentadoria
  const aposentadoria = calcularAposentadoriaCasal({
    anosAteAposentadoria: apos.anosAteAposentar, anosNaAposentadoria: apos.anosRenda,
    gastoMensalDesejado: apos.rendaDesejadaMensal, beneficioInssMensalA: apos.inssEstimadoA,
    beneficioInssMensalB: apos.inssEstimadoB, patrimonioAtual: apos.patrimonioAtual,
    retornoRealPercentualAnual: apos.retornoRealAnualPct,
  })
  const pgbl = calcularPgblPorCpf([
    { nome: nomeA, rendaBrutaTributavelAnual: apos.rendaBrutaTributavelA, aliquotaMarginalPercentual: apos.aliquotaMarginalPct, tipoDeclaracao: apos.declaracaoCompletaA ? 'completa' : 'simplificada' },
    { nome: nomeB, rendaBrutaTributavelAnual: apos.rendaBrutaTributavelB, aliquotaMarginalPercentual: apos.aliquotaMarginalPct, tipoDeclaracao: apos.declaracaoCompletaB ? 'completa' : 'simplificada' },
  ])
  const evento = simularEventoDeVida({
    rendaMensalTotalAtual: rA + rB, quedaRendaMensal: estado.eventoVida.quedaRendaMensal,
    duracaoMeses: estado.eventoVida.meses, custoUnico: estado.eventoVida.custoUnico,
    custoRecorrenteMensal: estado.eventoVida.custoRecorrenteMensal,
    beneficiosMensais: estado.eventoVida.beneficiosMensais, reservaAtual: estado.reservaAtual,
    despesasEssenciaisMensais: essencial || desp,
  })
  const pre = calcularPreCompromisso({ tipo: 'aumento', valor: estado.preCompromisso.ultimoAumento, percentualParaFuturo: estado.preCompromisso.pctFuturo })
  const cuidado = calcularCompensacaoCuidado({
    nomeCuidador: estado.cuidado.pessoa || nomeB, rendaMensalAntes: Math.max(rA, rB),
    rendaMensalDuranteCuidado: Math.max(0, Math.max(rA, rB) - estado.cuidado.rendaPerdidaMensal),
    mesesCuidado: estado.cuidado.meses, percentualDaRendaPerdida: estado.cuidado.pctCompensacao,
  })
  const pauta = gerarPautaReuniaoCasal({
    nomeA, nomeB,
    dividas: dividas.map((d) => ({ nome: d.nome, saldo: d.saldoDevedor, cetPercentualAnual: cetAnual(d.taxaJurosMensal) })),
    metas: metas.map((m) => ({ nome: m.nome, faltam: m.valorAlvo })),
    decisoesPendentes: [
      ...estado.compras.filter((c) => c.status === 'aguardando').map((c) => ({ titulo: `Compra a duas chaves: ${c.descricao}`, urgencia: 'alta' as const })),
      ...(pendente ? [{ titulo: 'Aceitar a nova versão do combinado', urgencia: 'media' as const }] : []),
    ],
    apresentadorAnterior: estado.reunioes.length % 2 ? 'A' : 'B',
  })
  const revisao = gerarChecklistRevisaoAnualFiscal({
    dataReferencia: hojeISO(), temPgbl: apos.rendaBrutaTributavelA + apos.rendaBrutaTributavelB > 0,
    tipoDeclaracao: apos.declaracaoCompletaA || apos.declaracaoCompletaB ? 'completa' : 'simplificada',
    temLciLca: estado.mapa.some((i) => /lci|lca/i.test(i.descricao)),
    beneficiariosAtualizados: estado.mapa.some((i) => i.beneficiario),
  })
  const compraAvaliada = avaliarCompraGrandeDuasChaves({
    valorCompra: compra.valor, limiarDuasChaves: vigente?.limiarDuasChaves ?? 500,
    aporteMensalMeta: Math.max(0, rA + rB - desp), rendaMensalTotal: rA + rB,
    despesasMensais: desp + compra.custoMensal, reservaAtual: estado.reservaAtual,
  })
  const sugestao = sugerirAulasPorMomento({
    cetMaiorPercentualAnual: cetMaior || undefined,
    mesesReserva: essencial > 0 ? estado.reservaAtual / essencial : undefined,
    diferencaSobraPercentualDaRenda: rA + rB > 0 ? (arranjos.arranjos[1].diferencaDeSobra / (rA + rB)) * 100 : undefined,
    temCombinadoCasal: !!vigente,
  })[0]
  const mostrarSugestao = sugestao && (!estado.sugestaoDispensadaAte || estado.sugestaoDispensadaAte < hojeISO())

  function novaVersao(patch: Partial<{ arranjo: ArranjoCasal; criterioRateio: CriterioRateio; dinheiroLivreCadaUm: number; limiarDuasChaves: number; despesasComuns: string; revisaoEmEvento: string }>) {
    const atual = base ?? { arranjo: 'hibrido' as ArranjoCasal, criterioRateio: 'proporcional' as CriterioRateio, dinheiroLivreCadaUm: livre.valorPorPessoa, limiarDuasChaves: 500, despesasComuns: 'moradia, contas, alimentação, filhos e metas da casa', revisaoEmEvento: 'filho, troca de emprego, doença, herança ou imóvel' }
    salvar({ ...estado, constituicoes: [...estado.constituicoes, { ...atual, ...patch, versao: estado.constituicoes.length + 1, criadaEm: hojeISO(), aceites: [] }] })
  }
  function aceitar(nome: string) {
    if (!pendente) return
    salvar({ ...estado, constituicoes: estado.constituicoes.map((v) => v.versao === pendente.versao ? { ...v, aceites: [...new Set([...v.aceites, nome])] } : v) })
  }
  function exportarCrise() {
    const blob = new Blob([JSON.stringify({ exportadoEm: hojeISO(), combinado: estado.constituicoes, mapa: estado.mapa, reunioes: estado.reunioes }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'meu-acordo-e-mapa.json'; a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <div className="mt-4 space-y-4">
      {mostrarSugestao && (
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-l-2 border-accent/40 pl-3 text-sm text-ink-secondary">
          <span>
            <span className="font-semibold text-ink">Aula para o momento de vocês:</span> {sugestao.texto}{' '}
            <Link to="/academia" className="font-semibold text-accent hover:underline">{TITULO_AULA[sugestao.slugAula] ?? 'Ver na Academia CFO'} →</Link>
          </span>
          <button type="button" className="shrink-0 text-ink-muted underline-offset-2 hover:underline" onClick={() => salvar({ ...estado, sugestaoDispensadaAte: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) })}>
            Agora não
          </button>
        </p>
      )}

      <div>
        <h3 className="font-display text-xl font-semibold text-ink">Casal que prospera</h3>
        <p className="text-sm text-ink-secondary">Junto no que é comum, livre no que é individual. O acordo, a ordem do dinheiro e as decisões grandes, sem duplicar orçamento nem acerto.</p>
      </div>

      <Secao aberta titulo="1 · O combinado de vocês (constituição)" apoio={vigente ? `Versão ${vigente.versao} valendo, aceita pelos dois.` : pendente ? `Versão ${pendente.versao} esperando o aceite dos dois.` : 'Ainda sem combinado registrado. Criem a primeira versão juntos.'}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-ink-secondary">Arranjo
            <select className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={base?.arranjo ?? 'hibrido'} onChange={(e) => novaVersao({ arranjo: e.target.value as ArranjoCasal })}>
              <option value="junto">Tudo junto</option><option value="hibrido">Híbrido: comum + livre individual</option><option value="separado">Separado com rateio</option>
            </select></label>
          <label className="text-xs font-medium text-ink-secondary">Critério de rateio
            <select className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={base?.criterioRateio ?? 'proporcional'} onChange={(e) => novaVersao({ criterioRateio: e.target.value as CriterioRateio })}>
              <option value="proporcional">Proporcional à renda</option><option value="meio-a-meio">Meio a meio</option><option value="sobra-igual">Sobra igual</option>
            </select></label>
          <Campo rotulo="Dinheiro livre de cada um (R$/mês)" valor={base?.dinheiroLivreCadaUm ?? livre.valorPorPessoa} aoMudar={(n) => novaVersao({ dinheiroLivreCadaUm: n })} />
          <Campo rotulo="Compra acima de quanto pede duas chaves (R$)" valor={base?.limiarDuasChaves ?? 500} aoMudar={(n) => novaVersao({ limiarDuasChaves: n })} />
        </div>
        <p className="text-xs text-ink-muted">Mudar qualquer item cria uma nova versão e pede o aceite dos dois de novo. O que é comum: {base?.despesasComuns ?? 'moradia, contas, alimentação, filhos e metas da casa'}. Revisar em: {base?.revisaoEmEvento ?? 'filho, troca de emprego, doença, herança ou imóvel'}.</p>
        {!base && <button type="button" className={btn} onClick={() => novaVersao({})}>Criar a primeira versão</button>}
        {pendente && (
          <div className="flex flex-wrap gap-2">
            {[nomeA, nomeB].map((n) => (
              <button key={n} type="button" className={pendente.aceites.includes(n) ? btn2 : btn} disabled={pendente.aceites.includes(n)} onClick={() => aceitar(n)}>
                {pendente.aceites.includes(n) ? `${n} aceitou ✓` : `${n} aceita esta versão`}
              </button>
            ))}
          </div>
        )}
        {estado.constituicoes.length > 1 && <p className="text-xs text-ink-muted">Histórico: {estado.constituicoes.map((v) => `v${v.versao} (${v.criadaEm}, ${v.aceites.length}/2 aceites)`).join(' · ')}</p>}
      </Secao>

      <Secao titulo="2 · Como dividir sem pesar para um lado só" apoio="Proporcional, meio a meio ou sobra igual, com as rendas de vocês.">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo={`Renda mensal de ${nomeA} (R$)`} valor={rA} aoMudar={setRendaA} />
          <Campo rotulo={`Renda mensal de ${nomeB} (R$)`} valor={rB} aoMudar={setRendaB} />
          <Campo rotulo="Despesas comuns do mês (R$)" valor={desp} aoMudar={setDespesas} />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {arranjos.arranjos.map((a) => (
            <div key={a.tipo} className="rounded-2xl bg-surface-2/60 p-4 text-sm">
              <p className="font-semibold text-ink">{a.rotulo}</p>
              {a.pessoas.map((p) => <p key={p.pessoa} className="mt-1 text-ink-secondary">{p.nome} coloca <strong className="text-ink">{formatBRL(p.contribuicao)}</strong>{p.percentualDaRenda != null && <> ({p.percentualDaRenda.toFixed(0)}% da renda)</>}, sobra {formatBRL(p.sobra)}</p>)}
              <p className="mt-2 text-xs text-ink-muted">{a.observacao}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-ink-secondary">Se a renda de {nomeA} zerar por um tempo: {arranjos.estresseRendaAZero.cobreDespesas ? 'a outra renda ainda cobre as despesas comuns.' : `faltam ${formatBRL(arranjos.estresseRendaAZero.deficit)} por mês — é para isso que a reserva por cenário existe, logo abaixo.`}</p>
        <div className="rounded-2xl bg-surface-2/60 p-4 text-sm">
          <p className="font-semibold text-ink">Dinheiro livre igual: {formatBRL(livre.valorPorPessoa)} para cada um</p>
          <p className="text-ink-secondary">Sai do comum no pagamento e ninguém presta contas do detalhe — o parceiro vê só o total. {livre.heuristica.rotulo}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[nomeA, nomeB].map((n) => (
              <Campo key={n} rotulo={`Total usado por ${n} em ${mes} (só o total)`}
                valor={estado.dinheiroLivreMes === mes ? (estado.dinheiroLivreUsado[n] ?? 0) : 0}
                aoMudar={(v) => salvar({ ...estado, dinheiroLivreMes: mes, dinheiroLivreUsado: { ...(estado.dinheiroLivreMes === mes ? estado.dinheiroLivreUsado : {}), [n]: v } })} />
            ))}
          </div>
        </div>
      </Secao>

      <Secao titulo="3 · Para onde vai o próximo real" apoio="Sobrou um bônus, 13º ou a sobra do mês? A ordem que rende mais, com a conta aberta.">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Valor a decidir (R$)" valor={valorAlocar} aoMudar={setValorAlocar} />
          <Campo rotulo="Reserva guardada hoje (R$)" valor={estado.reservaAtual} aoMudar={(n) => salvar({ ...estado, reservaAtual: n })} />
          <Campo rotulo="Retorno seguro líquido (% ao ano, editável)" valor={estado.retornoSeguroLiquidoAnualPct} aoMudar={(n) => salvar({ ...estado, retornoSeguroLiquidoAnualPct: n })} />
          <Campo rotulo="Alvo da reserva (meses de essencial)" valor={estado.mesesReservaAlvo} aoMudar={(n) => salvar({ ...estado, mesesReservaAlvo: n })} />
          <Campo rotulo="Match do empregador a capturar (R$)" valor={estado.matchEmpregadorMensal} aoMudar={(n) => salvar({ ...estado, matchEmpregadorMensal: n })} />
        </div>
        <p className="text-xs text-ink-muted">Essencial estimado dos dados de vocês: {formatBRL(essencial || desp)}/mês. Dívida entra antes de investir quando o custo dela passa de {proximo.limiarDividaCaraPercentualAnual.toFixed(1)}% ao ano (retorno seguro + margem). Taxas mudam: ajuste o retorno quando a Selic mudar.</p>
        <ol className="space-y-2">
          {proximo.divisoes.map((d, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 rounded-2xl bg-surface-2/60 px-4 py-3 text-sm">
              <span><strong className="text-ink">{i + 1}. {d.rotulo}: {formatBRL(d.valor)}</strong><span className="block text-xs text-ink-muted">{d.justificativa}</span></span>
            </li>
          ))}
        </ol>
        {proximo.dividasForaDoCorte.length > 0 && <p className="text-xs text-ink-muted">Fora do corte por agora: {proximo.dividasForaDoCorte.map((d) => `${d.nome} (${d.motivo})`).join('; ')}.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {reservaCenarios.cenarios.map((c) => (
            <div key={c.cenario} className="rounded-2xl bg-surface-2/60 p-4 text-sm">
              <p className="font-semibold text-ink">{c.rotulo}</p>
              <p className="text-ink-secondary">Faltariam {formatBRL(c.deficitMensal)}/mês. Alvo de reserva: {formatBRL(c.alvoReserva)}{c.faltamParaAlvo > 0 ? ` (faltam ${formatBRL(c.faltamParaAlvo)})` : ' ✓'}{c.mesesCoberturaAtual != null && <> · a reserva atual cobre {c.mesesCoberturaAtual.toFixed(1)} meses</>}</p>
            </div>
          ))}
        </div>
      </Secao>

      <Secao titulo="4 · Reunião de 20 minutos" apoio="Pauta montada dos números de vocês, quem apresenta alterna. Decisão vira ata.">
        <ol className="space-y-2 text-sm">
          {pauta.map((item) => (
            <li key={item.ordem} className="rounded-2xl bg-surface-2/60 px-4 py-3">
              <strong className="text-ink">{item.titulo}</strong> <Selo tom={item.prioridade === 'alta' ? 'warn' : 'neutro'}>{item.nomeApresentador} apresenta</Selo>
              <span className="block text-ink-secondary">{item.perguntaGuia}</span>
            </li>
          ))}
        </ol>
        <div className="grid gap-3 sm:grid-cols-2">
          {[nomeA, nomeB].map((n) => (
            <label key={n} className="text-xs font-medium text-ink-secondary">Quiz rápido — {n}: quanto o outro ganha por mês?
              <input className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={quiz[n] ?? ''} onChange={(e) => setQuiz({ ...quiz, [n]: e.target.value })} placeholder="resposta de cabeça, sem olhar" />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input className="min-w-56 flex-1 rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={decisao} onChange={(e) => setDecisao(e.target.value)} placeholder="Decisão de hoje (ex.: subir a reserva para 6 meses)" />
          <button type="button" className={btn} disabled={!decisao.trim()} onClick={() => {
            salvar({ ...estado, reunioes: [...estado.reunioes, { id: uid(), data: hojeISO(), apresentou: pauta[0]?.nomeApresentador ?? nomeA, decisoes: [decisao.trim()], tarefas: [{ texto: decisao.trim(), dono: nomeA, prazo: '', feita: false }] }] })
            setDecisao('')
          }}>Registrar ata</button>
        </div>
        {estado.reunioes.slice(-3).reverse().map((r) => <p key={r.id} className="text-xs text-ink-muted">{r.data} · {r.apresentou} apresentou · {r.decisoes.join('; ')}</p>)}
      </Secao>

      <Secao titulo="5 · Mapa da família e compra a duas chaves" apoio="O que existe, onde está e quem é beneficiário — sem senha de ninguém.">
        {estado.mapa.length === 0 && <p className="text-sm text-ink-muted">Mapa vazio. Comecem pelas contas, dívidas e seguros de cada um.</p>}
        <ul className="space-y-2 text-sm">
          {estado.mapa.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2/60 px-4 py-2">
              <span><strong className="text-ink">{i.pessoa} · {i.tipo}</strong> — {i.visibilidade === 'detalhe' ? i.descricao : 'existe (só o total é visível)'} {i.instituicao && `· ${i.instituicao}`}{i.beneficiario && ` · beneficiário: ${i.beneficiario}`}{i.ondeEsta && ` · onde está: ${i.ondeEsta}`}</span>
              <button type="button" className={btn2} onClick={() => salvar({ ...estado, mapa: estado.mapa.filter((x) => x.id !== i.id) })}>Remover</button>
            </li>
          ))}
        </ul>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-medium text-ink-secondary">Pessoa
            <select className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={itemMapa.pessoa} onChange={(e) => setItemMapa({ ...itemMapa, pessoa: e.target.value })}>
              <option value="">Escolher</option>{titulares.map((t) => <option key={t}>{t}</option>)}
            </select></label>
          <label className="text-xs font-medium text-ink-secondary">Tipo
            <select className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={itemMapa.tipo} onChange={(e) => setItemMapa({ ...itemMapa, tipo: e.target.value as typeof itemMapa.tipo })}>
              {['conta', 'investimento', 'divida', 'seguro', 'previdencia', 'documento', 'outro'].map((t) => <option key={t}>{t}</option>)}
            </select></label>
          <label className="text-xs font-medium text-ink-secondary">Visibilidade
            <select className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={itemMapa.visibilidade} onChange={(e) => setItemMapa({ ...itemMapa, visibilidade: e.target.value as typeof itemMapa.visibilidade })}>
              <option value="total">Só o total</option><option value="detalhe">Detalhe</option>
            </select></label>
          {(['descricao', 'instituicao', 'beneficiario', 'ondeEsta'] as const).map((campo) => (
            <label key={campo} className="text-xs font-medium text-ink-secondary">{campo === 'ondeEsta' ? 'Onde está o documento' : campo}
              <input className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={itemMapa[campo]} onChange={(e) => setItemMapa({ ...itemMapa, [campo]: e.target.value })} placeholder={campo === 'descricao' ? 'sem senha, só o que é' : ''} />
            </label>
          ))}
        </div>
        <button type="button" className={btn} disabled={!itemMapa.pessoa || !itemMapa.descricao.trim()} onClick={() => salvar({ ...estado, mapa: [...estado.mapa, { ...itemMapa, id: uid() }] })}>Adicionar ao mapa</button>

        <div className="border-t border-hairline pt-4">
          <p className="font-semibold text-ink">Compra grande a duas chaves</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-ink-secondary">O que é
              <input className="mt-1 w-full rounded-xl border border-hairline-strong bg-white/60 px-3 py-2 text-sm dark:bg-white/5" value={compra.descricao} onChange={(e) => setCompra({ ...compra, descricao: e.target.value })} /></label>
            <Campo rotulo="Valor total (R$)" valor={compra.valor} aoMudar={(n) => setCompra({ ...compra, valor: n })} />
            <Campo rotulo="Custo mensal extra (R$/mês)" valor={compra.custoMensal} aoMudar={(n) => setCompra({ ...compra, custoMensal: n })} />
          </div>
          {compra.valor > 0 && <p className="mt-2 text-sm text-ink-secondary">{compraAvaliada.resumo}{compraAvaliada.mesesAtrasoMeta != null && <> Atrasa a meta em ~{compraAvaliada.mesesAtrasoMeta.toFixed(1)} meses de aporte.</>} Espera sugerida: {compraAvaliada.esperaEscalonada.rotulo} (heurística).</p>}
          <button type="button" className={`${btn} mt-2`} disabled={!compra.descricao.trim() || compra.valor <= 0} onClick={() => salvar({
            ...estado, compras: [...estado.compras, {
              id: uid(), descricao: compra.descricao, valor: compra.valor, custoMensalExtra: compra.custoMensal,
              pedidaPor: compra.pedidaPor || nomeA, pedidaEm: hojeISO(),
              esperaAte: new Date(Date.now() + compraAvaliada.esperaEscalonada.diasSugeridos * 864e5).toISOString().slice(0, 10),
              aprovacoes: [], status: 'aguardando',
            }],
          })}>Pedir as duas chaves</button>
          <ul className="mt-3 space-y-2 text-sm">
            {estado.compras.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2/60 px-4 py-2">
                <span><strong className="text-ink">{c.descricao}</strong> · {formatBRL(c.valor)} · {c.status}{c.status === 'aguardando' && <> · esperar até {c.esperaAte} · aprovações {c.aprovacoes.length}/2</>}</span>
                {c.status === 'aguardando' && <span className="flex gap-2">
                  {[nomeA, nomeB].map((n) => <button key={n} type="button" className={btn2} disabled={c.aprovacoes.includes(n)} onClick={() => {
                    const aprovacoes = [...new Set([...c.aprovacoes, n])]
                    salvar({ ...estado, compras: estado.compras.map((x) => x.id === c.id ? { ...x, aprovacoes, status: aprovacoes.length >= 2 ? 'aprovada' : 'aguardando' } : x) })
                  }}>{n} aprova</button>)}
                  <button type="button" className={btn2} onClick={() => salvar({ ...estado, compras: estado.compras.map((x) => x.id === c.id ? { ...x, status: 'recusada' } : x) })}>Não agora</button>
                </span>}
              </li>
            ))}
          </ul>
        </div>
      </Secao>

      <Secao titulo="6 · Proteção, aposentadoria e eventos de vida" apoio="Se alguém faltar, se a renda cair, e a aposentadoria dos dois juntos.">
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo rotulo="Gasto mensal a repor (R$)" valor={estado.protecao.gastoReporMensal} aoMudar={(n) => salvar({ ...estado, protecao: { ...estado.protecao, gastoReporMensal: n } })} />
          <Campo rotulo="Anos de reorganização" valor={estado.protecao.anos} aoMudar={(n) => salvar({ ...estado, protecao: { ...estado.protecao, anos: n } })} />
          <Campo rotulo="Cobertura atual (R$)" valor={estado.protecao.segurosExistentes} aoMudar={(n) => salvar({ ...estado, protecao: { ...estado.protecao, segurosExistentes: n } })} />
          <Campo rotulo="Custos pontuais/educação (R$)" valor={estado.protecao.custosPontuais} aoMudar={(n) => salvar({ ...estado, protecao: { ...estado.protecao, custosPontuais: n } })} />
        </div>
        {protecao.pessoas.map((p) => <p key={p.nome} className="text-sm text-ink-secondary">Se {p.nome} faltar: capital necessário {formatBRL(p.capitalNecessarioLiquido)}, falta de cobertura <strong className="text-ink">{formatBRL(p.gapVida)}</strong>{p.invalidez && <> · invalidez: gap de {formatBRL(p.invalidez.capitalGapInvalidez)}</>}. Método das necessidades, sem vender produto.</p>)}
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo rotulo="Renda desejada ao aposentar (R$/mês)" valor={apos.rendaDesejadaMensal} aoMudar={(n) => salvar({ ...estado, aposentadoria: { ...apos, rendaDesejadaMensal: n } })} />
          <Campo rotulo={`INSS estimado de ${nomeA} (R$/mês)`} valor={apos.inssEstimadoA} aoMudar={(n) => salvar({ ...estado, aposentadoria: { ...apos, inssEstimadoA: n } })} />
          <Campo rotulo={`INSS estimado de ${nomeB} (R$/mês)`} valor={apos.inssEstimadoB} aoMudar={(n) => salvar({ ...estado, aposentadoria: { ...apos, inssEstimadoB: n } })} />
          <Campo rotulo="Anos até aposentar" valor={apos.anosAteAposentar} aoMudar={(n) => salvar({ ...estado, aposentadoria: { ...apos, anosAteAposentar: n } })} />
          <Campo rotulo={`Renda bruta tributável de ${nomeA} (R$/ano)`} valor={apos.rendaBrutaTributavelA} aoMudar={(n) => salvar({ ...estado, aposentadoria: { ...apos, rendaBrutaTributavelA: n } })} />
          <Campo rotulo={`Renda bruta tributável de ${nomeB} (R$/ano)`} valor={apos.rendaBrutaTributavelB} aoMudar={(n) => salvar({ ...estado, aposentadoria: { ...apos, rendaBrutaTributavelB: n } })} />
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-ink-secondary">
          {([['declaracaoCompletaA', nomeA], ['declaracaoCompletaB', nomeB]] as const).map(([campo, n]) => (
            <label key={campo} className="flex items-center gap-2">
              <input type="checkbox" checked={apos[campo]} onChange={(e) => salvar({ ...estado, aposentadoria: { ...apos, [campo]: e.target.checked } })} />
              {n} declara IR completo
            </label>
          ))}
        </div>
        <p className="text-sm text-ink-secondary">Lacuna depois do INSS dos dois: <strong className="text-ink">{formatBRL(aposentadoria.lacunaMensal)}/mês</strong> · patrimônio alvo {formatBRL(aposentadoria.patrimonioAlvo)} · aporte necessário {formatBRL(aposentadoria.aporteMensalNecessario)}/mês (retorno real de {apos.retornoRealAnualPct}% ao ano, premissa editável nos dados).</p>
        {pgbl.pessoas.map((p) => <p key={p.nome} className="text-sm text-ink-secondary">PGBL de {p.nome}: limite dedutível {formatBRL(p.limiteDedutivelAnual)}/ano, ainda cabe {formatBRL(p.aporteAdicionalSugerido)} com economia estimada de {formatBRL(p.economiaFiscalDoAdicional)}. {p.alerta}</p>)}
        <div className="grid gap-3 sm:grid-cols-4">
          <Campo rotulo="Evento: queda de renda (R$/mês)" valor={estado.eventoVida.quedaRendaMensal} aoMudar={(n) => salvar({ ...estado, eventoVida: { ...estado.eventoVida, quedaRendaMensal: n } })} />
          <Campo rotulo="Duração (meses)" valor={estado.eventoVida.meses} aoMudar={(n) => salvar({ ...estado, eventoVida: { ...estado.eventoVida, meses: n } })} />
          <Campo rotulo="Custo único (R$)" valor={estado.eventoVida.custoUnico} aoMudar={(n) => salvar({ ...estado, eventoVida: { ...estado.eventoVida, custoUnico: n } })} />
          <Campo rotulo="Custo novo mensal (R$)" valor={estado.eventoVida.custoRecorrenteMensal} aoMudar={(n) => salvar({ ...estado, eventoVida: { ...estado.eventoVida, custoRecorrenteMensal: n } })} />
        </div>
        <p className="text-sm text-ink-secondary">Filho, licença, troca de emprego ou imóvel: impacto de {formatBRL(evento.impactoLiquido)} no período; reserva necessária {formatBRL(evento.reservaNecessaria)}{evento.faltamReserva > 0 && <>, faltam {formatBRL(evento.faltamReserva)}</>}.</p>
      </Secao>

      <Secao titulo="7 · Aumento, cuidado e revisão do ano" apoio="Capturar o aumento antes de virar padrão de vida, compensar quem cuida e não perder prazo fiscal.">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Último aumento/bônus (R$)" valor={estado.preCompromisso.ultimoAumento} aoMudar={(n) => salvar({ ...estado, preCompromisso: { ...estado.preCompromisso, ultimoAumento: n } })} />
          <Campo rotulo="% que vai para o futuro" valor={estado.preCompromisso.pctFuturo} aoMudar={(n) => salvar({ ...estado, preCompromisso: { ...estado.preCompromisso, pctFuturo: n } })} />
          <Campo rotulo="Renda perdida de quem cuida (R$/mês)" valor={estado.cuidado.rendaPerdidaMensal} aoMudar={(n) => salvar({ ...estado, cuidado: { ...estado.cuidado, rendaPerdidaMensal: n } })} />
        </div>
        <p className="text-sm text-ink-secondary">Do aumento, {formatBRL(pre.valorParaFuturo)} vai para o futuro ({pre.divisoes.map((d) => `${d.destino} ${formatBRL(d.valor)}`).join(' · ')}) e {formatBRL(pre.valorLivreAgora)} fica livre agora, sem culpa.</p>
        <p className="text-sm text-ink-secondary">Quem reduz a renda para cuidar recebe do comum {formatBRL(cuidado.aporteMensalSugerido)}/mês em nome dela/dele (previdência {formatBRL(cuidado.aportePrevidenciaMensal)} + reserva {formatBRL(cuidado.aporteReservaMensal)}). {cuidado.heuristica.rotulo}</p>
        <ul className="space-y-2 text-sm">
          {revisao.filter((i) => i.aplicavel).map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2/60 px-4 py-2">
              <span><strong className="text-ink">{i.titulo}</strong> · {i.quando}<span className="block text-xs text-ink-muted">{i.acao} {i.motivo}</span></span>
              <button type="button" className={btn2} disabled={!!estado.revisaoFeita[i.id]} onClick={() => salvar({ ...estado, revisaoFeita: { ...estado.revisaoFeita, [i.id]: hojeISO() } })}>
                {estado.revisaoFeita[i.id] ? `Feito em ${estado.revisaoFeita[i.id]} ✓` : 'Marcar feito'}
              </button>
            </li>
          ))}
        </ul>
      </Secao>

      <Secao titulo="8 · Se algo der errado (crise e saída segura)" apoio="Cada um mantém acesso ao próprio dinheiro e aos próprios documentos. Ninguém bloqueia o outro.">
        <p className="text-sm text-ink-secondary">O dinheiro livre é de cada um, o mapa não guarda senha de ninguém e o combinado pode ser exportado. Se a relação entrar em crise, cada pessoa pode baixar o acordo e o mapa, sair da família e revogar visibilidade em Configurações — sem precisar da permissão do outro. Em caso de controle financeiro ou violência patrimonial, procure ajuda: Ligue 180.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn2} onClick={exportarCrise}>Baixar meu acordo e mapa</button>
          <Link to="/configuracoes" className={btn2}>Exportar dados, sair da família e excluir conta</Link>
          <Link to="/academia" className={btn2}>Aulas de casal na Academia CFO</Link>
        </div>
      </Secao>
    </div>
  )
}
