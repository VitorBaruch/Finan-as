import { Card, PageHeader } from '../components/ui'

export default function Termos() {
  return (
    <>
      <PageHeader title="Termos de Uso" subtitle="Regras simples de uso do Finanças da Família." />
      <Card className="space-y-4 text-sm leading-relaxed text-ink-secondary">
        <p>
          O Finanças da Família é uma ferramenta de organização financeira pessoal e familiar. Ele ajuda a registrar
          lançamentos, acompanhar contas a pagar, orçamento, fluxo de caixa e relatórios, mas não é banco, não
          movimenta dinheiro e não presta consultoria financeira, contábil ou de investimentos.
        </p>
        <p>
          As informações exibidas dependem dos dados que você lança ou importa. Confira sempre os valores antes de
          tomar decisões, pagar contas ou fechar o mês. Projeções, diagnósticos e simuladores são estimativas
          educativas, não garantia de resultado.
        </p>
        <p>
          No modo local, os dados ficam apenas no seu aparelho e são de sua responsabilidade, incluindo backup e
          exclusão. Com conta na nuvem, os dados sincronizam para você acessar de outros aparelhos; mantenha sua senha
          em segurança e não compartilhe o acesso.
        </p>
        <p>
          Planos pagos, quando contratados, ampliam limites e recursos conforme a página de Planos. Você pode
          cancelar a renovação quando quiser; o acesso aos recursos pagos continua até o fim do período já pago.
        </p>
        <p>
          O serviço pode passar por manutenções e melhorias. Em caso de indisponibilidade temporária da nuvem, o modo
          local continua funcionando neste aparelho.
        </p>
      </Card>
    </>
  )
}
