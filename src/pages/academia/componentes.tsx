import { useEffect, useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Button, Card } from '../../components/ui'
import { Selo } from '../nova/comum'
import { formatBRL } from '../../domain/format'
import type { PerguntaQuiz } from '../../domain/academiaConteudo'
import { compararDiagnosticos } from '../../domain/academiaPersonalizada'
import {
  fmtDias,
  fmtMoeda,
  fmtNota,
  fmtPct,
  fmtQuantidade,
  numeroOuNull,
  type AcademiaDados,
} from './dados'

export type Tom = 'good' | 'warn' | 'bad' | 'neutro'

export function tomDaSaude(saude: string | undefined): Tom {
  if (saude === 'verde') return 'good'
  if (saude === 'amarelo') return 'warn'
  if (saude === 'vermelho') return 'bad'
  return 'neutro'
}

/**
 * Folha de aula: no celular sobe de baixo com o botão Fechar embaixo (perto do
 * dedão); no computador vira modal central com o X no canto.
 */
export function Folha({
  titulo,
  fechar,
  children,
}: {
  titulo: string
  fechar: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar()
    }
    document.addEventListener('keydown', aoTeclar)
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', aoTeclar)
      document.body.style.overflow = overflowAnterior
    }
  }, [fechar])

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:overflow-y-auto sm:px-4 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={fechar}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-3xl border border-hairline bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
          <h3 className="font-display text-xl font-bold leading-snug text-ink">{titulo}</h3>
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar"
            className="hidden shrink-0 rounded-md p-1 text-ink-secondary hover:bg-surface-2 sm:block"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">{children}</div>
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

