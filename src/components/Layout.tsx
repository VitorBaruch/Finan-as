import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { ThemeToggle } from './ThemeToggle'
import { Logo } from './Logo'
import { LoginNuvem } from './LoginNuvem'
import { TelaLogin, CHAVE_MODO_LOCAL } from './TelaLogin'
import { useAuthNuvem } from '../cloud/AuthContext'
import { EntradaRapida } from './EntradaRapida'
import { LancamentoVoz } from './LancamentoVoz'
import { BoletoRapido } from './BoletoRapido'
import { FotoCaderno } from './FotoCaderno'
import { SeletorVisao } from './SeletorVisao'
import { useConsultorBranding } from '../contexts/ConsultorBrandingContext'
import { NOME_APARENCIA, proximaAparencia, useTema } from '../contexts/ThemeContext'
import { AjudaAtalhos, BuscaRapida, type ItemBusca } from './BuscaRapida'
import { ApresentacaoAutomatica, abrirApresentacao } from './Apresentacao'
import { TourGuiado, abrirTour } from './TourGuiado'
import { PedidoAceite } from './PedidoAceite'
import { useModoSimples } from './useModoSimples'
import { FaixaOffline } from './EstadoOffline'
import { FaixaDemonstracao } from './Demonstracao'
import { SincronizadorWidgets } from './WidgetsCard'
import { classificarTecla, ehCampoDeDigitacao } from '../interacao/atalhos'
import { decidirGesto, ehHorizontal, podeIniciarGesto, progressoArrasto, velocidadeX, type PontoToque } from '../interacao/gesto'

interface LinkNav {
  to: string
  label: string
  end?: boolean
}

const LINKS_PRINCIPAIS: (LinkNav & { icone: string; atalho?: string })[] = [
  { to: '/', label: 'Hoje', end: true, atalho: 'G H', icone: 'M3 10.5L10 4l7 6.5M5.5 9v7h9V9' },
  { to: '/vencimentos', label: 'Vencimentos', atalho: 'G V', icone: 'M4 5.5h12M4 5.5v10h12v-10M4 8.5h12M7 3.5v3M13 3.5v3' },
  { to: '/orcamento', label: 'Orçamento', atalho: 'G O', icone: 'M4 16V9M8 16V5M12 16v-6M16 16V7' },
  { to: '/casal', label: 'Casal e família', atalho: 'G C', icone: 'M10 16s-6-3.6-6-8a3.4 3.4 0 016-2.2A3.4 3.4 0 0116 8c0 4.4-6 8-6 8z' },
  // Uso diário logo depois das quatro perguntas: sem caçar em "Mais".
  // A barra inferior do celular segue com as 4 primeiras + lançar + Mais.
  { to: '/lancamentos', label: 'Lançamentos', atalho: 'G L', icone: 'M7 5h10M7 10h10M7 15h10M3.8 5h.01M3.8 10h.01M3.8 15h.01' },
  { to: '/contas', label: 'Contas', icone: 'M3.5 6.5A1.5 1.5 0 015 5h10.5v2.5M3.5 6.5V15A1.5 1.5 0 005 16.5h11.5v-9H5A1.5 1.5 0 013.5 6.5zM14.2 12h.01' },
  { to: '/fechamento', label: 'Fechamento', atalho: 'G F', icone: 'M5 3.5h10v13H5zM7.5 7h5M7.5 10h5M7.5 13h3' },
  { to: '/investimentos', label: 'Investimentos', atalho: 'G I', icone: 'M3 14.5l4.5-4.5 3 3L16 7.5M12.5 7.5H16V11' },
  { to: '/meu-trabalho', label: 'Meu trabalho', atalho: 'G T', icone: 'M10 3a7 7 0 107 7 7 7 0 00-7-7zM10 6v4l3 2' },
]

