import { useEffect, useState } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ThemeProvider } from './contexts/ThemeContext'
import { VisaoProvider } from './contexts/VisaoContext'
import { ConsultorBrandingProvider } from './contexts/ConsultorBrandingContext'
import { AuthProvider } from './cloud/AuthContext'
import { seedIfEmpty } from './db/seed'
import { ativarAuditoria } from './db/auditoria'
import { gerarLancamentosPendentes } from './domain/recorrencia'
import Dashboard from './pages/Dashboard'
import Lancamentos from './pages/Lancamentos'
import PlanoDeContas from './pages/PlanoDeContas'
import Contas from './pages/Contas'
import Cartoes from './pages/Cartoes'
import DRE from './pages/DRE'
import FluxoDeCaixa from './pages/FluxoDeCaixa'
import Metas from './pages/Metas'
import Patrimonio from './pages/Patrimonio'
import Indicadores from './pages/Indicadores'
import Configuracoes from './pages/Configuracoes'
import CalculadoraSalario from './pages/CalculadoraSalario'
import Orcamento from './pages/Orcamento'
import Recorrencias from './pages/Recorrencias'
import DivisaoDespesas from './pages/DivisaoDespesas'
import Projecao from './pages/Projecao'
import Importar from './pages/Importar'
import Regras from './pages/Regras'
import Comparativo from './pages/Comparativo'
import Auditoria from './pages/Auditoria'
import Simulador from './pages/Simulador'
import PlanejadorDividas from './pages/PlanejadorDividas'
import Diagnostico from './pages/Diagnostico'
import Academia from './pages/Academia'
import Consultor from './pages/Consultor'
import DiagnosticoCfo from './pages/DiagnosticoCfo'
import SimuladorCfo from './pages/SimuladorCfo'
import Planos from './pages/Planos'
import Termos from './pages/Termos'
import Privacidade from './pages/Privacidade'

export default function App() {
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    ativarAuditoria()
    seedIfEmpty()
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
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="lancamentos" element={<Lancamentos />} />
              <Route path="calculadora-salario" element={<CalculadoraSalario />} />
              <Route path="plano-de-contas" element={<PlanoDeContas />} />
              <Route path="contas" element={<Contas />} />
              <Route path="cartoes" element={<Cartoes />} />
              <Route path="orcamento" element={<Orcamento />} />
              <Route path="recorrencias" element={<Recorrencias />} />
              <Route path="dre" element={<DRE />} />
              <Route path="fluxo-de-caixa" element={<FluxoDeCaixa />} />
              <Route path="projecao" element={<Projecao />} />
              <Route path="comparativo" element={<Comparativo />} />
              <Route path="importar" element={<Importar />} />
              <Route path="regras" element={<Regras />} />
              <Route path="metas" element={<Metas />} />
              <Route path="patrimonio" element={<Patrimonio />} />
              <Route path="indicadores" element={<Indicadores />} />
              <Route path="divisao-despesas" element={<DivisaoDespesas />} />
              <Route path="simulador" element={<Simulador />} />
              <Route path="planejador-dividas" element={<PlanejadorDividas />} />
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
            </Route>
          </Routes>
          </HashRouter>
        </ConsultorBrandingProvider>
      </VisaoProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
