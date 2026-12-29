/**
 * Índice das Configurações: grupos e itens na ordem em que a tela mostra.
 *
 * A tela era uma grade única de ~20 cartões misturados (aparência antes
 * de família, segurança no meio, backup no fim) e a pessoa tinha que
 * caçar. Aqui fica a ordem combinada, numa fonte só para a tela, a busca
 * e os testes concordarem:
 *
 * 1. Essencial primeiro, aberto: conta/segurança, família, banco/avisos.
 * 2. Depois aparência/ajuda e dados/backup.
 * 3. Avançado/administração por último, recolhido.
 *
 * Nada foi removido: todo cartão que existia é um item deste índice, com
 * palavras do dia a dia ("convidar", "trocar senha", "excel") para a
 * busca achar mesmo quem não sabe o nome técnico. Cartões que só
 * aparecem em certas situações (biometria no app instalado, cotações
 * com conta em moeda estrangeira...) levam `nota`, para a busca avisar
 * em vez de levar a pessoa a um espaço vazio.
 */

export interface GrupoConfiguracoes {
  id: string
  titulo: string
  descricao: string
  /** Essencial nasce aberto; o resto nasce recolhido (nada some: o índice abre). */
  abertoPorPadrao: boolean
}

export interface ItemConfiguracoes {
  /** Âncora na tela: o cartão mora em `config-<id>`. */
  id: string
  grupoId: string
  titulo: string
  /** Sinônimos em português comum, além do título. */
  palavrasChave: string
  /** Quando o cartão só aparece em certas situações. */
  nota?: string
  /**
   * Cartão extenso e de uso ocasional: nasce fechado, com título,
   * resumo e ícone de abrir (CardRecolhivel). Ação do dia a dia
   * (sincronizar banco, avisos, backup) não recolhe.
   */
  recolhivel?: boolean
  /** Resumo curto mostrado com o cartão fechado. */
  resumo?: string
}

export const GRUPOS_CONFIGURACOES: GrupoConfiguracoes[] = [
  {
    id: 'conta-seguranca',
    titulo: 'Sua conta e segurança',
    descricao: 'Senha, aparelhos conectados e proteção do aparelho.',
    abertoPorPadrao: true,
  },
  {
    id: 'familia-pessoas',
    titulo: 'Família e pessoas',
    descricao: 'Quem vê os números com você — e quem pode ajudar.',
    abertoPorPadrao: true,
  },
  {
    id: 'banco-avisos',
    titulo: 'Banco e avisos',
    descricao: 'Banco conectado, lembretes e avisos de vencimento.',
    abertoPorPadrao: true,
  },
  {
    id: 'aparencia-ajuda',
    titulo: 'Aparência e ajuda',
    descricao: 'Demonstração com família fictícia, modo simples, tema e passeio de boas-vindas.',
    abertoPorPadrao: false,
  },
  {
    id: 'dados-backup',
    titulo: 'Seus dados e backup',
    descricao: 'Cópia de segurança, planilha e revisão dos números.',
    abertoPorPadrao: false,
  },
  {
    id: 'avancado-admin',
    titulo: 'Avançado e administração',
    descricao: 'Moedas, IA, painel do consultor e ações delicadas. Abra só se precisar.',
    abertoPorPadrao: false,
  },
]

