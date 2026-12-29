import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErroAuth, useAuthNuvem } from '../cloud/AuthContext'
import { REGRA_SENHA } from '../cloud/errosAuth'
import { Button, Input, Label } from './ui'
import { CampoSenha } from './CampoSenha'
import { Logo } from './Logo'
import { AceiteTermos } from './AceiteTermos'
import { Captcha } from './Captcha'
import { captchaExigeToken, MENSAGEM_CAPTCHA } from '../cloud/captcha'
import { entrarComPasskey, passkeyDisponivel } from '../cloud/passkeys'
import { useRede } from './estadoOfflineUtil'

export const CHAVE_MODO_LOCAL = 'financas-familiares:modo-local'

type Modo = 'entrar' | 'cadastrar' | 'recuperar'

const TITULOS: Record<Modo, string> = {
  entrar: 'Entre com sua conta na nuvem.',
  cadastrar: 'Crie uma conta pra acessar essa área.',
  recuperar: 'Informe o e-mail da conta pra receber um link de redefinição de senha.',
}

/**
 * Porta de entrada do app (padrão da versão antiga): card de vidro centrado
 * sobre o gradiente, sem menu exposto antes do login. O modo local continua
 * disponível como opção discreta.
 */
export function TelaLogin({
  onModoLocal,
  modoInicial = 'entrar',
  mostrarModoLocal = true,
  avisoConfirmacao,
  avisoInicial,
  embutida = false,
}: {
  onModoLocal: () => void
  /** Convite por link abre direto no cadastro. */
  modoInicial?: Modo
  mostrarModoLocal?: boolean
  /** Dentro de outra tela (convite): só o formulário, sem logo/card. */
  embutida?: boolean
  /** Texto extra quando o cadastro pede confirmação de e-mail. */
  avisoConfirmacao?: string
  /** Ex.: acesso offline vencido/revogado (cópia local já apagada). */
  avisoInicial?: string | null
}) {
  const { entrar, cadastrar, recuperarSenha, reenviarConfirmacao } = useAuthNuvem()
  const online = useRede()
  const [modo, setModo] = useState<Modo>(modoInicial)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [mostrarReenvio, setMostrarReenvio] = useState(false)
  const [reenviando, setReenviando] = useState(false)
  const [espera, setEspera] = useState(0)
  const [armadilha, setArmadilha] = useState('')
  const [aceitouTermos, setAceitouTermos] = useState(false)
  const [tokenCaptcha, setTokenCaptcha] = useState<string | null>(null)
  const [reiniciarCaptcha, setReiniciarCaptcha] = useState(0)
  useEffect(() => {
    if (espera <= 0) return
    const t = setInterval(() => setEspera((v) => Math.max(0, v - 1)), 1000)
    return () => clearInterval(t)
  }, [espera])

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setAviso(null)
    setMostrarReenvio(false)
    if (armadilha) return // campo invisível: só robô preenche
    if (modo === 'cadastrar' && !aceitouTermos) {
      setErro('Para criar a conta, confirme o aceite dos Termos de Uso e da Política de Privacidade.')
      return
    }
    if (captchaExigeToken(tokenCaptcha)) {
      setErro(MENSAGEM_CAPTCHA)
      return
    }
    if (modo !== 'entrar' && espera > 0) {
      setErro(`Aguarde ${espera}s para pedir outro e-mail. Isso protege as contas de abuso.`)
      return
    }
    setEnviando(true)
    try {
      if (modo === 'entrar') {
        await entrar(email.trim(), senha, tokenCaptcha)
      } else if (modo === 'cadastrar') {
        const resultado = await cadastrar(email.trim(), senha, embutida ? 'convite' : 'cadastro', tokenCaptcha)
        setEspera(60)
        if (resultado === 'confirmar-email') {
          setAviso(
            'Se este e-mail ainda não tinha conta, enviamos um link de confirmação. Abra o link (confira também o spam) antes de entrar. Se já tinha conta, é só entrar ou usar "Esqueci minha senha".' +
              (avisoConfirmacao ? ` ${avisoConfirmacao}` : ''),
          )
          setMostrarReenvio(true)
          setModo('entrar')
        }
      } else {
        await recuperarSenha(email.trim(), tokenCaptcha)
        setEspera(60)
        setAviso('Se esse e-mail tiver conta, o link de redefinição chega em instantes. Confira também o spam.')
        setModo('entrar')
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível completar a operação.')
      if (err instanceof ErroAuth && err.acao === 'reenviar-confirmacao') setMostrarReenvio(true)
    } finally {
      setEnviando(false)
      // Token de captcha é de uso único: reinicia o widget (se ligado).
      setReiniciarCaptcha((n) => n + 1)
    }
  }

  async function entrarComPasskeyClick() {
    if (captchaExigeToken(tokenCaptcha)) {
      setErro(MENSAGEM_CAPTCHA)
      return
    }
    setErro(null)
    setEnviando(true)
    try {
      await entrarComPasskey(tokenCaptcha)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar com a passkey.')
    } finally {
      setEnviando(false)
      setReiniciarCaptcha((n) => n + 1)
    }
  }

  function trocarModo(novo: Modo) {
    setModo(novo)
    setErro(null)
    setAviso(null)
    setMostrarReenvio(false)
  }

  async function reenviar() {
    if (!email.trim()) {
      setErro('Informe seu e-mail acima para reenviar a confirmação.')
      return
    }
    if (captchaExigeToken(tokenCaptcha)) {
      setErro(MENSAGEM_CAPTCHA)
      return
    }
    setReenviando(true)
    setErro(null)
    try {
      await reenviarConfirmacao(email.trim(), tokenCaptcha)
      setEspera(60)
      setAviso('Se houver uma conta aguardando confirmação neste e-mail, um novo link foi enviado. Confira a caixa de entrada e o spam; entre um pedido e outro é preciso aguardar pelo menos 1 minuto.')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível reenviar agora.')
    } finally {
      setReenviando(false)
      setReiniciarCaptcha((n) => n + 1)
    }
  }

  return (
    <div className={embutida ? '' : 'grid min-h-dvh place-items-center px-4 py-10'}>
      <div className={embutida ? 'w-full' : 'w-full max-w-sm'}>
        {!embutida && (
          <div className="mb-6 text-center">
            <Logo className="mx-auto mb-3 h-16 w-16 drop-shadow-[0_10px_24px_rgb(76_29_149/0.45)]" />
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Finanças da Família</h1>
            <p className="mt-1 text-sm whitespace-nowrap text-ink-secondary">Gestão como uma empresa</p>
          </div>
        )}

        <form
          onSubmit={enviar}
          className={
            embutida
              ? 'space-y-4'
              : 'space-y-4 rounded-3xl border border-slate-200 bg-white/70 p-6 shadow-[0_1px_0_0_rgb(255_255_255/0.9)_inset,0_20px_45px_-15px_rgb(37_99_235/0.25)] backdrop-blur-md dark:border-white/10 dark:bg-[#18191a]/78'
          }
        >
          <p className="text-sm text-ink-secondary">{TITULOS[modo]}</p>
          {avisoInicial && (
            <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">{avisoInicial}</p>
          )}
          {!online && (
            <p role="status" className="rounded-xl bg-surface-2 px-3 py-2 text-xs font-medium text-ink-secondary">
              Sem internet: entrar, criar conta e recuperar senha precisam de conexão. Quem já entrou e sincronizou neste aparelho abre direto nos dados guardados.
            </p>
          )}
          <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
            <label>Não preencha<input tabIndex={-1} autoComplete="off" value={armadilha} onChange={(e) => setArmadilha(e.target.value)} /></label>
          </div>
          <div>
            <Label>E-mail</Label>
            <Input
              type="email"
              required
              autoComplete="email"
              placeholder="Seu e-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {modo !== 'recuperar' && (
            <div>
              <Label>Senha</Label>
              <CampoSenha
                required
                autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
                placeholder="Sua senha"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
            </div>
          )}
          {modo === 'cadastrar' && <p className="text-xs text-ink-muted">{REGRA_SENHA}</p>}
          {modo === 'cadastrar' && <AceiteTermos aceito={aceitouTermos} onChange={setAceitouTermos} />}
          <Captcha aoMudarToken={setTokenCaptcha} reiniciar={reiniciarCaptcha} />
          {erro && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-600 dark:bg-red-950/50 dark:text-red-300">
              {erro}
            </p>
          )}
          {aviso && (
            <p className="rounded-xl bg-accent-soft px-3 py-2 text-xs font-medium text-ink">{aviso}</p>
          )}
          {mostrarReenvio && (
            <Button type="button" variant="secondary" className="w-full py-2.5" disabled={reenviando || espera > 0} onClick={() => void reenviar()}>
              {reenviando ? 'Reenviando…' : espera > 0 ? `Reenviar em ${espera}s` : 'Reenviar e-mail de confirmação'}
            </Button>
          )}
          <Button type="submit" className="w-full py-2.5" disabled={enviando || !online}>
            {enviando
              ? 'Aguarde…'
              : modo === 'entrar'
                ? 'Entrar'
                : modo === 'cadastrar'
                  ? 'Criar conta'
                  : 'Enviar link de recuperação'}
          </Button>
          {modo === 'entrar' && passkeyDisponivel() && (
            <Button type="button" variant="secondary" className="w-full py-2.5" disabled={enviando || !online} onClick={() => void entrarComPasskeyClick()}>
              Entrar com passkey (digital/rosto)
            </Button>
          )}

          <div className="space-y-1.5 text-center text-sm">
            {modo === 'entrar' && (
              <>
                <button type="button" className="block w-full text-ink-secondary hover:text-ink hover:underline" onClick={() => trocarModo('recuperar')}>
                  Esqueci minha senha
                </button>
                <button type="button" className="block w-full text-ink-secondary hover:text-ink hover:underline" onClick={() => trocarModo('cadastrar')}>
                  Não tem conta? Criar uma agora
                </button>
              </>
            )}
            {modo === 'cadastrar' && (
              <button type="button" className="block w-full text-ink-secondary hover:text-ink hover:underline" onClick={() => trocarModo('entrar')}>
                Já tem conta? Entrar
              </button>
            )}
            {modo === 'recuperar' && (
              <button type="button" className="block w-full text-ink-secondary hover:text-ink hover:underline" onClick={() => trocarModo('entrar')}>
                Voltar pro login
              </button>
            )}
          </div>
        </form>

        {mostrarModoLocal && (
          <button
            type="button"
            onClick={onModoLocal}
            className="mt-4 block w-full text-center text-xs text-ink-muted hover:text-ink hover:underline"
          >
            Continuar sem conta, só neste aparelho
          </button>
        )}
        {!embutida && (
          <p className="mt-3 text-center text-xs text-ink-muted">
            <Link to="/termos" className="hover:text-ink hover:underline">Termos de Uso</Link>
            {' · '}
            <Link to="/privacidade" className="hover:text-ink hover:underline">Privacidade</Link>
          </p>
        )}
      </div>
    </div>
  )
}