const GRUPOS_NAV: { titulo: string | null; links: LinkNav[] }[] = [
  {
    titulo: 'Dia a dia',
    links: [
      { to: '/recorrencias', label: 'Recorrências e parcelas' },
      { to: '/assinaturas', label: 'Assinaturas e cobranças esquecidas' },
      { to: '/caca-vazamentos', label: 'Caça-vazamentos do mês' },
      { to: '/cartoes', label: 'Central de cartões' },
      { to: '/entrada-semana', label: 'Entrada e semana' },
      { to: '/importar', label: 'Importar extrato' },
      { to: '/regras', label: 'Regras de categorização' },
      { to: '/calculadora-salario', label: 'Calculadora CLT' },
    ],
  },
  {
    titulo: 'Relatórios',
    links: [
      { to: '/dre', label: 'DRE' },
      { to: '/fluxo-de-caixa', label: 'Fluxo de caixa' },
      { to: '/projecao', label: 'Projeção de caixa' },
      { to: '/comparativo', label: 'Comparativo de gastos' },
      { to: '/indicadores', label: 'Indicadores' },
      { to: '/balanco', label: 'Balanço patrimonial' },
      { to: '/folego', label: 'Fôlego do mês' },
      { to: '/dashboard', label: 'Dashboard clássico' },
    ],
  },
  {
    titulo: 'Planejamento',
    links: [
      { to: '/metas', label: 'Metas' },
      { to: '/patrimonio', label: 'Patrimônio' },
      { to: '/divisao-despesas', label: 'Divisão de despesas' },
      { to: '/simulador', label: 'Simulador de cenários' },
      { to: '/planejador-dividas', label: 'Planejador de dívidas' },
      { to: '/credito-oficial', label: 'Serasa e Registrato' },
      { to: '/orcamento-detalhado', label: 'Orçamento detalhado' },
    ],
  },
  {
    titulo: 'Cadastros',
    links: [{ to: '/plano-de-contas', label: 'Categorias (plano de contas)' }],
  },
  {
    titulo: 'Avançado',
    links: [
      { to: '/avancado/aposentadoria', label: 'Aposentadoria' },
      { to: '/avancado/irpf', label: 'Imposto de Renda' },
      { to: '/avancado/protecao', label: 'Proteção e sucessão' },
      { to: '/avancado/cenarios', label: 'Cenários de vida' },
      { to: '/avancado/alertas', label: 'Alertas e envelopes' },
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
  { to: '/suporte', label: 'Suporte e beta' },
  { to: '/planos', label: 'Planos' },
  { to: '/auditoria', label: 'Auditoria' },
  { to: '/consultor', label: 'Painel do Consultor' },
  { to: '/configuracoes', label: 'Configurações' },
]

function itemClasse({ isActive }: { isActive: boolean }) {
  return clsx(
    'item-nav whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors',
    isActive ? 'item-nav-ativo ' + 'bg-gradient-to-b from-accent to-accent-hover text-white shadow-md shadow-blue-500/20' : 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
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
    'item-nav flex h-9 w-9 items-center justify-center rounded-lg text-[11px] font-semibold uppercase transition-colors',
    isActive
      ? 'item-nav-ativo ' + 'bg-gradient-to-b from-accent to-accent-hover text-white shadow-md shadow-blue-500/20'
      : 'text-ink-secondary hover:bg-surface-2 hover:text-ink',
  )
}

function ConteudoNav({ onNavegar, recolhido = false, abrirAjuda }: { onNavegar?: () => void; recolhido?: boolean; abrirAjuda?: () => void }) {
  const [simples] = useModoSimples()
  // No modo simples (padrão), Planos e Configurações ficam sempre à
  // vista; Auditoria (registros) e Painel do Consultor são admin e vão
  // para dentro de "Mais ferramentas", junto dos grupos avançados.
  // Nada some: expandir o menu ou abrir "Mais ferramentas" mostra tudo,
  // e a busca (Ctrl+K) continua achando todas as telas.
  const secundariosVisiveis = LINKS_SECUNDARIOS.filter(
    (l) => l.to === '/suporte' || l.to === '/planos' || l.to === '/configuracoes',
  )
  const secundariosAdmin = LINKS_SECUNDARIOS.filter((l) => !secundariosVisiveis.includes(l))
  if (recolhido) {
    const todos: LinkNav[] = simples
      ? [...LINKS_PRINCIPAIS, ...secundariosVisiveis]
      : [...LINKS_PRINCIPAIS, ...GRUPOS_NAV.flatMap((g) => g.links), ...LINKS_SECUNDARIOS]
    return (
      <nav className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto px-2 pb-6">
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
  const gruposNav = GRUPOS_NAV.map((grupo, i) => (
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
  ))
  const linkSecundario = (link: LinkNav) => (
    <NavLink
      key={link.to}
      to={link.to}
      className={(estado) => itemClasse(estado) + ' py-1.5'}
      onClick={onNavegar}
    >
      {link.label}
    </NavLink>
  )
  return (
    <>
      <div className="shrink-0 px-3 pb-3">
        <p className="mb-1 px-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">Visão</p>
        <SeletorVisao />
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pb-6" aria-label="Navegação principal e mais ferramentas">
        <div className="flex flex-col gap-1">
          {LINKS_PRINCIPAIS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={itemClasse} onClick={onNavegar} title={link.atalho ? `${link.label} (${link.atalho})` : link.label}>
              <span className="flex items-center gap-2.5">
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d={link.icone} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="flex-1">{link.label}</span>
              </span>
            </NavLink>
          ))}
        </div>
        {simples ? (
          <details className="group">
            <summary className="cursor-pointer list-none rounded-xl px-3 py-2 text-sm font-semibold text-ink-secondary marker:hidden hover:bg-surface-2 hover:text-ink [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="mr-1.5 inline-block transition-transform group-open:rotate-90">
                ▸
              </span>
              Mais ferramentas
            </summary>
            <div className="mt-2 flex flex-col gap-4">
              {gruposNav}
              <div className="flex flex-col gap-0.5" aria-label="Administração">
                <p className="mt-1 px-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Administração
                </p>
                {secundariosAdmin.map(linkSecundario)}
              </div>
            </div>
          </details>
        ) : (
          <>
            <p className="mt-1 px-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">Mais</p>
            {gruposNav}
          </>
        )}
        <div className="flex flex-col gap-0.5 border-t border-hairline pt-3" aria-label="Links secundários">
        {(simples ? secundariosVisiveis : LINKS_SECUNDARIOS).map(linkSecundario)}
        {abrirAjuda && (
          <button
            type="button"
            onClick={abrirAjuda}
            className="flex items-center justify-between rounded-xl px-3 py-1.5 text-left text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-2 hover:text-ink"
          >
            Teclado e gestos
          </button>
        )}
        <p className="px-3 pt-1.5 text-xs text-ink-muted">
          <NavLink to="/suporte" className="hover:text-ink hover:underline" onClick={onNavegar}>
            Suporte
          </NavLink>
          {' · '}
          <NavLink to="/termos" className="hover:text-ink hover:underline" onClick={onNavegar}>
            Termos de Uso
          </NavLink>
          {' · '}
          <NavLink to="/privacidade" className="hover:text-ink hover:underline" onClick={onNavegar}>
            Privacidade
          </NavLink>
        </p>
        </div>
      </nav>
      <div className="shrink-0 border-t border-hairline px-3 py-2">
        <ThemeToggle />
      </div>
      <div className="shrink-0 border-t border-hairline">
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
function MarcaApp({ comSubtitulo = true, soSimbolo = false }: { comSubtitulo?: boolean; soSimbolo?: boolean }) {
  const { modoAtivo, config } = useConsultorBranding()
  const tituloClasse = comSubtitulo ? 'text-lg font-semibold tracking-tight' : 'text-base font-semibold tracking-tight'

  if (modoAtivo && config) {
    if (soSimbolo) {
      return config.logoUrl ? (
        <img
          src={config.logoUrl}
          alt={config.nomeEmpresa}
          className="h-9 w-9 shrink-0 rounded object-contain"
          onError={(e) => {
            e.currentTarget.style.display = 'none'
          }}
        />
      ) : null
    }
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

  if (soSimbolo) return <Logo className="h-9 w-9 shrink-0" />

  return (
    <div className="flex items-center gap-2.5">
      <Logo className={comSubtitulo ? 'h-11 w-11 shrink-0' : 'h-9 w-9 shrink-0'} />
      <div className="min-w-0">
        <h1 className={tituloClasse}>Finanças da Família</h1>
        {comSubtitulo && <p className="text-sm text-ink-secondary">Gestão como uma empresa</p>}
      </div>
    </div>
  )
}

function ModalLancamento({ aberto, fechar, tipoInicial, abaInicial = 'voz' }: { aberto: boolean; fechar: () => void; tipoInicial?: 'despesa' | 'receita'; abaInicial?: 'voz' | 'texto' | 'boleto' | 'foto' }) {
  const [aba, setAba] = useState<'voz' | 'texto' | 'boleto' | 'foto'>(abaInicial)
  useEffect(() => { if (aberto) setAba(abaInicial) }, [aberto, abaInicial])
  if (!aberto) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 px-4 py-8 sm:items-center" role="dialog" aria-modal="true" aria-label="Novo lançamento">
      <div className={clsx('w-full rounded-3xl border border-slate-200 bg-white/85 p-5 shadow-xl backdrop-blur-md dark:border-white/10 dark:bg-[#18191a]/90', aba === 'foto' ? 'max-w-2xl' : 'max-w-lg')}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold text-ink">Novo lançamento</h3>
          <button onClick={fechar} aria-label="Fechar" className="rounded-md p-1 text-ink-secondary hover:bg-surface-2">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Forma de lançar">
          {([['voz', 'Falando'], ['texto', 'Escrevendo'], ['boleto', 'Boleto'], ['foto', 'Foto']] as const).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              role="tab"
              aria-selected={aba === valor}
              onClick={() => setAba(valor)}
              className={clsx(
                'rounded-xl px-3 py-2 text-sm font-semibold transition',
                aba === valor ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow' : 'text-ink-secondary hover:text-ink',
              )}
            >
              {rotulo}
            </button>
          ))}
        </div>
        {aba === 'voz' ? <LancamentoVoz onConcluir={fechar} /> : aba === 'texto' ? <EntradaRapida onSucesso={fechar} tipoInicial={tipoInicial} focarAoAbrir /> : aba === 'boleto' ? <BoletoRapido onSucesso={fechar} /> : <FotoCaderno />}
        <button onClick={fechar} className="mt-4 w-full rounded-2xl bg-surface-2 py-3 text-sm font-semibold text-ink-secondary hover:text-ink sm:hidden">
          Fechar
        </button>
      </div>
    </div>
  )
}

function BotaoFlutuanteEntradaRapida({ abrir }: { abrir: () => void }) {
  return (
    <button
      onClick={abrir}
      aria-label="Novo lançamento"
      title="Novo lançamento (N)"
      data-tour="botao-lancar" className="botao-mais fixed right-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 hidden h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-accent to-accent-hover text-white shadow-lg shadow-blue-500/30 transition hover:scale-105 hover:opacity-90 lg:flex"
    >
      <svg width="26" height="26" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M10 3v14M3 10h14" strokeLinecap="round" />
      </svg>
    </button>
  )
}

/** Barra inferior do celular: as quatro perguntas + lançar no centro. "Mais" abre a gaveta completa. */
function BarraInferior({ abrirLancamento, abrirMenu }: { abrirLancamento: () => void; abrirMenu: () => void }) {
  const itens = LINKS_PRINCIPAIS.slice(0, 4)
  const classe = ({ isActive }: { isActive: boolean }) =>
    clsx(
      'flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-semibold transition',
      isActive ? 'item-nav-ativo text-accent' : 'text-ink-muted hover:text-ink',
    )
  return (
    <nav
      className="barra-inferior fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex items-end gap-1 rounded-3xl border border-hairline bg-surface/92 px-2 py-1.5 shadow-[0_18px_40px_-12px_rgb(15_23_42/0.35)] backdrop-blur-xl lg:hidden"
      aria-label="Navegação principal"
    >
      {itens.slice(0, 2).map((link) => (
        <NavLink key={link.to} to={link.to} end={link.end} className={classe}>
          <svg width="21" height="21" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d={link.icone} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="flex min-h-6 items-start text-center leading-tight">{link.label}</span>
        </NavLink>
      ))}
      <button
        type="button"
        onClick={abrirLancamento}
        aria-label="Novo lançamento"
        data-tour="botao-lancar" className="botao-mais -mt-7 flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-accent to-accent-hover text-white shadow-lg shadow-blue-500/40 ring-4 ring-[var(--c-page)] transition active:scale-95"
      >
        <svg width="26" height="26" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M10 3v14M3 10h14" strokeLinecap="round" />
        </svg>
      </button>
      {itens.slice(2).map((link) => (
        <NavLink key={link.to} to={link.to} end={link.end} className={classe}>
          <svg width="21" height="21" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d={link.icone} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="flex min-h-6 items-start text-center leading-tight">{link.label}</span>
        </NavLink>
      ))}
      <button type="button" onClick={abrirMenu} className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-semibold text-ink-muted transition hover:text-ink" aria-label="Mais ferramentas">
        <svg width="21" height="21" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <circle cx="4" cy="10" r="1.6" /><circle cx="10" cy="10" r="1.6" /><circle cx="16" cy="10" r="1.6" />
        </svg>
        <span className="flex min-h-6 items-start text-center leading-tight">Mais</span>
      </button>
    </nav>
  )
}

export function Layout() {
  const [menuAberto, setMenuAberto] = useState(false)
  const [lancamentoAberto, setLancamentoAberto] = useState(false)
  const [tipoLancamento, setTipoLancamento] = useState<'despesa' | 'receita'>('despesa')
  const [abaLancamento, setAbaLancamento] = useState<'voz' | 'texto' | 'boleto' | 'foto'>('voz')
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [ajudaAberta, setAjudaAberta] = useState(false)
  /** Progresso do arrasto da gaveta (0..1); null = sem dedo na tela. */
  const [arrasto, setArrasto] = useState<number | null>(null)
  const focoAnterior = useRef<Element | null>(null)
  const sequenciaG = useRef(0)
  const navegar = useNavigate()
  const tema = useTema()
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
  const { configurada, usuario, carregando, bloqueioOffline, limparBloqueioOffline } = useAuthNuvem()

  useEffect(() => {
    setMenuAberto(false)
    // Trocar de aba fecha o teclado: se o foco ficou num campo da tela
    // anterior, o Android mantém o teclado aberto sobre a tela nova.
    const ativo = document.activeElement as HTMLElement | null
    if (ativo && ehCampoDeDigitacao(ativo)) ativo.blur()
  }, [location.pathname])

  useEffect(() => {
    try {
      localStorage.setItem('financas-familiares:menu-recolhido', recolhido ? '1' : '0')
    } catch {
      /* sem persistência, segue só na sessão */
    }
  }, [recolhido])

  function guardarFoco() {
    focoAnterior.current = document.activeElement
  }
  function devolverFoco() {
    const el = focoAnterior.current as HTMLElement | null
    // Não devolver o foco para campo de texto: no celular isso reabre o
    // teclado sozinho ao fechar busca/ajuda/lançamento. Botões e links
    // recebem o foco de volta normalmente (acessibilidade no PC).
    if (el && typeof el.focus === 'function' && !ehCampoDeDigitacao(el)) el.focus()
    focoAnterior.current = null
  }
  function abrirLancamento(tipo: 'despesa' | 'receita' = 'despesa', aba: 'voz' | 'texto' | 'boleto' | 'foto' = 'voz') {
    guardarFoco()
    setTipoLancamento(tipo)
    setAbaLancamento(aba)
    setLancamentoAberto(true)
  }

  // Deep links de widget/atalho: ?acao=voz|foto|boleto abre a folha certa;
  // acao=ponto já cai em Meu trabalho pela rota. Limpa a query ao consumir.
  useEffect(() => {
    const acao = new URLSearchParams(location.search).get('acao')
    if (acao === 'voz' || acao === 'foto' || acao === 'boleto') {
      abrirLancamento('despesa', acao)
      navegar({ pathname: location.pathname, search: '' }, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search])
  function alternarMenu() {
    if (window.matchMedia('(min-width: 1024px)').matches) setRecolhido((v) => !v)
    else setMenuAberto((v) => !v)
  }

  const itensBusca: ItemBusca[] = useMemo(() => {
    const telas: ItemBusca[] = [
      ...LINKS_PRINCIPAIS.map((l) => ({
        id: l.to, label: l.label, grupo: 'Principal', atalho: l.atalho,
        executar: () => navegar(l.to),
      })),
      ...GRUPOS_NAV.flatMap((g) =>
        g.links.map((l) => ({
          id: l.to, label: l.label, grupo: g.titulo ?? 'Mais',
          executar: () => navegar(l.to),
        })),
      ),
      ...LINKS_SECUNDARIOS.map((l) => ({
        id: l.to, label: l.label, grupo: 'Sistema',
        executar: () => navegar(l.to),
      })),
    ]
    const acoes: ItemBusca[] = [
      { id: 'acao-lancamento', label: 'Novo lançamento', grupo: 'Ação', atalho: 'N', executar: () => abrirLancamento('despesa') },
      { id: 'acao-receita', label: 'Nova receita', grupo: 'Ação', atalho: 'R', executar: () => abrirLancamento('receita') },
      { id: 'acao-menu', label: 'Abrir/fechar menu', grupo: 'Ação', atalho: 'M', executar: alternarMenu },
      {
        id: 'acao-tema', label: tema.resolvido === 'dark' ? 'Tema claro' : 'Tema escuro', grupo: 'Ação', atalho: 'T',
        executar: () => tema.definirPreferencia(tema.resolvido === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'acao-aparencia', label: `Aparência ${NOME_APARENCIA[proximaAparencia(tema.aparencia)]}`,
        grupo: 'Ação', atalho: 'Shift+T',
        executar: () => tema.definirAparencia(proximaAparencia(tema.aparencia)),
      },
      { id: 'acao-ajuda', label: 'Teclado e gestos', grupo: 'Ação', atalho: '?', executar: () => { guardarFoco(); setAjudaAberta(true) } },
      { id: 'acao-apresentacao', label: 'Ver apresentação e primeiros passos', grupo: 'Ação', executar: abrirApresentacao },
      { id: 'acao-tour', label: 'Passeio guiado pelas telas', grupo: 'Ação', executar: abrirTour },
    ]
    return [...acoes, ...telas]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navegar, tema.resolvido, tema.aparencia])

  // Atalhos de teclado globais (PC). Não disparam digitando, exceto Esc e Ctrl/Cmd+K.
  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      const acao = classificarTecla({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        emCampo: ehCampoDeDigitacao(document.activeElement),
        sequenciaG: Date.now() - sequenciaG.current < 900,
      })
      if (!acao) {
        sequenciaG.current = 0
        return
      }
      if (acao.tipo !== 'aguardar-sequencia') sequenciaG.current = 0
      switch (acao.tipo) {
        case 'aguardar-sequencia':
          sequenciaG.current = Date.now()
          break
        case 'busca':
          e.preventDefault()
          guardarFoco()
          setBuscaAberta((v) => !v)
          break
        case 'fechar':
          if (buscaAberta) { setBuscaAberta(false); devolverFoco() }
          else if (ajudaAberta) { setAjudaAberta(false); devolverFoco() }
          else if (lancamentoAberto) { setLancamentoAberto(false); devolverFoco() }
          else if (menuAberto) setMenuAberto(false)
          break
        case 'novo-lancamento':
          e.preventDefault()
          abrirLancamento('despesa')
          break
        case 'nova-receita':
          e.preventDefault()
          abrirLancamento('receita')
          break
        case 'menu':
          e.preventDefault()
          alternarMenu()
          break
        case 'tema':
          tema.definirPreferencia(tema.resolvido === 'dark' ? 'light' : 'dark')
          break
        case 'aparencia':
          tema.definirAparencia(proximaAparencia(tema.aparencia))
          break
        case 'ajuda':
          guardarFoco()
          setAjudaAberta(true)
          break
        case 'navegar':
          navegar(acao.rota)
          break
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaAberta, ajudaAberta, lancamentoAberto, menuAberto, tema.resolvido, tema.aparencia, navegar])

  // Gesto de arrastar a gaveta no celular: borda esquerda abre, arrastar fecha.
  useEffect(() => {
    if (lancamentoAberto || buscaAberta || ajudaAberta) return
    let inicio: PontoToque | null = null
    let ultimo: PontoToque | null = null
    let capturado = false
    let ignorado = false
    const largura = () => Math.min(288, window.innerWidth * 0.85)
    const ehCelular = () => !window.matchMedia('(min-width: 1024px)').matches

    function comecar(e: TouchEvent) {
      if (!ehCelular() || e.touches.length !== 1) return
      const t = e.touches[0]
      if (!podeIniciarGesto(menuAberto, t.clientX, largura())) return
      inicio = { x: t.clientX, y: t.clientY, t: performance.now() }
      ultimo = inicio
      capturado = false
      ignorado = false
    }
    function mover(e: TouchEvent) {
      if (!inicio || ignorado || e.touches.length !== 1) return
      const t = e.touches[0]
      const dx = t.clientX - inicio.x
      const dy = t.clientY - inicio.y
      if (!capturado) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
          ignorado = true // rolagem vertical manda
          return
        }
        if (!ehHorizontal(dx, dy)) return
        // Fechada só captura arrastando para a direita; aberta, para a esquerda.
        if (!menuAberto && dx <= 0) { ignorado = true; return }
        if (menuAberto && dx >= 0) { ignorado = true; return }
        capturado = true
      }
      e.preventDefault()
      ultimo = { x: t.clientX, y: t.clientY, t: performance.now() }
      setArrasto(progressoArrasto(menuAberto, dx, largura()))
    }
    function terminar() {
      if (!inicio) return
      if (capturado && ultimo) {
        const progresso = progressoArrasto(menuAberto, ultimo.x - inicio.x, largura())
        setMenuAberto(decidirGesto(progresso, velocidadeX(inicio, ultimo)) === 'abrir')
      }
      inicio = null
      ultimo = null
      capturado = false
      setArrasto(null)
    }
    document.addEventListener('touchstart', comecar, { passive: true })
    document.addEventListener('touchmove', mover, { passive: false })
    document.addEventListener('touchend', terminar)
    document.addEventListener('touchcancel', terminar)
    return () => {
      document.removeEventListener('touchstart', comecar)
      document.removeEventListener('touchmove', mover)
      document.removeEventListener('touchend', terminar)
      document.removeEventListener('touchcancel', terminar)
    }
  }, [menuAberto, lancamentoAberto, buscaAberta, ajudaAberta])

  // Porta de entrada (padrão antigo): deslogado vê o card de login, sem menu.
  // Termos/Privacidade abrem direto; modo local é opção discreta e lembrada.
  const paginaPublica =
    location.pathname === '/termos' || location.pathname === '/privacidade' || location.pathname === '/suporte'
  // Bloqueio offline (expiração/revogação): a cópia sincronizada já foi
  // apagada e o modo local antigo não reabre nada sem escolha nova.
  const modoLocalEfetivo = modoLocal && !bloqueioOffline
  if (configurada && !carregando && !usuario && !modoLocalEfetivo && !paginaPublica) {
    return (
      <TelaLogin
        avisoInicial={bloqueioOffline}
        onModoLocal={() => {
          limparBloqueioOffline()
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
  if (configurada && carregando && !usuario && !modoLocalEfetivo && !paginaPublica) {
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

      {/* Menu deslizante — só em telas pequenas; segue o dedo no gesto de arrastar */}
      {(menuAberto || arrasto !== null) && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black"
            style={{ opacity: 0.4 * (arrasto ?? 1) }}
            onClick={() => setMenuAberto(false)}
            aria-hidden="true"
          />
          <div
            className="gaveta-movel absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-hidden bg-surface/95 shadow-xl backdrop-blur-xl"
            style={{
              transform: `translateX(${((arrasto ?? 1) - 1) * 100}%)`,
              transition: arrasto === null ? undefined : 'none',
              touchAction: 'pan-y',
            }}
          >
            <div className="flex shrink-0 items-center justify-between px-6 py-5">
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
            <ConteudoNav onNavegar={() => setMenuAberto(false)} abrirAjuda={() => { setMenuAberto(false); guardarFoco(); setAjudaAberta(true) }} />
          </div>
        </div>
      )}

      {/* Sidebar fixa recolhível — só em telas grandes */}
      <aside
        className={clsx(
          'sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden bg-surface/90 shadow-[6px_0_30px_-12px_rgba(15,23,42,0.15)] backdrop-blur-xl transition-[width] duration-200 lg:flex',
          recolhido ? 'w-16' : 'w-64',
        )}
      >
        <div className={clsx('flex shrink-0 items-start gap-2 py-5', recolhido ? 'flex-col items-center px-2' : 'px-6')}>
          <div className={clsx('min-w-0 flex-1', recolhido && 'flex justify-center')}>{recolhido ? <MarcaApp soSimbolo /> : <MarcaApp />}</div>
          <button
            onClick={() => setRecolhido((v) => !v)}
            aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
            title={recolhido ? 'Expandir menu (M)' : 'Recolher menu (M)'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-2 hover:text-ink"
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d={recolhido ? 'M7 4l6 6-6 6' : 'M13 4l-6 6 6 6'} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <ConteudoNav recolhido={recolhido} abrirAjuda={() => { guardarFoco(); setAjudaAberta(true) }} />
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 pb-32 sm:px-6 lg:px-10 lg:py-10 lg:pb-10">
        <div className="mx-auto max-w-6xl min-w-0">
          <FaixaDemonstracao />
          <SincronizadorWidgets />
          <FaixaOffline />
          <PedidoAceite />
          <Outlet />
        </div>
      </main>

      <BotaoFlutuanteEntradaRapida abrir={() => abrirLancamento('despesa')} />
      <BarraInferior abrirLancamento={() => abrirLancamento('despesa')} abrirMenu={() => setMenuAberto(true)} />
      <ModalLancamento
        aberto={lancamentoAberto}
        tipoInicial={tipoLancamento}
        abaInicial={abaLancamento}
        fechar={() => { setLancamentoAberto(false); devolverFoco() }}
      />
      {buscaAberta && (
        <BuscaRapida itens={itensBusca} fechar={() => { setBuscaAberta(false); devolverFoco() }} />
      )}
      {ajudaAberta && <AjudaAtalhos fechar={() => { setAjudaAberta(false); devolverFoco() }} />}
      <ApresentacaoAutomatica modoLocal={modoLocalEfetivo} />
      <TourGuiado />
    </div>
  )
}
