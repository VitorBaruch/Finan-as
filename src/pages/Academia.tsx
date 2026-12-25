import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db/db'
import { AULAS, type Aula, type PerguntaQuiz } from '../domain/academiaConteudo'
import { obterMissaoCfo, type MissaoCfo } from '../domain/academiaMissoes'
import { calcularSelosCfo } from '../domain/academiaSelos'
import { useNivelSaudeFinanceira } from '../hooks/useNivelSaudeFinanceira'
import { Button, Card, PageHeader } from '../components/ui'
import clsx from 'clsx'

const COR_NIVEL_BADGE: Record<1 | 2 | 3, string> = {
  1: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
  2: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  3: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
}

export default function Academia() {
  const nivelInfo = useNivelSaudeFinanceira()
  const aulasConcluidas = useLiveQuery(() => db.cfoAulas.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const metas = useLiveQuery(() => db.metas.toArray(), [])
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), [])
  const itensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const simulacoesSalvas = useLiveQuery(() => db.cfoSimulacoes.toArray(), [])
  const [aulaAberta, setAulaAberta] = useState<string | null>(null)

  const slugsConcluidos = new Set((aulasConcluidas ?? []).map((a) => a.slug))
  const totalConcluidas = slugsConcluidos.size
  const percentualProgresso = Math.round((totalConcluidas / AULAS.length) * 100)
  const xpTotal = (aulasConcluidas ?? []).reduce((acc, a) => acc + (a.pontosXp ?? 0), 0)
  const selos = calcularSelosCfo(slugsConcluidos)

  const dadosProntos = contas && lancamentos && metas && orcamentos && itensPatrimoniais && simulacoesSalvas
  const contextoMissoes = dadosProntos
    ? { contas, lancamentos, metas, orcamentos, itensPatrimoniais, simulacoesSalvas, nivelAtual: nivelInfo?.resultado.nivel ?? null }
    : null

  async function alternarConcluida(slug: string) {
    // Lê e escreve dentro da mesma transação (em vez de confiar no `aulasConcluidas` já carregado em memória)
    // pra não duplicar o registro se o usuário clicar duas vezes rápido antes do React re-renderizar.
    await db.transaction('rw', db.cfoAulas, async () => {
      const existentes = await db.cfoAulas.where('slug').equals(slug).toArray()
      if (existentes.length > 0) {
        await db.cfoAulas.bulkDelete(existentes.map((a) => a.id!))
      } else {
        await db.cfoAulas.add({ slug, concluidaEm: new Date().toISOString() })
      }
    })
  }

  async function registrarXpQuiz(slug: string, pontosGanhos: number) {
    // Terminar o quiz marca a aula como concluída (se ainda não estava) e guarda a melhor pontuação já obtida —
    // tentar de novo nunca derruba o XP conquistado antes.
    await db.transaction('rw', db.cfoAulas, async () => {
      const existentes = await db.cfoAulas.where('slug').equals(slug).toArray()
      if (existentes.length > 0) {
        const melhor = Math.max(existentes[0].pontosXp ?? 0, pontosGanhos)
        await db.cfoAulas.update(existentes[0].id!, { pontosXp: melhor })
        if (existentes.length > 1) await db.cfoAulas.bulkDelete(existentes.slice(1).map((a) => a.id!))
      } else {
        await db.cfoAulas.add({ slug, concluidaEm: new Date().toISOString(), pontosXp: pontosGanhos })
      }
    })
  }

  return (
    <div>
      <PageHeader
        title="Academia CFO"
        subtitle={`Trilha curta de educação financeira — ${totalConcluidas} de ${AULAS.length} aulas concluídas.`}
      />

      <Card className="mb-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">Progresso da trilha</h3>
          <span className="text-xs font-medium text-ink-secondary">
            {totalConcluidas} de {AULAS.length} módulos — {percentualProgresso}% · {xpTotal} XP
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
          <div className="h-2 rounded-full bg-accent transition-all" style={{ width: `${percentualProgresso}%` }} />
        </div>
      </Card>

      <Card className="mb-6">
        <h3 className="mb-3 text-sm font-semibold text-ink">Selos de conquista</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {selos.map((selo) => (
            <div
              key={selo.id}
              className={clsx(
                'rounded-lg border p-3',
                selo.conquistado ? 'border-accent bg-accent-soft' : 'border-hairline opacity-50',
              )}
            >
              <p className="text-sm font-semibold text-ink">
                {selo.conquistado ? '🏅' : '🔒'} {selo.titulo}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">{selo.descricao}</p>
            </div>
          ))}
        </div>
      </Card>

      {nivelInfo && (
        <p className="mb-4 text-xs text-ink-secondary">
          Seu nível atual é <strong>{nivelInfo.resultado.nivel} — {nivelInfo.resultado.rotulo}</strong>. As aulas com o
          selo colorido são as mais relevantes pro seu momento agora, mas todas ficam sempre disponíveis.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {AULAS.map((aula) => (
          <CardAula
            key={aula.slug}
            aula={aula}
            concluida={slugsConcluidos.has(aula.slug)}
            aberta={aulaAberta === aula.slug}
            destacada={nivelInfo?.resultado.nivel === aula.nivelRecomendado}
            missao={contextoMissoes ? obterMissaoCfo(aula.slug, contextoMissoes) : null}
            onToggleAberta={() => setAulaAberta(aulaAberta === aula.slug ? null : aula.slug)}
            onToggleConcluida={() => alternarConcluida(aula.slug)}
            onQuizFinalizado={(pontos) => registrarXpQuiz(aula.slug, pontos)}
          />
        ))}
      </div>
    </div>
  )
}

function CardAula({
  aula,
  concluida,
  aberta,
  destacada,
  missao,
  onToggleAberta,
  onToggleConcluida,
  onQuizFinalizado,
}: {
  aula: Aula
  concluida: boolean
  aberta: boolean
  destacada: boolean
  missao: MissaoCfo | null
  onToggleAberta: () => void
  onToggleConcluida: () => void
  onQuizFinalizado: (pontos: number) => void
}) {
  return (
    <Card className={clsx(concluida && 'opacity-70')}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <span
          className={clsx(
            'rounded-full px-2 py-0.5 text-xs font-medium',
            destacada ? COR_NIVEL_BADGE[aula.nivelRecomendado] : 'bg-surface-2 text-ink-muted',
          )}
        >
          Nível {aula.nivelRecomendado}
        </span>
        {concluida && <span className="text-xs font-medium text-[#0ca30c]">✓ Concluída</span>}
      </div>
      <h3 className="mb-1 text-sm font-semibold text-ink">{aula.titulo}</h3>
      <p className="mb-3 text-xs text-ink-secondary">{aula.resumo}</p>

      {aberta && (
        <div className="mb-3 space-y-2 border-t border-hairline pt-2">
          {aula.conteudo.map((paragrafo, i) => (
            <p key={i} className="text-xs text-ink-secondary">
              {paragrafo}
            </p>
          ))}

          {missao && <MissaoPratica missao={missao} />}
          {aula.quiz && <QuizAula perguntas={aula.quiz} onFinalizado={onQuizFinalizado} />}
        </div>
      )}

      <div className="flex gap-2">
        <Button variant="secondary" onClick={onToggleAberta} className="flex-1">
          {aberta ? 'Recolher' : 'Ler aula'}
        </Button>
        <Button variant={concluida ? 'secondary' : 'primary'} onClick={onToggleConcluida}>
          {concluida ? 'Desmarcar' : 'Concluir'}
        </Button>
      </div>
    </Card>
  )
}

function MissaoPratica({ missao }: { missao: MissaoCfo }) {
  return (
    <div
      className={clsx(
        'rounded-md border p-3',
        missao.resolvida
          ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30'
          : 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30',
      )}
    >
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
        {missao.resolvida ? 'Missão do CFO — em dia' : 'Missão do CFO'}
      </p>
      <p className="mb-2 text-xs text-ink-secondary">{missao.texto}</p>
      <Link to={missao.cta.to} className="text-xs font-medium text-accent hover:underline">
        {missao.cta.label} →
      </Link>
    </div>
  )
}

function QuizAula({ perguntas, onFinalizado }: { perguntas: PerguntaQuiz[]; onFinalizado: (pontos: number) => void }) {
  const [respostas, setRespostas] = useState<(number | null)[]>(() => perguntas.map(() => null))
  const [verificado, setVerificado] = useState(false)

  const todasRespondidas = respostas.every((r) => r != null)
  const acertos = respostas.filter((r, i) => r === perguntas[i].respostaCorreta).length

  function verificar() {
    setVerificado(true)
    onFinalizado(acertos * 10)
  }

  function reiniciar() {
    setRespostas(perguntas.map(() => null))
    setVerificado(false)
  }

  return (
    <div className="space-y-3 border-t border-hairline pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Quiz de fixação</p>
      {perguntas.map((pergunta, i) => (
        <div key={i}>
          <p className="mb-1 text-xs font-medium text-ink">
            {i + 1}. {pergunta.pergunta}
          </p>
          <div className="space-y-1">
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
                    'block w-full rounded-md border px-2 py-1 text-left text-xs transition-colors',
                    verificado
                      ? correta
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : selecionada
                          ? 'border-red-400 bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200'
                          : 'border-hairline text-ink-secondary'
                      : selecionada
                        ? 'border-accent bg-accent-soft text-ink'
                        : 'border-hairline text-ink-secondary hover:bg-surface-2',
                  )}
                >
                  {verificado && correta ? '✓ ' : verificado && selecionada ? '✕ ' : ''}
                  {opcao}
                </button>
              )
            })}
          </div>
          {verificado && <p className="mt-1 text-xs text-ink-secondary">{pergunta.explicacao}</p>}
        </div>
      ))}

      {!verificado ? (
        <Button variant="secondary" disabled={!todasRespondidas} onClick={verificar}>
          Verificar respostas
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs font-semibold text-ink">
            Você acertou {acertos} de {perguntas.length} — +{acertos * 10} XP
          </p>
          <Button variant="secondary" onClick={reiniciar}>
            Tentar de novo
          </Button>
        </div>
      )}
    </div>
  )
}
