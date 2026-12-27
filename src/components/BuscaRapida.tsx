import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { filtrarItens } from '../interacao/atalhos'

export interface ItemBusca {
  id: string
  label: string
  grupo: string
  atalho?: string
  executar: () => void
}

/** Palette Ctrl/Cmd+K: busca telas e ações, setas navegam, Enter executa. */
export function BuscaRapida({ itens, fechar }: { itens: ItemBusca[]; fechar: () => void }) {
  const [consulta, setConsulta] = useState('')
  const [indice, setIndice] = useState(0)
  const entradaRef = useRef<HTMLInputElement>(null)
  const listaRef = useRef<HTMLUListElement>(null)

  const filtrados = useMemo(() => filtrarItens(itens, consulta), [itens, consulta])

  useEffect(() => {
    entradaRef.current?.focus()
  }, [])

  useEffect(() => {
    setIndice(0)
  }, [consulta])

  useEffect(() => {
    listaRef.current
      ?.querySelector(`[data-indice="${indice}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [indice])

  function aoTeclar(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndice((i) => Math.min(i + 1, filtrados.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndice((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = filtrados[indice]
      if (item) {
        fechar()
        item.executar()
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 px-4 pt-[12dvh]"
      role="dialog"
      aria-modal="true"
      aria-label="Busca rápida de telas e ações"
      onClick={fechar}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-hairline bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={entradaRef}
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          onKeyDown={aoTeclar}
          placeholder="Para onde você quer ir? (ex.: dre, boleto, tema)"
          aria-label="Buscar tela ou ação"
          role="combobox"
          aria-expanded="true"
          aria-controls="busca-rapida-lista"
          aria-activedescendant={filtrados[indice] ? `busca-item-${filtrados[indice].id}` : undefined}
          className="w-full border-b border-hairline bg-transparent px-5 py-4 text-base text-ink outline-none placeholder:text-ink-muted"
        />
        <ul ref={listaRef} id="busca-rapida-lista" role="listbox" aria-label="Resultados" className="max-h-[50dvh] overflow-y-auto p-2">
          {filtrados.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-ink-muted">Nada encontrado para “{consulta}”.</li>
          )}
          {filtrados.map((item, i) => (
            <li key={item.id} data-indice={i}>
              <button
                type="button"
                id={`busca-item-${item.id}`}
                role="option"
                aria-selected={i === indice}
                onMouseEnter={() => setIndice(i)}
                onClick={() => {
                  fechar()
                  item.executar()
                }}
                className={clsx(
                  'flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors',
                  i === indice ? 'bg-gradient-to-b from-accent to-accent-hover text-white' : 'text-ink hover:bg-surface-2',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{item.label}</span>
                  <span className={clsx('block text-xs', i === indice ? 'text-white/80' : 'text-ink-muted')}>{item.grupo}</span>
                </span>
                {item.atalho && (
                  <kbd
                    className={clsx(
                      'shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold',
                      i === indice ? 'border-white/40 text-white' : 'border-hairline-strong text-ink-muted',
                    )}
                  >
                    {item.atalho}
                  </kbd>
                )}
              </button>
            </li>
          ))}
        </ul>
        <p className="border-t border-hairline px-5 py-2.5 text-xs text-ink-muted">
          ↑↓ navega · Enter abre · Esc fecha
        </p>
      </div>
    </div>
  )
}

const ATALHOS_AJUDA: { teclas: string; descricao: string }[] = [
  { teclas: 'Ctrl/⌘ + K', descricao: 'Busca rápida: qualquer tela ou ação pelo nome' },
  { teclas: 'N ou +', descricao: 'Novo lançamento' },
  { teclas: 'R', descricao: 'Nova receita' },
  { teclas: 'G depois H', descricao: 'Ir para Hoje' },
  { teclas: 'G depois V', descricao: 'Ir para Vencimentos' },
  { teclas: 'G depois O', descricao: 'Ir para Orçamento' },
  { teclas: 'G depois C', descricao: 'Ir para Casal e família' },
  { teclas: 'G depois F', descricao: 'Ir para Fechamento' },
  { teclas: 'G depois T', descricao: 'Ir para Meu trabalho (ponto)' },
  { teclas: 'G depois D / B / L', descricao: 'DRE · Balanço · Lançamentos' },
  { teclas: 'M ou Ctrl/⌘ + B', descricao: 'Abrir/fechar o menu' },
  { teclas: 'T', descricao: 'Alternar claro/escuro' },
  { teclas: 'Shift + T', descricao: 'Alternar aparência: Colorido, Essencial e Rock' },
  { teclas: '?', descricao: 'Esta ajuda' },
  { teclas: 'Esc', descricao: 'Fechar janela, busca ou menu' },
]

export function AjudaAtalhos({ fechar }: { fechar: () => void }) {
  const botaoRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    botaoRef.current?.focus()
  }, [])
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:overflow-y-auto sm:px-4 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-label="Atalhos de teclado e gestos"
      onClick={fechar}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl border border-hairline bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold text-ink">Teclado e gestos</h3>
          <button
            ref={botaoRef}
            onClick={fechar}
            aria-label="Fechar ajuda"
            className="hidden rounded-md p-1 text-ink-secondary hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent sm:block"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <p className="mb-4 text-sm text-ink-secondary">
          No celular: arraste da borda esquerda para abrir o menu e arraste o menu para a esquerda para fechar.
        </p>
        <ul className="flex min-h-0 flex-col divide-y divide-hairline overflow-y-auto">
          {ATALHOS_AJUDA.map((a) => (
            <li key={a.teclas} className="flex items-center justify-between gap-4 py-2">
              <span className="text-sm text-ink">{a.descricao}</span>
              <kbd className="shrink-0 rounded-md border border-hairline-strong bg-surface-2 px-2 py-0.5 text-xs font-semibold text-ink">
                {a.teclas}
              </kbd>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-muted">
          Os atalhos de letra não disparam enquanto você digita num campo. Esc e Ctrl/⌘+K funcionam sempre.
        </p>
        <button
          onClick={fechar}
          className="mt-4 w-full shrink-0 rounded-2xl bg-accent px-4 py-3.5 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:hidden"
        >
          Fechar
        </button>
      </div>
    </div>
  )
}
