import { Link } from 'react-router-dom'
import { CompartilhadoRecebido } from '../components/CompartilhadoRecebido'
import { ResumoSemanalCard } from '../components/ResumoSemanalCard'
import { BoletoRapido } from '../components/BoletoRapido'
import { EntradaRapida } from '../components/EntradaRapida'
import { Card, PageHeader } from '../components/ui'

/**
 * Entrada e semana: o que foi compartilhado para o app, resumo da
 * semana, boleto/Pix como conta a pagar e lançamento rápido com
 * atalhos personalizáveis. Importação de Mobills/Organizze/planilha
 * fica na tela Importar (link abaixo).
 */
export default function EntradaESemana() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Entrada e semana"
        subtitle="Compartilhe texto, Pix, boleto, comprovante ou planilha para cá, confira a prévia e confirme. E veja como foi sua semana."
      />

      <CompartilhadoRecebido />

      <ResumoSemanalCard />

      <Card>
        <h3 className="mb-3 text-sm font-semibold text-ink">Lançamento rápido e meus atalhos</h3>
        <EntradaRapida />
      </Card>

      <BoletoRapido />

      <Card>
        <h3 className="text-sm font-semibold text-ink">Vindo de outro app?</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Importe do Mobills, do Organizze ou de uma planilha (CSV/XLSX) com mapeamento de
          contas, categorias e cartões, duplicados sinalizados e prévia antes de gravar.
        </p>
        <Link to="/importar" className="mt-2 inline-block text-sm font-semibold text-accent hover:underline">
          Abrir importação
        </Link>
      </Card>
    </div>
  )
}
