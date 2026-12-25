import { Card, PageHeader } from '../components/ui'

const PLANOS = [
  {
    nome: 'Básico',
    preco: 'Grátis',
    destaque: false,
    itens: [
      'Contas, lançamentos, categorias e regras de categorização',
      'Orçamento, Metas e Patrimônio',
      'Cartões, Recorrências e Importar Extrato',
      'Calculadora de Salário, Planejador de Dívidas e Simulador',
      'Academia CFO e Diagnóstico Financeiro',
      'Até 30 lançamentos por mês',
    ],
  },
  {
    nome: 'Premium',
    preco: 'R$ 19,90/mês ou R$ 199/ano',
    destaque: true,
    itens: [
      'Tudo do plano Básico, sem limite de lançamentos',
      'DRE, Fluxo de Caixa, Comparativo de Gastos e Projeção de Caixa',
      'Trilha de Auditoria completa',
      'Exportação de relatórios em PDF e planilha Excel',
    ],
  },
  {
    nome: 'Consultor',
    preco: 'R$ 59,90/mês ou R$ 600/ano',
    destaque: false,
    itens: [
      'Tudo do plano Premium incluso',
      'Painel do Consultor (modo B2B multi-tenant)',
      'Convidar e gerenciar clientes com acesso somente-leitura aos dados reais',
      'Aceitar convites e dar acesso a um consultor financeiro',
    ],
  },
]

export default function Planos() {
  return (
    <>
      <PageHeader title="Planos" subtitle="Escolha o plano que faz sentido pra família." />
      <div className="grid gap-4 md:grid-cols-3">
        {PLANOS.map((plano) => (
          <Card key={plano.nome} className={plano.destaque ? 'ring-2 ring-accent' : undefined}>
            <h3 className="text-base font-semibold text-ink">{plano.nome}</h3>
            <p className="mt-1 text-sm font-medium text-accent">{plano.preco}</p>
            <ul className="mt-4 space-y-2 text-sm text-ink-secondary">
              {plano.itens.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden className="text-accent">✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
      <p className="mt-4 text-xs text-ink-muted">
        A assinatura é opcional: o app continua utilizável no plano Básico e no modo local, só neste aparelho.
      </p>
    </>
  )
}
