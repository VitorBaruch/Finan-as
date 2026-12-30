import { Link } from 'react-router-dom'
import { Card, PageHeader } from '../components/ui'
import { ConfiancaCard } from '../components/ConfiancaCard'

/**
 * Página de Planos sem promessa comercial (decisão do dono, 29/12/2026):
 * cobrança, loja e CNPJ/nota ficam para depois, sem previsão. Por isso
 * aqui não há preço, botão de aviso nem fila de espera — só o uso
 * atual, gratuito e com tudo que existe liberado. O catálogo interno
 * em `src/domain/planos.ts` não é exibido como oferta.
 */

const INCLUIDO_HOJE: readonly string[] = [
  'Lançamentos ilimitados, orçamento, vencimentos, metas e importar extrato OFX/CSV',
  'Família e casal, cada um com seu login, conta privada e permissões (só vê ou vê e lança)',
  'Banco conectado pelo seu próprio Pluggy Passport, somente leitura e só das suas contas',
  'Notificações no Android, lançamento por voz e por foto, widgets no Android',
  'Assinaturas, contas esperadas, cartões, pareamento de contas e caça-vazamentos',
  'Ponto, freelance, prestador de serviço e fechamento PJ/MEI manual',
  'Investimentos, dívidas, relatórios, fôlego do mês e Academia completa',
  'Serasa e Registrato pelo relatório oficial que você traz (sem senha dessas contas)',
  'IA conectada (MCP) só com a sua aprovação em cada escrita',
  'Backup, alertas e demonstração com família fictícia, isolada dos seus dados',
]

export default function Planos() {
  return (
    <>
      <PageHeader
        title="Planos"
        subtitle="Hoje o uso é gratuito e tudo que existe está liberado. Nenhum plano pago está à venda."
      />
      <Card className="mb-4 space-y-2 text-sm leading-relaxed text-ink-secondary">
        <p>
          <strong className="text-ink">Cobrança desligada, sem previsão de ligar.</strong> Não há checkout,
          assinatura, pedido de cartão nem fila de aviso dentro do app, e ninguém perde acesso ao que já usa.
          É um projeto pessoal, ainda sem empresa ou CNPJ por trás.
        </p>
        <p>
          Se um dia isso mudar, será com decisão nova, termos atualizados e aviso antes no app — nada será
          cobrado sem contratação expressa sua. Segurança, MFA, exportar, excluir e privacidade são{' '}
          <strong className="text-ink">sempre grátis</strong>.
        </p>
      </Card>

      <Card className="mb-4">
        <h3 className="text-base font-semibold text-ink">O que está incluído hoje, sem pagar</h3>
        <ul className="mt-3 space-y-2 text-sm text-ink-secondary">
          {INCLUIDO_HOJE.map((item) => (
            <li key={item} className="flex gap-2">
              <span aria-hidden className="text-accent">✓</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5">
          <Link
            to="/"
            className="inline-block rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium text-ink hover:bg-hairline-strong/40"
          >
            Usar grátis agora
          </Link>
        </div>
      </Card>

      <Card className="mb-4 space-y-2 text-sm leading-relaxed text-ink-secondary">
        <h3 className="text-base font-semibold text-ink">Onde o app roda</h3>
        <p>
          O app instalado é <strong className="text-ink">Android</strong>. A versão web pode servir como acesso
          eventual pelo navegador, mas <strong className="text-ink">não há aplicativo para iPhone</strong> nem
          widgets de iPhone — e não prometemos isso. Algumas funções são só do Android instalado, como widgets,
          leitura de notificações do banco e avisos com o app fechado.
        </p>
        <p>
          Conectar o banco é opcional e pessoal: cada pessoa usa o próprio Pluggy Passport, somente leitura, nas
          próprias contas. Não oferecemos conexão bancária comercial do app.
        </p>
        <p>
          Também <strong className="text-ink">não há canal oficial de WhatsApp</strong> do app: suporte e
          privacidade são pelo e-mail do responsável, na página de{' '}
          <Link to="/suporte" className="font-medium text-ink underline">Suporte e beta</Link>. Compartilhar um
          acerto pelo seu próprio WhatsApp é só compartilhar um texto — o app não lê suas conversas.
        </p>
      </Card>

      <ConfiancaCard />

      <p className="mt-4 text-xs leading-relaxed text-ink-muted">
        Seus dados são seus: em Configurações dá para exportar tudo (backup e planilha) e excluir a conta quando
        quiser. Veja os{' '}
        <Link to="/termos" className="font-medium text-ink underline">Termos de Uso</Link> e a página de{' '}
        <Link to="/privacidade" className="font-medium text-ink underline">Privacidade</Link>.
      </p>
    </>
  )
}
