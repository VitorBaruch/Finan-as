import { Suspense, lazy, useEffect, useState } from 'react'
import { HashRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useAuthNuvem } from './cloud/AuthContext'
import { lerConvitePendente, rotaConvitePendente } from './cloud/conviteLink'
import { Layout } from './components/Layout'
import { AvisoNovaVersao } from './components/AvisoNovaVersao'
import { ThemeProvider } from './contexts/ThemeContext'
import { VisaoProvider } from './contexts/VisaoContext'
import { ConsultorBrandingProvider } from './contexts/ConsultorBrandingContext'
import { AuthProvider } from './cloud/AuthContext'
import { seedIfEmpty } from './db/seed'
import { demonstracaoAtiva } from './demonstracao/modo'
import { garantirDemonstracao } from './demonstracao/seed'
import { ativarAuditoria } from './db/auditoria'
import { gerarLancamentosPendentes } from './domain/recorrencia'
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Lancamentos = lazy(() => import('./pages/Lancamentos'))
const PlanoDeContas = lazy(() => import('./pages/PlanoDeContas'))
const Contas = lazy(() => import('./pages/Contas'))
const Cartoes = lazy(() => import('./pages/Cartoes'))
const Assinaturas = lazy(() => import('./pages/Assinaturas'))
const CacaVazamentos = lazy(() => import('./pages/CacaVazamentos'))
const DRE = lazy(() => import('./pages/DRE'))
const FluxoDeCaixa = lazy(() => import('./pages/FluxoDeCaixa'))
const Metas = lazy(() => import('./pages/Metas'))
const Patrimonio = lazy(() => import('./pages/Patrimonio'))
const Indicadores = lazy(() => import('./pages/Indicadores'))
const Configuracoes = lazy(() => import('./pages/Configuracoes'))
const CalculadoraSalario = lazy(() => import('./pages/CalculadoraSalario'))
const Orcamento = lazy(() => import('./pages/Orcamento'))
const Recorrencias = lazy(() => import('./pages/Recorrencias'))
const DivisaoDespesas = lazy(() => import('./pages/DivisaoDespesas'))
const Projecao = lazy(() => import('./pages/Projecao'))
const Importar = lazy(() => import('./pages/Importar'))
const EntradaESemana = lazy(() => import('./pages/EntradaESemana'))
const Regras = lazy(() => import('./pages/Regras'))
const Comparativo = lazy(() => import('./pages/Comparativo'))
const Auditoria = lazy(() => import('./pages/Auditoria'))
const Simulador = lazy(() => import('./pages/Simulador'))
const PlanejadorDividas = lazy(() => import('./pages/PlanejadorDividas'))
const CreditoOficial = lazy(() => import('./pages/CreditoOficial'))
const Diagnostico = lazy(() => import('./pages/Diagnostico'))
const Academia = lazy(() => import('./pages/Academia'))
const Consultor = lazy(() => import('./pages/Consultor'))
const DiagnosticoCfo = lazy(() => import('./pages/DiagnosticoCfo'))
const SimuladorCfo = lazy(() => import('./pages/SimuladorCfo'))
const Planos = lazy(() => import('./pages/Planos'))
const Termos = lazy(() => import('./pages/Termos'))
const Privacidade = lazy(() => import('./pages/Privacidade'))
const Suporte = lazy(() => import('./pages/Suporte'))

// Experiência principal nova (quatro perguntas) — também sob demanda.
const Hoje = lazy(() => import('./pages/nova/Hoje'))
const Vencimentos = lazy(() => import('./pages/nova/Vencimentos'))
const OrcamentoVivo = lazy(() => import('./pages/nova/OrcamentoVivo'))
const Casal = lazy(() => import('./pages/nova/Casal'))
const Fechamento = lazy(() => import('./pages/nova/Fechamento'))
const Balanco = lazy(() => import('./pages/nova/Balanco'))
const Folego = lazy(() => import('./pages/nova/Folego'))
const MeuTrabalho = lazy(() => import('./pages/nova/MeuTrabalho'))
const Convite = lazy(() => import('./pages/Convite'))
const OAuthConsent = lazy(() => import('./pages/OAuthConsent'))
const ExcluirContaPublica = lazy(() => import('./pages/ExcluirContaPublica'))
const Investimentos = lazy(() => import('./pages/avancado/Investimentos'))
const AvAposentadoria = lazy(() => import('./pages/avancado/Aposentadoria'))
const AvIrpf = lazy(() => import('./pages/avancado/Irpf'))
const AvProtecao = lazy(() => import('./pages/avancado/Protecao'))
const AvCenarios = lazy(() => import('./pages/avancado/Cenarios'))
const AvAlertas = lazy(() => import('./pages/avancado/AlertasEnvelope'))

