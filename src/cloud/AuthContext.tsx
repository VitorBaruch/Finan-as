import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase, nuvemConfigurada } from './supabaseClient'
import { pararSync, sincronizarInicial } from './sync'
import { gerarLancamentosPendentes } from '../domain/recorrencia'
import { ErroAuth, problemaComSenha, traduzirErroAuth } from './errosAuth'
import { CampoSenha } from '../components/CampoSenha'
import { guardarAceitePendente, registrarAceite, registrarAceitePendenteSeHouver } from './aceites'

export { ErroAuth } from './errosAuth'

interface AuthNuvem {
  configurada: boolean
  usuario: User | null
  carregando: boolean
  entrar: (email: string, senha: string) => Promise<void>
  cadastrar: (email: string, senha: string, origemAceite?: string) => Promise<'confirmar-email' | 'entrou'>
  sair: () => Promise<void>
  recuperarSenha: (email: string) => Promise<void>
  reenviarConfirmacao: (email: string) => Promise<void>
  recuperandoSenha: boolean
  definirNovaSenha: (senha: string) => Promise<void>
}

const Contexto = createContext<AuthNuvem>({
  configurada: false,
  usuario: null,
  carregando: false,
  entrar: async () => {},
  cadastrar: async () => 'entrou',
  sair: async () => {},
  recuperarSenha: async () => {},
  reenviarConfirmacao: async () => {},
  recuperandoSenha: false,
  definirNovaSenha: async () => {},
})

