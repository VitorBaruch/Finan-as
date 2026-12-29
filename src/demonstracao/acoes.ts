import { prepararEntradaDemonstracao, prepararSaidaDemonstracao } from './modo'
import { montarDadosDemonstracao } from './seed'

function recarregarPara(hash: string) {
  window.location.hash = hash.startsWith('#') ? hash : `#${hash}`
  window.location.reload()
}

export function entrarNaDemonstracao() {
  const dados = montarDadosDemonstracao()
  prepararEntradaDemonstracao(
    window.localStorage,
    window.location.hash || '#/configuracoes',
    dados.extrasLocalStorage,
  )
  recarregarPara('#/')
}

export function sairDaDemonstracao() {
  const retorno = prepararSaidaDemonstracao(window.localStorage)
  recarregarPara(retorno)
}
