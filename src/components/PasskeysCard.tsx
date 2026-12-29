import { useCallback, useEffect, useState } from 'react'
import { Button } from './ui'
import {
  excluirPasskey,
  listarPasskeys,
  passkeyDisponivel,
  registrarPasskey,
  type PasskeyRegistrada,
} from '../cloud/passkeys'

/**
 * Passkeys da conta (Configurações → Segurança). Só aparece quando o
 * build liga VITE_PASSKEYS_ATIVAS e o aparelho suporta — desligado,
 * renderiza nada (src/cloud/passkeys.ts). Senha e authenticator
 * continuam valendo como caminho de volta.
 */
export function PasskeysCard() {
  const [lista, setLista] = useState<PasskeyRegistrada[] | null>(null)
  const [erro, setErro] = useState('')
  const [trabalhando, setTrabalhando] = useState(false)

  const recarregar = useCallback(async () => {
    setLista(await listarPasskeys())
  }, [])

  useEffect(() => {
    if (passkeyDisponivel()) void recarregar()
  }, [recarregar])

  if (!passkeyDisponivel()) return null

  async function cadastrar() {
    setErro('')
    setTrabalhando(true)
    try {
      await registrarPasskey()
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cadastrar a passkey.')
    } finally {
      setTrabalhando(false)
    }
  }

  async function excluir(p: PasskeyRegistrada) {
    if (!window.confirm(`Excluir a passkey "${p.nome}"? Você continua entrando com e-mail e senha.`)) return
    setErro('')
    setTrabalhando(true)
    try {
      await excluirPasskey(p.id)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir a passkey.')
    } finally {
      setTrabalhando(false)
    }
  }

  return (
    <div className="mt-5 border-t border-hairline pt-4">
      <h4 className="mb-1 text-sm font-semibold text-ink">Passkey (entrar sem senha)</h4>
      <p className="mb-3 text-sm text-ink-secondary">
        Com uma passkey neste aparelho, você entra com a digital, o rosto ou o PIN do aparelho.
        A senha e o authenticator continuam valendo — a passkey é um caminho a mais, não o único.
      </p>
      {lista === null ? (
        <p className="text-sm text-ink-muted">Carregando…</p>
      ) : lista.length === 0 ? (
        <p className="mb-3 text-sm text-ink-secondary">Nenhuma passkey cadastrada ainda.</p>
      ) : (
        <ul className="mb-3 space-y-2">
          {lista.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-ink-secondary">
                {p.nome} · desde {new Date(p.criadaEm).toLocaleDateString('pt-BR')}
                {p.ultimoUsoEm ? ` · último uso ${new Date(p.ultimoUsoEm).toLocaleDateString('pt-BR')}` : ''}
              </span>
              <Button variant="secondary" disabled={trabalhando} onClick={() => void excluir(p)}>
                Excluir
              </Button>
            </li>
          ))}
        </ul>
      )}
      {erro && (
        <p role="alert" className="mb-2 text-sm font-medium text-red-600 dark:text-red-300">
          {erro}
        </p>
      )}
      <Button variant="secondary" disabled={trabalhando} onClick={() => void cadastrar()}>
        {trabalhando ? 'Aguarde…' : 'Cadastrar passkey neste aparelho'}
      </Button>
    </div>
  )
}
