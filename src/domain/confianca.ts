import { CONTATO_DADOS, DATA_JURIDICO, VERSAO_PRIVACIDADE, VERSAO_TERMOS } from './juridico'

/**
 * Confiança visível (frente A): o que a pessoa precisa saber para
 * confiar no app, num lugar só e em linguagem simples — segurança,
 * status, suporte, versões, exportar/excluir, dados não vendidos e o
 * Pluggy explicado sem letra miúda.
 *
 * Só afirma o que é verdade hoje. Nada de selo inventado, SLA que não
 * existe ou "100% seguro": o suporte é o e-mail do responsável de um
 * projeto pessoal, e a cobrança está desligada.
 */

/**
 * Versão do app mostrada para a pessoa. Manter igual ao `version` do
 * `package.json` e ao `versionName` do Android a cada release.
 */
export const VERSAO_APP = '1.5.0'

export interface ItemConfianca {
  id: string
  titulo: string
  texto: string
  /** Rota interna existente; nunca inventar rota nova aqui. */
  rota?: string
  rotuloLink?: string
  /** Link externo (só `mailto:` do suporte, hoje). */
  href?: string
}

export const ITENS_CONFIANCA: readonly ItemConfianca[] = [
  {
    id: 'dados-nao-vendidos',
    titulo: 'Seus dados não são vendidos',
    texto:
      'Não vendemos seus dados e não usamos suas informações para publicidade. Sem conta, tudo fica só no seu aparelho; com conta, só você, quem você convidar para a família e um consultor que você aceitar enxergam.',
    rota: '/privacidade',
    rotuloLink: 'Ler a Privacidade',
  },
  {
    id: 'seguranca',
    titulo: 'Segurança sempre grátis',
    texto:
      'Senha forte e única, código do authenticator (MFA), trava por biometria no aparelho e sair de todos os aparelhos ficam em Configurações — em qualquer plano, inclusive no grátis. Nenhum sistema é 100% seguro; por isso exportar e excluir também são sempre grátis.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações e buscar “Segurança”',
  },
  {
    id: 'exportar-excluir',
    titulo: 'Exportar e excluir quando quiser',
    texto:
      'Em Configurações → Meus dados você baixa backup e planilha, pede a exportação completa do servidor e exclui a conta com os dados sincronizados. Sem pagar nada e sem precisar falar com ninguém. Exporte antes de excluir: depois não há como recuperar.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações e buscar “Meus dados”',
  },
  {
    id: 'pluggy',
    titulo: 'Banco conectado, explicado',
    texto:
      'Conectar o banco é opcional e funciona pelo Pluggy Passport, serviço da Pluggy de uso pessoal e somente leitura: lê saldos e transações das suas próprias contas, do seu próprio CPF, e não faz pagamentos. O app nunca pede a senha do seu banco — a autorização é no app ou site do banco, pelo Open Finance, e dá para revogar no app, no Passport e no banco. Não é uma conexão comercial do plano: cada pessoa usa o próprio Passport.',
    rota: '/termos',
    rotuloLink: 'Ver nos Termos de Uso',
  },
  {
    id: 'status',
    titulo: 'Status de hoje, sem maquiagem',
    texto:
      'Projeto pessoal, ainda sem empresa ou CNPJ por trás. Cobrança desligada: não há checkout, assinatura nem pedido de cartão, e o uso atual é gratuito. Planos pagos são vitrine e lista de espera até existirem CNPJ, nota, política de reembolso e revisão jurídica.',
    rota: '/planos',
    rotuloLink: 'Ver os planos',
  },
  {
    id: 'suporte',
    titulo: 'Suporte pelo e-mail do responsável',
    texto: `Não há central de atendimento nem prazo garantido de resposta: quem responde é a pessoa que mantém o projeto, pelo e-mail ${CONTATO_DADOS}. Para exercer seus direitos sobre os dados, esse também é o canal — e muita coisa você faz sozinho no app (exportar, revogar acessos, excluir).`,
    href: `mailto:${CONTATO_DADOS}?subject=${encodeURIComponent('Suporte — Finanças da Família')}`,
    rotuloLink: 'Escrever para o suporte',
  },
  {
    id: 'versoes',
    titulo: 'Versões, à vista',
    texto: `App versão ${VERSAO_APP}. Termos de Uso versão ${VERSAO_TERMOS} e Privacidade versão ${VERSAO_PRIVACIDADE}, atualizados em ${DATA_JURIDICO}; o aceite fica registrado com data e hora, e mudança importante pede novo aceite.`,
    rota: '/termos',
    rotuloLink: 'Ler os Termos de Uso',
  },
  {
    id: 'demonstracao',
    titulo: 'Demonstração isolada dos seus dados',
    texto:
      'A demonstração abre uma família fictícia completa, em banco local separado e sem sincronizar: nada mistura com a sua conta real, e sair restaura tudo como estava. Fica em Configurações → Demonstração.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações e buscar “Demonstração”',
  },
]
