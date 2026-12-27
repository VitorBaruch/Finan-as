import { useLocation } from 'react-router-dom'
import {
  atualizarEstadoApresentacao,
  useEstadoApresentacao,
} from '../cloud/preferenciasApresentacao'
import { ajudaDaRota, ajudaVisivel, dispensarAjuda } from '../domain/apresentacao'
import { abrirTour } from './TourGuiado'

/**
 * Ajuda contextual discreta nas telas principais: uma linha do que a
 * tela é e o primeiro passo, dispensável para sempre por tela. Só
 * aparece para quem passou pela apresentação — quem já usa o app não
 * recebe ajuda nova sozinho.
 */
export function AjudaContextual() {
  const local = useLocation()
  const estado = useEstadoApresentacao()
  const ajuda = ajudaDaRota(local.pathname)
  if (!ajuda || !ajudaVisivel(estado, ajuda.id)) return null

  return (
    <aside
      aria-label={`Ajuda: ${ajuda.titulo}`}
      className="animar-subir mb-4 flex items-start gap-3 rounded-3xl border border-accent/25 bg-accent-soft/60 px-4 py-3"
    >
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-white"
      >
        ?
      </span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed">
        <p className="text-ink">
          <strong className="font-semibold">{ajuda.titulo}.</strong> {ajuda.oQueE}
        </p>
        <p className="mt-0.5 text-ink-secondary">
          <strong className="font-semibold text-ink">Primeiro passo:</strong> {ajuda.primeiroPasso}{' '}
          <button
            type="button"
            onClick={abrirTour}
            className="font-semibold text-accent underline-offset-2 hover:underline"
          >
            Ver o passeio guiado
          </button>
        </p>
      </div>
      <button
        type="button"
        aria-label="Não mostrar esta ajuda de novo"
        onClick={() =>
          atualizarEstadoApresentacao((atual) => dispensarAjuda(atual, ajuda.id))
        }
        className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-ink-muted hover:text-ink"
      >
        Entendi
      </button>
    </aside>
  )
}
