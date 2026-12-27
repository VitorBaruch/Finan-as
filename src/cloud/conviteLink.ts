import { codigoValido, normalizarCodigo, type AcessoFamilia } from './familia'

/**
 * Convite por link: quem convida manda um link, quem recebe só abre,
 * cria a conta (ou entra) e o código é aceito sozinho — sem digitar
 * nada. O código continua o mesmo (8 caracteres, 7 dias, uso único,
 * hash no banco); o link só carrega ele até a tela de boas-vindas.
 *
 * Se a pessoa precisar confirmar o e-mail, o convite fica guardado
 * neste aparelho e é aceito quando ela voltar e entrar.
 */

export type TipoConvite = 'familia' | 'consultor'

export type EstadoConvite = 'valido' | 'expirado' | 'usado' | 'revogado' | 'inexistente'

export interface ConvitePendente {
  tipo: TipoConvite
  /** Código normalizado, sem hífen. */
  codigo: string
  /** Nome de quem foi convidado (família), se a pessoa ajustar na tela. */
  nome?: string
  /** Acesso escolhido para o consultor (quem decide é a família). */
  acessoConsultor?: 'so_ver' | 'pode_lancar'
  /** Nome da família para o vínculo do consultor. */
  nomeFamilia?: string
  guardadoEm: number
}

export const CHAVE_CONVITE_PENDENTE = 'financas-familiares:convite-pendente'

/** Convite guardado vale o mesmo que o código: 7 dias. */
const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000

/** "K7QX4MNP" -> "K7QX-4MNP" para mostrar. */
export function formatarCodigo(codigo: string): string {
  const normalizado = normalizarCodigo(codigo)
  return normalizado.length === 8 ? `${normalizado.slice(0, 4)}-${normalizado.slice(4)}` : codigo
}

/**
 * Link do convite na origem atual (funciona em produção, preview e
 * domínio próprio sem mudar código):
 * https://financas-da-familia-gules.vercel.app/#/convite/K7QX-4MNP
 */
export function linkConvite(
  tipo: TipoConvite,
  codigo: string,
  origem: string = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '',
): string {
  const base = origem.replace(/\/+$/, '')
  const rota = tipo === 'familia' ? 'convite' : 'convite-consultor'
  return `${base}/#/${rota}/${formatarCodigo(codigo)}`
}

export function textoConviteFamilia(opcoes: {
  nomeConvidado?: string
  nomeDono?: string
  acesso: Exclude<AcessoFamilia, 'dono'>
  link: string
}): string {
  const oi = opcoes.nomeConvidado?.trim() ? `Oi, ${opcoes.nomeConvidado.trim()}! ` : 'Oi! '
  const quem = opcoes.nomeDono?.trim()
    ? `${opcoes.nomeDono.trim()} te convidou`
    : 'Você foi convidado(a)'
  const acesso =
    opcoes.acesso === 'pode_lancar'
      ? 'ver e lançar nos gastos, contas e orçamento da família, junto com todo mundo'
      : 'ver os gastos, contas e orçamento da família, junto com todo mundo'
  return (
    `${oi}${quem} para o Finanças da Família, para ${acesso}, em tempo real. ` +
    `É só abrir este link e criar sua conta (ou entrar, se já tiver): ${opcoes.link} ` +
    `O convite vale por 7 dias e só pode ser usado uma vez.`
  )
}

export function textoConviteConsultor(opcoes: {
  nomeConsultor?: string
  nomeEmpresa?: string
  nomeFamilia?: string
  link: string
}): string {
  const quem = [opcoes.nomeConsultor?.trim(), opcoes.nomeEmpresa?.trim()].filter(Boolean).join(' · ')
  const abertura = quem
    ? `Oi! Aqui é ${quem}, seu consultor financeiro no app Finanças da Família.`
    : 'Oi! Sou seu consultor financeiro no app Finanças da Família.'
  return (
    `${abertura} Para eu acompanhar suas finanças com você, abra este link e crie sua conta ` +
    `(ou entre, se já tiver): ${opcoes.link} ` +
    `Lá você escolhe se eu só vejo os dados ou se também posso lançar por você, e pode revogar quando quiser. ` +
    `O convite vale por 7 dias e só pode ser usado uma vez.`
  )
}

