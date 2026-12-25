/**
 * Trava de senha só no navegador (localStorage), para o painel do Consultor. IMPORTANTE: isto NÃO é
 * autenticação de verdade — não há servidor, então qualquer pessoa com acesso ao navegador (via DevTools) pode
 * ler o localStorage, apagar a chave abaixo pra resetar a senha, ou simplesmente inspecionar/pular a tela. Serve
 * só como um freio simples contra abrir o painel sem querer, não como proteção de dados de clientes reais.
 */
const CHAVE_HASH_SENHA = 'financas-familiares:consultor-senha-hash'

async function hashSenha(senha: string): Promise<string> {
  const bytes = new TextEncoder().encode(senha)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function existeSenhaConfigurada(): Promise<boolean> {
  return localStorage.getItem(CHAVE_HASH_SENHA) != null
}

export async function definirSenha(senha: string): Promise<void> {
  localStorage.setItem(CHAVE_HASH_SENHA, await hashSenha(senha))
}

export async function conferirSenha(senha: string): Promise<boolean> {
  const hashSalvo = localStorage.getItem(CHAVE_HASH_SENHA)
  if (!hashSalvo) return false
  return (await hashSenha(senha)) === hashSalvo
}

export function removerSenha(): void {
  localStorage.removeItem(CHAVE_HASH_SENHA)
}
