import { useEffect, useState } from 'react'
import { ErroAuth, useAuthNuvem } from '../cloud/AuthContext'
import { REGRA_SENHA } from '../cloud/errosAuth'
import { assinarEstadoSync, lerAjustesSync, lerEstadoSync } from '../cloud/sync'
import { Button, Input } from './ui'
import { CampoSenha } from './CampoSenha'
import { CHAVE_MODO_LOCAL } from './TelaLogin'
import { AceiteTermos } from './AceiteTermos'
import { Captcha } from './Captcha'
import { captchaExigeToken, MENSAGEM_CAPTCHA } from '../cloud/captcha'
import { formatarDataHora, useRede } from './estadoOfflineUtil'

/**
 * Bloco de conta na nuvem (rodapé da navegação). Sem login o app funciona
 * 100% local; ao entrar, os dados do Supabase baixam e as alterações passam
 * a sincronizar automaticamente.
 */
export function LoginNuvem() {
  const { configurada, usuario, carregando, acessoOffline, entrar, cadastrar, sair, reenviarConfirmacao } = useAuthNuvem()
  const online = useRede()
  const [aberto, setAberto] = useState(false)
  const [modo, setModo] = useState<'entrar' | 'cadastrar'>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [mostrarReenvio, setMostrarReenvio] = useState(false)
  const [reenviando, setReenviando] = useState(false)
  const [, forcar] = useState(0)
  const [aceitouTermos, setAceitouTermos] = useState(false)
  const [tokenCaptcha, setTokenCaptcha] = useState<string | null>(null)
  const [reiniciarCaptcha, setReiniciarCaptcha] = useState(0)

  useEffect(() => assinarEstadoSync(() => forcar((n) => n + 1)), [])

  if (!configurada) {
    return (
      <div className="px-3 py-3 text-xs text-ink-muted">
        Modo local: dados só neste aparelho. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para ativar a nuvem.
      </div>
    )
  }
  if (carregando) return <div className="px-3 py-3 text-xs text-ink-muted">Verificando conta…</div>

  const { estado, ultimoErro, pendencias, ultimaAtualizacao } = lerEstadoSync()
  const rotuloEstado =
    !online || estado === 'offline' ? `Sem internet — dados deste aparelho · última sincronização: ${formatarDataHora(ultimaAtualizacao)}` :
    acessoOffline ? 'Conexão com a conta pendente — dados deste aparelho' :
    estado === 'sincronizando' ? 'Sincronizando…' :
    estado === 'sincronizado' ? 'Sincronizado com a nuvem' :
    estado === 'erro' ? `Erro de sincronização${ultimoErro ? `: ${ultimoErro}` : ''}` : 'Modo local'

  if (usuario) {
    return (
      <div className="space-y-1 px-3 py-2">
        <p className="truncate text-xs font-medium text-ink" title={usuario.email}>{usuario.email}</p>
        <p className={estado === 'erro' && online ? 'text-xs text-red-600 dark:text-red-300' : 'text-xs text-ink-muted'}>{rotuloEstado}</p>
        {pendencias > 0 && (
          <p className="text-xs text-ink-muted">{pendencias} {pendencias === 1 ? 'alteração aguarda' : 'alterações aguardam'} para subir.</p>
        )}
        {estado !== 'erro' && lerAjustesSync().length > 0 && (
          <p className="text-xs text-ink-muted" title={lerAjustesSync().join('\n')}>
            Ajuste automático feito para sincronizar ({lerAjustesSync().length})
          </p>
        )}
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            void (async () => {
              const resultado = await sair()
              if (!resultado.saiu) {
                const confirmar = window.confirm(
                  `Você tem ${resultado.pendencias} alteração(ões) ainda não sincronizada(s). Sair agora apaga os dados deste aparelho e perde essas alterações. Sair mesmo assim?`,
                )
                if (!confirmar) return
                await sair(true)
              }
              try { localStorage.removeItem(CHAVE_MODO_LOCAL) } catch { /* segue */ }
              window.location.reload()
            })()
          }}
        >
          Sair da conta
        </Button>
      </div>
    )
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setAviso(null)
    setMostrarReenvio(false)
    if (captchaExigeToken(tokenCaptcha)) {
      setErro(MENSAGEM_CAPTCHA)
      return
    }
    if (modo === 'cadastrar' && !aceitouTermos) {
      setErro('Para criar a conta, confirme o aceite dos Termos de Uso e da Política de Privacidade.')
      return
    }
    setEnviando(true)
    try {
      if (modo === 'entrar') {
        await entrar(email.trim(), senha, tokenCaptcha)
      } else {
        const resultado = await cadastrar(email.trim(), senha, 'cadastro-menu', tokenCaptcha)
        if (resultado === 'confirmar-email') {
          setAviso('Se este e-mail ainda não tinha conta, enviamos um link de confirmação. Confirme pelo link (confira o spam) e depois entre aqui.')
          setMostrarReenvio(true)
          setModo('entrar')
        }
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.')
      if (err instanceof ErroAuth && err.acao === 'reenviar-confirmacao') setMostrarReenvio(true)
    } finally {
      setEnviando(false)
      setReiniciarCaptcha((n) => n + 1)
    }
  }

  async function reenviar() {
    if (!email.trim()) { setErro('Informe seu e-mail acima para reenviar a confirmação.'); return }
    if (captchaExigeToken(tokenCaptcha)) { setErro(MENSAGEM_CAPTCHA); return }
    setReenviando(true)
    setErro(null)
    try {
      await reenviarConfirmacao(email.trim(), tokenCaptcha)
      setAviso('Se houver uma conta aguardando confirmação neste e-mail, um novo link foi enviado. Confira também o spam; aguarde pelo menos 1 minuto entre pedidos.')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível reenviar agora.')
    } finally {
      setReenviando(false)
      setReiniciarCaptcha((n) => n + 1)
    }
  }

  if (!aberto) {
    return (
      <div className="space-y-1 px-3 py-3">
        <p className="text-xs text-ink-muted">Modo local: dados só neste aparelho.</p>
        <Button className="w-full" onClick={() => setAberto(true)}>Entrar / sincronizar</Button>
      </div>
    )
  }

  return (
    <form onSubmit={enviar} className="space-y-2 px-3 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        {modo === 'entrar' ? 'Entrar na sua conta' : 'Criar conta'}
      </p>
      <Input type="email" required autoComplete="email" placeholder="Seu e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
      <CampoSenha required autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} placeholder="Sua senha" value={senha} onChange={(e) => setSenha(e.target.value)} />
      {modo === 'cadastrar' && <p className="text-xs text-ink-muted">{REGRA_SENHA}</p>}
      {modo === 'cadastrar' && <AceiteTermos aceito={aceitouTermos} onChange={setAceitouTermos} />}
      <Captcha aoMudarToken={setTokenCaptcha} reiniciar={reiniciarCaptcha} />
      {erro && <p className="text-xs text-red-600 dark:text-red-300">{erro}</p>}
      {aviso && <p className="text-xs text-ink-secondary">{aviso}</p>}
      {mostrarReenvio && (
        <Button type="button" variant="secondary" className="w-full" disabled={reenviando} onClick={() => void reenviar()}>
          {reenviando ? 'Reenviando…' : 'Reenviar e-mail de confirmação'}
        </Button>
      )}
      <Button type="submit" className="w-full" disabled={enviando}>
        {enviando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar e sincronizar' : 'Criar conta'}
      </Button>
      <button
        type="button"
        className="w-full text-center text-xs text-ink-muted underline"
        onClick={() => { setModo(modo === 'entrar' ? 'cadastrar' : 'entrar'); setErro(null) }}
      >
        {modo === 'entrar' ? 'Ainda não tenho conta' : 'Já tenho conta'}
      </button>
      <button type="button" className="w-full text-center text-xs text-ink-muted" onClick={() => setAberto(false)}>
        Continuar só no modo local
      </button>
    </form>
  )
}