export function linkWhatsApp(texto: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`
}

/** Mensagem honesta para cada estado do convite, em linguagem simples. */
export function mensagemEstadoConvite(estado: EstadoConvite, tipo: TipoConvite): string {
  const quem = tipo === 'familia' ? 'quem te convidou' : 'o consultor'
  switch (estado) {
    case 'valido':
      return ''
    case 'expirado':
      return `Esse convite expirou (vale por 7 dias). Peça um link novo para ${quem}.`
    case 'usado':
      return `Esse convite já foi usado. Cada link vale para uma pessoa só; peça um link novo para ${quem}.`
    case 'revogado':
      return `Esse convite foi cancelado. Peça um link novo para ${quem}, se ainda fizer sentido.`
    case 'inexistente':
      return `Esse convite não existe mais: pode ter sido cancelado. Peça um link novo para ${quem}.`
  }
}

/** Erro ao aceitar que não adianta tentar de novo (limpa o pendente). */
export function erroTerminalConvite(mensagem: string): boolean {
  return /já foi usado|expirou|cancelad|não existe mais|já faz parte de uma família|já acompanha sua família/i.test(
    mensagem,
  )
}

// ---------- Convite guardado no aparelho (sobrevive ao e-mail) ----------

type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function armazenamentoPadrao(): Armazenamento | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function guardarConvitePendente(
  pendente: Omit<ConvitePendente, 'guardadoEm'> & { guardadoEm?: number },
  armazenamento: Armazenamento | null = armazenamentoPadrao(),
): void {
  if (!armazenamento || !codigoValido(pendente.codigo)) return
  const registro: ConvitePendente = {
    ...pendente,
    codigo: normalizarCodigo(pendente.codigo),
    guardadoEm: pendente.guardadoEm ?? Date.now(),
  }
  try {
    armazenamento.setItem(CHAVE_CONVITE_PENDENTE, JSON.stringify(registro))
  } catch {
    /* sem persistência, o aceite acontece nesta sessão mesmo */
  }
}

export function lerConvitePendente(
  armazenamento: Armazenamento | null = armazenamentoPadrao(),
  agora: number = Date.now(),
): ConvitePendente | null {
  if (!armazenamento) return null
  try {
    const bruto = armazenamento.getItem(CHAVE_CONVITE_PENDENTE)
    if (!bruto) return null
    const registro = JSON.parse(bruto) as Partial<ConvitePendente>
    if (
      (registro.tipo !== 'familia' && registro.tipo !== 'consultor') ||
      typeof registro.codigo !== 'string' ||
      !codigoValido(registro.codigo) ||
      typeof registro.guardadoEm !== 'number' ||
      agora - registro.guardadoEm > VALIDADE_MS
    ) {
      armazenamento.removeItem(CHAVE_CONVITE_PENDENTE)
      return null
    }
    return {
      tipo: registro.tipo,
      codigo: normalizarCodigo(registro.codigo),
      nome: typeof registro.nome === 'string' ? registro.nome : undefined,
      acessoConsultor:
        registro.acessoConsultor === 'pode_lancar' || registro.acessoConsultor === 'so_ver'
          ? registro.acessoConsultor
          : undefined,
      nomeFamilia: typeof registro.nomeFamilia === 'string' ? registro.nomeFamilia : undefined,
      guardadoEm: registro.guardadoEm,
    }
  } catch {
    return null
  }
}

export function limparConvitePendente(
  armazenamento: Armazenamento | null = armazenamentoPadrao(),
): void {
  try {
    armazenamento?.removeItem(CHAVE_CONVITE_PENDENTE)
  } catch {
    /* nada a fazer */
  }
}

/** Rota da tela de boas-vindas de um convite guardado. */
export function rotaConvitePendente(pendente: ConvitePendente): string {
  const rota = pendente.tipo === 'familia' ? 'convite' : 'convite-consultor'
  return `/${rota}/${formatarCodigo(pendente.codigo)}`
}