export const ITENS_CONFIGURACOES: ItemConfiguracoes[] = [
  // Sua conta e segurança
  {
    id: 'seguranca',
    grupoId: 'conta-seguranca',
    titulo: 'Segurança e senha',
    palavrasChave: 'conta e-mail email trocar senha sair de todos os aparelhos sessões login proteção checklist',
    recolhivel: true,
    resumo: 'Senha, authenticator, checklist de proteção e aparelhos conectados.',
  },
  {
    id: 'uso-sem-internet',
    grupoId: 'conta-seguranca',
    titulo: 'Uso sem internet',
    palavrasChave: 'offline sem internet modo avião sincronizar pendências validade trava aparelho dados guardados',
    recolhivel: true,
    resumo: 'Abrir e usar sem internet, validade de 30 dias, pendências e última sincronização.',
  },
  {
    id: 'biometria',
    grupoId: 'conta-seguranca',
    titulo: 'Segurança do aparelho (biometria)',
    palavrasChave: 'biometria digital rosto face id desbloqueio pin trava aparelho',
    nota: 'só aparece no app instalado',
  },
  // Família e pessoas
  {
    id: 'familia',
    grupoId: 'familia-pessoas',
    titulo: 'Minha família',
    palavrasChave: 'convidar convite esposa marido casal membro acesso remover pessoa compartilhar link código família',
    recolhivel: true,
    resumo: 'Convidar pessoas, ver quem entrou e ajustar o acesso de cada um.',
  },
  {
    id: 'titulares',
    grupoId: 'familia-pessoas',
    titulo: 'Titulares',
    palavrasChave: 'titular quem paga dono da conta casal divisão acerto',
    recolhivel: true,
    resumo: 'Pessoas da casa nos lançamentos e no acerto do casal.',
  },
  {
    id: 'consultor',
    grupoId: 'familia-pessoas',
    titulo: 'Meu consultor',
    palavrasChave: 'consultor ajuda profissional código vínculo revogar acesso reunião',
    recolhivel: true,
    resumo: 'Aceitar, acompanhar ou cortar o acesso do consultor financeiro.',
    nota: 'aparece quando você está logado',
  },
  // Banco e avisos
  {
    id: 'banco-conectado',
    grupoId: 'banco-avisos',
    titulo: 'Banco conectado',
    palavrasChave: 'banco pluggy conectar sincronizar extrato pix cartão conta automática revogar atualizar',
  },
  {
    id: 'notificacoes-banco',
    grupoId: 'banco-avisos',
    titulo: 'Lembretes e notificações do banco',
    palavrasChave: 'notificação lembrete android aviso reunião ponto push leitura do banco',
    recolhivel: true,
    resumo: 'Lembretes no aparelho e leitura opcional das notificações do banco.',
  },
  {
    id: 'avisos-vencimento',
    grupoId: 'banco-avisos',
    titulo: 'Avisos de vencimento',
    palavrasChave: 'vencimento alerta conta a pagar lembrete aviso push notificação boleto',
  },
  // Aparência e ajuda
  {
    id: 'demonstracao',
    grupoId: 'aparencia-ajuda',
    titulo: 'Ver demonstração',
    palavrasChave: 'demonstração demonstracao demo família fictícia familia ficticia exemplo testar mostrar marina rafael sair restaurar recomeçar app aplicativo',
    resumo: 'Família fictícia isolada para ver o aplicativo cheio, sem misturar com seus dados reais.',
  },
  {
    id: 'widgets',
    grupoId: 'aparencia-ajuda',
    titulo: 'Widgets na tela inicial',
    palavrasChave: 'widget widgets tela inicial android atalho privacidade discreto completo oculto livre hoje fatura assinaturas ponto',
    recolhivel: true,
    resumo: 'Instalar widgets no Android e escolher quanto eles mostram: discreto, completo ou oculto.',
  },
  {
    id: 'modo-simples',
    grupoId: 'aparencia-ajuda',
    titulo: 'Modo simples',
    palavrasChave: 'simples avançado detalhes técnicos tela limpa administração mostrar tudo',
  },
  {
    id: 'aparencia',
    grupoId: 'aparencia-ajuda',
    titulo: 'Aparência (tema e cores)',
    palavrasChave: 'tema escuro claro cor colorido essencial visual aparência',
  },
  {
    id: 'apresentacao',
    grupoId: 'aparencia-ajuda',
    titulo: 'Apresentação e primeiros passos',
    palavrasChave: 'apresentação tour passeio guiado ajuda primeiros passos checklist boas-vindas como usar',
    recolhivel: true,
    resumo: 'Passeio de boas-vindas, primeiros passos e tour pelas telas.',
  },
  {
    id: 'suporte-beta',
    grupoId: 'aparencia-ajuda',
    titulo: 'Suporte e beta',
    palavrasChave: 'suporte ajuda faq perguntas feedback erro dúvida duvida beta teste guiado convite canal contato privacidade',
    recolhivel: true,
    resumo: 'Canal provisório, perguntas frequentes, feedback sem envio automático e teste guiado do beta.',
  },
  // Seus dados e backup
  {
    id: 'onde-ficam',
    grupoId: 'dados-backup',
    titulo: 'Onde ficam seus dados',
    palavrasChave: 'dados nuvem aparelho sincronização quantos lançamentos contas categorias',
    recolhivel: true,
    resumo: 'Neste aparelho e, logado, na sua conta — com a contagem dos dados.',
  },
  {
    id: 'backup',
    grupoId: 'dados-backup',
    titulo: 'Backup (baixar cópia)',
    palavrasChave: 'backup cópia baixar exportar guardar arquivo segurança',
  },
  {
    id: 'planilha',
    grupoId: 'dados-backup',
    titulo: 'Planilha (Excel)',
    palavrasChave: 'excel planilha xlsx exportar compartilhar baixar',
  },
  {
    id: 'revisao-dados',
    grupoId: 'dados-backup',
    titulo: 'Revisão de dados',
    palavrasChave: 'revisão duplicidade duplicado pix vai-e-vem conferir limpar erro categorizar',
    recolhivel: true,
    resumo: 'Duplicidades prováveis e Pix entre pessoas para conferir e limpar.',
  },
  // Avançado e administração
  {
    id: 'cotacoes',
    grupoId: 'avancado-admin',
    titulo: 'Moedas e cotações',
    palavrasChave: 'moeda dólar euro cotação câmbio estrangeira converter',
    recolhivel: true,
    resumo: 'Valor das moedas estrangeiras usadas nas suas contas.',
    nota: 'aparece quando há conta em moeda estrangeira',
  },
  {
    id: 'conectar-ia',
    grupoId: 'avancado-admin',
    titulo: 'Conectar IA',
    palavrasChave: 'ia inteligência artificial claude chatgpt mcp chave acesso conectar',
  },
  {
    id: 'painel-consultor',
    grupoId: 'avancado-admin',
    titulo: 'Administração: painel do consultor',
    palavrasChave: 'consultor painel administração clientes plano',
    nota: 'só para quem é consultor',
  },
  {
    id: 'operador',
    grupoId: 'avancado-admin',
    titulo: 'Quem está usando agora (auditoria)',
    palavrasChave: 'operador auditoria registro quem mexeu nome histórico',
  },
  {
    id: 'backup-automatico',
    grupoId: 'avancado-admin',
    titulo: 'Backup automático do servidor',
    palavrasChave: 'backup automático servidor agendado administração',
    nota: 'só administração',
  },
  {
    id: 'restaurar-backup',
    grupoId: 'avancado-admin',
    titulo: 'Restaurar backup',
    palavrasChave: 'restaurar importar arquivo recuperar voltar cópia',
  },
  {
    id: 'meus-dados',
    grupoId: 'avancado-admin',
    titulo: 'Meus dados (exportar e excluir conta)',
    palavrasChave: 'excluir conta apagar conta privacidade lgpd exportar dados sair da família',
  },
  {
    id: 'comecar-do-zero',
    grupoId: 'avancado-admin',
    titulo: 'Começar do zero',
    palavrasChave: 'zerar limpar recomeçar apagar lançamentos preservar categorias começar de novo',
  },
  {
    id: 'zona-de-risco',
    grupoId: 'avancado-admin',
    titulo: 'Zona de risco (apagar tudo do aparelho)',
    palavrasChave: 'apagar tudo excluir dados aparelho reset zerar aparelho',
  },
]

