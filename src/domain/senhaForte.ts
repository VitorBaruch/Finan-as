/**
 * Regra de senha da conta (nuvem) — a mesma que o servidor (Supabase Auth)
 * exige: mínimo 12 caracteres, com minúscula, maiúscula, número e símbolo.
 * Este módulo só avalia e explica; quem barra de verdade é o servidor.
 * A senha nunca é guardada nem enviada para lugar nenhum além do Auth.
 */

export interface RequisitosSenha {
  tamanhoMinimo: boolean
  minuscula: boolean
  maiuscula: boolean
  numero: boolean
  simbolo: boolean
}

export interface AvaliacaoSenha {
  requisitos: RequisitosSenha
  /** Cumpre todos os requisitos do servidor. */
  valida: boolean
  /** 0 (vazia) a 4 (forte) — para o medidor visual. */
  forca: 0 | 1 | 2 | 3 | 4
  rotulo: 'vazia' | 'fraca' | 'razoável' | 'boa' | 'forte'
}

export const TAMANHO_MINIMO_SENHA = 12

export function avaliarSenha(senha: string): AvaliacaoSenha {
  const requisitos: RequisitosSenha = {
    tamanhoMinimo: senha.length >= TAMANHO_MINIMO_SENHA,
    minuscula: /[a-z]/.test(senha),
    maiuscula: /[A-Z]/.test(senha),
    numero: /[0-9]/.test(senha),
    // Qualquer coisa que não seja letra nem número conta como símbolo
    // (inclui acentos e espaço, como no servidor).
    simbolo: /[^A-Za-z0-9]/.test(senha),
  }
  const cumpridos = Object.values(requisitos).filter(Boolean).length
  const valida = cumpridos === 5

  let forca: AvaliacaoSenha['forca'] = 0
  if (senha.length > 0) {
    // Base pelos requisitos cumpridos; comprimento extra só soma
    // quando a senha já é válida (senão "aaaaaaaaaaaa" pareceria forte).
    forca = Math.min(3, cumpridos - 1) as AvaliacaoSenha['forca']
    if (forca < 1) forca = 1
    if (valida && senha.length >= 12) forca = 4
    else if (valida) forca = 3
  }

  const rotulo: AvaliacaoSenha['rotulo'] =
    forca === 0 ? 'vazia' : forca === 1 ? 'fraca' : forca === 2 ? 'razoável' : forca === 3 ? 'boa' : 'forte'

  return { requisitos, valida, forca, rotulo }
}

export const DESCRICAO_REQUISITOS: { chave: keyof RequisitosSenha; texto: string }[] = [
  { chave: 'tamanhoMinimo', texto: `Pelo menos ${TAMANHO_MINIMO_SENHA} caracteres` },
  { chave: 'minuscula', texto: 'Uma letra minúscula (a–z)' },
  { chave: 'maiuscula', texto: 'Uma letra maiúscula (A–Z)' },
  { chave: 'numero', texto: 'Um número (0–9)' },
  { chave: 'simbolo', texto: 'Um símbolo (ex.: ! @ # $ %)' },
]
