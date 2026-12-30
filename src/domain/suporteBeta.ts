import { CONTATO_DADOS } from './juridico'
import { VERSAO_APP } from './confianca'

/**
 * Suporte formal sem custo + beta real (frente suporte/beta).
 *
 * O que existe hoje, sem inventar estrutura: um projeto pessoal em beta,
 * ainda sem empresa/CNPJ e sem encarregado de dados (DPO) formal. O canal
 * provisório é o e-mail da pessoa física responsável (CONTATO_DADOS, o
 * mesmo dos Termos/Privacidade) — sem central de atendimento e sem prazo
 * garantido de resposta.
 *
 * Regras desta frente:
 * - Feedback NUNCA é enviado automaticamente para serviço externo. O app
 *   só prepara o texto; copiar, compartilhar ou abrir o e-mail é sempre
 *   uma ação explícita da pessoa, que revisa antes de enviar.
 * - Por padrão o feedback não leva nenhum dado financeiro, nome, e-mail
 *   ou identificador. O diagnóstico opcional (desligado por padrão) leva
 *   só versão do app e contexto genérico (demonstração/simples/online).
 * - Métricas são apenas locais e consentidas (opt-in, desligado por
 *   padrão): contadores de uma lista fechada de eventos desta tela, sem
 *   PII, sem valores, sem rastreamento invasivo e sem sair do aparelho
 *   a menos que a pessoa copie/compartilhe o resumo por vontade própria.
 * - Checklist beta e métricas vivem em localStorage comum: na
 *   demonstração, o snapshot da demo isola essas chaves do estado real
 *   (ver demonstracao/modo.ts), então nada mistura.
 */

export const CANAL_SUPORTE = CONTATO_DADOS

export const CHAVE_CHECKLIST_BETA = 'financas-familia:beta:checklist:v1'
export const CHAVE_METRICAS_LOCAIS = 'financas-familia:beta:metricas-locais:v1'

/** Status honesto do serviço, para a tela de suporte mostrar sem maquiagem. */
export const STATUS_SERVICO: readonly { id: string; titulo: string; texto: string }[] = [
  {
    id: 'beta',
    titulo: 'Beta real, em evolução',
    texto:
      'O app está em fase beta: funciona para o uso real, mas ainda muda com frequência e pode ter falhas. Se algo travar, conte pelo canal abaixo — é assim que ele melhora.',
  },
  {
    id: 'sem-empresa',
    titulo: 'Projeto pessoal, sem empresa por trás',
    texto:
      'O Finanças da Família é um projeto pessoal, ainda sem empresa nem CNPJ por trás, e não há um encarregado de dados (DPO) formal nomeado. Quem responde é a pessoa física que mantém o projeto.',
  },
  {
    id: 'canal-provisorio',
    titulo: 'Canal provisório de suporte e privacidade',
    texto: `O canal provisório para suporte e para falar sobre os seus dados (direitos da LGPD) é o e-mail ${CANAL_SUPORTE}. Não há central de atendimento, telefone nem prazo garantido de resposta; respondemos em prazo razoável, na ordem de chegada.`,
  },
  {
    id: 'gratuito',
    titulo: 'Gratuito hoje, cobrança desligada',
    texto:
      'O uso atual é gratuito e a cobrança está desligada, sem previsão de ligar: não há checkout, assinatura, pedido de cartão nem fila de aviso, e nenhum plano pago está à venda.',
  },
  {
    id: 'sem-rastreamento',
    titulo: 'Sem rastreamento invasivo',
    texto:
      'Não vendemos seus dados, não usamos suas informações para publicidade e não há rastreador de terceiros para anúncio. As únicas métricas desta tela são contadores locais, só se você ligar, e nunca saem do aparelho sozinhas.',
  },
]

export interface ItemFaq {
  id: string
  pergunta: string
  resposta: string
  rota?: string
  rotuloLink?: string
}

