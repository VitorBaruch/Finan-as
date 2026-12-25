const CHAVE_OPERADOR = 'financas-familiares:operador'

/**
 * Rótulo livre de quem está usando o app agora, definido em Configurações. Não é autenticação — qualquer pessoa
 * com acesso ao navegador pode trocar esse texto a qualquer momento. Serve só pra dar algum contexto de "quem"
 * nos registros de auditoria quando a família compartilha o mesmo computador/navegador.
 */
export function obterOperadorAtual(): string {
  return localStorage.getItem(CHAVE_OPERADOR) || 'Não identificado'
}

export function definirOperadorAtual(nome: string) {
  const limpo = nome.trim()
  if (limpo) localStorage.setItem(CHAVE_OPERADOR, limpo)
  else localStorage.removeItem(CHAVE_OPERADOR)
}
