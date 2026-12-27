/**
 * Avisos de segurança de vez em quando, sem invadir: no máximo uma
 * dica por vez na tela Hoje, espaçada (~30 dias entre uma e outra),
 * dispensável com "Entendi" (volta no próximo ciclo da rotação) ou
 * "Não mostrar de novo" (some para sempre). Nunca bloqueia o uso.
 *
 * As preferências sincronizam (tabela preferencias_usuario, chave
 * 'seguranca') para a dispensa valer em todos os aparelhos.
 */

export interface DicaSeguranca {
  id: string
  titulo: string
  texto: string
}

export const DICAS_SEGURANCA: DicaSeguranca[] = [
  {
    id: 'senha-unica',
    titulo: 'Senha longa e só sua',
    texto:
      'Se a senha daqui for a mesma de outro site e aquele site vazar, tentam ela aqui. Troque por uma senha longa que você não usa em nenhum outro lugar — em Configurações → Segurança.',
  },
  {
    id: 'celular-email',
    titulo: 'Celular e e-mail são a chave',
    texto:
      'Quem pega seu celular desbloqueado entra no app, e quem entra no seu e-mail consegue redefinir a senha. Mantenha bloqueio de tela no celular e proteja o e-mail com senha forte e verificação em duas etapas.',
  },
  {
    id: 'golpe-link',
    titulo: 'Cuidado com link falso',
    texto:
      'Golpe comum: mensagem com link imitando banco ou o app, pedindo senha. Este app nunca pede a senha do seu banco — nem por e-mail, nem por mensagem. Na dúvida, não clique: abra o app pelo ícone de sempre.',
  },
  {
    id: 'vazamento-empresas',
    titulo: 'E se uma empresa vazar dados?',
    texto:
      'Nenhum sistema é 100%. Aqui, a conexão com o banco é só leitura (não move dinheiro), há cópia de segurança dos seus dados e você pode revogar o acesso ao banco e sair de todos os aparelhos quando quiser, em Configurações.',
  },
  {
    id: 'authenticator',
    titulo: 'Authenticator protege a conta',
    texto: 'Ative a verificacao em duas etapas em Configuracoes, Seguranca. Mesmo com sua senha, sem o codigo do authenticator ninguem entra.',
  },
]

export interface PreferenciasSeguranca {
  /** id da dica -> 'entendi' (volta no próximo ciclo) | 'nunca' (não mostrar de novo) */
  dispensadas: Record<string, 'entendi' | 'nunca'>
  /** Última dica exibida/dispensada, para a rotação seguir de onde parou. */
  ultimaDicaId?: string
  /** Data ISO (AAAA-MM-DD) da última dispensa — a próxima só ~30 dias depois. */
  ultimaDispensaEm?: string
  /** E-mail de segurança mensal (só sai quando o SMTP estiver ativo). */
  emailMensal: boolean
  /** Último e-mail de segurança enviado (AAAA-MM-DD), para no máximo um por mês. */
  ultimoEmailEm?: string
  /** Quando a senha foi trocada pelo app (estado real do checklist). */
  senhaTrocadaEm?: string
  /** Quando uma cópia de segurança foi baixada pelo app. */
  backupBaixadoEm?: string
  /** Itens do checklist que só a pessoa sabe (marcados por ela). */
  checklistManual: Record<string, boolean>
}

export const PREFERENCIAS_SEGURANCA_PADRAO: PreferenciasSeguranca = {
  dispensadas: {},
  emailMensal: true,
  checklistManual: {},
}

export const INTERVALO_DIAS_DICA = 30
export const INTERVALO_DIAS_EMAIL = 30

function diasEntre(deISO: string, ateISO: string): number {
  const de = Date.parse(`${deISO}T12:00:00Z`)
  const ate = Date.parse(`${ateISO}T12:00:00Z`)
  if (Number.isNaN(de) || Number.isNaN(ate)) return Number.POSITIVE_INFINITY
  return Math.floor((ate - de) / 86_400_000)
}

/**
 * Dica para mostrar hoje, ou null. Regras: uma por vez; depois de
 * dispensar, a próxima só ~30 dias depois; rotação na ordem das
 * dicas a partir da última; 'nunca' sai da rotação para sempre;
 * 'entendi' volta quando o ciclo chegar nela de novo.
 */
export function dicaParaMostrar(
  prefs: PreferenciasSeguranca,
  hojeISO: string,
): DicaSeguranca | null {
  if (prefs.ultimaDispensaEm && diasEntre(prefs.ultimaDispensaEm, hojeISO) < INTERVALO_DIAS_DICA) {
    return null
  }
  const elegiveis = DICAS_SEGURANCA.filter((d) => prefs.dispensadas[d.id] !== 'nunca')
  if (elegiveis.length === 0) return null
  const indiceUltima = elegiveis.findIndex((d) => d.id === prefs.ultimaDicaId)
  return elegiveis[(indiceUltima + 1) % elegiveis.length]
}

