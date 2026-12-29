import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Button, Card } from './ui'
import { abrirApresentacao, useFatosPassos } from './Apresentacao'
import { abrirTour } from './TourGuiado'
import { abrirPrimeiraVitoria } from './PrimeiraVitoria'
import {
  atualizarEstadoApresentacao,
  useEstadoApresentacao,
} from '../cloud/preferenciasApresentacao'
import {
  deveMostrarChecklist,
  marcarPasso,
  progressoPassos,
  resolverPassos,
} from '../domain/apresentacao'

const CHAVE_RECOLHIDO = 'financas-familiares:primeiros-passos-recolhido'

/**
 * Checklist de primeiros passos, só na tela Hoje e depois do hero,
 * recolhível e recolhido por padrão: progresso e próximo passo numa
 * linha, sem empurrar o destaque da aba. Só aparece para quem passou
 * pela apresentação e ainda tem passo pendente; some quando tudo
 * resolve ou quando a pessoa dispensa. Quem já usava o app não vê.
 */
export function PrimeirosPassosCard() {
  const estado = useEstadoApresentacao()
  const { fatos, carregando } = useFatosPassos()
  const [recolhido, setRecolhido] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_RECOLHIDO) !== 'aberto'
    } catch {
      return true
    }
  })
  function alternar() {
    setRecolhido((atual) => {
      try {
        localStorage.setItem(CHAVE_RECOLHIDO, atual ? 'aberto' : 'recolhido')
      } catch {
        // vale só nesta visita
      }
      return !atual
    })
  }
  const passos = useMemo(
    () => (estado ? resolverPassos(estado, fatos) : []),
    [estado, fatos],
  )
  if (carregando || !deveMostrarChecklist(estado, passos)) return null
  const progresso = progressoPassos(passos)
  const pendentes = passos.filter((p) => p.situacao === 'pendente')

  const proximo = pendentes[0]

  return (
    <Card className="animar-subir animar-subir-1 mt-4" aria-label="Primeiros passos">
      <button
        type="button"
        onClick={alternar}
        aria-expanded={!recolhido}
        className="flex w-full flex-wrap items-center justify-between gap-3 text-left"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Primeiros passos
          </p>
          <h3 className="mt-1 font-display text-lg font-semibold text-ink">
            Deixando a casa pronta: {progresso.resolvidos} de {progresso.total}
          </h3>
          {recolhido && proximo && (
            <p className="mt-0.5 truncate text-sm text-ink-secondary">
              Próximo: {proximo.titulo}
            </p>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <span className="font-display text-lg font-bold text-accent">{progresso.percentual}%</span>
          <span aria-hidden="true" className="text-ink-muted">
            {recolhido ? '▾' : '▴'}
          </span>
        </span>
      </button>
      {!recolhido && (
        <>
      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={progresso.percentual}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progresso dos primeiros passos"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#65a30d] via-[#a3e635] to-[#6d28d9] transition-all"
          style={{ width: `${progresso.percentual}%` }}
        />
      </div>

      <ul className="mt-3 grid gap-2">
        {passos.map((passo) => (
          <li key={passo.id} className="flex items-center gap-3 text-sm">
            <span
              aria-hidden="true"
              className={clsx(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                passo.situacao === 'feito'
                  ? 'bg-[#65a30d] text-white'
                  : passo.situacao === 'pulado'
                    ? 'bg-surface-2 text-ink-muted'
                    : 'bg-accent-soft text-accent',
              )}
            >
              {passo.situacao === 'feito' ? '✓' : passo.situacao === 'pulado' ? '–' : '•'}
            </span>
            <span
              className={clsx(
                'min-w-0 flex-1',
                passo.situacao === 'pendente' ? 'font-medium text-ink' : 'text-ink-muted',
              )}
            >
              {passo.titulo}
            </span>
            {passo.situacao === 'pendente' && (
              <>
                {passo.id === 'tour' ? (
                  <button
                    type="button"
                    onClick={abrirTour}
                    className="shrink-0 font-semibold text-accent underline-offset-2 hover:underline"
                  >
                    {passo.rotuloAcao}
                  </button>
                ) : (
                  <Link
                    to={passo.rota}
                    className="shrink-0 font-semibold text-accent underline-offset-2 hover:underline"
                  >
                    {passo.rotuloAcao}
                  </Link>
                )}
                <button
                  type="button"
                  className="shrink-0 text-ink-muted underline-offset-2 hover:underline"
                  onClick={() =>
                    atualizarEstadoApresentacao((atual) => marcarPasso(atual, passo.id, 'pulado'))
                  }
                >
                  Pular
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={abrirPrimeiraVitoria}>
          Primeira vitória em 2 minutos
        </Button>
        <Button variant="secondary" onClick={abrirApresentacao}>
          Ver apresentação
        </Button>
        <Button variant="secondary" onClick={abrirTour}>
          Passeio guiado
        </Button>
        {pendentes.length > 0 && (
          <button
            type="button"
            className="rounded-xl px-3 py-2 text-sm font-medium text-ink-muted underline-offset-2 hover:underline"
            onClick={() =>
              atualizarEstadoApresentacao((atual) => ({
                ...atual,
                checklistDispensado: true,
              }))
            }
          >
            Não mostrar este checklist
          </button>
        )}
      </div>
        </>
      )}
    </Card>
  )
}
