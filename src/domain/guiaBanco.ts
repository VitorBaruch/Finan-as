import { analisarItemIdsTexto, erroFormatoPluggy, limparValorPluggy } from './juridico'

/**
 * Guia visual "conectar banco sem medo" — lógica pura.
 *
 * O caminho continua o mesmo de sempre (Pluggy Passport pessoal,
 * gratuito, só leitura, consentimento e titular preservados na tela).
 * O que muda é a condução: um passo de cada vez, o que a pessoa vai
 * ver na tela do Passport, validação da colagem antes de enviar e
 * alternativas claras para quem não quer conectar.
 *
 * Segurança nesta camada:
 * - Nenhuma função devolve o valor de um código/segredo em mensagem.
 *   Feedback é contagem de caracteres, quantidade de bancos e formato.
 * - A senha do banco nunca entra neste app: ela só é digitada no app
 *   do próprio banco, na aprovação do Open Finance. Os códigos que
 *   colam aqui são do Passport (Client ID, Client Secret, itemId),
 *   não são senha de banco e não movimentam dinheiro.
 * - Nada aqui promete Open Finance comercial: Passport é pessoal,
 *   um por CPF, até 5 conexões do próprio titular. Banco de outra
 *   pessoa (cliente da consultoria, por exemplo) não entra aqui.
 */

export const URL_PLUGGY_PASSPORT = 'https://passport.pluggy.ai'
export const TOTAL_PASSOS_GUIA_BANCO = 4
/** Chave do passo guardado neste aparelho (retomar onde parou). */
export const CHAVE_PASSO_GUIA_BANCO = 'financas-familiares:pluggy-passo'

export interface PassoGuiaBanco {
  numero: 1 | 2 | 3 | 4
  titulo: string
  /** Em português comum: o que fazer neste passo. */
  oQueFazer: string
  /** O que a pessoa vê na tela do Passport (nome da aba/botão como está lá). */
  oQueVoceVe: string
  /** Aba do Passport destacada no desenho da tela. */
  abaPassport: 'Carteira' | 'Acesso via API' | 'Conexões na API' | null
  /** Frase de segurança específica do passo. */
  seguranca: string
  rotuloConcluir: string
}

export const PASSOS_GUIA_BANCO: PassoGuiaBanco[] = [
  {
    numero: 1,
    titulo: 'Criar sua conta gratuita no Pluggy Passport',
    oQueFazer:
      'Abra o Pluggy Passport, crie a conta com o seu CPF e confirme quem você é conectando um banco seu. É uma conta pessoal e gratuita, uma por CPF.',
    oQueVoceVe: 'A tela inicial do Passport, pedindo seu cadastro e a confirmação do CPF.',
    abaPassport: null,
    seguranca:
      'O Passport é da Pluggy, empresa que faz a ponte com os bancos. Criar a conta não dá acesso a ninguém ainda: o banco só entra no passo seguinte, com a sua aprovação.',
    rotuloConcluir: 'Criei meu Passport, continuar',
  },
  {
    numero: 2,
    titulo: 'Conectar seu banco e aprovar no app do banco',
    oQueFazer:
      'Na aba “Carteira”, toque em “Conectar minha conta” para cada banco seu (até 5) e aprove a leitura no app do próprio banco. É lá, no banco, que a autorização acontece.',
    oQueVoceVe: 'A aba “Carteira” com o botão “Conectar minha conta” e a lista dos seus bancos.',
    abaPassport: 'Carteira',
    seguranca:
      'A senha do seu banco é digitada só no app do banco, nunca aqui e nunca no Passport. Este app só lê: ninguém paga, transfere ou movimenta seu dinheiro.',
    rotuloConcluir: 'Conectei meu banco, continuar',
  },
  {
    numero: 3,
    titulo: 'Pegar os códigos de acesso',
    oQueFazer:
      'Na aba “Acesso via API”, crie um time pessoal, selecione as conexões e toque em “Criar acesso”. Copie o Client ID e o Client Secret. Depois, em “Conexões na API”, copie o itemId abaixo de cada banco quando aparecer “Disponível na API”.',
    oQueVoceVe:
      'A aba “Acesso via API” com Client ID e Client Secret, e “Conexões na API” com um itemId por banco.',
    abaPassport: 'Acesso via API',
    seguranca:
      'Esses códigos são do Passport, não são a senha do seu banco. O Client Secret só aparece uma vez e vale 180 dias: cole direto no próximo passo, sem mandar para ninguém.',
    rotuloConcluir: 'Tenho os códigos, continuar',
  },
  {
    numero: 4,
    titulo: 'Colar os códigos aqui e confirmar',
    oQueFazer:
      'Cole Client ID, Client Secret e o itemId de cada banco, confira o titular e confirme o consentimento de leitura. A primeira sincronização traz os últimos 90 dias, sem duplicar o que você já lançou.',
    oQueVoceVe: 'Os três campos aqui embaixo, com uma conferência verde quando a colagem está certa.',
    abaPassport: null,
    seguranca:
      'Os códigos vão direto para o cofre criptografado do servidor e não ficam neste aparelho. Você revoga quando quiser: aqui em Desconectar, no Passport ou no app do banco.',
    rotuloConcluir: 'Conectar e sincronizar',
  },
]