export const FAQ_SUPORTE: readonly ItemFaq[] = [
  {
    id: 'comecar',
    pergunta: 'Por onde começo, sem risco para os meus dados?',
    resposta:
      'Comece pela demonstração: ela abre uma família fictícia completa, em banco local separado e sem sincronizar. Nada mistura com a sua conta real, e sair restaura tudo como estava. Fica em Configurações → Ver demonstração.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações',
  },
  {
    id: 'local-ou-nuvem',
    pergunta: 'Preciso criar conta? Onde ficam os meus dados?',
    resposta:
      'Não precisa. Sem conta, tudo fica só no seu aparelho (atenção: limpar o navegador apaga — baixe um backup em Configurações). Com conta, os dados sincronizam para a nuvem para você acessar de outros aparelhos, e só você, quem você convidar para a família e um consultor que você aceitar enxergam.',
    rota: '/privacidade',
    rotuloLink: 'Ler a Privacidade',
  },
  {
    id: 'convidar-familia',
    pergunta: 'Como convido alguém da família?',
    resposta:
      'Em Configurações → Minha família você gera um convite e escolhe o nível de acesso: só ver ou ver e lançar. Cada pessoa usa a própria conta — nunca passe a sua senha. Dá para mudar o acesso ou remover a pessoa a qualquer momento.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações',
  },
  {
    id: 'banco-conectado',
    pergunta: 'Conectar o banco é obrigatório? É seguro?',
    resposta:
      'Não é obrigatório. Se conectar, é pelo Pluggy Passport, serviço da Pluggy de uso pessoal e somente leitura, só das suas próprias contas. O app nunca pede nem guarda a senha do seu banco: a autorização acontece no app ou site do banco, pelo Open Finance, e dá para revogar no app, no Passport e no banco.',
    rota: '/termos',
    rotuloLink: 'Ver nos Termos de Uso',
  },
  {
    id: 'sem-internet',
    pergunta: 'O app funciona sem internet?',
    resposta:
      'Depois de entrar e sincronizar, o app guarda uma cópia neste aparelho e abre sem internet por até 30 dias desde a última entrada/sincronização online, sem guardar a sua senha. Alterações feitas offline sincronizam quando a conexão voltar.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações',
  },
  {
    id: 'exportar-excluir',
    pergunta: 'Como exporto ou apago os meus dados?',
    resposta:
      'Em Configurações → Meus dados você pode exportar: baixa backup e planilha, pede a exportação completa do servidor e exclui a conta com os dados sincronizados — grátis e sem falar com ninguém. Exporte antes de excluir: depois não há como recuperar.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações',
  },
  {
    id: 'privacidade-direitos',
    pergunta: 'Como falo sobre privacidade e meus direitos (LGPD)?',
    resposta: `Muita coisa você faz sozinho no app: exportar, revogar família/consultor/banco e excluir a conta. Para o restante (acesso, correção, exclusão, revogação de consentimento), escreva para ${CANAL_SUPORTE} — é o canal provisório da pessoa física responsável, ainda sem empresa, CNPJ ou encarregado (DPO) formal. Você também pode reclamar à ANPD.`,
    rota: '/privacidade',
    rotuloLink: 'Ler a Privacidade',
  },
  {
    id: 'planos-pagos',
    pergunta: 'O app é pago? Preciso cadastrar cartão?',
    resposta:
      'Hoje o uso é gratuito e a cobrança está desligada, sem previsão de ligar: não há checkout, pedido de cartão nem fila de aviso, e nenhum plano pago pode ser contratado. A página de Planos só descreve o uso atual. Segurança, MFA, exportar, excluir e privacidade são sempre grátis.',
    rota: '/planos',
    rotuloLink: 'Ver o uso atual',
  },
  {
    id: 'iphone-loja',
    pergunta: 'Tem aplicativo para iPhone ou na loja de aplicativos?',
    resposta:
      'Não. O app instalado é Android; a versão web pode servir como acesso eventual pelo navegador, mas não há aplicativo para iPhone nem widgets de iPhone, e isso não está prometido. Widgets, leitura de notificações do banco e avisos com o app fechado são do Android instalado.',
    rota: '/planos',
    rotuloLink: 'Ver o uso atual',
  },
  {
    id: 'whatsapp-oficial',
    pergunta: 'O suporte é pelo WhatsApp?',
    resposta:
      'Não há canal oficial de WhatsApp do app e nunca pedimos senha ou dados por lá. Suporte e privacidade são pelo e-mail do responsável. Compartilhar um acerto pelo seu próprio WhatsApp é só compartilhar um texto que você revisa — o app não lê suas conversas.',
  },
  {
    id: 'backup-externo',
    pergunta: 'Como guardo uma cópia dos meus dados fora do app?',
    resposta:
      'Em Configurações → Backup você baixa o arquivo JSON e guarda onde quiser (por exemplo, no seu Drive), e pode ligar um lembrete semanal ou mensal da cópia externa — quando vencer, o app avisa na tela Hoje. Com o app fechado nada é exportado sozinho: a cópia sai com um toque seu. A planilha serve para olhar; quem restaura é o JSON.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações',
  },
  {
    id: 'serasa-pj-manual',
    pergunta: 'Serasa, Registrato e PJ pedem senha ou CNPJ?',
    resposta:
      'Não. Serasa e Registrato funcionam pelo relatório oficial que você mesmo baixa no canal oficial e traz para o app (PDF, foto, texto ou à mão), com prévia para conferir — o app nunca pede a senha dessas contas, e CPF/CNPJ são removidos antes da leitura e não são guardados. O fechamento PJ/MEI é manual, separado da casa, e não pede CNPJ nem conecta conta comercial.',
    rota: '/credito-oficial',
    rotuloLink: 'Abrir Serasa e Registrato',
  },
  {
    id: 'tempo-resposta',
    pergunta: 'Em quanto tempo o suporte responde?',
    resposta:
      'Não há central de atendimento nem prazo garantido: quem responde é a pessoa que mantém o projeto, pelo e-mail do canal provisório. Antes de escrever, veja se a resposta já está aqui no FAQ — e, se for um erro, conte em qual tela aconteceu e o que você fez, sem mandar senhas nem dados bancários.',
  },
  {
    id: 'feedback-privacidade',
    pergunta: 'O feedback envia meus dados financeiros?',
    resposta:
      'Não. O formulário desta tela só prepara um texto no seu aparelho: nada é enviado automaticamente. Por padrão ele não leva valores, contas, nome nem e-mail. Copiar, compartilhar ou abrir o e-mail é sempre você quem faz, depois de revisar o texto.',
  },
  {
    id: 'beta-expectativa',
    pergunta: 'O que significa o app estar em beta?',
    resposta:
      'Significa uso real com evolução frequente: telas podem mudar, uma falha pode aparecer e o suporte é o e-mail do responsável, sem SLA. Em troca, quem testa agora ajuda a decidir o que vem depois. Mantenha um backup baixado (Configurações → Backup) por precaução.',
  },
  {
    id: 'modo-simples',
    pergunta: 'A tela está complicada demais. Tem um modo simples?',
    resposta:
      'Tem, e ele já vem ligado: o app mostra o uso do dia a dia em português comum e guarda detalhe técnico atrás de "Detalhes técnicos". Você liga ou desliga em Configurações → Modo simples; a escolha vale neste aparelho.',
    rota: '/configuracoes',
    rotuloLink: 'Abrir Configurações',
  },
]

