import { useState } from 'react'
import { Button, Card, Input, Label } from './ui'
import { useAuthNuvem } from '../cloud/AuthContext'
import { supabase } from '../cloud/supabaseClient'
import { baixarBackup, limparTodosOsDados, montarBackup } from '../db/backup'
import { exportarPlanilhaCompleta } from '../domain/exportarPlanilha'
import { AvisoNuvemOffline } from './EstadoOffline'
import { useRede } from './estadoOfflineUtil'
import { MeusDadosDemonstracaoCard } from './Demonstracao'

/** Exportar meus dados + excluir minha conta (LGPD/prontidão pública). */
export default function MeusDadosCard() {
  const { usuario, sair, exigirOnline, demonstracao } = useAuthNuvem()
  const online = useRede()
  const [confirmacao, setConfirmacao] = useState('')
  const [entendi, setEntendi] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  async function exportarJson() {
    try { await exigirOnline('exportar seus dados') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return }
    baixarBackup(await montarBackup())
    setMsg('Arquivo com seus dados baixado.')
  }

  async function excluir() {
    if (!supabase || !usuario) return
    try { await exigirOnline('excluir sua conta') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return }
    setExcluindo(true); setErro(null)
    try {
      const { error } = await supabase.rpc('excluir_minha_conta', { p_confirmacao: confirmacao.trim() })
      if (error) throw new Error(error.message)
      await limparTodosOsDados().catch(() => undefined)
      await sair(true).catch(() => undefined)
      window.location.reload()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir agora.')
      setExcluindo(false)
    }
  }

  if (demonstracao) return <MeusDadosDemonstracaoCard />

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Meus dados</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        Baixe uma cópia completa dos seus dados quando quiser. Se decidir sair de vez, excluir a conta
        apaga login e dados sincronizados no servidor e os dados deste aparelho. Não tem volta —
        baixe a cópia antes. Cópias de segurança do servidor saem no ciclo de retenção.
      </p>
      <AvisoNuvemOffline oQue="exportar ou excluir a conta" />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!online} onClick={() => void exportarJson()}>Exportar meus dados (JSON)</Button>
        <Button variant="secondary" disabled={!online} onClick={() => { void (async () => { try { await exigirOnline('exportar seus dados'); await exportarPlanilhaCompleta() } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.') } })() }}>Exportar planilha</Button>
      </div>
      {msg && <p className="mt-2 text-sm text-emerald-600">{msg}</p>}
      {usuario && (
        <div className="mt-5 border-t border-hairline pt-4">
          <p className="mb-2 text-sm font-semibold text-ink">Excluir minha conta</p>
          <p className="mb-3 text-sm text-ink-secondary">
            Conta: {usuario.email}. Família e consultor perdem o acesso junto. Para confirmar,
            digite <strong>EXCLUIR</strong> abaixo.
          </p>
          <Label>Confirmação</Label>
          <Input value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} placeholder="EXCLUIR" autoComplete="off" />
          <label className="mt-3 flex items-start gap-2 text-sm text-ink-secondary">
            <input type="checkbox" checked={entendi} onChange={(e) => setEntendi(e.target.checked)} className="mt-1" />
            Entendi que apaga tudo e não dá para desfazer.
          </label>
          {erro && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{erro}</p>}
          <Button variant="danger" className="mt-3" disabled={!online || !entendi || confirmacao.trim().toUpperCase() !== 'EXCLUIR' || excluindo} onClick={() => void excluir()}>
            {excluindo ? 'Excluindo…' : 'Excluir minha conta e meus dados'}
          </Button>
        </div>
      )}
    </Card>
  )
}
