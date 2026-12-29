import { Component, type ReactNode } from 'react'
import { registrarErro } from '../infra/monitoramento'

/**
 * Rede de segurança da tela: se algo quebrar na renderização, a
 * pessoa vê uma explicação simples com botão de recarregar — nunca
 * tela branca — e o erro sanitizado fica no diagnóstico local
 * (src/infra/monitoramento.ts, sem dado pessoal). Os dados do
 * aparelho/nuvem não são tocados aqui.
 */
export class LimiteErro extends Component<{ children: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false }

  static getDerivedStateFromError() {
    return { quebrou: true }
  }

  componentDidCatch(erro: Error) {
    registrarErro('tela', erro)
  }

  render() {
    if (!this.state.quebrou) return this.props.children
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white/80 p-6 text-center shadow dark:border-white/10 dark:bg-[#18191a]/85">
          <h1 className="text-lg font-semibold text-ink">Algo quebrou nesta tela</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Seus dados continuam guardados. Recarregue o app; se acontecer de novo, baixe o
            diagnóstico em Configurações → Backup e mande para quem for ajudar.
          </p>
          <button
            type="button"
            className="mt-4 w-full rounded-xl bg-gradient-to-r from-blue-500 to-blue-700 px-4 py-3 font-medium text-white"
            onClick={() => window.location.reload()}
          >
            Recarregar o app
          </button>
        </div>
      </div>
    )
  }
}
