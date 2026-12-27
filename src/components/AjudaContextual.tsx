import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  atualizarEstadoApresentacao,
  useEstadoApresentacao,
} from '../cloud/preferenciasApresentacao'
import { ajudaDaRota, marcarAjudaVista, pulsoAjudaVisivel } from '../domain/apresentacao'
import { abrirTour } from './TourGuiado'

/**
 * Ajuda da tela sem poluir: um "?" discreto ao lado do título.
 * Nada de faixa no topo empurrando o card de destaque para baixo —
 * o hero é a primeira coisa ao abrir cada aba. Quem está chegando
 * vê um pulso único no "?" na primeira visita à tela; tocar abre
 * uma folha com o que a tela é, o primeiro passo e o passeio.
 */
export function BotaoAjudaTela() {
  const local = useLocation()
  const estado = useEstadoApresentacao()
  const [aberta, setAberta] = useState(false)
  const ajuda = ajudaDaRota(local.pathname)
  const pulso = ajuda ? pulsoAjudaVisivel(estado, ajuda.id) : false

  // O pulso aparece uma única vez: depois de mostrar, marca como
  // vista para não voltar nas próximas visitas à tela.
  useEffect(() => {
    if (!ajuda || !pulso) return
    const t = setTimeout(() => {
      atualizarEstadoApresentacao((atual) => marcarAjudaVista(atual, ajuda.id))
    }, 3000)
    return () => clearTimeout(t)
  }, [ajuda, pulso])

  useEffect(() => {
    if (!aberta) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberta(false)
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aberta])

  if (!ajuda) return null

  function abrir() {
    atualizarEstadoApresentacao((atual) => marcarAjudaVista(atual, ajuda!.id))
    setAberta(true)
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        aria-label={`Ajuda: o que é a tela ${ajuda.titulo}`}
        title="O que é esta tela?"
        className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hairline-strong text-sm font-bold text-ink-muted transition hover:border-accent hover:text-accent"
      >
        {pulso && (
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-ping rounded-full bg-accent/30 [animation-iteration-count:3]"
          />
        )}
        <span aria-hidden="true" className="relative">
          ?
        </span>
      </button>

      {aberta && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Ajuda: ${ajuda.titulo}`}>
          <button
            type="button"
            aria-label="Fechar ajuda"
            className="absolute inset-0 bg-black/40"
            onClick={() => setAberta(false)}
          />
          <div className="animar-subir relative w-full max-w-md rounded-t-3xl bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl sm:pb-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Ajuda da tela</p>
            <h3 className="mt-1 font-display text-xl font-semibold text-ink">{ajuda.titulo}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{ajuda.oQueE}</p>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              <strong className="font-semibold text-ink">Primeiro passo:</strong> {ajuda.primeiroPasso}
            </p>
            <button
              type="button"
              onClick={() => {
                setAberta(false)
                abrirTour()
              }}
              className="mt-4 w-full rounded-xl bg-accent-soft px-4 py-2.5 text-sm font-semibold text-accent transition hover:brightness-95"
            >
              Ver o passeio guiado
            </button>
            <button
              type="button"
              onClick={() => setAberta(false)}
              className="mt-2 w-full rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-3 text-sm font-semibold text-white"
            >
              Entendi, fechar
            </button>
          </div>
        </div>
      )}
    </>
  )
}
