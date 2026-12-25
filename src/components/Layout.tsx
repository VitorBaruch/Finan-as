import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import clsx from 'clsx'
import { ThemeToggle } from './ThemeToggle'
import { LoginNuvem } from './LoginNuvem'
import { EntradaRapida } from './EntradaRapida'
import { SeletorVisao } from './SeletorVisao'
import { useConsultorBranding } from '../contexts/ConsultorBrandingContext'

interface LinkNav {
  to: string
  label: string
  end?: boolean
}

const GRUPOS_NAV: { titulo: string | null; links: LinkNav[] }[] = [
  {
    titulo: null,
    links: [{ to: '/', label: 'Dashboard', end: true }],
  },
  {
    titulo: 'Movimentação',
    links: [
      { to: '/lancamentos', label: 'Lançamentos' },
      { to: '/recorrencias', label: 'Recorrências' },
      { to: '/cartoes', label: 'Cartões' },
      { to: '/importar', label: 'Importar Extrato' },
      { to: '/regras', label: 'Regras de Categorização' },
      { to: '/calculadora-salario', label: 'Calculadora CLT' },
    ],
  },
  {
    titulo: 'Estrutura',
    links: [
      { to: '/plano-de-contas', label: 'Plano de Contas' },
      { to: '/contas', label: 'Contas' },
      { to: '/orcamento', label: 'Orçamento' },
    ],
  },
  {
    titulo: 'Relatórios',
    links: [
      { to: '/dre', label: 'DRE' },
      { to: '/fluxo-de-caixa', label: 'Fluxo de Caixa' },
      { to: '/projecao', label: 'Projeção de Caixa' },
      { to: '/comparativo', label: 'Comparativo de Gastos' },
      { to: '/indicadores', label: 'Indicadores' },
    ],
  },
  {
    titulo: 'Planejamento',
    links: [
      { to: '/metas', label: 'Metas' },
      { to: '/patrimonio', label: 'Patrimônio' },
      { to: '/divisao-despesas', label: 'Divisão de Despesas' },
      { to: '/simulador', label: 'Simulador de Cenários' },
      { to: '/planejador-dividas', label: 'Planejador de Dívidas' },
    ],
  },
  {
    titulo: 'Academia CFO',
    links: [
      { to: '/diagnostico', label: 'Diagnóstico Financeiro' },
      { to: '/academia', label: 'Academia CFO' },
    ],
  },
  {
    titulo: 'Ferramentas CFO (manual)',
    links: [
      { to: '/diagnostico-cfo', label: 'Diagnóstico CFO' },
      { to: '/simulador-cfo', label: 'Simulador CFO' },
    ],
  },
]

const LINKS_SECUNDARIOS = [
  { to: '/auditoria', label: 'Auditoria' },
  { to: '/consultor', label: 'Painel do Consultor' },
  { to: '/configuracoes', label: 'Configurações' },
]

function itemClasse({ isActive }: { isActive: boolean }) {
  return clsx(
    'whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors',
    isActive ? 'bg-accent text-accent-ink' : 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
  )
}

