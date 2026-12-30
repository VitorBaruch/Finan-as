import { Card, PageHeader } from '../components/ui'
import { ConfiancaCard } from '../components/ConfiancaCard'
import { CONTATO_DADOS, DATA_JURIDICO, VERSAO_PRIVACIDADE } from '../domain/juridico'

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-base font-semibold text-ink">{titulo}</h3>
      {children}
    </section>
  )
}

export default function Privacidade() {
  return (
    <>
      <PageHeader title="Privacidade" subtitle="O que acontece com os seus dados, em linguagem simples." />
      <Card className="space-y-5 text-sm leading-relaxed text-ink-secondary">
        <p className="text-xs text-ink-muted">Versão {VERSAO_PRIVACIDADE} · Última atualização: {DATA_JURIDICO}. O aceite desta versão fica registrado com data e hora.</p>

        <Secao titulo="Resumo">
          <p>
            Seus dados financeiros são seus. <strong>Não vendemos seus dados</strong> e não usamos suas informações
            para publicidade. Sem conta, tudo fica só no seu aparelho. Com conta, os dados sincronizam para a nuvem
            para você acessar de outros aparelhos — e só você, quem você convidar para a família e um consultor que
            você aceitar conseguem ver.
          </p>
        </Secao>

        <Secao titulo="Modo local: só no seu aparelho">
          <p>
            Sem criar conta, lançamentos, contas, categorias e demais registros ficam armazenados somente no seu
            aparelho, no banco de dados do navegador. Nada é enviado para servidor nesse modo. Atenção: limpar os
            dados do navegador ou trocar de aparelho apaga esses dados — baixe um backup em Configurações para não
            perder nada.
          </p>
        </Secao>

        <Secao titulo="Com conta: nuvem (Supabase) e site (Vercel)">
          <p>
            Ao criar conta e entrar, guardamos o seu e-mail de acesso e sincronizamos os dados principais (contas,
            categorias, lançamentos, recorrências, orçamento, metas, regras de categorização, patrimônio e
            preferências) com a nuvem. O banco de dados e o login ficam no <strong>Supabase</strong> e o site do app
            é hospedado na <strong>Vercel</strong>. Esses provedores também podem registrar dados técnicos de acesso
            (como endereço IP e horário) para funcionamento e segurança, e podem processar dados em servidores fora
            do Brasil. E-mails de confirmação de conta e recuperação de senha são enviados por um serviço de e-mail.
          </p>
          <p>
            O acesso é protegido por login e por regras no banco que isolam cada conta: uma conta não lê nem altera
            os dados de outra. As únicas exceções são família e consultor, sempre com o seu consentimento (abaixo).
            Depois de entrar e sincronizar, o app guarda uma cópia dos dados neste aparelho para abrir e funcionar
            sem internet por até 30 dias desde a última entrada/sincronização online, sem guardar a sua senha. Ao
            sair da conta, se esse prazo vencer ou se a sessão for encerrada no servidor, a cópia financeira deste
            aparelho e a autorização de uso sem internet são apagadas; alterações ainda não sincronizadas são
            avisadas antes de sair, porque seriam perdidas.
          </p>
        </Secao>

        <Secao titulo="Família: só quem você convidar">
          <p>
            Quem entra na sua família, com login próprio e convite aceito, vê os gastos, contas e orçamento da
            família — no nível que você escolher: <strong>só ver</strong> ou <strong>ver e lançar</strong>. Você pode
            mudar o acesso ou remover a pessoa a qualquer momento em Configurações → Minha família, e a pessoa pode
            sair sozinha. A remoção corta a nuvem na hora; a cópia já baixada no aparelho da pessoa some na
            próxima sincronização completa, e o uso sem internet já autorizado pode durar até 30 dias. Nunca passe a sua senha para um membro da família: cada um usa a própria conta.
          </p>
        </Secao>

        <Secao titulo="Consultor: só com o seu aceite, revogável">
          <p>
            Um consultor só enxerga os dados da sua família depois que você aceita o código dele em Configurações →
            Meu consultor, escolhendo se ele <strong>só vê</strong> ou <strong>também pode lançar</strong>. Você pode
            revogar o acesso quando quiser e ele corta na hora. As ações do consultor no vínculo ficam registradas
            para auditoria. Não aceite código de quem você não conhece e não confia.
          </p>
        </Secao>

        <Secao titulo="Banco conectado (Pluggy Passport): opcional e só leitura">
          <p>
            Se você conectar o banco, isso é feito pelo Pluggy Passport, serviço da Pluggy de{' '}
            <strong>uso pessoal, somente leitura e só das contas do próprio titular</strong>. O app nunca pede nem
            guarda a senha do seu banco: a autorização acontece no app ou site do banco, pelo Open Finance.
          </p>
          <p>
            A credencial do Passport que você colar em Configurações → Banco conectado fica guardada em um cofre no
            servidor, não volta para o navegador e não deve ser compartilhada com ninguém. Os lançamentos importados
            entram nos dados da sua família (quem tem acesso à família os vê, conforme o nível de cada um). Ao
            desconectar no app, a credencial é apagada do cofre e a sincronização para; os lançamentos já importados
            continuam até você apagá-los. Para revogar por completo, encerre também a autorização no Passport e, se
            quiser, no app do banco (Open Finance → compartilhamentos).
          </p>
        </Secao>

        <Secao titulo="Foto e extrato: leitura no aparelho">
          <p>
            A foto do caderno ou do cartão de ponto é lida <strong>no seu aparelho</strong> e não é enviada para
            servidor. Só vira lançamento o que você aprovar. Extratos OFX/CSV importados também são processados no
            aparelho para gerar os lançamentos que você confirmar.
          </p>
        </Secao>

        <Secao titulo="IA conectada (MCP): só se você ligar">
          <p>
            Se você conectar uma inteligência artificial em Configurações → Conectar IA (por exemplo Gemini, Claude
            ou Muse), ela passa a ler resumos das suas finanças — incluindo descrições de lançamentos e de Pix,
            que podem conter nomes de pessoas — e pode lançar ou editar <strong>só depois que você aprovar a
            prévia</strong>. Esses dados saem do app para o provedor de IA que você escolher, pelas regras dele.
            Conta privada e titular que você excluir nas preferências de privacidade da IA não são enviados. A
            conexão por login (OAuth) nasce <strong>só leitura</strong>; escrita é opção sua na tela de
            consentimento e, mesmo assim, cada escrita vira um pedido que só executa depois de você
            <strong> aprovar no app</strong> (Configurações → Conectar IA), uma única vez e dentro de poucos
            minutos. Você pode cortar chaves, voltar uma IA para só leitura e revogar concessões na mesma tela, e
            encerrar sessões em Segurança → Sair de todos os aparelhos. A IA de um membro da família lê os dados compartilhados da família; o que não deve sair,
            marque como conta privada.
          </p>
        </Secao>

        <Secao titulo="Avisos, voz, notificações do banco e câmbio">
          <p>
            Avisos de vencimento podem mostrar descrição e valor da conta na tela do aparelho e passam pelo serviço
            de notificações do sistema (no Android, o Firebase/Google; no navegador, o serviço de push dele). O
            lançamento por voz usa o reconhecimento do navegador/sistema, que pode enviar o áudio ao fornecedor
            dele (no Chrome, o Google); o app não grava nem guarda áudio. No aplicativo Android, se você ativar a
            leitura de notificações bancárias, ela é opcional, só dos bancos que você marcar, processada no
            aparelho e só vira lançamento com a sua confirmação. Cotações de moeda são buscadas em um serviço
            público de câmbio (Frankfurter), sem enviar seus dados financeiros.
          </p>
        </Secao>

        <Secao titulo="O que guardamos">
          <p>
            Apenas o necessário para o app funcionar: dados da conta (e-mail), os registros financeiros que você
            sincronizar, vínculos de família e consultor que você aceitar, preferências e — se você conectar o banco
            — os dados importados e a credencial no cofre. Hoje o uso é gratuito e não há cobrança, então não
            guardamos dados de pagamento.
          </p>
        </Secao>

        <Secao titulo="Você no controle: exportar e excluir">
          <p>
            Em <strong>Configurações → Meus dados</strong> você pode <strong>exportar os seus dados</strong>:
            além do backup e da planilha deste aparelho, há a exportação completa gerada no servidor com os dados
            sincronizados da sua conta (sem senhas, tokens nem credenciais). Ali também dá para apagar os dados
            deste aparelho e <strong>excluir a sua conta</strong> com os dados sincronizados na nuvem — a exclusão
            pede sua senha de novo (e o código do authenticator, se você tiver um), tenta desconectar o banco
            conectado na Pluggy e apaga em cascata. Exporte antes de excluir, porque depois não há como recuperar.
            Cópias de segurança do servidor, quando existirem, são eliminadas no ciclo normal de retenção, então a
            exclusão total pode levar um tempo. Hoje não há cobrança nem assinatura paga para cancelar; se um dia
            houver, o cancelamento será explicado antes de qualquer contratação e na exclusão.
          </p>
          <p>
            Você também pode revogar, a qualquer momento, o acesso de membros da família, de um consultor e a conexão
            com o banco, como explicado acima.
          </p>
        </Secao>

        <Secao titulo="Segurança e idade">
          <p>
            Use uma senha forte, única e não compartilhe com ninguém. Nenhum sistema é 100% seguro; se você suspeitar
            de acesso indevido, troque a senha em Configurações → Segurança e saia de todos os aparelhos. O app é
            feito para maiores de 18 anos; menores só com autorização e acompanhamento do responsável.
          </p>
        </Secao>

        <Secao titulo="Quem é o responsável e as bases legais">
          <p>
            O responsável pelo tratamento dos dados (controlador, na linguagem da LGPD) é a pessoa física que
            mantém este projeto pessoal, ainda sem empresa ou CNPJ. O canal para falar sobre os seus dados é{' '}
            <a className="font-medium text-ink underline" href={`mailto:${CONTATO_DADOS}`}>{CONTATO_DADOS}</a>.
            Tratamos dados para executar o serviço que você pediu (conta, sincronização, família, consultor e banco
            conectado), com o seu consentimento onde ele é necessário (convites, consultor e conexão bancária) e
            para segurança e prevenção de abuso.
          </p>
        </Secao>

        <Secao titulo="Por quanto tempo guardamos">
          <p>
            Os dados da conta ficam enquanto a conta existir. Se você criou a família e for sair, transfira antes
            a propriedade para outro membro (Configurações → Minha família): os dados da família passam para a
            conta de quem recebe e o histórico da transferência fica registrado. Registros de auditoria e de
            segurança são guardados só pelo prazo necessário para segurança e comprovação e depois apagados no
            ciclo de retenção; aceites e o histórico de transferência da família podem ser mantidos de forma
            anonimizada pelo tempo necessário para comprovação. Ao excluir a conta, os dados sincronizados são
            apagados e cópias de segurança do servidor saem no ciclo normal de retenção (backup diário guardado por
            até cerca de dois meses). Registros de aceite de termos e de consentimento do banco podem ser mantidos
            pelo tempo necessário para comprovar o que foi aceito, mesmo após a exclusão, sem os seus lançamentos.
            Dados só do aparelho saem quando você apaga em Configurações ou limpa o navegador.
          </p>
        </Secao>

        <Secao titulo="Seus direitos (LGPD)">
          <p>
            Você pode pedir confirmação do tratamento, acesso, correção, portabilidade (exportar em Configurações),
            anonimização ou exclusão, informação sobre compartilhamentos e revogação de consentimento. Muita coisa
            você faz sozinho no app: exportar, revogar família/consultor/banco e excluir a conta. Para o restante,
            escreva para o contato acima; responderemos em prazo razoável. Você também pode reclamar à ANPD.
          </p>
        </Secao>

        <Secao titulo="Cookies e armazenamento local">
          <p>
            Não usamos cookies de publicidade nem rastreadores de terceiros para anúncio. O app guarda no seu
            aparelho o necessário para funcionar: sessão de login, dados locais, tema, apresentação e preferências.
            Limpar os dados do navegador apaga essas informações deste aparelho.
          </p>
        </Secao>
        <Secao titulo="Planos, suporte e canais">
          <p>
            Hoje o uso é gratuito e a <strong>cobrança está desligada, sem previsão de ligar</strong>: não
            coletamos dados de pagamento, não pedimos cartão, nenhum plano pago pode ser contratado e não
            guardamos contato de interessados em plano futuro. Segurança, MFA, exportar, excluir e privacidade
            são sempre grátis. O suporte é o e-mail do responsável (acima), sem central de atendimento nem
            prazo garantido de resposta; se você escrever, guardamos a mensagem só para responder e cuidar do
            pedido, e você pode pedir a exclusão dela pelo mesmo canal. Não há canal oficial de WhatsApp do
            app e não pedimos dados por lá; compartilhar um texto pelo seu próprio WhatsApp é ação sua, e o
            app não lê suas conversas. O registro de erros do aparelho (diagnóstico sanitizado, sem e-mail,
            valores nem descrições) fica só neste aparelho e só sai daqui se você baixar e mandar para quem
            for ajudar. E, como dito no resumo: <strong>não vendemos seus dados</strong>.
          </p>
        </Secao>
        <Secao titulo="Mudanças e contato">
          <p>
            Esta página pode mudar conforme o app evolui; mudanças importantes serão avisadas no app e pedirão novo aceite registrado. Para exercer o controle sobre os seus dados (exportar, revogar acessos, excluir a conta), use as opções das Configurações ou escreva para o contato do responsável acima.
          </p>
        </Secao>
      </Card>
      <ConfiancaCard compacto />
    </>
  )
}
