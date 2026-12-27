import { Card, PageHeader } from '../components/ui'

const PLANOS = [
  {
    nome: 'Básico',
    preco: 'Grátis — é o uso de hoje',
    selo: null,
    destaque: true,
    itens: [
      'Contas, lançamentos, categorias e regras de categorização',
      'Orçamento, Metas e Patrimônio',
      'Cartões, Recorrências e Importar Extrato',
      'Calculadora de Salário, Planejador de Dívidas e Simulador',
      'Academia CFO e Diagnóstico Financeiro',
      'Lançamentos sincronizados sem limite de plano no uso gratuito atual (só tetos de segurança contra abuso)',
      'Sem conta, no modo local, os dados ficam só neste aparelho e não sincronizam',
    ],
  },
  {
    nome: 'Premium',
    preco: 'Preço previsto: R$ 19,90/mês ou R$ 199/ano',
    selo: 'Em breve — ainda não dá para contratar',
    destaque: false,
    itens: [
      'Previsto: tudo do plano Básico, sem o limite de lançamentos sincronizados',
      'Previsto: DRE, Fluxo de Caixa, Comparativo de Gastos e Projeção de Caixa',
      'Previsto: Trilha de Auditoria completa',
      'Previsto: Exportação de relatórios em PDF e planilha Excel',
    ],
  },
  {
    nome: 'Consultor',
    preco: 'Preço previsto: R$ 59,90/mês ou R$ 600/ano',
    selo: 'Em breve — ainda não dá para contratar',
    destaque: false,
    itens: [
      'Previsto: tudo do plano Premium incluso',
      'Previsto: Painel do Consultor para acompanhar várias famílias',
      'Cada família só entra com consentimento dela, escolhendo se o consultor só vê ou também pode lançar — e pode revogar quando quiser',
    ],
  },
]

export default function Planos() {
  return (
    <>
      <PageHeader title="Planos" subtitle="Hoje o uso é gratuito. Planos pagos são previsão, ainda não existem para contratar." />
      <Card className="mb-4 space-y-2 text-sm leading-relaxed text-ink-secondary">
        <p>
          <strong className="text-ink">Nada é cobrado hoje.</strong> Não há checkout, assinatura nem pedido de cartão
          dentro do app. Você usa de graça, no modo local (só neste aparelho) ou com conta na nuvem no plano Básico,
          sem limite de plano no uso gratuito atual, só tetos de segurança contra abuso.
        </p>
        <p>
          Premium e Consultor abaixo são o desenho previsto para o futuro: preços e recursos podem mudar, e a
          contratação só existirá quando houver uma forma de pagamento de verdade no app. Se isso acontecer, nada
          será cobrado sem você contratar de forma expressa, e qualquer mudança que afete o uso gratuito será avisada
          antes. Durante o período gratuito, alguns recursos previstos para os planos pagos podem aparecer liberados
          no app; isso não é garantia de que continuarão gratuitos para sempre.
        </p>
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        {PLANOS.map((plano) => (
          <Card key={plano.nome} className={plano.destaque ? 'ring-2 ring-accent' : undefined}>
            <h3 className="text-base font-semibold text-ink">{plano.nome}</h3>
            <p className="mt-1 text-sm font-medium text-accent">{plano.preco}</p>
            {plano.selo ? (
              <p className="mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium text-accent ring-1 ring-accent">
                {plano.selo}
              </p>
            ) : null}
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
      <p className="mt-4 text-xs leading-relaxed text-ink-muted">
        Seus dados são seus em qualquer plano: em Configurações dá para exportar tudo (backup e planilha) e excluir a
        conta quando quiser. Conectar o banco pelo Pluggy Passport é opcional, somente leitura e só para as suas
        próprias contas — veja os Termos de Uso e a página de Privacidade.
      </p>
    </>
  )
}