export function useAuthNuvem(): AuthNuvem {
  return useContext(Contexto)
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [usuario, setUsuario] = useState<User | null>(null)
  const [carregando, setCarregando] = useState(nuvemConfigurada)
  const [recuperandoSenha, setRecuperandoSenha] = useState(false)
  const [novaSenha, setNovaSenha] = useState('')
  const [erroSenha, setErroSenha] = useState('')
  const [salvandoSenha, setSalvandoSenha] = useState(false)
  const sincronizadoPara = useRef<string | null>(null)
  const [mfaPendente, setMfaPendente] = useState<{ user: User; factorId: string } | null>(null)
  const [codigoMfa, setCodigoMfa] = useState('')
  const [erroMfa, setErroMfa] = useState('')
  const [verificandoMfa, setVerificandoMfa] = useState(false)

  const aoLogar = useCallback(async (user: User) => {
    // MFA: sessao aal1 com fator verificado nao sincroniza nem libera a
    // conta ate confirmar o codigo do authenticator (aal2).
    if (supabase) {
      try {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal?.currentLevel === 'aal1' && aal.nextLevel === 'aal2') {
          const { data: fatores } = await supabase.auth.mfa.listFactors()
          const fator = fatores?.totp?.find((f) => f.status === 'verified')
          if (fator) { setMfaPendente({ user, factorId: fator.id }); setUsuario(null); return }
        }
      } catch { /* sem leitura de AAL, segue o fluxo normal */ }
    }
    setMfaPendente(null)
    setUsuario(user)
    if (sincronizadoPara.current === user.id) return
    sincronizadoPara.current = user.id
    try { await registrarAceitePendenteSeHouver() } catch { /* pedido de aceite aparece na tela */ }
    try {
      await sincronizarInicial(user.id)
      await gerarLancamentosPendentes()
    } catch {
      // O estado de erro já foi registrado em sync.ts e aparece na tela;
      // o app continua utilizável com os dados locais.
      sincronizadoPara.current = null
    }
  }, [])

  useEffect(() => {
    if (!supabase) return
    if (/type=recovery/.test(window.location.hash) || /type=recovery/.test(window.location.search)) setRecuperandoSenha(true)
    supabase.auth.getSession().then(({ data }) => {
      setCarregando(false)
      if (data.session?.user) void aoLogar(data.session.user)
    })
    const { data: assinatura } = supabase.auth.onAuthStateChange((evento, sessao) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperandoSenha(true)
      if (sessao?.user) {
        void aoLogar(sessao.user)
      } else {
        setUsuario(null)
        sincronizadoPara.current = null
        pararSync()
      }
    })
    return () => assinatura.subscription.unsubscribe()
  }, [aoLogar])

  const entrar = useCallback(async (email: string, senha: string) => {
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
    if (data.user) await aoLogar(data.user)
  }, [aoLogar])

  const cadastrar = useCallback(async (email: string, senha: string, origemAceite = 'cadastro') => {
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    const problema = problemaComSenha(senha)
    if (problema) throw new ErroAuth({ mensagem: problema })
    const { data, error } = await supabase.auth.signUp({
      email,
      password: senha,
      options: { emailRedirectTo: window.location.origin + window.location.pathname },
    })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
    guardarAceitePendente(origemAceite)
    if (data.session?.user) {
      try { await registrarAceite('termos-privacidade', origemAceite) } catch { /* fica pendente */ }
      await aoLogar(data.session.user)
      return 'entrou' as const
    }
    // Sem sessão: ou é conta nova aguardando confirmação, ou o e-mail já
    // tinha conta (o Supabase devolve um usuário "vazio", sem identities,
    // justamente para não revelar). A tela responde igual nos dois casos.
    return 'confirmar-email' as const
  }, [aoLogar])

  const sair = useCallback(async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    setUsuario(null)
    sincronizadoPara.current = null
    pararSync()
  }, [])

  const recuperarSenha = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname,
    })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
  }, [])

  const reenviarConfirmacao = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: window.location.origin + window.location.pathname },
    })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
  }, [])

  const definirNovaSenha = useCallback(async (senha: string) => {
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    const problema = problemaComSenha(senha)
    if (problema) throw new ErroAuth({ mensagem: problema })
    const { error } = await supabase.auth.updateUser({ password: senha })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
    setRecuperandoSenha(false)
  }, [])

  return (
    <Contexto.Provider value={{ configurada: nuvemConfigurada, usuario, carregando, entrar, cadastrar, sair, recuperarSenha, reenviarConfirmacao, recuperandoSenha, definirNovaSenha }}>
      {children}
      {mfaPendente && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm">
          <form className="w-full max-w-sm rounded-3xl bg-white/80 p-6 shadow-xl backdrop-blur-md dark:bg-neutral-900/80" onSubmit={async (e) => {
            e.preventDefault(); if (!supabase) return; setErroMfa(''); setVerificandoMfa(true)
            try {
              const { data: desafio, error: e1 } = await supabase.auth.mfa.challenge({ factorId: mfaPendente.factorId })
              if (e1 || !desafio) throw new Error('desafio')
              const { error } = await supabase.auth.mfa.verify({ factorId: mfaPendente.factorId, challengeId: desafio.id, code: codigoMfa.replace(/\D/g, '') })
              if (error) throw new Error('codigo')
              const user = mfaPendente.user; setCodigoMfa(''); setMfaPendente(null); await aoLogar(user)
            } catch { setErroMfa('Codigo nao confere. Confira o authenticator e tente de novo.') } finally { setVerificandoMfa(false) }
          }}>
            <h2 className="mb-1 text-lg font-semibold">Confirme no authenticator</h2>
            <p className="mb-4 text-sm opacity-70">Digite o codigo de 6 digitos. A senha sozinha nao abre a conta com a verificacao em duas etapas ativa.</p>
            <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigoMfa} onChange={(e) => setCodigoMfa(e.target.value)} placeholder="000000" className="mb-3 w-full rounded-xl border px-4 py-3 text-center text-xl tracking-[0.4em]" />
            {erroMfa && <p className="mb-3 text-sm text-red-600">{erroMfa}</p>}
            <button type="submit" disabled={verificandoMfa} className="w-full rounded-xl bg-gradient-to-r from-blue-500 to-blue-700 px-4 py-3 font-medium text-white disabled:opacity-60">{verificandoMfa ? 'Conferindo…' : 'Confirmar e entrar'}</button>
            <button type="button" className="mt-3 w-full text-sm opacity-70" onClick={() => { void sair(); setMfaPendente(null) }}>Cancelar e sair</button>
          </form>
        </div>
      )}
      {recuperandoSenha && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm">
          <form
            className="w-full max-w-sm rounded-3xl bg-white/80 p-6 shadow-xl backdrop-blur-md dark:bg-neutral-900/80"
            onSubmit={async (e) => {
              e.preventDefault()
              setErroSenha('')
              setSalvandoSenha(true)
              try {
                await definirNovaSenha(novaSenha)
              } catch (err) {
                setErroSenha(err instanceof Error ? err.message : 'Não foi possível salvar a senha.')
              } finally {
                setSalvandoSenha(false)
              }
            }}
          >
            <h2 className="mb-1 text-lg font-semibold">Defina sua nova senha</h2>
            <p className="mb-4 text-sm opacity-70">Você entrou pelo link de recuperação. Crie uma senha para usar nos próximos acessos.</p>
            <div className="mb-3">
              <CampoSenha
                required
                minLength={12}
                autoComplete="new-password"
                rotuloOlho="nova senha"
                placeholder="Nova senha (12+ caracteres, com maiúscula, número e símbolo)"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                className="px-4 py-3"
              />
            </div>
            {erroSenha && <p className="mb-3 text-sm text-red-600">{erroSenha}</p>}
            <button type="submit" disabled={salvandoSenha} className="w-full rounded-xl bg-gradient-to-r from-blue-500 to-blue-700 px-4 py-3 font-medium text-white disabled:opacity-60">
              {salvandoSenha ? 'Salvando…' : 'Salvar nova senha e entrar'}
            </button>
          </form>
        </div>
      )}
    </Contexto.Provider>
  )
}

