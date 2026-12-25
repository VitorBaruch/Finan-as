import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import clsx from 'clsx'
import { ThemeToggle } from './ThemeToggle'
import { LoginNuvem } from './LoginNuvem'
import { TelaLogin, CHAVE_MODO_LOCAL } from './TelaLogin'
import { useAuthNuvem } from '../cloud/AuthContext'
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
  { to: '/planos', label: 'Planos' },
  { to: '/auditoria', label: 'Auditoria' },
  { to: '/consultor', label: 'Painel do Consultor' },
  { to: '/configuracoes', label: 'Configurações' },
]

function itemClasse({ isActive }: { isActive: boolean }) {
  return clsx(
    'whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors',
    isActive ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow-md shadow-blue-500/20' : 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
  )
}

function iniciais(label: string) {
  return label
    .split(' ')
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
}

function itemRecolhidoClasse({ isActive }: { isActive: boolean }) {
  return clsx(
    'flex h-9 w-9 items-center justify-center rounded-lg text-[11px] font-semibold uppercase transition-colors',
    isActive
      ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow-md shadow-blue-500/20'
      : 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
  )
}

function ConteudoNav({ onNavegar, recolhido = false }: { onNavegar?: () => void; recolhido?: boolean }) {
  if (recolhido) {
    const todos: LinkNav[] = [...GRUPOS_NAV.flatMap((g) => g.links), ...LINKS_SECUNDARIOS]
    return (
      <nav className="flex flex-1 flex-col items-center gap-1 overflow-y-auto px-2 pb-6">
        {todos.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={itemRecolhidoClasse}
            onClick={onNavegar}
            title={link.label}
            aria-label={link.label}
          >
            {iniciais(link.label)}
          </NavLink>
        ))}
      </nav>
    )
  }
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
        <p className="px-3 pt-2 text-xs text-ink-muted">
          <NavLink to="/termos" className="hover:text-ink hover:underline" onClick={onNavegar}>
            Termos de Uso
          </NavLink>
          {' · '}
          <NavLink to="/privacidade" className="hover:text-ink hover:underline" onClick={onNavegar}>
            Privacidade
          </NavLink>
        </p>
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
        className="fixed right-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-accent to-accent-hover text-white shadow-lg shadow-blue-500/30 hover:opacity-90"
      >
        <svg width="26" height="26" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M10 3v14M3 10h14" strokeLinecap="round" />
        </svg>
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 px-4 py-10 sm:items-center">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white/80 p-5 shadow-xl backdrop-blur-md dark:border-white/10 dark:bg-[#18191a]/85">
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
  const [recolhido, setRecolhido] = useState(() => {
    try {
      return localStorage.getItem('financas-familiares:menu-recolhido') === '1'
    } catch {
      return false
    }
  })
  const [modoLocal, setModoLocal] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_MODO_LOCAL) === '1'
    } catch {
      return false
    }
  })
  const location = useLocation()
  const { configurada, usuario, carregando } = useAuthNuvem()

  useEffect(() => {
    setMenuAberto(false)
  }, [location.pathname])

  useEffect(() => {
    try {
      localStorage.setItem('financas-familiares:menu-recolhido', recolhido ? '1' : '0')
    } catch {
      /* sem persistência, segue só na sessão */
    }
  }, [recolhido])

  // Porta de entrada (padrão antigo): deslogado vê o card de login, sem menu.
  // Termos/Privacidade abrem direto; modo local é opção discreta e lembrada.
  const paginaPublica = location.pathname === '/termos' || location.pathname === '/privacidade'
  if (configurada && !carregando && !usuario && !modoLocal && !paginaPublica) {
    return (
      <TelaLogin
        onModoLocal={() => {
          try {
            localStorage.setItem(CHAVE_MODO_LOCAL, '1')
          } catch {
            /* segue só nesta sessão */
          }
          setModoLocal(true)
        }}
      />
    )
  }
  if (configurada && carregando && !usuario && !modoLocal && !paginaPublica) {
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <p className="text-sm text-ink-secondary">Carregando…</p>
      </div>
    )
  }

  return (
    <div className="min-h-dvh text-ink lg:flex">
      {/* Barra superior — só em telas pequenas */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-hairline bg-surface/90 px-4 py-3 backdrop-blur-xl lg:hidden">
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
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface/95 shadow-xl backdrop-blur-xl">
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

      {/* Sidebar fixa recolhível — só em telas grandes */}
      <aside
        className={clsx(
          'sticky top-0 hidden h-dvh shrink-0 flex-col bg-surface/90 shadow-[6px_0_30px_-12px_rgba(15,23,42,0.15)] backdrop-blur-xl transition-[width] duration-200 lg:flex',
          recolhido ? 'w-16' : 'w-64',
        )}
      >
        <div className={clsx('flex items-start gap-2 py-5', recolhido ? 'flex-col items-center px-2' : 'px-6')}>
          <div className="min-w-0 flex-1">{!recolhido && <MarcaApp />}</div>
          <button
            onClick={() => setRecolhido((v) => !v)}
            aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
            title={recolhido ? 'Expandir menu' : 'Recolher menu'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-2 hover:text-ink"
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d={recolhido ? 'M7 4l6 6-6 6' : 'M13 4l-6 6 6 6'} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <ConteudoNav recolhido={recolhido} />
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl min-w-0">
          <Outlet />
        </div>
      </main>

      <BotaoFlutuanteEntradaRapida />
    </div>
  )
}