/**
 * Convite guardado no aparelho (ex.: a pessoa saiu para confirmar o
 * e-mail e voltou pela raiz): ao entrar, volta para a tela do convite,
 * que aceita sozinha. Sem convite pendente, não faz nada.
 */
function RetomarConvitePendente() {
  const { usuario } = useAuthNuvem()
  const location = useLocation()
  const navegar = useNavigate()
  useEffect(() => {
    if (!usuario) return
    if (location.pathname.startsWith('/convite')) return
    const pendente = lerConvitePendente()
    if (pendente) navegar(rotaConvitePendente(pendente), { replace: true })
  }, [usuario, location.pathname, navegar])
  return null
}

export default function App() {
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    ativarAuditoria()
    ;(demonstracaoAtiva() ? garantirDemonstracao() : seedIfEmpty())
      .then(() => gerarLancamentosPendentes())
      .then(() => setPronto(true))
  }, [])

  if (!pronto) return null

  return (
    <ThemeProvider>
      <AuthProvider>
      <VisaoProvider>
        <ConsultorBrandingProvider>
          <HashRouter>
          <RetomarConvitePendente />
          <Suspense fallback={<p className="px-4 py-10 text-sm text-ink-secondary">Carregando…</p>}>
          <Routes>
            <Route path="oauth/consent" element={<OAuthConsent />} />
            <Route path="excluir-conta" element={<ExcluirContaPublica />} />
            <Route path="convite/:codigo" element={<Convite tipo="familia" />} />
            <Route path="convite-consultor/:codigo" element={<Convite tipo="consultor" />} />
            <Route element={<Layout />}>
              <Route index element={<Hoje />} />
              <Route path="vencimentos" element={<Vencimentos />} />
              <Route path="orcamento" element={<OrcamentoVivo />} />
              <Route path="casal" element={<Casal />} />
              <Route path="casal-e-familia" element={<Casal />} />
              <Route path="fechamento" element={<Fechamento />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="lancamentos" element={<Lancamentos />} />
              <Route path="calculadora-salario" element={<CalculadoraSalario />} />
              <Route path="plano-de-contas" element={<PlanoDeContas />} />
              <Route path="contas" element={<Contas />} />
              <Route path="cartoes" element={<Cartoes />} />
              <Route path="assinaturas" element={<Assinaturas />} />
              <Route path="caca-vazamentos" element={<CacaVazamentos />} />
              <Route path="orcamento-detalhado" element={<Orcamento />} />
              <Route path="recorrencias" element={<Recorrencias />} />
              <Route path="dre" element={<DRE />} />
              <Route path="fluxo-de-caixa" element={<FluxoDeCaixa />} />
              <Route path="projecao" element={<Projecao />} />
              <Route path="comparativo" element={<Comparativo />} />
              <Route path="importar" element={<Importar />} />
              <Route path="entrada-semana" element={<EntradaESemana />} />
              <Route path="regras" element={<Regras />} />
              <Route path="metas" element={<Metas />} />
              <Route path="patrimonio" element={<Patrimonio />} />
              <Route path="indicadores" element={<Indicadores />} />
              <Route path="balanco" element={<Balanco />} />
              <Route path="folego" element={<Folego />} />
              <Route path="meu-trabalho" element={<MeuTrabalho />} />
              <Route path="divisao-despesas" element={<DivisaoDespesas />} />
              <Route path="simulador" element={<Simulador />} />
              <Route path="planejador-dividas" element={<PlanejadorDividas />} />
              <Route path="credito-oficial" element={<CreditoOficial />} />
              <Route path="investimentos" element={<Investimentos />} />
              {/* Rota antiga (grupo Avançado) segue valendo. */}
              <Route path="avancado/investimentos" element={<Investimentos />} />
              <Route path="avancado/aposentadoria" element={<AvAposentadoria />} />
              <Route path="avancado/irpf" element={<AvIrpf />} />
              <Route path="avancado/protecao" element={<AvProtecao />} />
              <Route path="avancado/cenarios" element={<AvCenarios />} />
              <Route path="avancado/alertas" element={<AvAlertas />} />
              <Route path="diagnostico" element={<Diagnostico />} />
              <Route path="academia" element={<Academia />} />
              <Route path="consultor" element={<Consultor />} />
              <Route path="diagnostico-cfo" element={<DiagnosticoCfo />} />
              <Route path="simulador-cfo" element={<SimuladorCfo />} />
              <Route path="auditoria" element={<Auditoria />} />
              <Route path="configuracoes" element={<Configuracoes />} />
              <Route path="planos" element={<Planos />} />
              <Route path="termos" element={<Termos />} />
              <Route path="privacidade" element={<Privacidade />} />
              <Route path="suporte" element={<Suporte />} />
            </Route>
          </Routes>
          </Suspense>
          <AvisoNovaVersao />
          </HashRouter>
        </ConsultorBrandingProvider>
      </VisaoProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
