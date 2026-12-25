import { Card, PageHeader } from '../components/ui'

export default function Privacidade() {
  return (
    <>
      <PageHeader title="Privacidade" subtitle="O que acontece com os seus dados." />
      <Card className="space-y-4 text-sm leading-relaxed text-ink-secondary">
        <p>
          No modo local, seus lançamentos, contas, categorias e demais registros ficam armazenados somente no seu
          aparelho, no banco de dados do navegador. Nada é enviado para servidor nesse modo.
        </p>
        <p>
          Ao criar conta e entrar, os dados das tabelas principais (contas, categorias, lançamentos, recorrências,
          orçamento, metas, regras de categorização e patrimônio) são sincronizados com a nuvem para você acessar de
          outros aparelhos. O acesso é protegido por login e por regras que isolam os dados de cada conta.
        </p>
        <p>
          Não vendemos seus dados financeiros e não usamos suas informações para publicidade. Extratos importados são
          processados no seu aparelho para gerar os lançamentos que você confirmar.
        </p>
        <p>
          Você pode sair da conta a qualquer momento e voltar ao modo local. Para apagar os dados deste aparelho, use a
          opção de apagar dados nas Configurações. Para excluir a conta e os dados sincronizados, solicite pelo canal
          de suporte informado no app.
        </p>
        <p>
          Guardamos apenas o necessário para o funcionamento do serviço: dados da conta, registros financeiros que você
          sincronizar e informações de assinatura quando houver plano pago.
        </p>
      </Card>
    </>
  )
}