/** Passo guardado no aparelho, sempre entre 1 e 4 (retomar onde parou). */
export function normalizarPassoGuiaBanco(valor: unknown): number {
  const numero = Math.floor(Number(valor))
  if (!Number.isFinite(numero)) return 1
  return Math.min(TOTAL_PASSOS_GUIA_BANCO, Math.max(1, numero))
}

export type SituacaoColagem = 'vazio' | 'ok' | 'conferir'

export interface AvaliacaoCampoBanco {
  situacao: SituacaoColagem
  /** Mensagem para a tela. Nunca contém o valor colado. */
  mensagem: string | null
}

export interface AvaliacaoColagemBanco {
  clientId: AvaliacaoCampoBanco
  clientSecret: AvaliacaoCampoBanco
  itemIds: AvaliacaoCampoBanco & { quantidade: number }
  /** Os três campos prontos para enviar (formato ok, sem troca óbvia). */
  prontoParaConectar: boolean
  /** Avisos de troca provável (ex.: mesmo código em dois campos). */
  avisos: string[]
}

const SOMENTE_DIGITOS = /^\d+$/

function pareceCpf(valor: string): boolean {
  const digitos = valor.replace(/\D/g, '')
  return SOMENTE_DIGITOS.test(valor.replace(/[.\-\s]/g, '')) && digitos.length === 11
}

function avaliarCampoUnico(
  campo: 'Client ID' | 'Client Secret',
  bruto: string,
): AvaliacaoCampoBanco {
  const limpo = limparValorPluggy(campo, bruto)
  if (!limpo) return { situacao: 'vazio', mensagem: null }
  if (pareceCpf(limpo)) {
    return {
      situacao: 'conferir',
      mensagem: `Isso parece um CPF, não o ${campo}. Não cole seu CPF aqui: copie o código da aba “Acesso via API” do Passport.`,
    }
  }
  const erro = erroFormatoPluggy(campo, limpo)
  if (erro) return { situacao: 'conferir', mensagem: erro }
  const limpouSujeira = bruto.trim() !== limpo
  return {
    situacao: 'ok',
    mensagem:
      campo === 'Client ID'
        ? `✓ Client ID reconhecido${limpouSujeira ? ' (tiramos o rótulo/as aspas da colagem)' : ''}`
        : `✓ Client Secret preenchido (${limpo.length} caracteres, não fica salvo neste aparelho)`,
  }
}

/**
 * Confere a colagem antes do envio, sem expor nenhum código.
 * Detecta os enganos mais comuns: CPF no lugar do código, o mesmo
 * código colado em dois campos, itemId repetido e mais de 5 bancos.
 */
