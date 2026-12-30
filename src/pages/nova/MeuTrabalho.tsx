import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { db } from '../../db/db'
import { Button, Card, Input, Label, Select } from '../../components/ui'
import { formatBRL, formatDataCurta, formatMesAno, hojeISO, chaveMes } from '../../domain/format'
import {
  importarBackupPontoAntigo,
  impostosDoBruto,
  registrosDaEmpresa,
  type AjustesTrabalho,
  type Freelance,
  type RegistroPonto,
  type TipoDiaPonto,
} from '../../domain/ponto'
import {
  ajustesPadraoParaGravar,
  diaCalculado,
  fechamentoDoMes,
  freelanceAReceber,
  freelanceLiquido,
  metaDoMesAtual,
  pagamentosDoMesNormalizados,
  useReceitasTrabalho,
  type PagamentoConfirmadoUI,
  type PagamentoTrabalho,
} from '../../components/useReceitasTrabalho'
import { Barra, HeroRelatorio, Selo, TituloPergunta, useDados } from './comum'
import { EmpresasTrabalho, type FiltroEmpresa } from '../../components/EmpresasTrabalho'
import { gravarAjustesDaEmpresa } from '../../cloud/empresasTrabalho'
import {
  FREELANCES_DEZEMBRO_2026,
  cenariosDeCorte,
  diasDeAtraso,
  ficaParaMesSeguinte,
  montarBackupPonto,
  montarResumoTrabalho,
  tetoRealistaMeta,
} from '../../domain/pontoParidade'
import { exportarFechamentoTrabalhoPdf } from '../../domain/exportarPdf'
import {
  CONFIG_AVISO_PONTO_PADRAO,
  avisoEsquecimento,
  cenarioBancoHoras,
  espelhoHolerite,
  perguntasParaRH,
  textoPerguntasRH,
  type ConfigAvisoPonto,
} from '../../domain/pontoMelhorias'
import PrestadorServico from '../../components/PrestadorServico'
import { demonstracaoAtiva } from '../../demonstracao/modo'
import {
  estadoPermissaoNotificacao,
  mostrarAvisos,
  pedirPermissaoNotificacao,
} from '../../pwa/notificacoes'

/* ---------- ajudantes de formato ---------- */

function parseNumero(texto: string): number {
  const limpo = texto.trim().replace(/[R$\s]/g, '')
  if (!limpo) return 0
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo
  const n = Number(normalizado)
  return Number.isFinite(n) ? n : 0
}

function textoNumero(valor: number | undefined): string {
  if (valor == null || valor === 0) return ''
  return String(valor).replace('.', ',')
}

function dataBR(dataISO: string): string {
  const [, mes, dia] = dataISO.split('-')
  return `${dia}/${mes}`
}

function dataCompletaBR(dataISO: string): string {
  const [ano, mes, dia] = dataISO.split('-')
  return `${dia}/${mes}/${ano}`
}

function somarMeses(competencia: string, n: number): string {
  const [ano, mes] = competencia.split('-').map(Number)
  const d = new Date(ano, mes - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function diasDaCompetencia(competencia: string): string[] {
  const [ano, mes] = competencia.split('-').map(Number)
  const total = new Date(ano, mes, 0).getDate()
  return Array.from({ length: total }, (_, i) => `${competencia}-${String(i + 1).padStart(2, '0')}`)
}

function formatarHoras(minutos: number): string {
  const sinal = minutos < 0 ? '-' : ''
  const abs = Math.abs(Math.round(minutos))
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return m === 0 ? `${sinal}${h}h` : `${sinal}${h}h${String(m).padStart(2, '0')}`
}

function horaAgora(): string {
  const agora = new Date()
  return `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`
}

function somarHorasNaHora(hora: string, horas: number): string {
  const [h, m] = hora.split(':').map(Number)
  const total = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + Math.round(horas * 60)))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

const TIPOS_DIA: { valor: TipoDiaPonto; rotulo: string }[] = [
  { valor: 'trabalho', rotulo: 'Trabalho' },
  { valor: 'folga', rotulo: 'Folga' },
  { valor: 'feriado', rotulo: 'Feriado' },
  { valor: 'falta', rotulo: 'Falta' },
  { valor: 'atestado', rotulo: 'Atestado' },
]

type CampoBatida = 'entrada' | 'saidaAlmoco' | 'voltaAlmoco' | 'saida'
const BATIDAS: { campo: CampoBatida; rotulo: string }[] = [
  { campo: 'entrada', rotulo: 'Entrada' },
  { campo: 'saidaAlmoco', rotulo: 'Almoço' },
  { campo: 'voltaAlmoco', rotulo: 'Retorno' },
  { campo: 'saida', rotulo: 'Saída' },
]

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** Status + previsão de saída de hoje (relógio do app antigo). */
function textoStatusHoje(
  ajustes: AjustesTrabalho,
  registro: RegistroPonto | undefined,
  calculo: ReturnType<typeof diaCalculado> | null,
): string {
  if (registro && registro.tipo !== 'trabalho') {
    return `Hoje: ${TIPOS_DIA.find((t) => t.valor === registro.tipo)?.rotulo}.`
  }
  if (!registro?.entrada) {
    return calculo && calculo.esperadoMin > 0
      ? `Ainda não bateu a entrada. Jornada prevista ${ajustes.horaEntrada}–${ajustes.horaSaida}; com 2h extras, até ${somarHorasNaHora(ajustes.horaSaida, 2)}.`
      : 'Dia sem jornada prevista: o que trabalhar conta como extra.'
  }
  if (registro.saida) {
    return calculo && calculo.extraMin > 0
      ? `Dia encerrado. Extras de hoje: ${formatarHoras(calculo.extraMin)} = ${formatBRL(calculo.valorExtra)}.`
      : 'Dia encerrado, sem hora extra.'
  }
  if (registro.saidaAlmoco && !registro.voltaAlmoco) return 'No almoço agora.'
  const saidaNormal = somarHorasNaHora(ajustes.horaSaida, 0)
  return calculo && calculo.esperadoMin > 0
    ? `Trabalhando. Saída normal às ${saidaNormal}; com 2h extras, às ${somarHorasNaHora(ajustes.horaSaida, 2)}.`
    : 'Trabalhando: hoje tudo conta como extra.'
}

function baixarArquivo(conteudo: string, nome: string, tipo: string) {
  if (demonstracaoAtiva()) {
    window.alert('Na demonstração, nenhum arquivo real é baixado.')
    return
  }
  const blob = new Blob([conteudo], { type: tipo })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/* ---------- folha inferior (celular) / janela (computador) ---------- */

function Folha({
  titulo,
  fechar,
  children,
}: {
  titulo: string
  fechar: () => void
  children: React.ReactNode
}) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:overflow-y-auto sm:px-4 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={fechar}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl border border-hairline bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-ink">{titulo}</h3>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            className="hidden rounded-md p-1 text-ink-secondary hover:bg-surface-2 sm:block"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        <button
          type="button"
          onClick={fechar}
          className="mt-4 w-full shrink-0 rounded-2xl bg-surface-2 px-4 py-3.5 font-semibold text-ink transition hover:bg-hairline-strong/40 sm:hidden"
        >
          Fechar
        </button>
      </div>
    </div>
  )
}

function CampoNumero({
  rotulo,
  valor,
  aoMudar,
  placeholder,
  sufixo,
}: {
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
  placeholder?: string
  sufixo?: string
}) {
  return (
    <div>
      <Label>
        {rotulo}
        {sufixo ? ` (${sufixo})` : ''}
      </Label>
      <Input
        inputMode="decimal"
        value={valor}
        placeholder={placeholder}
        onChange={(e) => aoMudar(e.target.value)}
        aria-label={rotulo}
      />
    </div>
  )
}

/* ---------- tela ---------- */