export function grupoDoItem(item: ItemConfiguracoes): GrupoConfiguracoes {
  return GRUPOS_CONFIGURACOES.find((g) => g.id === item.grupoId) ?? GRUPOS_CONFIGURACOES[0]
}

export function itensDoGrupo(grupoId: string): ItemConfiguracoes[] {
  return ITENS_CONFIGURACOES.filter((item) => item.grupoId === grupoId)
}

/** Minúsculas e sem acento: "notificacao" acha "notificações". */
export function normalizarBuscaConfiguracoes(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Busca do índice: cada palavra digitada precisa aparecer no título, nas
 * palavras-chave ou no nome do grupo. Termo vazio devolve tudo, na ordem
 * da tela (essencial primeiro). Quem casa no título vem antes de quem só
 * casa nas palavras-chave.
 */
export function buscarItensConfiguracoes(termo: string): ItemConfiguracoes[] {
  const palavras = normalizarBuscaConfiguracoes(termo).split(/\s+/).filter(Boolean)
  if (palavras.length === 0) return ITENS_CONFIGURACOES

  const pontuados: { item: ItemConfiguracoes; pontos: number; ordem: number }[] = []
  ITENS_CONFIGURACOES.forEach((item, ordem) => {
    const titulo = normalizarBuscaConfiguracoes(item.titulo)
    const resto = normalizarBuscaConfiguracoes(`${item.palavrasChave} ${grupoDoItem(item).titulo}`)
    if (!palavras.every((p) => titulo.includes(p) || resto.includes(p))) return
    const pontos = palavras.filter((p) => titulo.includes(p)).length
    pontuados.push({ item, pontos, ordem })
  })
  return pontuados
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem)
    .map(({ item }) => item)
}