export function dispensarDica(
  prefs: PreferenciasSeguranca,
  dicaId: string,
  tipo: 'entendi' | 'nunca',
  hojeISO: string,
): PreferenciasSeguranca {
  return {
    ...prefs,
    dispensadas: { ...prefs.dispensadas, [dicaId]: tipo },
    ultimaDicaId: dicaId,
    ultimaDispensaEm: hojeISO,
  }
}

/** E-mail mensal pode sair? Só com opção ligada, SMTP ativo e ~30 dias do último. */
export function emailSegurancaDevido(
  prefs: PreferenciasSeguranca,
  hojeISO: string,
  smtpAtivo: boolean,
): boolean {
  if (!smtpAtivo || !prefs.emailMensal) return false
  if (!prefs.ultimoEmailEm) return true
  return diasEntre(prefs.ultimoEmailEm, hojeISO) >= INTERVALO_DIAS_EMAIL
}

export interface ItemChecklist {
  id: string
  rotulo: string
  /** true = feito (sabemos), false = pendente (sabemos), null = só a pessoa sabe. */
  feito: boolean | null
  detalhe: string
  manual: boolean
}

export interface FatosChecklist {
  senhaTrocadaEm?: string
  pushAtivo: boolean | null
  backupBaixadoEm?: string
  bancoConectado: boolean
  mfaAtivo?: boolean | null
}

/**
 * Checklist de proteção sem inventar estado: o que o app sabe vem dos
 * fatos; o que só a pessoa sabe (bloqueio de tela, e-mail protegido)
 * é marcação manual dela.
 */
export function checklistProtecao(
  prefs: PreferenciasSeguranca,
  fatos: FatosChecklist,
  hojeISO: string,
): ItemChecklist[] {
  const senhaRecente =
    fatos.senhaTrocadaEm != null && diasEntre(fatos.senhaTrocadaEm, hojeISO) <= 180
  const backupRecente =
    fatos.backupBaixadoEm != null && diasEntre(fatos.backupBaixadoEm, hojeISO) <= 90
  return [
    {
      id: 'senha',
      rotulo: 'Senha longa e única, trocada pelo app',
      feito: fatos.senhaTrocadaEm ? senhaRecente : null,
      detalhe: fatos.senhaTrocadaEm
        ? `Trocada em ${fatos.senhaTrocadaEm.split('-').reverse().join('/')}${senhaRecente ? '' : ' — já faz um tempo, vale trocar de novo'}.`
        : 'O app não sabe quando sua senha foi criada. Troque em Configurações → Segurança para registrar.',
      manual: false,
    },
    {
      id: 'mfa',
      rotulo: 'Authenticator (duas etapas) ativo',
      feito: fatos.mfaAtivo ?? null,
      detalhe: fatos.mfaAtivo ? 'Login pede senha e codigo de 6 digitos.' : 'Ative em Seguranca para a senha sozinha nao abrir a conta.',
      manual: false,
    },
    {
      id: 'push',
      rotulo: 'Avisos no celular ativos',
      feito: fatos.pushAtivo,
      detalhe:
        fatos.pushAtivo == null
          ? 'Não deu para conferir neste aparelho.'
          : fatos.pushAtivo
            ? 'Este aparelho recebe avisos de vencimento.'
            : 'Ative os avisos para saber de vencimento sem abrir o app.',
      manual: false,
    },
    {
      id: 'backup',
      rotulo: 'Cópia de segurança baixada',
      feito: fatos.backupBaixadoEm ? backupRecente : false,
      detalhe: fatos.backupBaixadoEm
        ? `Baixada em ${fatos.backupBaixadoEm.split('-').reverse().join('/')}${backupRecente ? '' : ' — baixe uma nova'}.`
        : 'Baixe uma cópia em Configurações e guarde fora do celular.',
      manual: false,
    },
    {
      id: 'banco-leitura',
      rotulo: 'Banco conectado só para leitura',
      feito: fatos.bancoConectado ? true : null,
      detalhe: fatos.bancoConectado
        ? 'A conexão lê o extrato e não move dinheiro. Dá para revogar em Banco conectado.'
        : 'Sem banco conectado — nada para revogar. Se conectar, é só leitura.',
      manual: false,
    },
    {
      id: 'bloqueio-tela',
      rotulo: 'Bloqueio de tela no celular',
      feito: prefs.checklistManual['bloqueio-tela'] ?? null,
      detalhe: 'Só você sabe: marque quando o celular pedir senha/digital para abrir.',
      manual: true,
    },
    {
      id: 'email-protegido',
      rotulo: 'E-mail protegido (senha forte + duas etapas)',
      feito: prefs.checklistManual['email-protegido'] ?? null,
      detalhe: 'O e-mail redefine a senha daqui. Marque quando ele estiver protegido.',
      manual: true,
    },
  ]
}
