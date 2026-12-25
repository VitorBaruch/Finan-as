import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase, nuvemConfigurada } from './supabaseClient'
import { pararSync, sincronizarInicial } from './sync'
import { gerarLancamentosPendentes } from '../domain/recorrencia'

interface AuthNuvem {
  configurada: boolean
  usuario: User | null
  carregando: boolean
  entrar: (email: string, senha: string) => Promise<void>
  cadastrar: (email: string, senha: string) => Promise<'confirmar-email' | 'entrou'>
  sair: () => Promise<void>
  recuperarSenha: (email: string) => Promise<void>
}

const Contexto = createContext<AuthNuvem>({
  configurada: false,
  usuario: null,
  carregando: false,
  entrar: async () => {},
  cadastrar: async () => 'entrou',
  sair: async () => {},
  recuperarSenha: async () => {},
})

export function useAuthNuvem(): AuthNuvem {
  return useContext(Contexto)
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [usuario, setUsuario] = useState<User | null>(null)
  const [carregando, setCarregando] = useState(nuvemConfigurada)
  const sincronizadoPara = useRef<string | null>(null)

  const aoLogar = useCallback(async (user: User) => {
    setUsuario(user)
    if (sincronizadoPara.current === user.id) return
    sincronizadoPara.current = user.id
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
    supabase.auth.getSession().then(({ data }) => {
      setCarregando(false)
      if (data.session?.user) void aoLogar(data.session.user)
    })
    const { data: assinatura } = supabase.auth.onAuthStateChange((_evento, sessao) => {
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
    if (error) throw new Error(traduzirErroAuth(error.message))
    if (data.user) await aoLogar(data.user)
  }, [aoLogar])

  const cadastrar = useCallback(async (email: string, senha: string) => {
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    const { data, error } = await supabase.auth.signUp({ email, password: senha })
    if (error) throw new Error(traduzirErroAuth(error.message))
    if (data.session?.user) {
      await aoLogar(data.session.user)
      return 'entrou' as const
    }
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
    if (error) throw new Error(traduzirErroAuth(error.message))
  }, [])

  return (
    <Contexto.Provider value={{ configurada: nuvemConfigurada, usuario, carregando, entrar, cadastrar, sair, recuperarSenha }}>
      {children}
    </Contexto.Provider>
  )
}

function traduzirErroAuth(mensagem: string): string {
  if (/invalid login credentials/i.test(mensagem)) return 'E-mail ou senha incorretos.'
  if (/email not confirmed/i.test(mensagem)) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.'
  if (/user already registered/i.test(mensagem)) return 'Este e-mail já tem conta. Use "Entrar".'
  if (/password should be at least/i.test(mensagem)) return 'A senha precisa ter pelo menos 6 caracteres.'
  return mensagem
}