export default function MeuTrabalho() {
  const trabalho = useReceitasTrabalho()
  const { contas, categorias, carregando: carregandoFinancas } = useDados()
  const hoje = hojeISO()
  const mesAtual = chaveMes(hoje)
  const [competencia, setCompetencia] = useState(mesAtual)
  const [diaEditando, setDiaEditando] = useState<string | null>(null)
  const [freelanceEditando, setFreelanceEditando] = useState<Freelance | 'novo' | null>(null)
  const [confirmando, setConfirmando] = useState<PagamentoTrabalho | null>(null)
  const [mostrarAjustes, setMostrarAjustes] = useState(true)
  const [aviso, setAviso] = useState<string | null>(null)
  const [simExtras, setSimExtras] = useState('2')
  const [simSabado, setSimSabado] = useState(false)
  const [apagandoPonto, setApagandoPonto] = useState(false)
  const [agora, setAgora] = useState(() => new Date())
  const [erro, setErro] = useState<string | null>(null)
  const [filtroEmpresa, setFiltroEmpresa] = useState<FiltroEmpresa | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const abaParam = searchParams.get('aba')
  const aba: 'hoje' | 'mes' | 'servicos' | 'ajustes' =
    abaParam === 'mes' || abaParam === 'ajustes' || abaParam === 'servicos' ? abaParam : 'hoje'
  const trocarAba = (nova: 'hoje' | 'mes' | 'servicos' | 'ajustes') =>
    setSearchParams(nova === 'hoje' ? {} : { aba: nova }, { replace: true })
  const [configAviso, setConfigAviso] = useState<ConfigAvisoPonto>(() => {
    try {
      const bruto = localStorage.getItem('financas-familia:aviso-ponto')
      return bruto ? { ...CONFIG_AVISO_PONTO_PADRAO, ...JSON.parse(bruto) } : CONFIG_AVISO_PONTO_PADRAO
    } catch {
      return CONFIG_AVISO_PONTO_PADRAO
    }
  })
  const salvarConfigAviso = (nova: ConfigAvisoPonto) => {
    setConfigAviso(nova)
    try { localStorage.setItem('financas-familia:aviso-ponto', JSON.stringify(nova)) } catch { /* aparelho sem storage */ }
  }
  const criandoAjustes = useRef(false)

  const { ajustes, registros, freelances, confirmacoes, empresas, empresaAtual } = trabalho
  // Visão por empresa: padrão é a atual; 'todas' junta o histórico.
  const filtroEfetivo: FiltroEmpresa = filtroEmpresa ?? empresaAtual?.id ?? 'todas'
  const empresaSelecionada = empresas.find((e) => e.id === filtroEfetivo)
  const ajustesVisao =
    empresaSelecionada && ajustes ? { ...empresaSelecionada.ajustes, id: ajustes.id } : ajustes
  const registrosVisao = registrosDaEmpresa(registros, filtroEfetivo, empresaAtual?.id)
  const confirmacoesVisao = registrosDaEmpresa(confirmacoes, filtroEfetivo, empresaAtual?.id)

  // Relógio ao vivo (app antigo): trabalhado hoje e previsão de saída.
  useEffect(() => {
    const timer = setInterval(() => setAgora(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // Primeira vez: cria os ajustes padrão (LTA) para a tela já nascer útil.
  useEffect(() => {
    if (trabalho.carregando || ajustes || criandoAjustes.current) return
    criandoAjustes.current = true
    db.ajustesTrabalho
      .add(ajustesPadraoParaGravar())
      .then(() => setAviso('Ajustes do trabalho criados com os valores da LTA. Confira em "Ajustes do trabalho", aqui embaixo.'))
      .catch(() => setErro('Não consegui criar os ajustes do trabalho neste aparelho.'))
  }, [trabalho.carregando, ajustes])

  const registroPorData = useMemo(() => {
    const mapa = new Map<string, RegistroPonto>()
    for (const r of registrosVisao) mapa.set(r.data, r)
    return mapa
  }, [registrosVisao])

  // Aviso de esquecimento de batida: confere a cada minuto com o app
  // aberto; mostrarAvisos deduplica por dia. Sem permissão, não mostra
  // nada e nunca pede sozinho.
  useEffect(() => {
    if (!ajustes || !configAviso.ativo) return
    const verificar = () => {
      const aviso = avisoEsquecimento(ajustes, registroPorData.get(hojeISO()), new Date(), configAviso)
      if (aviso) void mostrarAvisos([{ titulo: aviso.titulo, corpo: aviso.corpo, tag: aviso.tag }])
    }
    verificar()
    const timer = setInterval(verificar, 60_000)
    return () => clearInterval(timer)
  }, [ajustes, registroPorData, configAviso])

  const fechamento = useMemo(
    () => (ajustesVisao ? fechamentoDoMes(ajustesVisao, registrosVisao, competencia) : null),
    [ajustesVisao, registrosVisao, competencia],
  )
  const pagamentosMes = useMemo(
    () =>
      ajustesVisao
        ? pagamentosDoMesNormalizados(ajustesVisao, registrosVisao, competencia, hoje, confirmacoesVisao)
        : [],
    [ajustesVisao, registrosVisao, competencia, hoje, confirmacoesVisao],
  )
  const meta = useMemo(
    () => (ajustesVisao ? metaDoMesAtual(ajustesVisao, registrosVisao, freelances, competencia, hoje) : null),
    [ajustesVisao, registrosVisao, freelances, competencia, hoje],
  )
  const freelancesMes = useMemo(
    () =>
      freelances
        .filter((f) => chaveMes(f.data) === competencia)
        .sort((a, b) => a.data.localeCompare(b.data)),
    [freelances, competencia],
  )
  const freelanceLiquidoMes = freelancesMes.reduce((acc, f) => acc + freelanceLiquido(f), 0)
  const freelanceAReceberTotal = freelances
    .filter((f) => !f.pago)
    .reduce((acc, f) => acc + freelanceAReceber(f), 0)

  const opcoesSimulacao = {
    extrasPorDiaUtil: Math.min(6, Math.max(0, parseNumero(simExtras))),
    incluirSabado: simSabado,
  }
  const cenarios = useMemo(
    () => (ajustesVisao ? cenariosDeCorte(ajustesVisao, registrosVisao, competencia, hoje, opcoesSimulacao) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ajustes, registros, competencia, hoje, simExtras, simSabado],
  )
  const ficaSeguinte = useMemo(
    () => (ajustesVisao ? ficaParaMesSeguinte(ajustesVisao, registrosVisao, competencia) : null),
    [ajustesVisao, registrosVisao, competencia],
  )
  const tetoMeta = useMemo(
    () => (ajustesVisao ? tetoRealistaMeta(ajustesVisao, registrosVisao, freelances, competencia, hoje) : null),
    [ajustesVisao, registrosVisao, freelances, competencia, hoje],
  )
  const historicoConferencias = useMemo(
    () => [...confirmacoesVisao].sort((a, b) => b.dataPagamento.localeCompare(a.dataPagamento)),
    [confirmacoesVisao],
  )
  const diasLancadosMes = useMemo(
    () =>
      registrosVisao
        .filter((r) => r.data.slice(0, 7) === competencia)
        .sort((a, b) => a.data.localeCompare(b.data)),
    [registrosVisao, competencia],
  )

  const registroHoje = registroPorData.get(hoje)
  const proximaBatida = BATIDAS.find((b) => !registroHoje?.[b.campo])
  const ultimaBatida = [...BATIDAS].reverse().find((b) => registroHoje?.[b.campo])
  const calculoHoje = ajustesVisao ? diaCalculado(ajustesVisao, registroHoje, hoje) : null
  const proximo = trabalho.proximoPagamento

  async function salvarRegistro(dados: RegistroPonto) {
    const existente = registroPorData.get(dados.data)
    const comEmpresa: RegistroPonto = {
      ...dados,
      empresaId: dados.empresaId ?? existente?.empresaId ?? empresaSelecionada?.id ?? empresaAtual?.id,
    }
    if (existente?.id != null) await db.pontoRegistros.update(existente.id, comEmpresa)
    else await db.pontoRegistros.add(comEmpresa)
  }

  async function bater(campo: CampoBatida) {
    const base: RegistroPonto = registroHoje ?? { data: hoje, tipo: 'trabalho' }
    await salvarRegistro({ ...base, tipo: 'trabalho', [campo]: horaAgora() })
    setAviso(`${BATIDAS.find((b) => b.campo === campo)?.rotulo} batida às ${horaAgora()}.`)
    setErro(null)
  }

  async function desfazerBatida() {
    if (!registroHoje || !ultimaBatida) return
    await salvarRegistro({ ...registroHoje, [ultimaBatida.campo]: undefined })
    setAviso(`Batida de ${ultimaBatida.rotulo.toLowerCase()} desfeita.`)
  }

  if (trabalho.carregando || carregandoFinancas || !ajustes) {
    return (
      <div>
        <TituloPergunta pergunta="Meu trabalho" apoio="Ponto, horas extras, freelance e quando o dinheiro cai." />
        <p className="text-sm text-ink-secondary">Carregando seu ponto…</p>
        {erro && <p className="mt-2 text-sm font-medium text-[var(--c-bad)]">{erro}</p>}
      </div>
    )
  }

  return (
    <div>
      <TituloPergunta
        pergunta="Meu trabalho"
        apoio="Você já ganhou quanto este mês, quanto falta para a meta e quando o próximo pagamento cai — com a conta aberta."
      />

      {aviso && (
        <p className="mb-4 rounded-2xl bg-[var(--c-good-soft)] px-4 py-3 text-sm font-medium text-[var(--c-good)]" aria-live="polite">
          {aviso}
        </p>
      )}
      {erro && (
        <p className="mb-4 rounded-2xl bg-[var(--c-bad-soft)] px-4 py-3 text-sm font-medium text-[var(--c-bad)]" role="alert">
          {erro}
        </p>
      )}

      <div className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Meu trabalho">
        {([['hoje', 'Hoje'], ['mes', 'Mês e pagamento'], ['servicos', 'Serviços'], ['ajustes', 'Ajustes']] as const).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            role="tab"
            aria-selected={aba === valor}
            onClick={() => trocarAba(valor)}
            className={clsx(
              'rounded-xl px-1 py-2.5 text-xs font-semibold transition sm:px-2 sm:text-sm',
              aba === valor ? 'bg-surface text-ink shadow' : 'text-ink-secondary hover:text-ink',
            )}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {aba !== 'servicos' && (
        <button
          type="button"
          onClick={() => trocarAba('servicos')}
          className="mb-4 flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-left"
        >
          <span className="text-sm text-ink-secondary">
            <strong className="text-ink">Presta serviço?</strong> Na aba <strong className="text-ink">Serviços</strong>, aqui
            em cima, o app sugere seu preço a partir dos custos da sua casa ou da sua empresa, agenda
            trabalhos e mostra quantos faltam para fechar o mês.
          </span>
          <span className="shrink-0 text-sm font-semibold text-ink">Abrir →</span>
        </button>
      )}
      {aba === 'hoje' && (
        <>
      {/* Batida de hoje */}
      <Card className="animar-subir animar-subir-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold text-ink">Bater ponto hoje</h3>
            <p className="numero-grande text-5xl font-extrabold leading-none tabular-nums text-ink" aria-label={`Agora ${pad2(agora.getHours())}:${pad2(agora.getMinutes())}`}>
              {pad2(agora.getHours())}:{pad2(agora.getMinutes())}
            </p>
          </div>
          <span className="text-sm text-ink-secondary">
            {formatDataCurta(hoje)}
            {calculoHoje && calculoHoje.trabalhadoMin > 0
              ? ` · trabalhado ${formatarHoras(calculoHoje.trabalhadoMin)}${calculoHoje.extraMin > 0 ? ` · extra ${formatarHoras(calculoHoje.extraMin)} (${formatBRL(calculoHoje.valorExtra)})` : ''}`
              : ''}
          </span>
        </div>
        {registroHoje && registroHoje.tipo !== 'trabalho' ? (
          <p className="mt-3 text-sm text-ink-secondary">
            Hoje está marcado como <strong className="text-ink">{TIPOS_DIA.find((t) => t.valor === registroHoje.tipo)?.rotulo}</strong>.
            Se trabalhou mesmo assim, edite o dia.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BATIDAS.map((batida) => {
              const horario = registroHoje?.[batida.campo]
              const ehProxima = proximaBatida?.campo === batida.campo
              return (
                <button
                  key={batida.campo}
                  type="button"
                  onClick={() => bater(batida.campo)}
                  aria-label={horario ? `${batida.rotulo} às ${horario}, tocar para corrigir para agora` : `Bater ${batida.rotulo.toLowerCase()} agora`}
                  className={clsx(
                    'rounded-2xl px-3 py-4 text-left transition active:scale-[0.98]',
                    ehProxima
                      ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow-md shadow-blue-500/25'
                      : horario
                        ? 'bg-[var(--c-good-soft)] text-[var(--c-good)]'
                        : 'bg-surface-2 text-ink-secondary hover:text-ink',
                  )}
                >
                  <span className="block text-xs font-semibold uppercase tracking-wide opacity-80">{batida.rotulo}</span>
                  <span className="numero-grande block text-2xl font-extrabold tabular-nums">
                    {horario ?? (ehProxima ? 'Bater agora' : '—')}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <p className="mt-3 text-sm text-ink-secondary" aria-live="polite">
          {textoStatusHoje(ajustesVisao ?? ajustes, registroHoje, calculoHoje)}
          {calculoHoje && calculoHoje.atrasoMin > 0
            ? ` Atraso de ${formatarHoras(calculoHoje.atrasoMin)} hoje.`
            : ''}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {ultimaBatida && registroHoje?.tipo === 'trabalho' && (
            <Button variant="secondary" onClick={desfazerBatida}>
              Desfazer última batida
            </Button>
          )}
          <Button variant="secondary" onClick={() => setDiaEditando(hoje)}>
            Editar hoje
          </Button>
        </div>
      </Card>
          <Card className="animar-subir animar-subir-3 mt-4">
            <p className="text-sm text-ink-secondary">
              {proximo ? (
                <>Próximo pagamento: <strong className="text-ink">{dataBR(proximo.data)} · {formatBRL(proximo.valor)}</strong> ({proximo.rotulo.toLowerCase()}, estimativa).</>
              ) : (
                <>Nenhum pagamento previsto com os ajustes atuais.</>
              )}{' '}
              <button type="button" onClick={() => trocarAba('mes')} className="font-semibold text-accent hover:underline">
                Ver o mês e o fechamento →
              </button>
            </p>
          </Card>
        </>
      )}

      {aba === 'mes' && (
        <>
      <HeroRelatorio
        tom="good"
        rotulo="Você já ganhou este mês"
        valor={formatBRL(trabalho.ganhoMes)}
        frase={
          proximo ? (
            <>
              Próximo pagamento: <strong>{dataBR(proximo.data)}</strong> · {formatBRL(proximo.valor)}{' '}
              ({proximo.rotulo.toLowerCase()}, estimativa do ponto).
            </>
          ) : (
            'Nenhum pagamento previsto nos próximos meses com os ajustes atuais.'
          )
        }
        selo={meta && meta.faltam <= 0 ? 'Meta batida' : undefined}
        contas={[
          {
            rotulo: proximo ? `Próximo pagamento · ${dataBR(proximo.data)}` : 'Próximo pagamento',
            valor: proximo ? formatBRL(proximo.valor) : '—',
          },
          {
            rotulo: `Extras de ${formatMesAno(competencia).toLowerCase()}`,
            valor: fechamento
              ? `${formatarHoras(fechamento.extraMin)} · ${formatBRL(fechamento.valorExtra)}`
              : '—',
          },
          { rotulo: 'Freelance a receber', valor: formatBRL(freelanceAReceberTotal) },
          { rotulo: 'Meta do mês', valor: meta ? formatBRL(meta.meta) : '—' },
        ]}
      />
      {/* Calendário + fechamento */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="animar-subir animar-subir-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-ink">{formatMesAno(competencia)}</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCompetencia(somarMeses(competencia, -1))}
                aria-label="Mês anterior"
                className="rounded-xl bg-surface-2 px-3 py-1.5 text-sm font-semibold text-ink-secondary hover:text-ink"
              >
                ←
              </button>
              {competencia !== mesAtual && (
                <button
                  type="button"
                  onClick={() => setCompetencia(mesAtual)}
                  className="rounded-xl bg-surface-2 px-3 py-1.5 text-sm font-semibold text-ink-secondary hover:text-ink"
                >
                  Hoje
                </button>
              )}
              <button
                type="button"
                onClick={() => setCompetencia(somarMeses(competencia, 1))}
                aria-label="Próximo mês"
                className="rounded-xl bg-surface-2 px-3 py-1.5 text-sm font-semibold text-ink-secondary hover:text-ink"
              >
                →
              </button>
            </div>
          </div>
          <CalendarioMes
            competencia={competencia}
            ajustes={ajustesVisao ?? ajustes}
            registroPorData={registroPorData}
            hoje={hoje}
            aoTocarDia={setDiaEditando}
          />
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary" aria-label="Legenda do calendário">
            <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[var(--c-good)]" />hora extra</li>
            <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[var(--c-bad)]" />falta</li>
            <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[var(--c-accent)]" />folga/feriado</li>
            <li><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-surface-2 ring-1 ring-hairline-strong" />jornada normal</li>
          </ul>
          <p className="mt-2 text-xs text-ink-muted">Toque num dia para lançar ou corrigir os horários.</p>
          {diasLancadosMes.length > 0 && (
            <ul className="mt-3 divide-y divide-hairline" aria-label="Dias lançados no mês">
              {diasLancadosMes.map((registro) => {
                const dia = diaCalculado(ajustes, registro, registro.data)
                return (
                  <li key={registro.data}>
                    <button
                      type="button"
                      onClick={() => setDiaEditando(registro.data)}
                      className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-left text-sm hover:bg-surface-2/60"
                    >
                      <span className="font-semibold text-ink">{dataBR(registro.data)}</span>
                      <span className="text-ink-secondary">
                        {TIPOS_DIA.find((t) => t.valor === registro.tipo)?.rotulo}
                        {registro.entrada ? ` · ${registro.entrada}–${registro.saida ?? '…'}` : ''}
                      </span>
                      <span className="ml-auto tabular-nums text-ink-secondary">
                        {dia.trabalhadoMin > 0 ? formatarHoras(dia.trabalhadoMin) : ''}
                        {dia.extraMin > 0 ? ` · +${formatarHoras(dia.extraMin)} (${formatBRL(dia.valorExtra)})` : ''}
                        {dia.atrasoMin > 0 ? ` · atraso ${formatarHoras(dia.atrasoMin)}` : ''}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Card className="animar-subir animar-subir-2">
          <h3 className="font-display text-lg font-semibold text-ink">
            Fechamento de {formatMesAno(competencia).toLowerCase()}
          </h3>
          {fechamento && (
            <>
              <dl className="mt-3 divide-y divide-hairline text-sm">
                {[
                  ['Salário-base do mês', fechamento.base, ''],
                  [`Horas extras (${formatarHoras(fechamento.extraMin)})`, fechamento.valorExtra, '+'],
                  ['DSR sobre as extras', fechamento.dsr, '+'],
                  ...(fechamento.descontoFaltas > 0
                    ? [['Desconto de faltas', -fechamento.descontoFaltas, ''] as [string, number, string]]
                    : []),
                  ['Bruto', fechamento.bruto, ''],
                  ['INSS', -fechamento.inss, ''],
                  ['IRRF', -fechamento.irrf, ''],
                  ...(fechamento.vt > 0 ? [['Vale-transporte', -fechamento.vt, ''] as [string, number, string]] : []),
                ].map(([rotulo, valor]) => (
                  <div key={rotulo as string} className="flex items-baseline justify-between gap-3 py-2">
                    <dt className="text-ink-secondary">{rotulo}</dt>
                    <dd className={clsx('font-semibold tabular-nums', (valor as number) < 0 && 'text-[var(--c-bad)]')}>
                      {formatBRL(valor as number)}
                    </dd>
                  </div>
                ))}
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="font-semibold text-ink">Líquido do mês</dt>
                  <dd className="numero-grande text-xl font-extrabold tabular-nums text-[var(--c-good)]">
                    {formatBRL(fechamento.liquido)}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                Conta aberta: base proporcional aos dias do mês desde o início + extras registradas + DSR − faltas =
                bruto; menos INSS, IRRF{fechamento.vt > 0 ? ' e VT' : ''} = líquido. É estimativa para conferir com o
                holerite, não folha oficial. {fechamento.diasRegistrados} dia(s) registrado(s) de{' '}
                {fechamento.diasUteisPeriodo} de jornada no período.
              </p>
            </>
          )}
        </Card>
      </div>

      {/* Pagamentos do mês + conferência */}
      <Card className="animar-subir animar-subir-3 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">
          Pagamentos da competência {formatMesAno(competencia).toLowerCase()}
        </h3>
        {pagamentosMes.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">
            Nenhum pagamento nesta competência (antes do início do trabalho, pelos ajustes atuais).
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {pagamentosMes.map((pagamento) => (
              <li key={pagamento.chave} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                      {pagamento.rotulo}
                      <Selo tom={pagamento.confirmado ? 'good' : 'neutro'}>
                        {pagamento.confirmado ? 'Confirmado' : 'Estimativa'}
                      </Selo>
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Cai em {dataCompletaBR(pagamento.data)} · período de extras{' '}
                      {dataBR(pagamento.detalhe.periodoInicio)} a {dataBR(pagamento.detalhe.periodoFim)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="numero-grande text-lg font-extrabold tabular-nums text-ink">
                      {formatBRL(pagamento.valor)}
                    </p>
                    {pagamento.confirmado && pagamento.valorReal != null && (
                      <p className="text-xs text-ink-secondary">
                        caiu {formatBRL(pagamento.valorReal)}
                        {pagamento.diferenca != null && Math.abs(pagamento.diferenca) >= 0.005 && (
                          <span className={pagamento.diferenca > 0 ? 'font-semibold text-[var(--c-good)]' : 'font-semibold text-[var(--c-bad)]'}>
                            {' '}({pagamento.diferenca > 0 ? '+' : ''}{formatBRL(pagamento.diferenca)} vs. previsto)
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  {!pagamento.confirmado && (
                    <Button variant="secondary" onClick={() => setConfirmando(pagamento)}>
                      Caiu? Conferir
                    </Button>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{pagamento.detalhe.premissa}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Simulação do fechamento (cortes do RH) + fica para o seguinte */}
      <Card className="animar-subir animar-subir-3 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">Simulação do fechamento</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          E se o RH fechar o ponto em outro dia? E se você fizer mais extras? O total do mês é o
          mesmo em qualquer corte — só muda quando o dinheiro cai.
        </p>
        <div className="mt-3 grid grid-cols-2 items-end gap-3 sm:max-w-md">
          <CampoNumero
            rotulo="Extras por dia útil futuro"
            sufixo="h"
            valor={simExtras}
            aoMudar={setSimExtras}
            placeholder="2"
          />
          <label className="flex cursor-pointer items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2.5 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={simSabado}
              onChange={(e) => setSimSabado(e.target.checked)}
              className="h-5 w-5 accent-[var(--c-accent)]"
            />
            Sábado futuro de 8h
          </label>
        </div>
        <ul className="mt-3 divide-y divide-hairline">
          {cenarios.map((cenario) => (
            <li key={cenario.corte} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                  Corte dia {cenario.corte}
                  {cenario.corte === (ajustesVisao ?? ajustes).corteSalario && <Selo tom="good">seu corte atual</Selo>}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Extras até o corte {formatarHoras(cenario.ateCorte.extraMin)} (
                  {formatBRL(cenario.ateCorte.valorExtra)}) · depois{' '}
                  {formatarHoras(cenario.depoisDoCorte.extraMin)} (
                  {formatBRL(cenario.depoisDoCorte.valorExtra)})
                </p>
              </div>
              <div className="text-right text-sm">
                <p className="tabular-nums text-ink">
                  cai <strong>{formatBRL(cenario.caiNoSalario)}</strong> no salário
                </p>
                <p className="tabular-nums text-ink-secondary">
                  ficam {formatBRL(cenario.ficaParaSeguinte)} p/ o seguinte · total{' '}
                  {formatBRL(cenario.totalLiquido)}
                </p>
              </div>
              {cenario.corte !== (ajustesVisao ?? ajustes).corteSalario && (
                <Button
                  variant="secondary"
                  onClick={async () => {
                    if (ajustesVisao) {
                      await gravarAjustesDaEmpresa(empresaSelecionada?.id, {
                        ...ajustesVisao,
                        corteSalario: cenario.corte,
                      })
                      setAviso(`Corte do salário ajustado para o dia ${cenario.corte}. Confirme com o RH quando puder.`)
                    }
                  }}
                >
                  Usar este corte
                </Button>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          Conta da simulação: dias já batidos usam a batida real; dia passado sem batida conta zero
          extra; dia futuro de jornada conta a suposição acima; sábado futuro só se marcado (folga
          e feriado nunca). Impostos estimados sobre o total projetado.
        </p>
        {ficaSeguinte && (
          <p className="mt-3 rounded-2xl bg-surface-2/70 px-4 py-3 text-sm text-ink-secondary">
            <strong className="text-ink">Fica para o mês seguinte:</strong>{' '}
            {ficaSeguinte.total > 0 ? (
              <>
                {formatBRL(ficaSeguinte.total)} de extras de {dataBR(ficaSeguinte.de)} a{' '}
                {dataBR(ficaSeguinte.ate)}, depois do corte do dia {ajustes.corteSalario} (
                {formatarHoras(ficaSeguinte.extraMin)} + DSR {formatBRL(ficaSeguinte.dsr)}).
              </>
            ) : (
              <>nada registrado depois do corte do dia {ajustes.corteSalario} neste mês.</>
            )}
          </p>
        )}
      </Card>

      {/* Histórico de conferências de holerite */}
      <Card className="animar-subir animar-subir-3 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">Histórico de conferências</h3>
        {historicoConferencias.length === 0 ? (
          <p className="mt-2 text-sm text-ink-secondary">
            Nenhuma conferência ainda. Quando o primeiro pagamento cair, toque em “Caiu? Conferir”
            aqui em cima e o histórico aparece aqui, com atraso ou adiantamento.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {historicoConferencias.map((confirmacao) => {
              const diferenca = confirmacao.valorReal - confirmacao.valorPrevisto
              const atraso = diasDeAtraso(
                confirmacao.dataPagamento,
                (confirmacao as { dataRecebimento?: string }).dataRecebimento,
              )
              return (
                <li
                  key={confirmacao.id ?? `${confirmacao.dataPagamento}-${confirmacao.tipo}`}
                  className="flex flex-wrap items-center gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">
                      {confirmacao.tipo === 'adiantamento'
                        ? 'Adiantamento'
                        : confirmacao.tipo === 'salario'
                          ? 'Salário'
                          : 'Primeiro pagamento'}{' '}
                      de {formatMesAno(confirmacao.competencia).toLowerCase()}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Previsto {dataCompletaBR(confirmacao.dataPagamento)} · estimativa{' '}
                      {formatBRL(confirmacao.valorPrevisto)}
                      {atraso != null
                        ? atraso === 0
                          ? ' · caiu no dia'
                          : atraso > 0
                            ? ` · atrasou ${atraso} dia(s)`
                            : ` · adiantou ${Math.abs(atraso)} dia(s)`
                        : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="numero-grande text-lg font-extrabold tabular-nums text-ink">
                      {formatBRL(confirmacao.valorReal)}
                    </p>
                    <p
                      className={clsx(
                        'text-xs font-semibold tabular-nums',
                        diferenca >= 0 ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]',
                      )}
                    >
                      {diferenca >= 0 ? '+' : ''}
                      {formatBRL(diferenca)} vs. previsto
                    </p>
                  </div>
                  {confirmacao.id != null && (
                    <Button
                      variant="secondary"
                      onClick={async () => {
                        const lancamentoId = (confirmacao as { lancamentoId?: number }).lancamentoId
                        await db.transaction('rw', [db.pontoPagamentos, db.lancamentos], async () => {
                          await db.pontoPagamentos.delete(confirmacao.id!)
                          if (lancamentoId != null) await db.lancamentos.delete(lancamentoId)
                        })
                        setAviso('Conferência apagada; a estimativa volta a aparecer como prevista.')
                      }}
                    >
                      Apagar
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>



      {fechamento && (
        <Card className="animar-subir animar-subir-3 mt-4">
          <h3 className="font-display text-lg font-semibold text-ink">Banco de horas × extra paga</h3>
          {(() => {
            const cenario = cenarioBancoHoras(fechamento, (bruto) => impostosDoBruto(ajustesVisao ?? ajustes, bruto))
            return (
              <>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-[var(--c-good-soft)] px-4 py-3">
                    <p className="text-sm font-semibold text-[var(--c-good)]">Extra paga no holerite</p>
                    <p className="numero-grande mt-1 text-2xl font-extrabold tabular-nums text-ink">{formatBRL(cenario.liquidoExtraPaga)}</p>
                    <p className="mt-1 text-xs text-ink-secondary">líquido do mês com {formatBRL(cenario.valorSePaga)} de extras + DSR</p>
                  </div>
                  <div className="rounded-2xl bg-surface-2 px-4 py-3">
                    <p className="text-sm font-semibold text-ink">Extras no banco de horas</p>
                    <p className="numero-grande mt-1 text-2xl font-extrabold tabular-nums text-ink">{formatBRL(cenario.liquidoBancoHoras)}</p>
                    <p className="mt-1 text-xs text-ink-secondary">
                      líquido do mês sem as extras · crédito de {formatarHoras(cenario.extraMin)} para folgar depois
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-sm text-ink-secondary">
                  {cenario.extraMin > 0 ? (
                    <>No banco, você recebe <strong className="text-ink">{formatBRL(cenario.diferencaNoMes)} a menos</strong> neste mês e guarda {formatarHoras(cenario.extraMin)} de crédito. Confira no regulamento o prazo para compensar: hora vencida no banco é dinheiro perdido.</>
                  ) : (
                    <>Sem extras registradas neste mês, os dois cenários são iguais.</>
                  )}
                </p>
              </>
            )
          })()}
        </Card>
      )}

      <Card className="animar-subir animar-subir-3 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">O que perguntar ao RH</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Gerado dos seus números de {formatMesAno(competencia).toLowerCase()}. Copie, leve e guarde as respostas:
          é a sua prova do combinado.
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink-secondary">
          {fechamento && perguntasParaRH(ajustesVisao ?? ajustes, {
            empresaNome: empresaSelecionada?.nome ?? empresaAtual?.nome,
            competencia,
            fechamento,
            proximoPagamento: proximo ? { data: proximo.data, valor: proximo.valor, rotulo: proximo.rotulo } : null,
          }).map((pergunta) => <li key={pergunta}>{pergunta}</li>)}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={async () => {
              if (!fechamento) return
              const texto = textoPerguntasRH(ajustesVisao ?? ajustes, {
                empresaNome: empresaSelecionada?.nome ?? empresaAtual?.nome,
                competencia,
                fechamento,
                proximoPagamento: proximo ? { data: proximo.data, valor: proximo.valor, rotulo: proximo.rotulo } : null,
              })
              try {
                await navigator.clipboard.writeText(demonstracaoAtiva() ? `Demonstração — família fictícia\n\n${texto}` : texto)
                setAviso('Perguntas para o RH copiadas.')
              } catch {
                baixarArquivo(demonstracaoAtiva() ? `Demonstração — família fictícia\n\n${texto}` : texto, `perguntas-rh-${competencia}.txt`, 'text/plain;charset=utf-8')
                setAviso('Não consegui copiar neste aparelho; baixei em texto.')
              }
            }}
          >
            Copiar perguntas
          </Button>
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <Button
              variant="secondary"
              onClick={async () => {
                if (!fechamento) return
                const texto = textoPerguntasRH(ajustesVisao ?? ajustes, {
                  empresaNome: empresaSelecionada?.nome ?? empresaAtual?.nome,
                  competencia,
                  fechamento,
                  proximoPagamento: proximo ? { data: proximo.data, valor: proximo.valor, rotulo: proximo.rotulo } : null,
                })
                if (demonstracaoAtiva()) { window.alert('Na demonstração, o compartilhamento fica desligado.'); return }
                try { await navigator.share({ title: 'Perguntas para o RH', text: texto }) } catch { /* pessoa cancelou */ }
              }}
            >
              Compartilhar
            </Button>
          )}
        </div>
      </Card>

      {/* Meta */}
      {meta && (
        <Card className="animar-subir animar-subir-3 mt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-ink">Meta do mês</h3>
            <p className="text-sm text-ink-secondary">
              <strong className="text-ink">{formatBRL(meta.alcancado)}</strong> de {formatBRL(meta.meta)}
            </p>
          </div>
          <div className="mt-3">
            <Barra percentual={meta.meta > 0 ? (meta.alcancado / meta.meta) * 100 : 0} tom={meta.faltam <= 0 ? 'good' : 'warn'} />
          </div>
          <p className="mt-2 text-sm text-ink-secondary" aria-live="polite">
            {meta.faltam <= 0 ? (
              <>Meta batida. O que entrar daqui para frente é fôlego.</>
            ) : (
              <>
                Faltam <strong className="text-ink">{formatBRL(meta.faltam)}</strong> ={' '}
                {meta.horasExtrasNecessarias.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} horas extras ou{' '}
                {meta.freelancesNecessarios} freelance(s) no seu ritmo.
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Alcançado = líquido estimado do salário no mês + freelance líquido do mês. Sem meta definida,
            ela é a sugestão realista: líquido projetado com 2h extras por dia útil, arredondado para baixo
            {tetoMeta ? ` (sugestão ${formatBRL(tetoMeta.sugestao)} · teto realista ${formatBRL(tetoMeta.teto)} com sábados e freelance)` : ''}.
          </p>
          {tetoMeta?.metaAcimaDoTeto && (
            <p className="mt-2 rounded-2xl bg-[var(--c-warn-soft)] px-3 py-2 text-sm font-medium text-[var(--c-warn)]">
              Essa meta passa do teto realista do período ({formatBRL(tetoMeta.teto)}). Meta possível
              motiva; meta impossível só frustra — considere a sugestão de {formatBRL(tetoMeta.sugestao)}.
            </p>
          )}
          <EditarMeta
            key={`${competencia}-${(ajustesVisao ?? ajustes).metaMes ?? 'sugestao'}`}
            metaAtual={(ajustesVisao ?? ajustes).metaMes}
            sugestao={tetoMeta?.sugestao ?? meta.meta}
            aoSalvar={async (valor) => {
              if (ajustesVisao) await gravarAjustesDaEmpresa(empresaSelecionada?.id, { ...ajustesVisao, metaMes: valor })
              setAviso(valor ? `Meta salva: ${formatBRL(valor)}.` : 'Meta voltou para a sugestão realista.')
            }}
          />
        </Card>
      )}

      {/* Freelance */}
      <Card className="animar-subir animar-subir-3 mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink">
            Freelance de {formatMesAno(competencia).toLowerCase()}
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => trocarAba('servicos')}>
              Serviços: preço sugerido e agenda
            </Button>
            <Button onClick={() => setFreelanceEditando('novo')}>Novo freelance</Button>
          </div>
        </div>
        <p className="mt-1 text-sm text-ink-secondary">
          Líquido do mês: <strong className="text-ink">{formatBRL(freelanceLiquidoMes)}</strong> · a receber (todos
          os meses): <strong className="text-ink">{formatBRL(freelanceAReceberTotal)}</strong>. Freelance fica fora
          do salário, mas entra na meta e nas receitas previstas.
        </p>
        {freelancesMes.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">Nenhum freelance neste mês.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {freelancesMes.map((freelance) => (
              <li key={freelance.id ?? `${freelance.data}-${freelance.cliente}`} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {freelance.cliente || 'Freelance'}
                    <Selo tom={freelance.pago ? 'good' : 'warn'}>{freelance.pago ? 'Pago' : 'A receber'}</Selo>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {dataCompletaBR(freelance.data)}
                    {freelance.descricao ? ` · ${freelance.descricao}` : ''} · combinado {formatBRL(freelance.valor)}
                    {freelance.recebido > 0 ? ` · recebido ${formatBRL(freelance.recebido)}` : ''}
                    {freelance.transporte + freelance.alimentacao > 0
                      ? ` · custos ${formatBRL(freelance.transporte + freelance.alimentacao)}`
                      : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="numero-grande text-lg font-extrabold tabular-nums text-ink">
                    {formatBRL(freelanceLiquido(freelance))}
                  </p>
                  <p className="text-xs text-ink-muted">líquido</p>
                </div>
                {!freelance.pago && freelance.id != null && (
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      await db.freelances.update(freelance.id!, {
                        pago: true,
                        recebido: freelance.recebido > 0 ? freelance.recebido : freelance.valor,
                      })
                      setAviso(`Freelance de ${freelance.cliente || 'cliente'} marcado como pago.`)
                    }}
                  >
                    Recebi
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setFreelanceEditando(freelance)}>
                  Editar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Ferramentas: resumo, CSV, PDF, cópia de segurança, apagar */}
      <Card className="animar-subir animar-subir-3 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">Levar daqui</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Tudo do ponto vive aqui dentro do Finanças da Família. Para guardar ou mostrar para
          alguém: copie o resumo, baixe a planilha, o PDF do fechamento ou a cópia de segurança
          só do ponto (dá para restaurar por aqui mesmo, em “Trazer dados”).
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={async () => {
              const { texto } = montarResumoTrabalho(
                ajustes, registros, freelances, competencia, hoje, opcoesSimulacao,
              )
              if (demonstracaoAtiva()) { setAviso('Na demonstração, o resumo é fictício e não é copiado.'); return }
              try {
                await navigator.clipboard.writeText(texto)
                setAviso('Resumo do mês copiado.')
              } catch {
                baixarArquivo(texto, `meu-trabalho-${competencia}.txt`, 'text/plain;charset=utf-8')
                setAviso('Não consegui copiar neste aparelho; baixei o resumo em texto.')
              }
            }}
          >
            Copiar resumo
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              if (demonstracaoAtiva()) { setAviso('Na demonstração, a planilha é fictícia e nenhum arquivo real é baixado.'); return }
              const { csv } = montarResumoTrabalho(
                ajustes, registros, freelances, competencia, hoje, opcoesSimulacao,
              )
              baixarArquivo(csv, `meu-trabalho-${competencia}.csv`, 'text/csv;charset=utf-8')
              setAviso('Planilha do mês baixada (CSV).')
            }}
          >
            Exportar CSV
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              if (!fechamento) return
              if (demonstracaoAtiva()) { setAviso('Na demonstração, o PDF é fictício e nenhum arquivo real é baixado.'); return }
              await exportarFechamentoTrabalhoPdf(
                formatMesAno(competencia),
                [
                  ['Salário-base', formatBRL(fechamento.base)],
                  [`Horas extras (${formatarHoras(fechamento.extraMin)})`, formatBRL(fechamento.valorExtra)],
                  ['DSR', formatBRL(fechamento.dsr)],
                  ['Bruto', formatBRL(fechamento.bruto)],
                  ['INSS', formatBRL(-fechamento.inss)],
                  ['IRRF', formatBRL(-fechamento.irrf)],
                  ['Líquido estimado', formatBRL(fechamento.liquido)],
                  ...pagamentosMes.map(
                    (pagamento) =>
                      [`${pagamento.rotulo} em ${dataCompletaBR(pagamento.data)}`, formatBRL(pagamento.valor)] as [string, string],
                  ),
                  ['Meta do mês', meta ? formatBRL(meta.meta) : '—'],
                ],
                diasLancadosMes.map((registro) => {
                  const dia = diaCalculado(ajustes, registro, registro.data)
                  return [
                    dataCompletaBR(registro.data),
                    TIPOS_DIA.find((t) => t.valor === registro.tipo)?.rotulo ?? registro.tipo,
                    registro.entrada ? `${registro.entrada}–${registro.saida ?? '…'}` : '—',
                    dia.extraMin > 0 ? `${formatarHoras(dia.extraMin)} (${formatBRL(dia.valorExtra)})` : '—',
                  ] as [string, string, string, string]
                }),
              )
              setAviso('PDF do fechamento baixado.')
            }}
          >
            PDF do fechamento
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              if (demonstracaoAtiva()) { setAviso('Na demonstração, a cópia de segurança é fictícia e nenhum arquivo real é baixado.'); return }
              const backup = montarBackupPonto(ajustes, registros, freelances, confirmacoes)
              baixarArquivo(
                JSON.stringify(backup, null, 2),
                `copia-ponto-${hoje}.json`,
                'application/json',
              )
              setAviso('Cópia de segurança do ponto baixada.')
            }}
          >
            Baixar cópia de segurança
          </Button>
          <Button variant="danger" onClick={() => setApagandoPonto(true)}>
            Apagar dados do ponto
          </Button>
        </div>
      </Card>

        </>
      )}

      {aba === 'servicos' && (
        <PrestadorServico freelances={freelances} competencia={competencia} hoje={hoje} />
      )}
      {aba === 'ajustes' && (
        <>
      <EmpresasTrabalho
        empresas={empresas}
        filtro={filtroEfetivo}
        aoFiltrar={setFiltroEmpresa}
        ajustesBase={ajustes}
        aoAvisar={(mensagem) => {
          setAviso(mensagem)
          setErro(null)
        }}
        aoErrar={setErro}
      />
      {empresaSelecionada && !empresaSelecionada.atual && (
        <p className="mt-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-secondary">
          Você está vendo o histórico da <strong className="text-ink">{empresaSelecionada.nome}</strong>:
          ponto, fechamento, extras e holerites só dela. A receita prevista continua sendo a da
          empresa atual{empresaAtual ? ` (${empresaAtual.nome})` : ''}.
        </p>
      )}
      {/* Ajustes + trazer dados */}
      <Card className="animar-subir animar-subir-3 mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink">Ajustes do trabalho</h3>
          <Button variant="secondary" onClick={() => setMostrarAjustes((v) => !v)} aria-expanded={mostrarAjustes}>
            {mostrarAjustes ? 'Esconder ajustes' : 'Editar ajustes'}
          </Button>
        </div>
        <p className="mt-1 text-sm text-ink-secondary">
          {empresaSelecionada ? `${empresaSelecionada.nome}: ` : ''}
          Salário {formatBRL((ajustesVisao ?? ajustes).salarioBase)}
          {(ajustesVisao ?? ajustes).salarioNovo ? ` → ${formatBRL((ajustesVisao ?? ajustes).salarioNovo!)} em ${(ajustesVisao ?? ajustes).dataSalarioNovo ? dataCompletaBR((ajustesVisao ?? ajustes).dataSalarioNovo!) : 'data a definir'}` : ''}
          {' '}· jornada {(ajustesVisao ?? ajustes).horaEntrada}–{(ajustesVisao ?? ajustes).horaSaida} · adiantamento dia {(ajustesVisao ?? ajustes).diaAdiantamento} (
          {(ajustesVisao ?? ajustes).pctAdiantamento}%) · salário dia {(ajustesVisao ?? ajustes).diaSalario}.
        </p>
        {mostrarAjustes && (
          <FormularioAjustes
            key={`${empresaSelecionada?.id ?? 'sem-empresa'}-${ajustes.id ?? 'novo'}`}
            ajustes={ajustesVisao ?? ajustes}
            aoSalvar={async (novos) => {
              await gravarAjustesDaEmpresa(empresaSelecionada?.id, { ...novos, id: ajustes.id })
              setAviso('Ajustes salvos. As estimativas já recalcularam.')
              setErro(null)
            }}
          />
        )}
        <TrazerDados
          ajustes={ajustes}
          registroPorData={registroPorData}
          freelances={freelances}
          confirmacoes={confirmacoes}
          aoAvisar={(mensagem) => {
            setAviso(mensagem)
            setErro(null)
          }}
          aoErrar={setErro}
        />
      </Card>
      <Card className="animar-subir animar-subir-3 mt-4">
        <h3 className="font-display text-lg font-semibold text-ink">Aviso de esquecimento</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Se passar do horário e a batida não estiver no ponto, o app avisa neste aparelho
          (com o app aberto ou ao abrir). Um aviso por batida por dia, sem repetir.
        </p>
        <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm font-medium text-ink">
          <input
            type="checkbox"
            checked={configAviso.ativo}
            onChange={(e) => salvarConfigAviso({ ...configAviso, ativo: e.target.checked })}
            className="h-5 w-5 accent-[var(--c-accent)]"
          />
          Avisar se eu esquecer de bater
        </label>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="w-44">
            <CampoNumero
              rotulo="Avisar depois de"
              sufixo="min"
              valor={String(configAviso.toleranciaMin)}
              aoMudar={(v) => salvarConfigAviso({ ...configAviso, toleranciaMin: Math.min(240, Math.max(0, Math.round(parseNumero(v)))) })}
            />
          </div>
          {estadoPermissaoNotificacao() !== 'granted' && estadoPermissaoNotificacao() !== 'unsupported' && (
            <Button
              variant="secondary"
              onClick={async () => {
                const estado = await pedirPermissaoNotificacao()
                setAviso(estado === 'granted' ? 'Avisos ativados neste aparelho.' : 'Permissão não concedida; o aviso aparece só dentro do app.')
              }}
            >
              Permitir avisos neste aparelho
            </Button>
          )}
        </div>
        {estadoPermissaoNotificacao() === 'unsupported' && (
          <p className="mt-2 text-xs text-ink-muted">Neste navegador não há notificação. Não há aplicativo para iPhone: pela web, o aviso só funciona com o atalho na tela inicial.</p>
        )}
      </Card>

        </>
      )}

      {diaEditando && (
        <Folha titulo={`Dia ${dataCompletaBR(diaEditando)}`} fechar={() => setDiaEditando(null)}>
          <FormularioDia
            key={diaEditando}
            data={diaEditando}
            registro={registroPorData.get(diaEditando)}
            ajustes={ajustesVisao ?? ajustes}
            aoSalvar={async (dados) => {
              await salvarRegistro(dados)
              setDiaEditando(null)
              setAviso(`Dia ${dataBR(diaEditando)} salvo.`)
            }}
            aoApagar={
              registroPorData.get(diaEditando)?.id != null
                ? async () => {
                    await db.pontoRegistros.delete(registroPorData.get(diaEditando)!.id!)
                    setDiaEditando(null)
                    setAviso(`Registro de ${dataBR(diaEditando)} apagado.`)
                  }
                : undefined
            }
          />
        </Folha>
      )}

      {freelanceEditando && (
        <Folha
          titulo={freelanceEditando === 'novo' ? 'Novo freelance' : 'Editar freelance'}
          fechar={() => setFreelanceEditando(null)}
        >
          <FormularioFreelance
            key={freelanceEditando === 'novo' ? 'novo' : freelanceEditando.id}
            freelance={freelanceEditando === 'novo' ? undefined : freelanceEditando}
            aoSalvar={async (dados) => {
              if (freelanceEditando !== 'novo' && freelanceEditando.id != null) {
                await db.freelances.update(freelanceEditando.id, dados)
              } else {
                await db.freelances.add(dados)
              }
              setFreelanceEditando(null)
              setAviso('Freelance salvo.')
            }}
            aoApagar={
              freelanceEditando !== 'novo' && freelanceEditando.id != null
                ? async () => {
                    await db.freelances.delete(freelanceEditando.id!)
                    setFreelanceEditando(null)
                    setAviso('Freelance apagado.')
                  }
                : undefined
            }
          />
        </Folha>
      )}

      {apagandoPonto && (
        <Folha titulo="Apagar dados do ponto?" fechar={() => setApagandoPonto(false)}>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Apaga <strong className="text-ink">só o controle de ponto</strong>: dias batidos,
            freelances, conferências de holerite, empresas e ajustes do trabalho, aqui e na nuvem da
            família. Suas finanças (contas, lançamentos, orçamento) ficam intactas — inclusive a
            receita já lançada de pagamento confirmado. Não tem volta: baixe a cópia de segurança
            antes se quiser guardar.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              variant="danger"
              onClick={async () => {
                await db.transaction(
                  'rw',
                  [db.pontoRegistros, db.freelances, db.pontoPagamentos, db.ajustesTrabalho, db.empresasTrabalho],
                  async () => {
                    await db.pontoRegistros.clear()
                    await db.freelances.clear()
                    await db.pontoPagamentos.clear()
                    await db.ajustesTrabalho.clear()
                    await db.empresasTrabalho.clear()
                  },
                )
                criandoAjustes.current = false
                setApagandoPonto(false)
                setAviso('Dados do ponto apagados. Os ajustes padrão serão recriados para você começar de novo.')
              }}
            >
              Apagar tudo do ponto
            </Button>
          </div>
        </Folha>
      )}

      {confirmando && (
        <Folha titulo={`Conferir: ${confirmando.rotulo}`} fechar={() => setConfirmando(null)}>
          <FormularioConfirmacao
            key={confirmando.chave}
            pagamento={confirmando}
            contas={contas}
            categorias={categorias}
            contaPadraoId={trabalho.contaPadraoId}
            empresaId={empresaSelecionada?.id ?? empresaAtual?.id}
            aoConfirmar={async (mensagem) => {
              setConfirmando(null)
              setAviso(mensagem)
              setErro(null)
            }}
            aoErrar={setErro}
          />
        </Folha>
      )}
    </div>
  )
}

function EditarMeta({
  metaAtual,
  sugestao,
  aoSalvar,
}: {
  metaAtual: number | undefined
  sugestao: number
  aoSalvar: (valor: number | undefined) => Promise<void>
}) {
  const [valor, setValor] = useState(textoNumero(metaAtual))
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <div className="w-44">
        <CampoNumero rotulo="Meta líquida do mês" sufixo="R$" valor={valor} aoMudar={setValor} placeholder={String(Math.round(sugestao))} />
      </div>
      <Button
        variant="secondary"
        onClick={() => {
          const numero = parseNumero(valor)
          if (numero > 0) void aoSalvar(numero)
        }}
      >
        Salvar meta
      </Button>
      <Button variant="secondary" onClick={() => void aoSalvar(undefined)}>
        Usar sugestão ({formatBRL(sugestao)})
      </Button>
    </div>
  )
}

/* ---------- calendário ---------- */

function CalendarioMes({
  competencia,
  ajustes,
  registroPorData,
  hoje,
  aoTocarDia,
}: {
  competencia: string
  ajustes: AjustesTrabalho
  registroPorData: Map<string, RegistroPonto>
  hoje: string
  aoTocarDia: (data: string) => void
}) {
  const dias = diasDaCompetencia(competencia)
  const [ano, mes] = competencia.split('-').map(Number)
  const primeiroDiaSemana = new Date(ano, mes - 1, 1).getDay() // 0 = domingo
  const espacos = (primeiroDiaSemana + 6) % 7 // semana começa na segunda
  return (
    <div className="mt-3">
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase text-ink-muted" aria-hidden="true">
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => (
          <span key={d} className="py-1">{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: espacos }, (_, i) => (
          <span key={`vazio-${i}`} />
        ))}
        {dias.map((data) => {
          const registro = registroPorData.get(data)
          const calculo = diaCalculado(ajustes, registro, data)
          const tipo = calculo.tipo
          const futuro = data > hoje
          const classe =
            tipo === 'falta'
              ? 'bg-[var(--c-bad-soft)] text-[var(--c-bad)]'
              : tipo === 'folga' || tipo === 'feriado' || tipo === 'atestado'
                ? 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]'
                : calculo.extraMin > 0
                  ? 'bg-[var(--c-good-soft)] text-[var(--c-good)]'
                  : registro
                    ? 'bg-surface-2 text-ink'
                    : 'text-ink-muted hover:bg-surface-2'
          const detalhe =
            tipo !== 'trabalho'
              ? TIPOS_DIA.find((t) => t.valor === tipo)?.rotulo
              : calculo.extraMin > 0
                ? `+${formatarHoras(calculo.extraMin)}`
                : registro
                  ? formatarHoras(calculo.trabalhadoMin)
                  : ''
          return (
            <button
              key={data}
              type="button"
              onClick={() => aoTocarDia(data)}
              aria-label={`${dataCompletaBR(data)}${detalhe ? `, ${detalhe}` : ''}${data === hoje ? ', hoje' : ''}`}
              className={clsx(
                'flex min-h-12 flex-col items-center justify-center rounded-2xl px-0.5 py-1 transition active:scale-95',
                classe,
                futuro && !registro && 'opacity-50',
                data === hoje && 'ring-2 ring-[var(--c-accent)] ring-offset-1',
              )}
            >
              <span className="font-display text-base font-bold leading-none">{Number(data.slice(8, 10))}</span>
              {detalhe && <span className="mt-0.5 text-[10px] font-semibold leading-none">{detalhe}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- edição de um dia ---------- */

function FormularioDia({
  data,
  registro,
  ajustes,
  aoSalvar,
  aoApagar,
}: {
  data: string
  registro: RegistroPonto | undefined
  ajustes: AjustesTrabalho
  aoSalvar: (dados: RegistroPonto) => Promise<void>
  aoApagar?: () => Promise<void>
}) {
  const tipoInicial: TipoDiaPonto =
    registro?.tipo ??
    (ajustes.folgas.includes(data) ? 'folga' : ajustes.feriados.includes(data) ? 'feriado' : 'trabalho')
  const [tipo, setTipo] = useState<TipoDiaPonto>(tipoInicial)
  const [horarios, setHorarios] = useState<Record<CampoBatida, string>>({
    entrada: registro?.entrada ?? ajustes.horaEntrada,
    saidaAlmoco: registro?.saidaAlmoco ?? '12:00',
    voltaAlmoco: registro?.voltaAlmoco ?? somarHorasNaHora('12:00', ajustes.almocoMin / 60),
    saida: registro?.saida ?? ajustes.horaSaida,
  })
  const [observacao, setObservacao] = useState(registro?.observacao ?? '')
  const [salvando, setSalvando] = useState(false)

  const calculo = diaCalculado(
    ajustes,
    tipo === 'trabalho' ? { data, tipo, ...horarios } : { data, tipo },
    data,
  )

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo do dia">
        {TIPOS_DIA.map((t) => (
          <button
            key={t.valor}
            type="button"
            onClick={() => setTipo(t.valor)}
            aria-pressed={tipo === t.valor}
            className={clsx(
              'rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
              tipo === t.valor
                ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow'
                : 'bg-surface-2 text-ink-secondary hover:text-ink',
            )}
          >
            {t.rotulo}
          </button>
        ))}
      </div>

      {tipo === 'trabalho' && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {BATIDAS.map((batida) => (
              <div key={batida.campo}>
                <Label>{batida.rotulo}</Label>
                <Input
                  type="time"
                  value={horarios[batida.campo]}
                  onChange={(e) => setHorarios({ ...horarios, [batida.campo]: e.target.value })}
                  aria-label={`Horário de ${batida.rotulo.toLowerCase()}`}
                />
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-ink-secondary" aria-live="polite">
            Trabalhado {formatarHoras(calculo.trabalhadoMin)}
            {calculo.esperadoMin > 0 ? ` de ${formatarHoras(calculo.esperadoMin)} de jornada` : ''}
            {calculo.extraMin > 0
              ? ` · extra ${formatarHoras(calculo.extraMin)} = ${formatBRL(calculo.valorExtra)}`
              : ''}
            {calculo.faltandoMin > 0 ? ` · faltando ${formatarHoras(calculo.faltandoMin)}` : ''}
          </p>
        </>
      )}
      {tipo === 'falta' && (
        <p className="mt-3 text-sm text-ink-secondary">
          Falta desconta {formatBRL(calculo.descontoFalta)} (1/30 do salário) no fechamento.
        </p>
      )}

      <div className="mt-4">
        <Label>Observação (opcional)</Label>
        <Input
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          placeholder="Ex.: fiquei até fechar o galpão"
          aria-label="Observação do dia"
        />
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          disabled={salvando}
          onClick={async () => {
            setSalvando(true)
            try {
              await aoSalvar({
                data,
                tipo,
                ...(tipo === 'trabalho'
                  ? {
                      entrada: horarios.entrada || undefined,
                      saidaAlmoco: horarios.saidaAlmoco || undefined,
                      voltaAlmoco: horarios.voltaAlmoco || undefined,
                      saida: horarios.saida || undefined,
                    }
                  : {}),
                observacao: observacao.trim() || undefined,
              })
            } finally {
              setSalvando(false)
            }
          }}
        >
          {salvando ? 'Salvando…' : 'Salvar dia'}
        </Button>
        {aoApagar && (
          <Button variant="danger" disabled={salvando} onClick={aoApagar}>
            Apagar registro
          </Button>
        )}
      </div>
    </div>
  )
}

/* ---------- freelance ---------- */

function FormularioFreelance({
  freelance,
  aoSalvar,
  aoApagar,
}: {
  freelance: Freelance | undefined
  aoSalvar: (dados: Freelance) => Promise<void>
  aoApagar?: () => Promise<void>
}) {
  const [data, setData] = useState(freelance?.data ?? hojeISO())
  const [cliente, setCliente] = useState(freelance?.cliente ?? '')
  const [descricao, setDescricao] = useState(freelance?.descricao ?? '')
  const [valor, setValor] = useState(textoNumero(freelance?.valor))
  const [recebido, setRecebido] = useState(textoNumero(freelance?.recebido))
  const [transporte, setTransporte] = useState(textoNumero(freelance?.transporte))
  const [alimentacao, setAlimentacao] = useState(textoNumero(freelance?.alimentacao))
  const [pago, setPago] = useState(freelance?.pago ?? false)
  const [inicio, setInicio] = useState(freelance?.inicio ?? '')
  const [fim, setFim] = useState(freelance?.fim ?? '')
  const [horas, setHoras] = useState(textoNumero(freelance?.horas))
  const [salvando, setSalvando] = useState(false)

  const horasCalculadas = (() => {
    if (!inicio || !fim) return parseNumero(horas) || undefined
    const [hi, mi] = inicio.split(':').map(Number)
    const [hf, mf] = fim.split(':').map(Number)
    let minutos = hf * 60 + mf - (hi * 60 + mi)
    if (minutos < 0) minutos += 24 * 60
    return Math.round((minutos / 60) * 100) / 100
  })()
  const rascunho: Freelance = {
    data,
    cliente: cliente.trim(),
    descricao: descricao.trim() || undefined,
    horas: horasCalculadas,
    inicio: inicio || undefined,
    fim: fim || undefined,
    valor: parseNumero(valor),
    recebido: parseNumero(recebido),
    transporte: parseNumero(transporte),
    alimentacao: parseNumero(alimentacao),
    pago,
  }
  const liquido = freelanceLiquido(rascunho)
  const aReceber = pago ? 0 : freelanceAReceber(rascunho)

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Data</Label>
          <Input type="date" value={data} onChange={(e) => setData(e.target.value)} aria-label="Data do freelance" />
        </div>
        <div>
          <Label>Cliente</Label>
          <Input value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="Ex.: Millone's" aria-label="Cliente do freelance" />
        </div>
      </div>
      <div className="mt-3">
        <Label>Descrição (opcional)</Label>
        <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: turno da noite" aria-label="Descrição do freelance" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <div>
          <Label>Início</Label>
          <Input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} aria-label="Hora de início do freelance" />
        </div>
        <div>
          <Label>Fim</Label>
          <Input type="time" value={fim} onChange={(e) => setFim(e.target.value)} aria-label="Hora de fim do freelance" />
        </div>
        <CampoNumero
          rotulo="Horas"
          valor={inicio && fim ? textoNumero(horasCalculadas) : horas}
          aoMudar={setHoras}
          placeholder="auto"
        />
      </div>
      <p className="mt-1 text-xs text-ink-muted">Com início e fim, as horas são calculadas sozinhas.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <CampoNumero rotulo="Valor combinado" sufixo="R$" valor={valor} aoMudar={setValor} placeholder="Ex.: 150" />
        <CampoNumero rotulo="Já recebido" sufixo="R$" valor={recebido} aoMudar={setRecebido} placeholder="0" />
        <CampoNumero rotulo="Transporte" sufixo="R$" valor={transporte} aoMudar={setTransporte} placeholder="0" />
        <CampoNumero rotulo="Alimentação" sufixo="R$" valor={alimentacao} aoMudar={setAlimentacao} placeholder="0" />
      </div>
      <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm font-medium text-ink">
        <input
          type="checkbox"
          checked={pago}
          onChange={(e) => setPago(e.target.checked)}
          className="h-5 w-5 accent-[var(--c-accent)]"
        />
        Já foi pago por completo
      </label>
      <p className="mt-3 text-sm text-ink-secondary" aria-live="polite">
        Líquido: <strong className="text-ink">{formatBRL(liquido)}</strong>
        {aReceber > 0 ? <> · ainda a receber {formatBRL(aReceber)}</> : ''}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          disabled={salvando || !data}
          onClick={async () => {
            setSalvando(true)
            try {
              await aoSalvar(rascunho)
            } finally {
              setSalvando(false)
            }
          }}
        >
          {salvando ? 'Salvando…' : 'Salvar freelance'}
        </Button>
        {aoApagar && (
          <Button variant="danger" disabled={salvando} onClick={aoApagar}>
            Apagar
          </Button>
        )}
      </div>
    </div>
  )
}

/* ---------- conferência de holerite ---------- */

function FormularioConfirmacao({
  pagamento,
  contas,
  categorias,
  contaPadraoId,
  empresaId,
  aoConfirmar,
  aoErrar,
}: {
  pagamento: PagamentoTrabalho
  contas: ReturnType<typeof useDados>['contas']
  categorias: ReturnType<typeof useDados>['categorias']
  contaPadraoId: number | undefined
  empresaId?: number
  aoConfirmar: (mensagem: string) => Promise<void>
  aoErrar: (mensagem: string) => void
}) {
  const contasComuns = contas.filter(
    (c) => c.id != null && !c.arquivada && c.tipo !== 'cartao' && (c.moeda ?? 'BRL') === 'BRL',
  )
  const [valorReal, setValorReal] = useState(textoNumero(Math.round(pagamento.valor * 100) / 100))
  const [dataRecebimento, setDataRecebimento] = useState(hojeISO())
  const [contaId, setContaId] = useState<number | undefined>(contaPadraoId ?? contasComuns[0]?.id)
  const [salvando, setSalvando] = useState(false)
  const [mostrarEspelho, setMostrarEspelho] = useState(false)
  const linhasPrevistas = [
    { rotulo: 'Salário-base', valor: pagamento.detalhe.base },
    { rotulo: 'Horas extras', valor: pagamento.detalhe.valorExtra },
    { rotulo: 'DSR', valor: pagamento.detalhe.dsr },
    ...(pagamento.detalhe.descontoFaltas > 0
      ? [{ rotulo: 'Desconto de faltas', valor: -pagamento.detalhe.descontoFaltas }]
      : []),
    ...(pagamento.detalhe.adiantamentoDescontado > 0
      ? [{ rotulo: 'Adiantamento já pago', valor: -pagamento.detalhe.adiantamentoDescontado }]
      : []),
    { rotulo: 'INSS', valor: -pagamento.detalhe.inss },
    { rotulo: 'IRRF', valor: -pagamento.detalhe.irrf },
    ...(pagamento.detalhe.vt > 0 ? [{ rotulo: 'Vale-transporte', valor: -pagamento.detalhe.vt }] : []),
  ]
  const [espelhoReal, setEspelhoReal] = useState<Record<string, string>>({})
  const espelho = espelhoHolerite(
    linhasPrevistas,
    Object.fromEntries(
      Object.entries(espelhoReal).map(([rotulo, texto]) => [rotulo, parseNumero(texto)]),
    ),
  )

  const real = parseNumero(valorReal)
  const diferenca = real - pagamento.valor

  return (
    <div>
      <p className="text-sm text-ink-secondary">
        Previsto pelo ponto: <strong className="text-ink">{formatBRL(pagamento.valor)}</strong> para{' '}
        {dataCompletaBR(pagamento.data)} (competência {formatMesAno(pagamento.competencia).toLowerCase()}).
        Informe o valor que caiu de verdade: ele vira receita realizada nas finanças e a estimativa sai das
        previsões, sem duplicar.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <CampoNumero rotulo="Valor que caiu" sufixo="R$" valor={valorReal} aoMudar={setValorReal} />
        <div>
          <Label>Data em que caiu</Label>
          <Input
            type="date"
            value={dataRecebimento}
            onChange={(e) => setDataRecebimento(e.target.value)}
            aria-label="Data em que o pagamento caiu"
          />
        </div>
      </div>
      <div className="mt-3">
        <Label>Conta que recebeu</Label>
        {contasComuns.length === 0 ? (
          <p className="text-sm font-medium text-[var(--c-bad)]">
            Nenhuma conta comum em reais cadastrada. Cadastre a conta em Contas antes de confirmar.
          </p>
        ) : (
          <Select
            value={contaId ?? ''}
            onChange={(e) => setContaId(Number(e.target.value))}
            aria-label="Conta que recebeu o pagamento"
          >
            {contasComuns.map((conta) => (
              <option key={conta.id} value={conta.id}>
                {conta.nome}
                {conta.titular ? ` (${conta.titular})` : ' (casal)'}
              </option>
            ))}
          </Select>
        )}
      </div>
      <div className="mt-4 rounded-2xl bg-surface-2/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-ink">Espelho do holerite, linha a linha</p>
          <Button variant="secondary" onClick={() => setMostrarEspelho((v) => !v)} aria-expanded={mostrarEspelho}>
            {mostrarEspelho ? 'Esconder espelho' : 'Conferir linha a linha'}
          </Button>
        </div>
        {mostrarEspelho && (
          <>
            <p className="mt-1 text-xs text-ink-secondary">
              Digite o que veio em cada linha do holerite (desconto com sinal de menos).
              A diferença aparece por item: é onde o erro se esconde.
            </p>
            <ul className="mt-3 divide-y divide-hairline">
              {espelho.linhas.map((linha) => (
                <li key={linha.rotulo} className="grid grid-cols-[1fr_7.5rem] items-center gap-3 py-2">
                  <div>
                    <p className="text-sm font-medium text-ink">{linha.rotulo}</p>
                    <p className="text-xs text-ink-muted">
                      previsto {formatBRL(linha.previsto)}
                      {Math.abs(linha.diferenca) >= 0.005 && (
                        <span className={linha.diferenca > 0 ? 'font-semibold text-[var(--c-good)]' : 'font-semibold text-[var(--c-bad)]'}>
                          {' '}· {linha.diferenca > 0 ? '+' : ''}{formatBRL(linha.diferenca)}
                        </span>
                      )}
                    </p>
                  </div>
                  <Input
                    inputMode="decimal"
                    value={espelhoReal[linha.rotulo] ?? textoNumero(linha.previsto)}
                    onChange={(e) => setEspelhoReal({ ...espelhoReal, [linha.rotulo]: e.target.value })}
                    aria-label={`Valor real de ${linha.rotulo} no holerite`}
                  />
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink-secondary" aria-live="polite">
                Total do espelho: <strong className="text-ink">{formatBRL(espelho.totalReal)}</strong>
                {Math.abs(espelho.diferencaTotal) >= 0.005 && (
                  <> ({espelho.diferencaTotal > 0 ? '+' : ''}{formatBRL(espelho.diferencaTotal)} vs. previsto)</>
                )}
              </p>
              <Button variant="secondary" onClick={() => setValorReal(textoNumero(espelho.totalReal))}>
                Usar total do espelho
              </Button>
            </div>
          </>
        )}
      </div>
      <p className="mt-3 text-sm text-ink-secondary" aria-live="polite">
        {Math.abs(diferenca) < 0.005 ? (
          <>Caiu exatamente o previsto. Ponto conferido.</>
        ) : diferenca > 0 ? (
          <>Veio <strong className="text-[var(--c-good)]">{formatBRL(diferenca)} a mais</strong> que o previsto.</>
        ) : (
          <>Veio <strong className="text-[var(--c-bad)]">{formatBRL(Math.abs(diferenca))} a menos</strong> que o previsto. Vale conferir o holerite linha a linha.</>
        )}
      </p>
      <div className="mt-5">
        <Button
          disabled={salvando || real <= 0 || contaId == null || !dataRecebimento}
          onClick={async () => {
            if (contaId == null) return
            setSalvando(true)
            try {
              const categoriaSalario = categorias.find(
                (c) => c.tipo === 'receita' && c.nome.trim().toLowerCase() === 'salário',
              )
              const descricao = `${pagamento.rotulo} ${formatMesAno(pagamento.competencia).toLowerCase()} (confirmado no ponto)`
              await db.transaction('rw', [db.lancamentos, db.pontoPagamentos], async () => {
                const lancamentoId = await db.lancamentos.add({
                  data: dataRecebimento,
                  descricao,
                  valor: real,
                  tipo: 'receita',
                  categoriaId: categoriaSalario?.id,
                  contaId,
                  status: 'realizado',
                  observacao: `Previsto pelo controle de ponto: ${formatBRL(pagamento.valor)} para ${dataCompletaBR(pagamento.data)}. Diferença: ${formatBRL(diferenca)}.`,
                })
                const confirmacao: PagamentoConfirmadoUI = {
                  empresaId,
                  // dataPagamento = data prevista: é assim que o domínio casa
                  // a confirmação com a previsão e tira a estimativa da lista.
                  dataPagamento: pagamento.data,
                  competencia: pagamento.competencia,
                  tipo: pagamento.tipo,
                  valorPrevisto: pagamento.valor,
                  valorReal: real,
                  dataRecebimento,
                  lancamentoId,
                  contaId,
                  ...(mostrarEspelho ? { espelho: espelho.linhas } : {}),
                } as PagamentoConfirmadoUI
                await db.pontoPagamentos.add(confirmacao)
              })
              await aoConfirmar(
                `${pagamento.rotulo} confirmado: ${formatBRL(real)} lançado como receita. ` +
                  (Math.abs(diferenca) < 0.005
                    ? 'Sem diferença para o previsto.'
                    : `Diferença de ${formatBRL(diferenca)} para o previsto.`),
              )
            } catch {
              aoErrar('Não consegui confirmar o pagamento. Confira a conta e tente de novo.')
            } finally {
              setSalvando(false)
            }
          }}
        >
          {salvando ? 'Confirmando…' : 'Confirmar e lançar receita'}
        </Button>
      </div>
    </div>
  )
}

/* ---------- ajustes ---------- */

function FormularioAjustes({
  ajustes,
  aoSalvar,
}: {
  ajustes: AjustesTrabalho
  aoSalvar: (novos: AjustesTrabalho) => Promise<void>
}) {
  const [salarioBase, setSalarioBase] = useState(textoNumero(ajustes.salarioBase))
  const [salarioNovo, setSalarioNovo] = useState(textoNumero(ajustes.salarioNovo))
  const [dataSalarioNovo, setDataSalarioNovo] = useState(ajustes.dataSalarioNovo ?? '')
  const [dataInicio, setDataInicio] = useState(ajustes.dataInicio)
  const [horaEntrada, setHoraEntrada] = useState(ajustes.horaEntrada)
  const [horaSaida, setHoraSaida] = useState(ajustes.horaSaida)
  const [almocoMin, setAlmocoMin] = useState(textoNumero(ajustes.almocoMin))
  const [divisor, setDivisor] = useState(textoNumero(ajustes.divisor))
  const [extraDiaUtilPct, setExtraDiaUtilPct] = useState(textoNumero(ajustes.extraDiaUtilPct))
  const [extraFimSemanaPct, setExtraFimSemanaPct] = useState(textoNumero(ajustes.extraFimSemanaPct))
  const [diaAdiantamento, setDiaAdiantamento] = useState(textoNumero(ajustes.diaAdiantamento))
  const [corteAdiantamento, setCorteAdiantamento] = useState(textoNumero(ajustes.corteAdiantamento))
  const [pctAdiantamento, setPctAdiantamento] = useState(textoNumero(ajustes.pctAdiantamento))
  const [diaSalario, setDiaSalario] = useState(textoNumero(ajustes.diaSalario))
  const [corteSalario, setCorteSalario] = useState(textoNumero(ajustes.corteSalario))
  const [vtPct, setVtPct] = useState(textoNumero(ajustes.vtPct))
  const [dependentesIrrf, setDependentesIrrf] = useState(textoNumero(ajustes.dependentesIrrf))
  const [metaMes, setMetaMes] = useState(textoNumero(ajustes.metaMes))
  const [excepcionalData, setExcepcionalData] = useState(ajustes.primeiroPagamentoExcepcional?.data ?? '')
  const [excepcionalCompetencia, setExcepcionalCompetencia] = useState(
    ajustes.primeiroPagamentoExcepcional?.competencia ?? '',
  )
  const [feriados, setFeriados] = useState<string[]>(ajustes.feriados)
  const [folgas, setFolgas] = useState<string[]>(ajustes.folgas)
  const [salvando, setSalvando] = useState(false)

  return (
    <div className="mt-4 border-t border-hairline pt-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <CampoNumero rotulo="Salário-base" sufixo="R$" valor={salarioBase} aoMudar={setSalarioBase} />
        <CampoNumero rotulo="Salário novo" sufixo="R$" valor={salarioNovo} aoMudar={setSalarioNovo} placeholder="se houver" />
        <div>
          <Label>Data do salário novo</Label>
          <Input type="date" value={dataSalarioNovo} onChange={(e) => setDataSalarioNovo(e.target.value)} aria-label="Data do salário novo" />
        </div>
        <div>
          <Label>Início no trabalho</Label>
          <Input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} aria-label="Data de início no trabalho" />
        </div>
        <div>
          <Label>Entrada da jornada</Label>
          <Input type="time" value={horaEntrada} onChange={(e) => setHoraEntrada(e.target.value)} aria-label="Hora de entrada da jornada" />
        </div>
        <div>
          <Label>Saída da jornada</Label>
          <Input type="time" value={horaSaida} onChange={(e) => setHoraSaida(e.target.value)} aria-label="Hora de saída da jornada" />
        </div>
        <CampoNumero rotulo="Almoço" sufixo="min" valor={almocoMin} aoMudar={setAlmocoMin} />
        <CampoNumero rotulo="Divisor de horas" valor={divisor} aoMudar={setDivisor} placeholder="220" />
        <CampoNumero rotulo="Meta do mês" sufixo="R$" valor={metaMes} aoMudar={setMetaMes} placeholder="vazio = sugestão" />
        <CampoNumero rotulo="Extra dia útil" sufixo="%" valor={extraDiaUtilPct} aoMudar={setExtraDiaUtilPct} />
        <CampoNumero rotulo="Extra fim de semana/feriado" sufixo="%" valor={extraFimSemanaPct} aoMudar={setExtraFimSemanaPct} />
        <CampoNumero rotulo="Vale-transporte" sufixo="%" valor={vtPct} aoMudar={setVtPct} placeholder="0 = não usa" />
        <CampoNumero rotulo="Dia do adiantamento" valor={diaAdiantamento} aoMudar={setDiaAdiantamento} />
        <CampoNumero rotulo="Corte do adiantamento" sufixo="dia" valor={corteAdiantamento} aoMudar={setCorteAdiantamento} />
        <CampoNumero rotulo="Adiantamento" sufixo="%" valor={pctAdiantamento} aoMudar={setPctAdiantamento} />
        <CampoNumero rotulo="Dia do salário" valor={diaSalario} aoMudar={setDiaSalario} />
        <CampoNumero rotulo="Corte do salário" sufixo="dia" valor={corteSalario} aoMudar={setCorteSalario} />
        <CampoNumero rotulo="Dependentes (IRRF)" valor={dependentesIrrf} aoMudar={setDependentesIrrf} />
        <div>
          <Label>Pagamento excepcional (data)</Label>
          <Input type="date" value={excepcionalData} onChange={(e) => setExcepcionalData(e.target.value)} aria-label="Data do pagamento excepcional" />
        </div>
        <div>
          <Label>Excepcional: competência</Label>
          <Input
            type="month"
            value={excepcionalCompetencia}
            onChange={(e) => setExcepcionalCompetencia(e.target.value)}
            aria-label="Competência do pagamento excepcional"
          />
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Corte é o último dia cujas horas extras entram naquele pagamento; extras depois do corte caem no seguinte.
        Pagamento excepcional é o primeiro pagamento fora do calendário normal (ex.: dezembro inteiro em 08/01) —
        deixe vazio se não houver.
      </p>
      <SeletorFolgasFeriados
        folgas={folgas}
        feriados={feriados}
        aoMudar={(novasFolgas, novosFeriados) => {
          setFolgas(novasFolgas)
          setFeriados(novosFeriados)
        }}
      />
      <div className="mt-4">
        <Button
          disabled={salvando || parseNumero(salarioBase) <= 0 || !dataInicio}
          onClick={async () => {
            setSalvando(true)
            try {
              await aoSalvar({
                ...ajustes,
                salarioBase: parseNumero(salarioBase),
                salarioNovo: parseNumero(salarioNovo) || undefined,
                dataSalarioNovo: dataSalarioNovo || undefined,
                dataInicio,
                horaEntrada: horaEntrada || '08:00',
                horaSaida: horaSaida || '17:00',
                almocoMin: parseNumero(almocoMin),
                divisor: parseNumero(divisor) || 220,
                extraDiaUtilPct: parseNumero(extraDiaUtilPct),
                extraFimSemanaPct: parseNumero(extraFimSemanaPct),
                diaAdiantamento: Math.min(31, Math.max(1, Math.round(parseNumero(diaAdiantamento)) || ajustes.diaAdiantamento)),
                corteAdiantamento: Math.min(28, Math.max(1, Math.round(parseNumero(corteAdiantamento)) || 15)),
                pctAdiantamento: parseNumero(pctAdiantamento),
                diaSalario: Math.min(31, Math.max(1, Math.round(parseNumero(diaSalario)) || ajustes.diaSalario)),
                corteSalario: Math.min(31, Math.max(1, Math.round(parseNumero(corteSalario)) || 25)),
                vtPct: parseNumero(vtPct),
                dependentesIrrf: Math.max(0, Math.round(parseNumero(dependentesIrrf))),
                metaMes: parseNumero(metaMes) || undefined,
                feriados: [...feriados].sort(),
                folgas: [...folgas].sort(),
                primeiroPagamentoExcepcional:
                  excepcionalData && excepcionalCompetencia
                    ? { data: excepcionalData, competencia: excepcionalCompetencia }
                    : null,
              })
            } finally {
              setSalvando(false)
            }
          }}
        >
          {salvando ? 'Salvando…' : 'Salvar ajustes'}
        </Button>
      </div>
    </div>
  )
}


/* ---------- folgas e feriados tocáveis ---------- */

function SeletorFolgasFeriados({
  folgas,
  feriados,
  aoMudar,
}: {
  folgas: string[]
  feriados: string[]
  aoMudar: (folgas: string[], feriados: string[]) => void
}) {
  const [competencia, setCompetencia] = useState(chaveMes(hojeISO()))
  const [modo, setModo] = useState<'folga' | 'feriado'>('folga')
  const dias = diasDaCompetencia(competencia)
  const [ano, mes] = competencia.split('-').map(Number)
  const espacos = (new Date(ano, mes - 1, 1).getDay() + 6) % 7

  const alternar = (data: string) => {
    if (modo === 'folga') {
      aoMudar(
        folgas.includes(data) ? folgas.filter((d) => d !== data) : [...folgas, data].sort(),
        feriados.filter((d) => d !== data),
      )
    } else {
      aoMudar(
        folgas.filter((d) => d !== data),
        feriados.includes(data) ? feriados.filter((d) => d !== data) : [...feriados, data].sort(),
      )
    }
  }

  const lista = (datas: string[], rotulo: string) =>
    datas.length > 0 && (
      <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
        <strong className="text-ink">{rotulo}:</strong>{' '}
        {datas.map((d) => dataCompletaBR(d)).join(' · ')}
      </p>
    )

  return (
    <div className="mt-4 rounded-2xl bg-surface-2/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Folgas e feriados</p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setCompetencia(somarMeses(competencia, -1))} aria-label="Mês anterior" className="rounded-xl bg-surface px-3 py-1.5 text-sm font-semibold text-ink-secondary hover:text-ink">←</button>
          <span className="min-w-28 text-center text-sm font-semibold text-ink">{formatMesAno(competencia)}</span>
          <button type="button" onClick={() => setCompetencia(somarMeses(competencia, 1))} aria-label="Próximo mês" className="rounded-xl bg-surface px-3 py-1.5 text-sm font-semibold text-ink-secondary hover:text-ink">→</button>
        </div>
      </div>
      <p className="mt-1 text-sm text-ink-secondary">
        Escolha o tipo e toque nos dias. Tocar de novo desmarca. Sem digitar data.
      </p>
      <div className="mt-3 flex gap-2" role="group" aria-label="Tipo de dia para marcar">
        {([['folga', 'Folga da empresa'], ['feriado', 'Feriado']] as const).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={modo === valor}
            onClick={() => setModo(valor)}
            className={clsx(
              'rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
              modo === valor ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow' : 'bg-surface text-ink-secondary hover:text-ink',
            )}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase text-ink-muted" aria-hidden="true">
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => (
          <span key={d} className="py-1">{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: espacos }, (_, i) => (
          <span key={`vazio-${i}`} />
        ))}
        {dias.map((data) => {
          const ehFolga = folgas.includes(data)
          const ehFeriado = feriados.includes(data)
          return (
            <button
              key={data}
              type="button"
              onClick={() => alternar(data)}
              aria-pressed={ehFolga || ehFeriado}
              aria-label={`${dataCompletaBR(data)}${ehFolga ? ', folga' : ehFeriado ? ', feriado' : ''}`}
              className={clsx(
                'flex min-h-11 flex-col items-center justify-center rounded-2xl px-0.5 py-1 transition active:scale-95',
                ehFolga
                  ? 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]'
                  : ehFeriado
                    ? 'bg-[var(--c-warn-soft)] text-[var(--c-warn)]'
                    : 'bg-surface text-ink-secondary hover:text-ink',
              )}
            >
              <span className="font-display text-base font-bold leading-none">{Number(data.slice(8, 10))}</span>
              {(ehFolga || ehFeriado) && (
                <span className="mt-0.5 text-[10px] font-semibold leading-none">{ehFolga ? 'folga' : 'feriado'}</span>
              )}
            </button>
          )
        })}
      </div>
      {lista(folgas, 'Folgas marcadas')}
      {lista(feriados, 'Feriados marcados')}
    </div>
  )
}

/* ---------- importar backup + dezembro rápido ---------- */

const DIAS_DEZEMBRO_RAPIDO = [
  '2026-12-21',
  '2026-12-22',
  '2026-12-23',
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
]

function TrazerDados({
  ajustes,
  registroPorData,
  freelances,
  confirmacoes,
  aoAvisar,
  aoErrar,
}: {
  ajustes: AjustesTrabalho
  registroPorData: Map<string, RegistroPonto>
  freelances: Freelance[]
  confirmacoes: { dataPagamento: string; tipo: string; competencia: string }[]
  aoAvisar: (mensagem: string) => void
  aoErrar: (mensagem: string) => void
}) {
  const [extrasPorDia, setExtrasPorDia] = useState('2')
  const [ocupado, setOcupado] = useState(false)
  const arquivoRef = useRef<HTMLInputElement>(null)

  const faltamDezembro = DIAS_DEZEMBRO_RAPIDO.filter((data) => !registroPorData.has(data))

  async function lancarDezembro() {
    if (faltamDezembro.length === 0) {
      aoAvisar('Os 6 dias de dezembro já estão lançados. Nada foi duplicado.')
      return
    }
    setOcupado(true)
    try {
      const extras = Math.max(0, parseNumero(extrasPorDia))
      const saida = somarHorasNaHora(ajustes.horaSaida || '17:00', extras)
      const voltaAlmoco = somarHorasNaHora('12:00', (ajustes.almocoMin || 60) / 60)
      await db.pontoRegistros.bulkAdd(
        faltamDezembro.map((data) => ({
          data,
          tipo: 'trabalho' as TipoDiaPonto,
          entrada: ajustes.horaEntrada || '08:00',
          saidaAlmoco: '12:00',
          voltaAlmoco,
          saida,
        })),
      )
      aoAvisar(
        `${faltamDezembro.length} dia(s) de dezembro lançado(s) com saída às ${saida}` +
          (extras > 0 ? ` (${extras.toLocaleString('pt-BR')}h extra(s) por dia)` : '') +
          '. Ajuste dia a dia no calendário se algum foi diferente.',
      )
    } catch {
      aoErrar('Não consegui lançar os dias de dezembro.')
    } finally {
      setOcupado(false)
    }
  }

  async function importarArquivo(arquivo: File) {
    setOcupado(true)
    try {
      const texto = await arquivo.text()
      let json: unknown
      try {
        json = JSON.parse(texto)
      } catch {
        aoErrar('Esse arquivo não é um JSON válido. Exporte o backup do app antigo e tente de novo.')
        return
      }
      const importado = importarBackupPontoAntigo(json)
      if (!importado) {
        aoErrar('Não reconheci esse backup. Ele precisa ser o JSON exportado pelo app de ponto antigo.')
        return
      }
      let registrosNovos = 0
      let freelancesNovos = 0
      let confirmacoesNovas = 0
      await db.transaction(
        'rw',
        [db.ajustesTrabalho, db.pontoRegistros, db.freelances, db.pontoPagamentos],
        async () => {
          if (ajustes.id != null) await db.ajustesTrabalho.put({ ...importado.ajustes, id: ajustes.id })
          else await db.ajustesTrabalho.add(importado.ajustes)

          for (const registro of importado.registros) {
            if (registroPorData.has(registro.data)) continue
            const { id: _id, ...semId } = registro
            await db.pontoRegistros.add(semId)
            registrosNovos++
          }
          const chaveFreelance = (f: Freelance) => `${f.data}|${f.cliente}|${f.valor}`
          const existentes = new Set(freelances.map(chaveFreelance))
          for (const freelance of importado.freelances) {
            if (existentes.has(chaveFreelance(freelance))) continue
            const { id: _id, ...semId } = freelance
            await db.freelances.add(semId)
            freelancesNovos++
          }
          const chavesConfirmacao = new Set(
            confirmacoes.map((c) => `${c.dataPagamento}|${c.tipo}|${c.competencia}`),
          )
          for (const confirmacao of importado.confirmacoes) {
            const chave = `${confirmacao.dataPagamento}|${confirmacao.tipo}|${confirmacao.competencia}`
            if (chavesConfirmacao.has(chave)) continue
            const { id: _id, ...semId } = confirmacao
            await db.pontoPagamentos.add(semId)
            confirmacoesNovas++
          }
        },
      )
      aoAvisar(
        `Backup importado: ajustes atualizados, ${registrosNovos} dia(s) de ponto, ` +
          `${freelancesNovos} freelance(s) e ${confirmacoesNovas} conferência(s) de holerite. ` +
          'O que já existia não foi duplicado.',
      )
    } catch {
      aoErrar('Não consegui importar o backup neste aparelho.')
    } finally {
      setOcupado(false)
      if (arquivoRef.current) arquivoRef.current.value = ''
    }
  }

  return (
    <div className="mt-5 border-t border-hairline pt-4">
      <h4 className="font-display text-base font-semibold text-ink">Trazer dados</h4>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl bg-surface-2/70 p-4">
          <p className="text-sm font-semibold text-ink">Lançar dezembro rápido</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Dias 21, 22, 23, 28, 29 e 30/12/2026, jornada {ajustes.horaEntrada}–{ajustes.horaSaida} com almoço
            12:00–{somarHorasNaHora('12:00', (ajustes.almocoMin || 60) / 60)}. Só cria os que ainda não existem
            ({faltamDezembro.length} faltando).
          </p>
          <div className="mt-3 flex items-end gap-2">
            <div className="w-32">
              <CampoNumero rotulo="Extras por dia" sufixo="h" valor={extrasPorDia} aoMudar={setExtrasPorDia} />
            </div>
            <Button disabled={ocupado} onClick={lancarDezembro}>
              Lançar dezembro
            </Button>
          </div>
        </div>
        <div className="rounded-2xl bg-surface-2/70 p-4">
          <p className="text-sm font-semibold text-ink">Freelances de dezembro</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Maria Filó (14/12, R$ 80) e Millone's (16 e 18/12, R$ 100; 19/12, R$ 120), já pagos e
            sem duplicar. Depois edite cada um para preencher transporte e alimentação.
          </p>
          <div className="mt-3">
            <Button
              variant="secondary"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true)
                try {
                  const chave = (f: Freelance) => `${f.data}|${f.cliente}|${f.valor}`
                  const existentes = new Set(freelances.map(chave))
                  const novos = FREELANCES_DEZEMBRO_2026.filter((f) => !existentes.has(chave(f)))
                  if (novos.length) await db.freelances.bulkAdd(novos)
                  aoAvisar(
                    novos.length
                      ? `${novos.length} freelance(s) de dezembro carregado(s).`
                      : 'Os freelances de dezembro já estão aqui. Nada foi duplicado.',
                  )
                } catch {
                  aoErrar('Não consegui carregar os freelances de dezembro.')
                } finally {
                  setOcupado(false)
                }
              }}
            >
              Carregar freelances de dezembro
            </Button>
          </div>
        </div>
        <div className="rounded-2xl bg-surface-2/70 p-4">
          <p className="text-sm font-semibold text-ink">Importar backup do app antigo</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Arquivo JSON exportado pelo controle de ponto independente: ajustes, dias, freelances e conferências
            entram sem duplicar o que já existe.
          </p>
          <input
            ref={arquivoRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Arquivo de backup do app de ponto antigo"
            onChange={(e) => {
              const arquivo = e.target.files?.[0]
              if (arquivo) void importarArquivo(arquivo)
            }}
          />
          <div className="mt-3">
            <Button variant="secondary" disabled={ocupado} onClick={() => arquivoRef.current?.click()}>
              {ocupado ? 'Aguarde…' : 'Escolher arquivo JSON'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