/** Busca simples no FAQ (sem acento), igual ao espírito da busca de Configurações. */
export function buscarFaq(termo: string): ItemFaq[] {
  const normalizar = (t: string) =>
    t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const palavras = normalizar(termo).split(/\s+/).filter(Boolean)
  if (palavras.length === 0) return [...FAQ_SUPORTE]
  // Quem casa na pergunta vem antes de quem só casa na resposta.
  return FAQ_SUPORTE.map((item, ordem) => {
    const pergunta = normalizar(item.pergunta)
    const texto = normalizar(`${item.pergunta} ${item.resposta}`)
    if (!palavras.every((p) => texto.includes(p))) return null
    return { item, ordem, pontos: palavras.filter((p) => pergunta.includes(p)).length }
  })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem)
    .map((r) => r.item)
}

// ---------------------------------------------------------------- feedback

export const TIPOS_FEEDBACK = [
  { id: 'erro', rotulo: 'Algo deu errado (erro)' },
  { id: 'duvida', rotulo: 'Dúvida' },
  { id: 'ideia', rotulo: 'Ideia ou sugestão' },
  { id: 'elogio', rotulo: 'Elogio' },
  { id: 'privacidade', rotulo: 'Privacidade / meus dados' },
] as const

export type TipoFeedback = (typeof TIPOS_FEEDBACK)[number]['id']