function ConteudoNav({ onNavegar }: { onNavegar?: () => void }) {
  return (
    <>
      <div className="px-3 pb-3">
        <p className="mb-1 px-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">Visão</p>
        <SeletorVisao />
      </div>
      <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-6">
        {GRUPOS_NAV.map((grupo, i) => (
          <div key={i} className="flex flex-col gap-1">
            {grupo.titulo && (
              <p className="mt-1 px-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">{grupo.titulo}</p>
            )}
            {grupo.links.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end} className={itemClasse} onClick={onNavegar}>
                {link.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-hairline px-3 py-3">
        <ThemeToggle />
      </div>
      <nav className="flex flex-col gap-1 border-t border-hairline px-3 py-3">
        {LINKS_SECUNDARIOS.map((link) => (
          <NavLink key={link.to} to={link.to} className={itemClasse} onClick={onNavegar}>
            {link.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-hairline">
        <LoginNuvem />
      </div>
    </>
  )
}

/**
 * Nome/logo do app, ou — se o "modo consultor" estiver ativo neste navegador e houver uma marca configurada —
 * o nome e logotipo da consultoria no lugar. Só reskina quem ativou isso no próprio navegador (ver
 * ConsultorBrandingContext).
 */
function MarcaApp({ comSubtitulo = true }: { comSubtitulo?: boolean }) {
  const { modoAtivo, config } = useConsultorBranding()
  const tituloClasse = comSubtitulo ? 'text-lg font-semibold tracking-tight' : 'text-base font-semibold tracking-tight'

  if (modoAtivo && config) {
    return (
      <div className="flex items-center gap-2">
        {config.logoUrl && (
          <img
            src={config.logoUrl}
            alt=""
            className="h-8 w-8 shrink-0 rounded object-contain"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        )}
        <div>
          <h1 className={tituloClasse}>{config.nomeEmpresa}</h1>
          {comSubtitulo && <p className="text-sm text-ink-secondary">Consultoria financeira</p>}
        </div>
      </div>
    )
  }

  return (
    <div>
      <h1 className={tituloClasse}>Finanças da Família</h1>
      {comSubtitulo && <p className="text-sm text-ink-secondary">Gestão como uma empresa</p>}
    </div>
  )
}

function BotaoFlutuanteEntradaRapida() {
  const [aberto, setAberto] = useState(false)

  return (
    <>
      <button
        onClick={() => setAberto(true)}
        aria-label="Adicionar gasto rápido"
        title="Adicionar gasto rápido"
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg hover:bg-accent-hover"
      >
        <svg width="26" height="26" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M10 3v14M3 10h14" strokeLinecap="round" />
        </svg>
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 px-4 py-10 sm:items-center">
          <div className="w-full max-w-lg rounded-xl border border-hairline bg-surface p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Gasto rápido</h3>
              <button
                onClick={() => setAberto(false)}
                aria-label="Fechar"
                className="rounded-md p-1 text-ink-secondary hover:bg-surface-2"
              >
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <EntradaRapida onSucesso={() => setAberto(false)} />
          </div>
        </div>
      )}
    </>
  )
}

export function Layout() {
  const [menuAberto, setMenuAberto] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setMenuAberto(false)
  }, [location.pathname])

  return (
    <div className="min-h-screen bg-page text-ink lg:flex">
      {/* Barra superior — só em telas pequenas */}
      <div className="flex items-center justify-between border-b border-hairline bg-surface px-4 py-3 lg:hidden">
        <MarcaApp comSubtitulo={false} />
        <button
          onClick={() => setMenuAberto(true)}
          aria-label="Abrir menu"
          className="rounded-md border border-hairline-strong p-2 text-ink-secondary hover:bg-surface-2"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M2.5 5.5h15M2.5 10h15M2.5 14.5h15" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* Menu deslizante — só em telas pequenas */}
      {menuAberto && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuAberto(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-xl">
            <div className="flex items-center justify-between px-6 py-5">
              <MarcaApp />
              <button
                onClick={() => setMenuAberto(false)}
                aria-label="Fechar menu"
                className="rounded-md p-1 text-ink-secondary hover:bg-surface-2"
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <ConteudoNav onNavegar={() => setMenuAberto(false)} />
          </div>
        </div>
      )}

      {/* Sidebar fixa — só em telas grandes */}
      <aside className="hidden border-hairline bg-surface lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r">
        <div className="px-6 py-5">
          <MarcaApp />
        </div>
        <ConteudoNav />
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl min-w-0">
          <Outlet />
        </div>
      </main>

      {/* No Dashboard já existe o card "Entrada rápida" embutido — o botão flutuante ficaria redundante e sobrepondo o campo. */}
      {location.pathname !== '/' && <BotaoFlutuanteEntradaRapida />}
    </div>
  )
}
