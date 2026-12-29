import { useState } from 'react'
import { useAuthNuvem } from '../cloud/AuthContext'
import { comecarDoZero } from '../cloud/sync'
import { Button, Card } from './ui'

/**
 * "Começar do zero" (Configurações): apaga só os dados financeiros —
 * lançamentos, recorrentes, orçamentos, metas e patrimônio — na nuvem e
 * em todos os aparelhos ao sincronizarem (marca em conta_limpezas).
 *
 * Regra do Vitor: regras de categorização, categorias, contas e ajustes
 * NUNCA são apagados aqui; estrutura que facilita a vida só sai
 * manualmente, uma a uma, pelo usuário.
 */
export default function ComecarDoZeroCard() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const [confirmando, setConfirmando] = useState(false)
  const [executando, setExecutando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')

  async function executar() {
    setExecutando(true)
    setErro('')
    setAviso('')
    try {
      await comecarDoZero()
      setConfirmando(false)
      setAviso(
        'Conta limpa: lançamentos, recorrentes, orçamentos, metas e patrimônio foram apagados. ' +
          'Categorias, contas, regras de categorização e ajustes continuam aqui.',
      )
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível começar do zero agora.')
    } finally {
      setExecutando(false)
    }
  }

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Começar do zero</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        Apaga só os dados financeiros: <strong>lançamentos, recorrentes, orçamentos, metas e patrimônio</strong>,
        na nuvem e nos outros aparelhos quando sincronizarem. Serve para tirar lançamentos de teste e começar a
        conta limpa.
      </p>
      <p className="mb-3 text-sm text-ink-secondary">
        <strong>Não apaga</strong> categorias, contas, <strong>regras de categorização</strong> nem ajustes — essa
        estrutura facilita a sua vida e só pode ser excluída manualmente, uma a uma, por você. Faça um backup antes,
        porque não dá para desfazer.
      </p>
      {demonstracao ? (
        <p className="text-sm text-ink-secondary">
          Na demonstração, use “Restaurar demonstração” no cartão do topo de Configurações: só a família fictícia recomeça, sem tocar na sua conta real.
        </p>
      ) : !configurada || !usuario ? (
        <p className="text-sm text-ink-secondary">
          Entre na sua conta para começar do zero — a limpeza vale para a conta inteira, não só para este aparelho.
        </p>
      ) : !confirmando ? (
        <Button variant="danger" onClick={() => setConfirmando(true)}>
          Começar do zero
        </Button>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-medium text-ink">
            Tem certeza? Os dados financeiros somem de todos os aparelhos. Categorias, contas e regras de
            categorização ficam.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={executar} disabled={executando}>
              {executando ? 'Limpando...' : 'Sim, apagar os dados financeiros'}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={executando}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
      {erro && <p className="mt-3 text-xs font-medium text-[#d03b3b]">{erro}</p>}
      {aviso && <p className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">{aviso}</p>}
    </Card>
  )
}