export function BarraProgresso({ percentual, rotulo }: { percentual: number; rotulo: string }) {
  const pct = Math.min(100, Math.max(0, Math.round(percentual)))
  return (
    <div
      className="h-2.5 overflow-hidden rounded-full bg-surface-2"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={rotulo}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-[var(--c-lime)] to-[var(--c-accent)] transition-[width] duration-500 motion-reduce:transition-none"
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

export function SeloStatus({ concluida, emAndamento }: { concluida: boolean; emAndamento?: boolean }) {
  if (concluida) return <Selo tom="good">✓ Concluída</Selo>
  if (emAndamento) return <Selo tom="warn">Em andamento</Selo>
  return <Selo tom="neutro">Não começou</Selo>
}

/** Grade de números da família (resumo da casa) — só mostra o que existe. */
export function GradeNumerosCasa({ dados }: { dados: AcademiaDados }) {
  const r = dados.resumo
  if (!r) return null
  const itens: { rotulo: string; valor: string; detalhe?: string }[] = []
  const empurra = (rotulo: string, valor: string, detalhe?: string) => {
    if (valor !== '—') itens.push({ rotulo, valor, detalhe })
  }
  empurra('Livre por dia', fmtMoeda(r.livrePorDia), 'sem quebrar o mês')
  empurra('Fôlego guardado', fmtDias(r.folegoDias), 'de custo essencial')
  empurra('Fôlego se as contas subirem 25%', fmtDias(r.folegoContas25Dias))
  empurra('Resultado do mês', fmtMoeda(r.resultadoMes), 'receita − despesa')
  empurra('Receita do mês', fmtMoeda(r.receitaMes))
  empurra('Despesa do mês', fmtMoeda(r.despesaMes))
  if (numeroOuNull(r.vencidasQtd) != null) {
    itens.push({
      rotulo: 'Contas vencidas',
      valor: fmtQuantidade(r.vencidasQtd),
      detalhe: numeroOuNull(r.vencidasValor) ? fmtMoeda(r.vencidasValor) : undefined,
    })
  }
  empurra('Fatura de cartão a caminho', fmtMoeda(r.faturaCartao))
  empurra('Orçamentos estourados', fmtQuantidade(r.orcamentosEstourados))
  empurra('Reserva de emergência', fmtPct(r.reservaPercentual), 'do alvo de reserva')
  empurra('Dívidas cadastradas', fmtMoeda(r.dividasTotal))
  empurra('Taxa de poupança', fmtPct(r.taxaPoupanca), 'da receita do mês que sobrou')
  empurra('Renda de referência', fmtMoeda(r.rendaReferencia))
  if (itens.length === 0) return null
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
      {itens.map((item) => (
        <div key={item.rotulo} className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
          <dt className="text-xs text-ink-secondary">{item.rotulo}</dt>
          <dd className="numero-grande mt-0.5 text-lg font-bold text-ink">{item.valor}</dd>
          {item.detalhe && <dd className="text-xs text-ink-muted">{item.detalhe}</dd>}
        </div>
      ))}
    </dl>
  )
}

/**
 * Hero do diagnóstico da casa: nota, faixa, motivos, comparação com o
 * diagnóstico anterior e botão para guardar a foto de hoje.
 */
export function HeroDiagnostico({ dados, comNumeros = true }: { dados: AcademiaDados; comNumeros?: boolean }) {
  const { resumo, diagnostico, diagnosticoAnterior, diagnosticoSalvoHoje } = dados
  const [salvando, setSalvando] = useState(false)
  const comparacao = useMemo(() => {
    if (!diagnostico) return null
    try {
      return compararDiagnosticos(diagnosticoAnterior, diagnostico)
    } catch {
      return null
    }
  }, [diagnosticoAnterior, diagnostico])

  if (!resumo || !diagnostico) return null
  const tom = tomDaSaude(resumo.saude)
  const motivos = diagnostico.motivos?.length ? diagnostico.motivos : resumo.motivos

  async function salvar() {
    setSalvando(true)
    try {
      await dados.salvarDiagnosticoDeHoje()
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card className="hero-relatorio animar-subir animar-subir-1" data-tom={tom === 'neutro' ? 'good' : tom}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink-secondary">Nota da casa hoje</p>
          <p className="numero-grande mt-1 text-6xl font-extrabold sm:text-7xl">{fmtNota(diagnostico.nota)}</p>
          <p className="mt-2 text-base font-semibold text-ink">{diagnostico.faixa}</p>
        </div>
        <Selo tom={tom}>
          {resumo.saude === 'verde'
            ? 'Casa no verde'
            : resumo.saude === 'amarelo'
              ? 'Casa no amarelo'
              : resumo.saude === 'vermelho'
                ? 'Casa no vermelho'
                : 'Sem dados ainda'}
        </Selo>
      </div>

      {motivos && motivos.length > 0 && (
        <ul className="mt-4 list-inside list-disc space-y-1 text-sm text-ink-secondary">
          {motivos.map((motivo) => (
            <li key={motivo}>{motivo}</li>
          ))}
        </ul>
      )}

      {diagnostico.proximoPasso && (
        <p className="mt-4 text-sm text-ink-secondary">
          <strong className="text-ink">Próximo passo:</strong> {diagnostico.proximoPasso}
        </p>
      )}

      {comparacao && (
        <p className="mt-3 text-sm text-ink-secondary" aria-live="polite">
          <strong className="text-ink">
            {diagnosticoAnterior ? 'Comparando com o diagnóstico anterior:' : 'Primeira foto da casa:'}
          </strong>{' '}
          {comparacao}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={salvar} disabled={salvando || diagnosticoSalvoHoje}>
          {diagnosticoSalvoHoje ? '✓ Diagnóstico de hoje salvo' : salvando ? 'Salvando…' : 'Salvar diagnóstico de hoje'}
        </Button>
        {diagnosticoSalvoHoje && (
          <span className="text-xs text-ink-secondary">
            Guardado. Quando você voltar, comparamos com esta foto.
          </span>
        )}
      </div>

      {comNumeros && (
        <div className="mt-5">
          <GradeNumerosCasa dados={dados} />
          <p className="mt-3 text-xs text-ink-muted">
            Conta aberta: esses números vêm dos seus lançamentos reais deste aparelho (sincronizados quando você está
            logado), não de exemplos.
          </p>
        </div>
      )}
    </Card>
  )
}

/** Estado honesto quando a casa ainda não tem dados para personalizar. */
export function SemDadosCasa({ aoAprenderDoZero }: { aoAprenderDoZero?: () => void }) {
  return (
    <Card className="animar-subir animar-subir-1">
      <p className="font-display text-xl font-bold text-ink">Ainda não dá para usar os números da sua casa</p>
      <p className="mt-2 max-w-xl text-sm text-ink-secondary">
        Importe o extrato ou lance seus gastos para a aula usar seus números. Sem lançamento nenhum, qualquer nota ou
        conselho seria chute — e aqui a gente não chuta com o seu dinheiro.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          to="/importar"
          className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2.5 text-sm font-semibold text-white"
        >
          Importar extrato
        </Link>
        <Link
          to="/lancamentos"
          className="rounded-xl bg-surface-2 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-hairline-strong/40"
        >
          Lançar gastos
        </Link>
        {aoAprenderDoZero && (
          <button
            type="button"
            onClick={aoAprenderDoZero}
            className="rounded-xl bg-surface-2 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-hairline-strong/40"
          >
            Enquanto isso, aprender do zero →
          </button>
        )}
      </div>
    </Card>
  )
}

function fmtValorSlider(rotuloValor: string, valor: number): string {
  const rotulo = rotuloValor.toLowerCase()
  if (rotulo.includes('r$') || rotulo.includes('valor') || rotulo.includes('reais')) return formatBRL(valor)
  if (rotulo.includes('%') || rotulo.includes('porcento') || rotulo.includes('percentual')) return `${valor}%`
  if (rotulo.includes('dia')) return `${Math.round(valor)} dia(s)`
  if (rotulo.includes('mês') || rotulo.includes('mes')) return `${Math.round(valor)} mês(es)`
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}

/** Simulador interativo de uma aula da casa (slider + resultado do domínio). */
export function SimuladorSlider({
  titulo,
  rotuloValor,
  valorInicial,
  min,
  max,
  passo,
  calcular,
}: {
  titulo: string
  rotuloValor: string
  valorInicial: number
  min: number
  max: number
  passo: number
  calcular: (valor: number) => { titulo: string; texto: string }
}) {
  const [valor, setValor] = useState(() => Math.min(max, Math.max(min, valorInicial)))
  const idSlider = useId()
  const resultado = useMemo(() => {
    try {
      return calcular(valor)
    } catch {
      return null
    }
  }, [valor, calcular])

  return (
    <section className="rounded-2xl border border-hairline bg-surface-2/60 p-4" aria-label={titulo}>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Simule com os seus números</p>
      <h4 className="font-display mt-1 text-base font-semibold text-ink">{titulo}</h4>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor={idSlider} className="text-sm text-ink-secondary">
          {rotuloValor}
        </label>
        <span className="numero-grande text-2xl font-extrabold text-ink">{fmtValorSlider(rotuloValor, valor)}</span>
      </div>
      <input
        id={idSlider}
        type="range"
        min={min}
        max={max}
        step={passo}
        value={valor}
        onChange={(e) => setValor(Number(e.target.value))}
        className="mt-2 w-full accent-[var(--c-accent)]"
        aria-label={rotuloValor}
      />
      <div className="flex justify-between text-xs text-ink-muted">
        <span>{fmtValorSlider(rotuloValor, min)}</span>
        <span>{fmtValorSlider(rotuloValor, max)}</span>
      </div>
      {resultado && (
        <div className="mt-3 border-t border-hairline pt-3" aria-live="polite">
          <p className="text-sm font-semibold text-ink">{resultado.titulo}</p>
          <p className="mt-1 text-sm text-ink-secondary">{resultado.texto}</p>
        </div>
      )}
    </section>
  )
}

/** Quiz de fixação com correção e explicação de cada pergunta. */
export function Quiz({
  perguntas,
  aoVerificar,
}: {
  perguntas: PerguntaQuiz[]
  aoVerificar: (acertos: number, total: number) => void
}) {
  const [respostas, setRespostas] = useState<(number | null)[]>(() => perguntas.map(() => null))
  const [verificado, setVerificado] = useState(false)
  const todasRespondidas = respostas.every((r) => r != null)
  const acertos = respostas.filter((r, i) => r === perguntas[i].respostaCorreta).length

  function verificar() {
    setVerificado(true)
    aoVerificar(acertos, perguntas.length)
  }

  function reiniciar() {
    setRespostas(perguntas.map(() => null))
    setVerificado(false)
  }

  return (
    <section className="border-t border-hairline pt-4" aria-label="Quiz de fixação">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
        Quiz de fixação · {perguntas.length} pergunta(s)
      </p>
      <div className="mt-3 space-y-4">
        {perguntas.map((pergunta, i) => (
          <div key={i}>
            <p className="mb-2 text-sm font-medium text-ink">
              {i + 1}. {pergunta.pergunta}
            </p>
            <div className="space-y-1.5">
              {pergunta.opcoes.map((opcao, j) => {
                const selecionada = respostas[i] === j
                const correta = j === pergunta.respostaCorreta
                return (
                  <button
                    key={j}
                    type="button"
                    disabled={verificado}
                    onClick={() => setRespostas((r) => r.map((v, idx) => (idx === i ? j : v)))}
                    className={clsx(
                      'block w-full rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                      verificado
                        ? correta
                          ? 'border-[var(--c-good)] bg-[var(--c-good-soft)] text-ink'
                          : selecionada
                            ? 'border-[var(--c-bad)] bg-[var(--c-bad-soft)] text-ink'
                            : 'border-hairline text-ink-secondary'
                        : selecionada
                          ? 'border-accent bg-accent-soft text-ink'
                          : 'border-hairline text-ink-secondary hover:bg-surface-2',
                    )}
                    aria-pressed={selecionada}
                  >
                    {verificado && correta ? '✓ ' : verificado && selecionada ? '✕ ' : ''}
                    {opcao}
                  </button>
                )
              })}
            </div>
            {verificado && pergunta.explicacao && (
              <p className="mt-1.5 text-sm text-ink-secondary">{pergunta.explicacao}</p>
            )}
          </div>
        ))}
      </div>
      {!verificado ? (
        <Button variant="secondary" disabled={!todasRespondidas} onClick={verificar} className="mt-4">
          {todasRespondidas ? 'Verificar respostas' : 'Responda tudo para verificar'}
        </Button>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3" aria-live="polite">
          <p className="text-sm font-semibold text-ink">
            Você acertou {acertos} de {perguntas.length}.
          </p>
          <Button variant="secondary" onClick={reiniciar}>
            Tentar de novo
          </Button>
        </div>
      )}
    </section>
  )
}
