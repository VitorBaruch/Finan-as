import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { Button } from './ui'
import {
  atualizarEstadoApresentacao,
  useEstadoApresentacao,
} from '../cloud/preferenciasApresentacao'
import { passosTourParaPerfil } from '../domain/apresentacao'

/**
 * Tour guiado opcional nas telas reais: navega de verdade, destaca o
 * elemento da vez e explica em linguagem simples. Cartão embaixo no
 * celular (alcance do dedão), sair quando quiser, retoma de onde
 * parou. Nunca abre sozinho: só por convite (apresentação, checklist,
 * Configurações, busca rápida).
 */

const EVENTO_ABRIR_TOUR = 'financas-familia:abrir-tour'

export function abrirTour() {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_TOUR))
}

export function TourGuiado() {
  const estado = useEstadoApresentacao()
  const navegar = useNavigate()
  const local = useLocation()
  const [aberto, setAberto] = useState(false)
  const [indice, setIndice] = useState(0)
  const [retangulo, setRetangulo] = useState<DOMRect | null>(null)
  const passos = passosTourParaPerfil(estado?.perfil)
  const passo = passos[Math.min(indice, passos.length - 1)]

  useEffect(() => {
    const abrir = () => {
      const salvo = estado?.tour
      setIndice(
        salvo?.situacao === 'em-andamento'
          ? Math.min(salvo.passoAtual, passos.length - 1)
          : 0,
      )
      setAberto(true)
    }
    window.addEventListener(EVENTO_ABRIR_TOUR, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR_TOUR, abrir)
  }, [estado?.tour, passos.length])

  // Navega para a rota do passo e destaca o elemento quando ele existe.
  useEffect(() => {
    if (!aberto || !passo) return
    if (local.pathname !== passo.rota) {
      navegar(passo.rota)
      return
    }
    let cancelado = false
    let tentativas = 0
    const destacar = () => {
      if (cancelado) return
      const el = document.querySelector(passo.seletor)
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        window.setTimeout(() => {
          if (!cancelado) setRetangulo(el.getBoundingClientRect())
        }, 350)
      } else if (tentativas++ < 20) {
        window.setTimeout(destacar, 150)
      } else {
        setRetangulo(null)
      }
    }
    const inicio = window.setTimeout(destacar, 120)
    const aoRolar = () => {
      const el = document.querySelector(passo.seletor)
      if (el) setRetangulo(el.getBoundingClientRect())
    }
    window.addEventListener('scroll', aoRolar, true)
    window.addEventListener('resize', aoRolar)
    return () => {
      cancelado = true
      window.clearTimeout(inicio)
      window.removeEventListener('scroll', aoRolar, true)
      window.removeEventListener('resize', aoRolar)
    }
  }, [aberto, passo, local.pathname, navegar])

  const salvarTour = useCallback(
    (situacao: 'em-andamento' | 'feito' | 'pulado', passoAtual: number) => {
      void atualizarEstadoApresentacao((atual) => ({
        ...atual,
        tour: { situacao, passoAtual },
        passos:
          situacao === 'feito' ? { ...atual.passos, tour: 'feito' as const } : atual.passos,
      }))
    },
    [],
  )

  const fechar = useCallback(
    (situacao: 'em-andamento' | 'feito' | 'pulado') => {
      salvarTour(situacao, indice)
      setAberto(false)
      setRetangulo(null)
    },
    [indice, salvarTour],
  )

  useEffect(() => {
    if (!aberto) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar('em-andamento')
      if (e.key === 'ArrowRight' && indice < passos.length - 1) {
        setIndice(indice + 1)
        salvarTour('em-andamento', indice + 1)
      }
      if (e.key === 'ArrowLeft' && indice > 0) setIndice(indice - 1)
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aberto, fechar, indice, passos.length, salvarTour])

  if (!aberto || !passo) return null
  const ultimo = indice === passos.length - 1

  return (
    <div className="pointer-events-none fixed inset-0 z-[65]" role="dialog" aria-modal="false" aria-label="Passeio guiado pelo app">
      {retangulo && (
        <div
          aria-hidden="true"
          className="absolute rounded-3xl border-[3px] border-[#db2777] shadow-[0_0_0_9999px_rgba(20,8,40,0.45)] transition-all duration-300"
          style={{
            left: Math.max(4, retangulo.left - 6),
            top: Math.max(4, retangulo.top - 6),
            width: retangulo.width + 12,
            height: retangulo.height + 12,
          }}
        />
      )}
      <div
        className="pointer-events-auto absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] mx-auto max-w-xl rounded-3xl border border-hairline bg-surface/97 p-4 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[26rem]"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Passeio guiado · {indice + 1} de {passos.length}
          </p>
          <button
            type="button"
            onClick={() => fechar('pulado')}
            className="rounded-lg px-2 py-1 text-sm font-semibold text-ink-muted hover:text-ink"
          >
            Sair do passeio
          </button>
        </div>
        <div className="mt-2 flex gap-1.5" aria-hidden="true">
          {passos.map((p, i) => (
            <span
              key={p.id}
              className={clsx(
                'h-1.5 flex-1 rounded-full',
                i <= indice ? 'bg-gradient-to-r from-[#6d28d9] to-[#db2777]' : 'bg-surface-2',
              )}
            />
          ))}
        </div>
        <h3 className="mt-3 font-display text-xl font-bold text-ink">{passo.titulo}</h3>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{passo.texto}</p>
        <div className="mt-4 flex gap-2">
          <Button
            variant="secondary"
            disabled={indice === 0}
            onClick={() => setIndice(indice - 1)}
            className="min-h-12 flex-1"
          >
            Voltar
          </Button>
          {ultimo ? (
            <Button onClick={() => fechar('feito')} className="min-h-12 flex-[2]">
              Terminar e usar
            </Button>
          ) : (
            <Button
              onClick={() => {
                setIndice(indice + 1)
                salvarTour('em-andamento', indice + 1)
              }}
              className="min-h-12 flex-[2]"
            >
              Próximo
            </Button>
          )}
        </div>
        <button
          type="button"
          onClick={() => fechar('em-andamento')}
          className="mt-2 w-full rounded-xl py-1.5 text-sm font-medium text-ink-muted underline-offset-2 hover:underline"
        >
          Continuar depois, de onde parei
        </button>
      </div>
    </div>
  )
}