export function avaliarColagemBanco(entrada: {
  clientId: string
  clientSecret: string
  itemIdsTexto: string
}): AvaliacaoColagemBanco {
  const clientId = avaliarCampoUnico('Client ID', entrada.clientId)
  const clientSecret = avaliarCampoUnico('Client Secret', entrada.clientSecret)
  const itemIds = analisarItemIdsTexto(entrada.itemIdsTexto)
  const avisos: string[] = []

  let avaliacaoItemIds: AvaliacaoColagemBanco['itemIds']
  if (itemIds.length === 0) {
    avaliacaoItemIds = { situacao: 'vazio', mensagem: null, quantidade: 0 }
  } else if (itemIds.length > 5) {
    avaliacaoItemIds = {
      situacao: 'conferir',
      mensagem:
        'O Passport gratuito aceita até 5 conexões do mesmo titular. Deixe no máximo 5 itemIds.',
      quantidade: itemIds.length,
    }
  } else {
    const erro = itemIds.map((id) => erroFormatoPluggy('itemId', id)).find(Boolean)
    avaliacaoItemIds = erro
      ? { situacao: 'conferir', mensagem: erro, quantidade: itemIds.length }
      : {
          situacao: 'ok',
          mensagem: `✓ ${itemIds.length} banco(s) reconhecido(s)`,
          quantidade: itemIds.length,
        }
  }

  const clientIdLimpo = limparValorPluggy('Client ID', entrada.clientId)
  const clientSecretLimpo = limparValorPluggy('Client Secret', entrada.clientSecret)
  if (clientIdLimpo && clientSecretLimpo && clientIdLimpo === clientSecretLimpo) {
    avisos.push(
      'Client ID e Client Secret estão iguais: provavelmente o mesmo código foi colado nos dois campos. Confira na aba “Acesso via API”.',
    )
  }
  if (clientIdLimpo && itemIds.includes(clientIdLimpo)) {
    avisos.push(
      'Um itemId está igual ao Client ID: o itemId é o código abaixo do nome de cada banco, em “Conexões na API”.',
    )
  }
  // Só contam os tokens que são códigos reconhecidos: o rótulo
  // ("itemId:") da colagem não é repetição.
  const ocorrenciasItemIds = entrada.itemIdsTexto
    .split(/[\s,;]+/)
    .map((v) => limparValorPluggy('itemId', v))
    .filter((v) => itemIds.includes(v))
  if (ocorrenciasItemIds.length > itemIds.length && itemIds.length > 0) {
    avisos.push('Um itemId estava repetido e foi contado uma vez só.')
  }

  return {
    clientId,
    clientSecret,
    itemIds: avaliacaoItemIds,
    // Repetição de itemId é só aviso (conta uma vez); troca entre
    // campos bloqueia o "pronto".
    prontoParaConectar:
      clientId.situacao === 'ok' &&
      clientSecret.situacao === 'ok' &&
      avaliacaoItemIds.situacao === 'ok' &&
      avisos.every((aviso) => aviso.includes('repetido')),
    avisos,
  }
}

export interface AlternativaSemConectar {
  id: 'notificacoes' | 'importar-extrato' | 'lancar-na-mao'
  titulo: string
  texto: string
  rotuloAcao: string
  /** Rota interna ou âncora na mesma tela de Configurações. */
  destino: string
}

/**
 * Quem não quer conectar não fica sem caminho — e sem pressão.
 * As três alternativas já existem no app; aqui elas só ganham nome
 * e explicação no momento da decisão.
 */
export const ALTERNATIVAS_SEM_CONECTAR: AlternativaSemConectar[] = [
  {
    id: 'notificacoes',
    titulo: 'Leitura de notificações do banco (Android)',
    texto:
      'No app instalado no Android, quando o banco avisa uma compra ou um Pix, o app sugere o lançamento na hora e espera você confirmar. Opcional, desligado por padrão e só lê os bancos que você marcar.',
    rotuloAcao: 'Ver a leitura de notificações',
    destino: '#notificacoes-banco',
  },
  {
    id: 'importar-extrato',
    titulo: 'Importar o extrato do banco',
    texto:
      'Baixe o extrato no app do banco (OFX ou CSV) e importe aqui. Você vê tudo antes, confirma o que entra e nada duplica o que já existe. Sem conectar nada.',
    rotuloAcao: 'Importar extrato',
    destino: '/importar',
  },
  {
    id: 'lancar-na-mao',
    titulo: 'Lançar na mão, rapidinho',
    texto:
      'No botão +, escreva “Mercado 180” ou fotografe o caderno. Nada entra sem você aprovar, e o livre por dia funciona do mesmo jeito.',
    rotuloAcao: 'Ir para a tela Hoje',
    destino: '/',
  },
]

/** Frases de segurança do guia, sempre visíveis (modo simples ou não). */
export const SEGURANCA_GUIA_BANCO: string[] = [
  'A senha do seu banco nunca entra neste app. Ela só é digitada no app do próprio banco, quando você aprova a leitura.',
  'A conexão é só leitura: ninguém paga, transfere ou movimenta seu dinheiro.',
  'Cada pessoa conecta o próprio banco, no próprio nome e com o próprio Passport. Conta marcada como privada continua privada.',
  'Você revoga quando quiser em três lugares: aqui em Desconectar, no Pluggy Passport e no app do banco, em Open Finance.',
]