export const LIMITE_MENSAGEM_FEEDBACK = 2000

export interface EntradaFeedback {
  tipo: TipoFeedback
  /** Tela onde aconteceu, texto livre curto da pessoa (opcional). */
  tela?: string
  mensagem: string
  /** Desligado por padrão: só versão/contexto genérico, nunca dados. */
  incluirDiagnostico?: boolean
  demonstracao?: boolean
  modoSimples?: boolean
  online?: boolean
}

export interface FeedbackPreparado {
  assunto: string
  corpo: string
  textoCompleto: string
  linkEmail: string
  avisos: string[]
}

const ROTULO_TIPO: Record<TipoFeedback, string> = Object.fromEntries(
  TIPOS_FEEDBACK.map((t) => [t.id, t.rotulo]),
) as Record<TipoFeedback, string>

/**
 * Sinais de dado sensível colado sem querer. Só AVISA (quem decide é a
 * pessoa); nunca bloqueia nem altera o texto dela.
 */
export function avisosDadoSensivel(texto: string): string[] {
  const avisos: string[] = []
  if (/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(texto)) {
    avisos.push('Parece haver um CPF no texto. Apague antes de enviar — o suporte não precisa dele.')
  }
  if (/\b(?:\d[ -]?){13,19}\b/.test(texto.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, ''))) {
    avisos.push('Parece haver um número longo (cartão ou conta) no texto. Apague antes de enviar.')
  }
  if (/senha\s*[:=]/i.test(texto)) {
    avisos.push('Nunca envie a sua senha — nem para o suporte. Apague esse trecho.')
  }
  if (/R\$\s*[\d.,]+/.test(texto)) {
    avisos.push('Há um valor em reais no texto. Se não for necessário para explicar o problema, apague.')
  }
  return avisos
}

/**
 * Prepara o feedback (assunto/corpo/texto/link de e-mail) SEM enviar nada.
 * Sem dados financeiros, nome, e-mail ou identificadores por padrão.
 */
export function prepararFeedback(entrada: EntradaFeedback): FeedbackPreparado {
  const mensagem = entrada.mensagem.trim().slice(0, LIMITE_MENSAGEM_FEEDBACK)
  const tela = (entrada.tela ?? '').trim().slice(0, 80)
  const assunto = `[${ROTULO_TIPO[entrada.tipo]}] Finanças da Família — suporte beta`
  const linhas = [
    `Tipo: ${ROTULO_TIPO[entrada.tipo]}`,
    ...(tela ? [`Tela: ${tela}`] : []),
    ...(entrada.demonstracao ? ['Contexto: demonstração (família fictícia)'] : []),
    '',
    mensagem || '(escreva aqui o que aconteceu)',
  ]
  if (entrada.incluirDiagnostico) {
    linhas.push(
      '',
      '--- Diagnóstico opcional (sem dados financeiros) ---',
      `Versão do app: ${VERSAO_APP}`,
      `Modo: ${entrada.demonstracao ? 'demonstração' : 'conta real'}`,
      `Modo simples: ${entrada.modoSimples ? 'ligado' : 'desligado'}`,
      `Internet no momento: ${entrada.online ? 'online' : 'offline'}`,
    )
  }
  const corpo = linhas.join('\n')
  return {
    assunto,
    corpo,
    textoCompleto: `Assunto: ${assunto}\nPara: ${CANAL_SUPORTE}\n\n${corpo}`,
    linkEmail: `mailto:${CANAL_SUPORTE}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`,
    avisos: avisosDadoSensivel(`${tela} ${mensagem}`),
  }
}

