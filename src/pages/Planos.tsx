import { Link } from 'react-router-dom'
import { Card, PageHeader } from '../components/ui'
import { ConfiancaCard } from '../components/ConfiancaCard'
import { CONTATO_DADOS } from '../domain/juridico'
import {
  BETA_FUNDADOR,
  CONSULTOR_FAMILIA_EXTRA_CENTAVOS,
  PLANOS,
  TESTE_GRATIS,
  economiaAnualPct,
  formatarPrecoCentavos,
  linkListaDeEspera,
  type Plano,
} from '../domain/planos'
import { demonstracaoAtiva } from '../demonstracao/modo'

const PLANOS_CASA = PLANOS.filter((p) => p.limiteFamilias == null)
const PLANOS_CONSULTOR = PLANOS.filter((p) => p.limiteFamilias != null)

function selo(plano: Plano): string | null {
  if (plano.situacao === 'gratis') return 'Grátis — é o uso de hoje'
  if (plano.situacao === 'em-breve') return 'Em breve — ainda não existe para contratar'
  return 'Lista de espera — cobrança desligada'
}

function preco(plano: Plano): string {
  if (plano.precoMensalCentavos == null) return 'R$ 0'
  const mensal = `${formatarPrecoCentavos(plano.precoMensalCentavos)}/mês`
  if (plano.precoAnualCentavos == null) return mensal
  const economia = economiaAnualPct(plano)
  return `${mensal} ou ${formatarPrecoCentavos(plano.precoAnualCentavos)}/ano${economia ? ` (−${economia}%)` : ''}`
}

function CartaoPlano({ plano, demonstracao }: { plano: Plano; demonstracao: boolean }) {
  const textoSelo = selo(plano)
  return (
    <Card className={plano.destaque ? 'ring-2 ring-accent' : undefined}>
      <h3 className="text-base font-semibold text-ink">{plano.nome}</h3>
      <p className="mt-1 text-sm text-ink-secondary">{plano.resumo}</p>
      <p className="mt-2 text-sm font-medium text-accent">{preco(plano)}</p>
      {textoSelo ? (
        <p className="mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium text-accent ring-1 ring-accent">
          {textoSelo}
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
      <div className="mt-5">
        {plano.situacao === 'gratis' ? (
          <Link
            to="/"
            className="inline-block rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium text-ink hover:bg-hairline-strong/40"
          >
            Usar grátis agora
          </Link>
        ) : demonstracao ? (
          <p className="text-xs leading-relaxed text-ink-muted">
            Na demonstração, a lista de espera fica desligada — a família fictícia não manda e-mail de verdade.
          </p>
        ) : (
          <a
            href={linkListaDeEspera(plano.id, CONTATO_DADOS)}
            className="inline-block rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium text-ink hover:bg-hairline-strong/40"
          >
            {plano.situacao === 'em-breve' ? 'Ser avisado quando existir' : 'Entrar na lista de espera por e-mail'}
          </a>
        )}
      </div>
    </Card>
  )
}

export default function Planos() {
  const demonstracao = demonstracaoAtiva()
  return (
    <>
      <PageHeader
        title="Planos"
        subtitle="Hoje tudo é gratuito e nada é cobrado. Planos pagos são vitrine e lista de espera, sem checkout."
      />
      <Card className="mb-4 space-y-2 text-sm leading-relaxed text-ink-secondary">
        <p>
          <strong className="text-ink">Cobrança desligada.</strong> Não há checkout, assinatura nem pedido de cartão
          dentro do app, e ninguém perde acesso ao que já usa. Os preços abaixo são os aprovados para quando a
          cobrança existir — antes disso faltam CNPJ, emissão de nota, política de reembolso publicada e revisão
          jurídica. Entrar na lista de espera é só um e-mail que você manda pedindo aviso: não é contratação, não
          reserva preço e não pede pagamento.
        </p>
        <p>
          Quando a cobrança existir, nada será cobrado sem contratação expressa sua, com teste de{' '}
          {TESTE_GRATIS.dias} dias {TESTE_GRATIS.pedeCartao ? '' : 'sem cartão'} do plano Família. Segurança, MFA,
          exportar, excluir e privacidade são <strong className="text-ink">sempre grátis</strong>, em qualquer plano.
        </p>
      </Card>

      <h3 className="mb-3 text-base font-semibold text-ink">Para você e sua casa</h3>
      <div className="grid gap-4 md:grid-cols-3">
        {PLANOS_CASA.map((plano) => (
          <CartaoPlano key={plano.id} plano={plano} demonstracao={demonstracao} />
        ))}
      </div>

      <Card className="mt-4 space-y-2 text-sm leading-relaxed text-ink-secondary">
        <h3 className="text-base font-semibold text-ink">Beta fundador</h3>
        <p>
          As primeiras {BETA_FUNDADOR.vagas} famílias do plano Família pagam{' '}
          <strong className="text-ink">{formatarPrecoCentavos(BETA_FUNDADOR.precoPrimeiroAnoCentavos)} no primeiro ano</strong>,
          com esse preço travado enquanto mantiverem a assinatura. Vale só quando a cobrança abrir, na ordem da lista
          de espera — entrar nela hoje não garante vaga nem trava preço.
        </p>
      </Card>

      <h3 className="mb-3 mt-6 text-base font-semibold text-ink">Para consultores</h3>
      <div className="grid gap-4 md:grid-cols-3">
        {PLANOS_CONSULTOR.map((plano) => (
          <CartaoPlano key={plano.id} plano={plano} demonstracao={demonstracao} />
        ))}
      </div>
      <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
        Acima de 100 famílias ativas, são {formatarPrecoCentavos(CONSULTOR_FAMILIA_EXTRA_CENTAVOS)} por família ativa
        a mais, por mês. E a família vinculada a um consultor pagante ganha o plano Família sem pagar duas vezes,
        quando a cobrança existir. Cada família só entra com o consentimento dela, escolhendo se o consultor só vê ou
        também pode lançar — e pode revogar quando quiser.
      </p>

      <ConfiancaCard />

      <p className="mt-4 text-xs leading-relaxed text-ink-muted">
        Seus dados são seus em qualquer plano: em Configurações dá para exportar tudo (backup e planilha) e excluir a
        conta quando quiser. Conectar o banco pelo Pluggy Passport é opcional, somente leitura e só para as suas
        próprias contas — veja os{' '}
        <Link to="/termos" className="font-medium text-ink underline">Termos de Uso</Link> e a página de{' '}
        <Link to="/privacidade" className="font-medium text-ink underline">Privacidade</Link>.
      </p>
    </>
  )
}
