import { Card, PageHeader } from '../components/ui'
import { ConfiancaCard } from '../components/ConfiancaCard'
import { CONTATO_DADOS, DATA_JURIDICO, VERSAO_TERMOS } from '../domain/juridico'

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-base font-semibold text-ink">{titulo}</h3>
      {children}
    </section>
  )
}

export default function Termos() {
  return (
    <>
      <PageHeader title="Termos de Uso" subtitle="Regras simples de uso do Finanças da Família." />
      <Card className="space-y-5 text-sm leading-relaxed text-ink-secondary">
        <p className="text-xs text-ink-muted">Versão {VERSAO_TERMOS} · Última atualização: {DATA_JURIDICO}. O aceite desta versão fica registrado com data e hora.</p>

        <Secao titulo="O que é (e o que não é)">
          <p>
            O Finanças da Família é uma ferramenta de organização financeira pessoal e familiar: registrar
            lançamentos, acompanhar contas a pagar, orçamento, fluxo de caixa e relatórios. É um projeto pessoal,
            compartilhado gratuitamente — não há uma empresa por trás nem um canal formal de suporte.
          </p>
          <p>
            O app <strong>não é banco</strong>, não guarda nem movimenta dinheiro, não paga contas por você e{' '}
            <strong>não presta consultoria financeira, contábil, tributária ou de investimentos</strong>. Nada aqui é
            recomendação de investimento ou de empréstimo. As decisões sobre o seu dinheiro são suas.
          </p>
        </Secao>

        <Secao titulo="Uso gratuito hoje; planos pagos ainda não existem para contratar">
          <p>
            Hoje o uso é <strong>gratuito</strong> e a <strong>cobrança está desligada</strong>: não há checkout,
            assinatura nem pedido de cartão dentro do app, e ninguém perde acesso ao que já usa. A página de Planos é
            uma vitrine com lista de espera por e-mail — entrar nela não é contratação, não reserva preço e não pede
            pagamento. Antes de qualquer cobrança existir, faltam CNPJ, emissão de nota, política de reembolso e
            cancelamento publicada e revisão jurídica.
          </p>
          <p>
            O desenho aprovado para o futuro é: <strong>Essencial grátis</strong> (1 pessoa, lançamentos ilimitados,
            manual, orçamento, vencimentos, metas, importar OFX/CSV, demonstração e Academia básica);{' '}
            <strong>Família</strong> a R$ 24,90/mês ou R$ 199,90/ano, até 5 pessoas, com família/casal, conta privada
            e permissões, Pluggy Passport próprio, notificações no Android, voz/foto/widgets,
            assinaturas/contas esperadas/cartões/pareamento/caça-vazamentos, ponto/freelance/prestador,
            investimentos/dívidas/relatórios/fôlego, Academia completa, IA conectada (MCP) com aprovação,
            backup e alertas; <strong>Família Conectada</strong>, futura e marcada como “em breve”, a R$ 39,90/mês ou
            R$ 359,90/ano — a conexão bancária comercial dela <strong>ainda não existe e não é vendida</strong>; e{' '}
            <strong>Consultor</strong> Inicial a R$ 79,90/mês até 10 famílias, Profissional a R$ 149,90/mês até 30 e
            Escritório a R$ 299,90/mês até 100, com R$ 2,90 por família ativa acima disso. Família vinculada a um
            consultor pagante ganhará o plano Família sem pagar duas vezes, quando a cobrança existir. Estão previstos
            ainda beta fundador para as primeiras 100 famílias (R$ 99,90 no primeiro ano, preço travado enquanto
            mantiverem a assinatura) e teste de 14 dias sem cartão. Preços e recursos previstos podem mudar antes do
            lançamento; o que valerá é o que estiver publicado no ato da contratação.
          </p>
          <p>
            <strong>Segurança, MFA, exportar os dados, excluir a conta e privacidade são sempre grátis</strong>, em
            qualquer plano, inclusive no Essencial. No uso gratuito atual com conta na nuvem não há limite de plano,
            só tetos de segurança contra abuso aplicados pelo servidor; no modo local, sem conta, os dados ficam só
            neste aparelho e não sincronizam. Se um dia houver cobrança, ela só existirá com contratação expressa
            sua — nada será cobrado de surpresa — e mudanças que afetem o uso gratuito ou o acesso de quem já usa
            serão avisadas antes no app. Durante o período gratuito, recursos previstos para planos pagos podem
            aparecer liberados; isso não é garantia de que continuarão gratuitos para sempre.
          </p>
        </Secao>

        <Secao titulo="Confira os seus dados">
          <p>
            As informações exibidas dependem do que você lança, importa de extrato ou aprova a partir de foto. Erros de
            digitação, de importação ou de leitura da foto podem acontecer: confira valores e datas antes de pagar
            contas, fechar o mês ou tomar qualquer decisão.
          </p>
          <p>
            Projeções, diagnósticos, simuladores, calculadoras e o conteúdo da Academia CFO são{' '}
            <strong>estimativas e material educativo</strong>, não garantia de resultado nem promessa de economia,
            renda ou aprovação de crédito.
          </p>
        </Secao>

        <Secao titulo="Sua conta e sua senha">
          <p>
            A conta é pessoal. Use uma senha forte e que você não use em outros lugares, e{' '}
            <strong>não compartilhe sua senha com ninguém</strong> — nem com família, nem com consultor. Quem você
            quiser que veja os dados entra com o login próprio dele, por convite (veja abaixo). Você é responsável
            pelo que acontece na sua conta; se suspeitar que alguém entrou sem permissão, troque a senha em
            Configurações → Segurança e saia de todos os aparelhos.
          </p>
          <p>
            O app é feito para pessoas maiores de 18 anos. Ao criar a conta você declara ter 18 anos ou mais. Menores só devem usar com autorização e acompanhamento do responsável, na conta dele.
          </p>
        </Secao>

        <Secao titulo="Família e consultor: só com o seu consentimento">
          <p>
            Ninguém vê os seus dados sem convite aceito. Na família, você convida e escolhe se a pessoa{' '}
            <strong>só vê</strong> ou <strong>vê e lança</strong>; ela entra com a conta dela e passa a ver os gastos,
            contas e orçamento da família. Você pode mudar o acesso ou remover a pessoa quando quiser, e ela pode
            sair sozinha. Quem criou a família pode transferir a propriedade para outro membro em
            Configurações → Minha família; com a transferência, os dados da família passam a morar na conta de
            quem recebe, e quem transferiu continua como membro, se quiser.
          </p>
          <p>
            Com um consultor é parecido: o vínculo só nasce se você aceitar o código dele em Configurações → Meu
            consultor, escolhendo o nível de acesso. Qualquer lado pode revogar, e o acesso corta na hora. Pense bem
            antes de aceitar: quem tem acesso vê dados financeiros reais da sua família.
          </p>
        </Secao>

        <Secao titulo="Banco conectado (Pluggy Passport)">
          <p>
            Conectar o banco é opcional e funciona pelo Pluggy Passport, um serviço da Pluggy para{' '}
            <strong>uso pessoal e somente leitura</strong>: ele lê saldos e transações das{' '}
            <strong>suas próprias contas, do seu próprio CPF</strong>, e não faz pagamentos nem transferências.
          </p>
          <p>
            Isso não é uma conexão bancária comercial do app: um plano futuro chamado Família Conectada está marcado
            como “em breve” na página de Planos e ainda não existe para contratar. Não conecte conta de outra pessoa, não use para clientes ou para fins comerciais e{' '}
            <strong>não compartilhe sua credencial do Passport</strong> (Client ID e Client Secret) com ninguém — ela
            é como uma chave de leitura das suas contas. O app nunca pede a senha do seu banco: a autorização é feita
            no app ou site do próprio banco, pelo Open Finance, e você pode revogá-la quando quiser (no app, no
            Passport e no banco). Os dados do banco podem chegar com atraso de até um dia ou divergir do extrato
            oficial; em caso de diferença, vale o extrato do banco.
          </p>
        </Secao>

        <Secao titulo="Foto e importação de extrato">
          <p>
            A leitura de foto (caderno, cartão de ponto) acontece <strong>no seu aparelho</strong> e nada entra sem
            você aprovar linha a linha. Letra cursiva e foto ruim geram erro de leitura — confira antes de confirmar.
            Extratos OFX/CSV também são processados no aparelho para gerar os lançamentos que você confirmar.
          </p>
        </Secao>

        <Secao titulo="Disponibilidade, sem garantia">
          <p>
            O serviço é oferecido <strong>como está, sem garantia de funcionamento contínuo</strong>. Pode haver
            manutenção, falha, lentidão ou até encerramento do projeto. Se a nuvem estiver indisponível, o modo local
            continua funcionando neste aparelho com os dados já baixados.
          </p>
          <p>
            Faça backup dos seus dados com frequência em Configurações (baixar backup ou planilha) e guarde o arquivo
            em lugar seguro. Não nos responsabilizamos por perda de dados causada por aparelho perdido, navegador
            limpo, senha esquecida ou falha de provedores — o backup é a sua proteção.
          </p>
        </Secao>

        <Secao titulo="Uso correto">
          <p>
            Não tente acessar dados de outras pessoas, burlar limites ou proteções, sobrecarregar o serviço ou usar o
            app para fins ilícitos. Contas usadas com abuso ou fraude podem ser limitadas ou encerradas.
          </p>
        </Secao>

        <Secao titulo="Encerrar quando quiser">
          <p>
            Você pode parar de usar a qualquer momento. Em Configurações → Meus dados dá para{' '}
            <strong>exportar os seus dados</strong> (inclusive a exportação completa do servidor) e{' '}
            <strong>excluir a sua conta</strong> com os dados sincronizados, confirmando sua senha de novo (e o
            código do authenticator, se tiver). A exclusão tenta desconectar o banco conectado na Pluggy; revogar
            também no Passport e no app do banco continua recomendado. Hoje não há cobrança nem assinatura paga,
            então não há nada para cancelar ao excluir. Exporte antes de excluir: depois da exclusão não há como
            recuperar.
          </p>
        </Secao>

        <Secao titulo="Mudanças nestes termos">
          <p>
            Estes termos podem mudar conforme o app evolui. Mudanças importantes serão avisadas no app e pedirão um novo aceite registrado, com a nova versão. Se não concordar, exporte seus dados e exclua a conta.
          </p>
        </Secao>
        <Secao titulo="Responsabilidade e limites">
          <p>
            Na medida permitida pela lei, o responsável pelo app não responde por decisões financeiras tomadas a
            partir de estimativas, por dados lançados ou importados errados, por atraso ou divergência de dados do
            banco, nem por indisponibilidade de provedores (nuvem, hospedagem, Pluggy ou o seu banco). Nada nestes
            termos retira direitos que a lei garante a você como consumidor ou titular de dados.
          </p>
        </Secao>

        <Secao titulo="Contato e foro">
          <p>
            O Finanças da Família é um projeto pessoal, ainda sem empresa ou CNPJ por trás. Para dúvidas sobre estes
            termos ou sobre os seus dados, o contato do responsável é{' '}
            <a className="font-medium text-ink underline" href={`mailto:${CONTATO_DADOS}`}>{CONTATO_DADOS}</a>.
            Se houver disputa, vale o foro do seu domicílio, como manda a lei do consumidor, e tentaremos resolver
            antes por esse contato.
          </p>
        </Secao>
      </Card>
      <ConfiancaCard compacto />
    </>
  )
}