// ------------------------------------------------------- convite/teste beta

export interface ItemChecklistBeta {
  id: string
  titulo: string
  como: string
  rota?: string
  rotuloLink?: string
}

/** Teste guiado do beta: passos curtos, na ordem, sem tocar em dado real à força. */
export const CHECKLIST_BETA: readonly ItemChecklistBeta[] = [
  {
    id: 'demo',
    titulo: 'Abrir a demonstração',
    como: 'Configurações → Ver demonstração. É uma família fictícia isolada: explore sem medo e saia quando quiser.',
    rota: '/configuracoes',
    rotuloLink: 'Ir para Configurações',
  },
  {
    id: 'hoje',
    titulo: 'Entender a tela Hoje',
    como: 'Na demonstração ou na sua conta, veja quanto pode gastar hoje e o que vence em seguida.',
    rota: '/',
    rotuloLink: 'Ir para Hoje',
  },
  {
    id: 'lancamento',
    titulo: 'Lançar um gasto e uma receita',
    como: 'Um lançamento de cada tipo, com categoria. Na demonstração é fictício; na conta real, use valores de verdade só se quiser.',
    rota: '/lancamentos',
    rotuloLink: 'Ir para Lançamentos',
  },
  {
    id: 'vencimento',
    titulo: 'Conferir vencimentos',
    como: 'Veja as contas que vencem e, se quiser, ligue os avisos de vencimento em Configurações.',
    rota: '/vencimentos',
    rotuloLink: 'Ir para Vencimentos',
  },
  {
    id: 'familia',
    titulo: 'Convidar alguém da família (opcional)',
    como: 'Configurações → Minha família: gere o convite e escolha só ver ou ver e lançar. Cada um com a própria conta.',
    rota: '/configuracoes',
    rotuloLink: 'Ir para Configurações',
  },
  {
    id: 'backup',
    titulo: 'Baixar um backup',
    como: 'Configurações → Backup (baixar cópia). Na demonstração nenhum arquivo real é baixado; na conta real, guarde o arquivo em lugar seguro.',
    rota: '/configuracoes',
    rotuloLink: 'Ir para Configurações',
  },
  {
    id: 'feedback',
    titulo: 'Contar como foi',
    como: 'Use o formulário de feedback desta tela: o que funcionou, o que travou e o que faltou. Nada é enviado sem você revisar e enviar.',
  },
]

export type EstadoChecklistBeta = Record<string, boolean>

export function interpretarChecklistBeta(bruto: string | null | undefined): EstadoChecklistBeta {
  if (!bruto) return {}
  try {
    const parsed = JSON.parse(bruto) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const validos = new Set(CHECKLIST_BETA.map((i) => i.id))
    const estado: EstadoChecklistBeta = {}
    for (const [id, valor] of Object.entries(parsed as Record<string, unknown>)) {
      if (validos.has(id) && valor === true) estado[id] = true
    }
    return estado
  } catch {
    return {}
  }
}

export function progressoChecklistBeta(estado: EstadoChecklistBeta): { feitos: number; total: number } {
  return {
    feitos: CHECKLIST_BETA.filter((i) => estado[i.id]).length,
    total: CHECKLIST_BETA.length,
  }
}

/**
 * Convite para testar o beta. Honesto: gratuito hoje, beta de verdade,
 * começa pela demonstração. Não leva nenhum dado de quem convida.
 */
