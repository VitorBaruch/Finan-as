import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { Button } from './ui'
import {
  atualizarEstadoApresentacao,
  useEstadoApresentacao,
} from '../cloud/preferenciasApresentacao'
import { passosTourParaPerfil } from '../domain/apresentacao'
import {
  deslocamentoRolagemTour,
  posicionarCartaoTour,
  type Retangulo,
  type Tamanho,
} from '../domain/tourPosicao'

/**
 * Tour guiado opcional nas telas reais: navega de verdade, destaca o
 * elemento da vez e explica em linguagem simples. O cartão procura o
 * espaço livre ao redor do destaque para nunca tapá-lo: no PC fica
 * acima/abaixo/ao lado com seta apontando; no celular fica embaixo
 * (alcance do dedão) e o destaque rola para acima dele. Sair quando
 * quiser, retoma de onde parou. Nunca abre sozinho: só por convite
 * (apresentação, checklist, Configurações, busca rápida).
 */

const EVENTO_ABRIR_TOUR = 'financas-familia:abrir-tour'
/** Abaixo disto é celular: cartão embaixo. Igual ao breakpoint sm. */
const LARGURA_CELULAR = 640

export function abrirTour() {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_TOUR))
}

function tamanhoJanela(): Tamanho {
  return { largura: window.innerWidth, altura: window.innerHeight }
}

/** Elemento fixo (botão +, barra inferior) não muda com a rolagem. */
function estaFixo(el: Element): boolean {
  let atual: Element | null = el
  while (atual && atual !== document.body) {
    if (window.getComputedStyle(atual).position === 'fixed') return true
    atual = atual.parentElement
  }
  return false
}

