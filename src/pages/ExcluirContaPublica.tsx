import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { Card } from '../components/ui'
import { CONTATO_DADOS } from '../domain/juridico'

/**
 * Página pública de exclusão de conta (lojas e LGPD): abre sem login,
 * explica o caminho dentro do app e o que acontece com os dados.
 * Nenhum formulário aqui e nenhuma senha é pedida nesta página — a
 * exclusão de verdade acontece logado, em Configurações → Meus dados,
 * com a confirmação digitada. Rota para integração em App.tsx:
 * <Route path="excluir-conta" element={<ExcluirContaPublica />} />
 * fora do Layout, ao lado de oauth/consent (URL: /#/excluir-conta).
 */
export default function ExcluirContaPublica() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <Logo className="h-12 w-12" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Excluir sua conta do Finanças da Família
          </h1>
          <p className="text-sm text-ink-secondary">
            Você pode excluir a conta e os dados sincronizados quando quiser, direto no app.
          </p>
        </div>
      </div>

      <Card className="space-y-5 text-sm leading-relaxed text-ink-secondary">
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">Como excluir (dentro do app)</h2>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Entre na sua conta no app ou no site.</li>
            <li>
              Abra <strong>Configurações → Meus dados</strong>.
            </li>
            <li>
              Se quiser guardar uma cópia, toque antes em <strong>Exportar meus dados</strong> —
              depois de excluir não há como recuperar.
            </li>
            <li>
              Em <strong>Excluir minha conta</strong>, digite <strong>EXCLUIR</strong>, marque que
              entendeu e confirme.
            </li>
          </ol>
          <p>
            <Link className="font-medium text-ink underline" to="/configuracoes">
              Abrir as Configurações
            </Link>{' '}
            (se ainda não estiver logado, o app pede o login primeiro).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">O que é apagado</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Seu login e os dados sincronizados na nuvem: contas, lançamentos, orçamento, metas e o restante dos registros da conta.</li>
            <li>Os dados guardados neste aparelho, ao concluir a exclusão nele.</li>
            <li>Acesso de família e de consultor ligado à sua conta, e a credencial do banco conectado guardada no cofre do servidor.</li>
          </ul>
          <p>
            Cópias de segurança do servidor, quando existirem, saem no ciclo normal de retenção
            (backup diário guardado por até cerca de dois meses), então a eliminação total pode
            levar um tempo. Registros de aceite de termos podem ser mantidos de forma anonimizada,
            sem os seus lançamentos, pelo tempo necessário para comprovar o que foi aceito.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">Antes de excluir, confira</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Você criou a família?</strong> Os dados da família moram na conta de quem
              criou. Se excluir sem transferir a propriedade antes (Configurações → Minha família
              → Transferir a propriedade), a família perde os dados junto. Se você só participa da
              família de outra pessoa, excluir a sua conta não apaga os dados dela.
            </li>
            <li>
              <strong>Banco conectado:</strong> desconecte no app e, para revogar por completo,
              encerre também a autorização no Pluggy Passport e no app do seu banco (Open Finance
              → compartilhamentos).
            </li>
            <li>
              <strong>Sem conta (só neste aparelho):</strong> não há o que excluir no servidor;
              apague os dados em Configurações ou limpe os dados do navegador/app.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-ink">Não consegue entrar na conta?</h2>
          <p>
            Use <strong>Esqueci minha senha</strong> na tela de entrada para recuperar o acesso e
            excluir por dentro do app. Se mesmo assim não conseguir, escreva para{' '}
            <a className="font-medium text-ink underline" href={`mailto:${CONTATO_DADOS}`}>
              {CONTATO_DADOS}
            </a>{' '}
            a partir do e-mail da conta, pedindo a exclusão. Nunca envie sua senha por e-mail —
            ela não é necessária para isso.
          </p>
          <p>
            Detalhes de privacidade e dos seus direitos estão na{' '}
            <Link className="font-medium text-ink underline" to="/privacidade">
              Política de Privacidade
            </Link>
            .
          </p>
        </section>
      </Card>
    </main>
  )
}