export function textoConviteBeta(link: string): string {
  return [
    'Estou testando o Finanças da Família, um app para organizar o dinheiro da casa (gastos, vencimentos, orçamento e casal/família).',
    '',
    'Ele está em beta e hoje é gratuito (cobrança desligada). Dá para começar pela demonstração, com uma família fictícia, sem criar conta e sem misturar com dados reais.',
    '',
    `Se quiser testar: ${link}`,
    'Depois de abrir, vá em Configurações → Ver demonstração. E me conta o que achou — o retorno de quem testa é o que faz o app melhorar.',
  ].join('\n')
}

// ------------------------------------------------- métricas locais (opt-in)

/** Lista fechada: só ações desta tela, sem PII, sem valores, sem telas livres. */
export const EVENTOS_METRICAS_LOCAIS = [
  'abriu-suporte',
  'buscou-faq',
  'preparou-feedback',
  'copiou-feedback',
  'compartilhou-feedback',
  'abriu-email-feedback',
  'concluiu-item-beta',
  'copiou-convite-beta',
] as const

export type EventoMetricaLocal = (typeof EVENTOS_METRICAS_LOCAIS)[number]

export interface MetricasLocais {
  /** Opt-in explícito; desligado por padrão. */
  consentido: boolean
  /** Data (AAAA-MM-DD) em que a pessoa ligou; null se nunca ligou. */
  desde: string | null
  contagens: Partial<Record<EventoMetricaLocal, number>>
}

export const METRICAS_LOCAIS_VAZIAS: MetricasLocais = { consentido: false, desde: null, contagens: {} }

export function interpretarMetricasLocais(bruto: string | null | undefined): MetricasLocais {
  if (!bruto) return { ...METRICAS_LOCAIS_VAZIAS, contagens: {} }
  try {
    const parsed = JSON.parse(bruto) as Partial<MetricasLocais>
    const validos = new Set<string>(EVENTOS_METRICAS_LOCAIS)
    const contagens: MetricasLocais['contagens'] = {}
    for (const [id, valor] of Object.entries(parsed.contagens ?? {})) {
      if (validos.has(id) && typeof valor === 'number' && Number.isFinite(valor) && valor > 0) {
        contagens[id as EventoMetricaLocal] = Math.floor(valor)
      }
    }
    return {
      consentido: parsed.consentido === true,
      desde: typeof parsed.desde === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.desde) ? parsed.desde : null,
      contagens,
    }
  } catch {
    return { ...METRICAS_LOCAIS_VAZIAS, contagens: {} }
  }
}

/** Só conta com consentimento ligado; sem consentimento, devolve igual. */
export function registrarEventoLocal(metricas: MetricasLocais, evento: EventoMetricaLocal): MetricasLocais {
  if (!metricas.consentido) return metricas
  return {
    ...metricas,
    contagens: { ...metricas.contagens, [evento]: (metricas.contagens[evento] ?? 0) + 1 },
  }
}

export function definirConsentimentoMetricas(
  metricas: MetricasLocais,
  consentido: boolean,
  hoje: string,
): MetricasLocais {
  if (!consentido) return { consentido: false, desde: null, contagens: {} }
  return { consentido: true, desde: metricas.desde ?? hoje, contagens: metricas.contagens }
}

/** Resumo que a pessoa pode copiar/compartilhar por vontade própria. */
export function resumoMetricasLocais(metricas: MetricasLocais): string {
  const linhas = EVENTOS_METRICAS_LOCAIS.filter((e) => (metricas.contagens[e] ?? 0) > 0).map(
    (e) => `- ${e}: ${metricas.contagens[e]}`,
  )
  return [
    'Métricas locais do beta (contadores neste aparelho, sem dados pessoais nem financeiros)',
    metricas.desde ? `Contando desde: ${metricas.desde}` : 'Contagem não iniciada',
    ...(linhas.length ? linhas : ['- nenhum evento contado ainda']),
  ].join('\n')
}
