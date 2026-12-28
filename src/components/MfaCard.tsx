import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../cloud/supabaseClient'
import { Button, Input, Label } from './ui'
import { exigirOnlineParaAcaoSensivel } from '../cloud/offline'
import { useRede } from './estadoOfflineUtil'

interface Fator { id: string; friendly_name?: string; status: string; created_at?: string }

/** Authenticator (TOTP): segundo fator opcional, vale web e app instalado. */
export default function MfaCard({ onMudou }: { onMudou?: (ativo: boolean) => void }) {
  const [fatores, setFatores] = useState<Fator[]>([])
  const [qr, setQr] = useState(''); const [segredo, setSegredo] = useState(''); const [fatorNovo, setFatorNovo] = useState('')
  const [codigo, setCodigo] = useState(''); const [erro, setErro] = useState(''); const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const online = useRede()
  const carregar = useCallback(async () => {
    if (!supabase) return
    const { data } = await supabase.auth.mfa.listFactors()
    const totp = (data?.totp ?? []) as Fator[]
    setFatores(totp); onMudou?.(totp.some((f) => f.status === 'verified'))
  }, [onMudou])
  useEffect(() => { void carregar() }, [carregar])

  async function ativar() {
    if (!supabase) return;
    try { exigirOnlineParaAcaoSensivel('desativar o authenticator') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return }
    try { exigirOnlineParaAcaoSensivel('ativar o authenticator') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return } setOcupado(true); setErro(''); setAviso('')
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toLocaleDateString('pt-BR')}` })
    setOcupado(false)
    if (error || !data) { setErro('Não foi possível começar a ativação. Tente de novo.'); return }
    setFatorNovo(data.id); setQr(data.totp.qr_code); setSegredo(data.totp.secret)
  }
  async function confirmar() {
    if (!supabase || !fatorNovo) return;
    try { exigirOnlineParaAcaoSensivel('confirmar o authenticator') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return } setOcupado(true); setErro('')
    const { data: desafio, error: e1 } = await supabase.auth.mfa.challenge({ factorId: fatorNovo })
    if (e1 || !desafio) { setOcupado(false); setErro('Não foi possível validar agora. Confira o código e tente de novo.'); return }
    const { error } = await supabase.auth.mfa.verify({ factorId: fatorNovo, challengeId: desafio.id, code: codigo.replace(/\D/g, '') })
    setOcupado(false)
    if (error) { setErro('Código não confere. Confira o relógio do celular e o código atual do authenticator.'); return }
    setQr(''); setSegredo(''); setFatorNovo(''); setCodigo(''); setAviso('Authenticator ativado. Nos próximos logins, além da senha, o app pede o código de 6 dígitos.')
    await carregar()
  }
  async function desativar(f: Fator) {
    if (!supabase) return
    try { exigirOnlineParaAcaoSensivel('desativar o authenticator') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return }
    if (!window.confirm('Desativar este authenticator? A conta volta a entrar só com senha.')) return
    setOcupado(true); const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id }); setOcupado(false)
    if (error) setErro('Não foi possível desativar. Entre de novo confirmando o código e tente outra vez.')
    else { setAviso('Authenticator desativado.'); await carregar() }
  }
  const verificados = fatores.filter((f) => f.status === 'verified')
  return (
    <div className="mt-5 border-t border-hairline pt-4">
      <h4 className="mb-1 text-sm font-semibold text-ink">Authenticator (verificação em duas etapas)</h4>
      <p className="mb-3 text-sm text-ink-secondary">Funciona na web e no app instalado — diferente da biometria, que só trava a abertura no celular. Mesmo que descubram sua senha, sem o código de 6 dígitos não entram. Use Google Authenticator, Microsoft Authenticator, Authy ou o gerenciador de senhas.</p>
      {verificados.length > 0 ? (
        <ul className="space-y-2">{verificados.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3 text-sm"><span>✓ {f.friendly_name || 'Authenticator'} ativo</span>
          <Button variant="danger" disabled={ocupado || !online} onClick={() => void desativar(f)}>Desativar</Button></li>))}
        </ul>
      ) : <p className="mb-3 text-sm font-medium text-ink">Ainda não ativado — recomendado.</p>}
      {!qr && <Button disabled={ocupado || !online} onClick={() => void ativar()}>{verificados.length ? 'Adicionar outro authenticator (reserva)' : 'Ativar authenticator'}</Button>}
      {qr && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-ink-secondary">1. Escaneie o QR no authenticator. 2. Digite o código de 6 dígitos para confirmar.</p>
          <img src={qr} alt="QR para cadastrar o authenticator" className="h-44 w-44 rounded-xl bg-white p-2" />
          <p className="break-all text-xs text-ink-muted">Sem câmera, cadastre pela chave: <strong>{segredo}</strong>. Não compartilhe esta chave.</p>
          <div><Label>Código de 6 dígitos</Label><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="000000" /></div>
          <Button disabled={ocupado || !online || codigo.replace(/\D/g, '').length !== 6} onClick={() => void confirmar()}>Confirmar e ativar</Button>
        </div>
      )}
      <p className="mt-3 text-xs text-ink-muted">Reserva: o Supabase TOTP não gera códigos de reserva. Ative um segundo authenticator em outro aparelho/gerenciador. Se perder todos, a recuperação depende de suporte administrativo — por isso a reserva importa.</p>
      {erro && <p className="mt-2 text-sm font-medium text-[#d03b3b]">{erro}</p>}
      {aviso && <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">{aviso}</p>}
    </div>
  )
}