export function TourGuiado() {
  const estado = useEstadoApresentacao()
  const navegar = useNavigate()
  const local = useLocation()
  const [aberto, setAberto] = useState(false)
  const [indice, setIndice] = useState(0)
  const [retangulo, setRetangulo] = useState<Retangulo | null>(null)
  const [janela, setJanela] = useState<Tamanho>(() =>
    typeof window === 'undefined' ? { largura: 1280, altura: 800 } : tamanhoJanela(),
  )
  const [tamanhoCartao, setTamanhoCartao] = useState<Tamanho>({ largura: 304, altura: 216 })
  const cartaoRef = useRef<HTMLDivElement | null>(null)
  const passos = passosTourParaPerfil(estado?.perfil)
  const passo = passos[Math.min(indice, passos.length - 1)]
  const celular = janela.largura < LARGURA_CELULAR

  useEffect(() => {
    const abrir = () => {
      const salvo = estado?.tour
      setIndice(
        salvo?.situacao === 'em-andamento'
          ? Math.min(salvo.passoAtual, passos.length - 1)
          : 0,
      )
      setJanela(tamanhoJanela())
      setAberto(true)
    }
    window.addEventListener(EVENTO_ABRIR_TOUR, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR_TOUR, abrir)
  }, [estado?.tour, passos.length])

  // Mede o cartão de verdade para posicionar sem tapar o destaque.
  useEffect(() => {
    const el = cartaoRef.current
    if (!aberto || !el) return
    const medir = () => {
      const r = el.getBoundingClientRect()
      setTamanhoCartao((atual) =>
        Math.abs(atual.largura - r.width) > 1 || Math.abs(atual.altura - r.height) > 1
          ? { largura: r.width, altura: r.height }
          : atual,
      )
    }
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(el)
    return () => observador.disconnect()
  }, [aberto, indice])

  // Navega para a rota do passo, rola para o destaque caber junto
  // com o cartão e destaca o elemento quando ele existe.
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
        const r = el.getBoundingClientRect()
        if (!estaFixo(el)) {
          const delta = deslocamentoRolagemTour({
            destaque: { left: r.left, top: r.top, width: r.width, height: r.height },
            janela: tamanhoJanela(),
            alturaCartao: tamanhoCartao.altura,
            celular: window.innerWidth < LARGURA_CELULAR,
          })
          if (delta !== 0) window.scrollBy({ top: delta, behavior: 'smooth' })
        }
        window.setTimeout(() => {
          if (!cancelado) {
            const atual = el.getBoundingClientRect()
            setRetangulo({
              left: atual.left,
              top: atual.top,
              width: atual.width,
              height: atual.height,
            })
          }
        }, 380)
      } else if (tentativas++ < 20) {
        window.setTimeout(destacar, 150)
      } else {
        setRetangulo(null)
      }
    }
    const inicio = window.setTimeout(destacar, 120)
    const aoRolar = () => {
      const el = document.querySelector(passo.seletor)
      if (el) {
        const r = el.getBoundingClientRect()
        setRetangulo({ left: r.left, top: r.top, width: r.width, height: r.height })
      }
    }
    const aoRedimensionar = () => {
      setJanela(tamanhoJanela())
      aoRolar()
    }
    window.addEventListener('scroll', aoRolar, true)
    window.addEventListener('resize', aoRedimensionar)
    return () => {
      cancelado = true
      window.clearTimeout(inicio)
      window.removeEventListener('scroll', aoRolar, true)
      window.removeEventListener('resize', aoRedimensionar)
    }
    // tamanhoCartao fora das dependências de propósito: medir o
    // cartão não pode redisparar a rolagem do passo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const posicao = useMemo(
    () =>
      posicionarCartaoTour({
        destaque: retangulo,
        janela,
        cartao: tamanhoCartao,
        celular,
        margem: celular ? 12 : 16,
      }),
    [retangulo, janela, tamanhoCartao, celular],
  )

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
        ref={cartaoRef}
        className="pointer-events-auto absolute max-h-[33dvh] w-[calc(100vw-1.5rem)] max-w-[21rem] overflow-y-auto rounded-2xl border border-hairline bg-surface/97 p-3 shadow-2xl backdrop-blur-xl transition-[left,top] duration-300 sm:max-h-none sm:w-[19rem] sm:overflow-visible"
        style={{
          left: posicao.left,
          top: posicao.top,
          ...(celular
            ? { bottom: 'max(0.75rem, env(safe-area-inset-bottom))', top: undefined }
            : {}),
        }}
      >
        {posicao.setaDeslocamento !== null && (
          <span
            aria-hidden="true"
            className={clsx(
              'absolute h-4 w-4 rotate-45 border-hairline bg-surface',
              posicao.lado === 'abaixo' && '-top-2 border-t border-l',
              posicao.lado === 'acima' && '-bottom-2 border-b border-r',
              posicao.lado === 'direita' && '-left-2 border-b border-l',
              posicao.lado === 'esquerda' && '-right-2 border-t border-r',
            )}
            style={
              posicao.lado === 'abaixo' || posicao.lado === 'acima'
                ? { left: posicao.setaDeslocamento - 8 }
                : { top: posicao.setaDeslocamento - 8 }
            }
          />
        )}
        <div className="flex items-center justify-between gap-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
            Passeio · {indice + 1}/{passos.length}
          </p>
          <div className="-my-2 flex">
            <button
              type="button"
              onClick={() => fechar('em-andamento')}
              className="min-h-11 rounded-lg px-2 text-[13px] font-medium text-ink-muted hover:text-ink"
            >
              Depois
            </button>
            <button
              type="button"
              onClick={() => fechar('pulado')}
              className="min-h-11 rounded-lg px-2 text-[13px] font-semibold text-ink-muted hover:text-ink"
            >
              Sair
            </button>
          </div>
        </div>
        <div className="mt-1 flex gap-1" aria-hidden="true">
          {passos.map((p, i) => (
            <span
              key={p.id}
              className={clsx(
                'h-1 flex-1 rounded-full',
                i <= indice ? 'bg-gradient-to-r from-[#6d28d9] to-[#db2777]' : 'bg-surface-2',
              )}
            />
          ))}
        </div>
        <h3 className="mt-2 font-display text-base font-bold leading-tight text-ink">{passo.titulo}</h3>
        <p className="mt-0.5 text-[13px] leading-snug text-ink-secondary">{passo.texto}</p>
        <div className="mt-3 flex gap-2">
          <Button
            variant="secondary"
            disabled={indice === 0}
            onClick={() => setIndice(indice - 1)}
            className="min-h-11 flex-1"
          >
            Voltar
          </Button>
          {ultimo ? (
            <Button onClick={() => fechar('feito')} className="min-h-11 flex-[2]">
              Terminar e usar
            </Button>
          ) : (
            <Button
              onClick={() => {
                setIndice(indice + 1)
                salvarTour('em-andamento', indice + 1)
              }}
              className="min-h-11 flex-[2]"
            >
              Próximo
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
