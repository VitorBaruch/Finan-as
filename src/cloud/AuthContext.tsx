import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase, nuvemConfigurada, demonstracao } from './supabaseClient'
import {
  ativarModoOffline,
  contarPendenciasOutbox,
  lerDonoAtual,
  lerFamiliaAtual,
  lerUltimaAtualizacao,
  pararSync,
  sincronizarInicial,
} from './sync'
import {
  apagarAutorizacaoOffline,
  CHAVE_DONO_DOS_DADOS,
  criarAutorizacaoOffline,
  decidirSaida,
  ehErroDeRede,
  estaOnline,
  exigirOnlineParaAcaoSensivel,
  registrarAcessoOfflineAtual,
  gravarAutorizacaoOffline,
  lerAutorizacaoOffline,
  situacaoAutorizacaoOffline,
  type AutorizacaoOffline,
  type NivelMfaOffline,
} from './offline'
import { limparSessaoArmazenada, temSessaoArmazenada } from '../nativo/sessaoSegura'
import { limparTodosOsDados } from '../db/backup'
import { gerarLancamentosPendentes } from '../domain/recorrencia'
import { ErroAuth, problemaComSenha, traduzirErroAuth } from './errosAuth'
import { CampoSenha } from '../components/CampoSenha'
import { guardarAceitePendente, registrarAceite, registrarAceitePendenteSeHouver } from './aceites'

export { ErroAuth } from './errosAuth'

export interface ResultadoSair {
  saiu: boolean
  /** Alterações offline que seriam perdidas ao sair agora. */
  pendencias: number
}

interface AuthNuvem {
  configurada: boolean
  /** Família fictícia isolada: sem conta, sem sessão e sem nuvem. */
  demonstracao: boolean
  usuario: User | null
  carregando: boolean
  /** true quando a tela abriu pela autorização offline (sem sessão real). */
  acessoOffline: boolean
  online: boolean
  autorizacaoOffline: AutorizacaoOffline | null
  /** Motivo do bloqueio (expiração/revogação) para a tela de login. */
  bloqueioOffline: string | null
  limparBloqueioOffline: () => void
  entrar: (email: string, senha: string, captchaToken?: string | null) => Promise<void>
  cadastrar: (email: string, senha: string, origemAceite?: string, captchaToken?: string | null) => Promise<'confirmar-email' | 'entrou'>
  sair: (confirmado?: boolean) => Promise<ResultadoSair>
  recuperarSenha: (email: string, captchaToken?: string | null) => Promise<void>
  reenviarConfirmacao: (email: string, captchaToken?: string | null) => Promise<void>
  recuperandoSenha: boolean
  definirNovaSenha: (senha: string) => Promise<void>
  /** Ação sensível: exige internet + sessão real (e MFA já concluído). */
  exigirOnline: (acao: string) => Promise<void>
  /** Botão sincronizar: retoma a sessão e sincroniza tudo. */
  sincronizarAgora: () => Promise<void>
}

const Contexto = createContext<AuthNuvem>({
  configurada: false,
  demonstracao: false,
  usuario: null,
  carregando: false,
  acessoOffline: false,
  online: true,
  autorizacaoOffline: null,
  bloqueioOffline: null,
  limparBloqueioOffline: () => {},
  entrar: async () => {},
  cadastrar: async () => 'entrou',
  sair: async () => ({ saiu: true, pendencias: 0 }),
  recuperarSenha: async () => {},
  reenviarConfirmacao: async () => {},
  recuperandoSenha: false,
  definirNovaSenha: async () => {},
  exigirOnline: async () => {},
  sincronizarAgora: async () => {},
})

export function useAuthNuvem(): AuthNuvem {
  return useContext(Contexto)
}

/** Chaves locais ligadas à conta/dados (tema e modo simples ficam). */
const CHAVES_LOCAIS_DA_CONTA = [
  CHAVE_DONO_DOS_DADOS,
  'financas-familiares:modo-local',
  'divisao-percentuais',
  'financas-familia:limites-cartao',
  'financas-familia:academia-diagnostico-v1',
  'financas-familiares:operador',
  'financas-familiares:pluggy-passo',
  'entrada-rapida-padroes',
  'financas-familiares:prestador-perfil',
  'financas-familiares:prestador-extras',
  'financas-familiares:prestador-ativo',
  'financas-familiares:visao',
  'financas-familiares:aceite-pendente',
  'financas-familia:avancado:v1',
  'financas-familia:avisos-mostrados',
]
const PREFIXOS_LOCAIS_DA_CONTA = [
  'financas-familia:conta-mesclas:',
  'financas-familia:limpeza-aplicada:',
  'financas-familia:titular-migracoes:',
  'financas:ultima-sync:',
]

function limparChavesLocaisDaConta() {
  try {
    const remover: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && (CHAVES_LOCAIS_DA_CONTA.includes(k) || PREFIXOS_LOCAIS_DA_CONTA.some((p) => k.startsWith(p)))) {
        remover.push(k)
      }
    }
    remover.forEach((k) => localStorage.removeItem(k))
  } catch { /* segue */ }
}

function usuarioDaAutorizacao(autorizacao: AutorizacaoOffline): User {
  return {
    id: autorizacao.usuarioId,
    email: autorizacao.email ?? undefined,
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: new Date(autorizacao.ultimaAutenticacaoOnlineEm).toISOString(),
  } as User
}

async function comTimeout<T>(promessa: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promessa,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ])
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [usuario, setUsuario] = useState<User | null>(null)
  const [carregando, setCarregando] = useState(nuvemConfigurada)
  const [acessoOffline, setAcessoOfflineEstado] = useState(false)
  const setAcessoOffline = useCallback((ativo: boolean) => {
    registrarAcessoOfflineAtual(ativo)
    setAcessoOfflineEstado(ativo)
  }, [])
  const [online, setOnline] = useState(() => estaOnline())
  const [autorizacaoOffline, setAutorizacaoOffline] = useState<AutorizacaoOffline | null>(null)
  const [bloqueioOffline, setBloqueioOffline] = useState<string | null>(null)
  const [recuperandoSenha, setRecuperandoSenha] = useState(false)
  const [novaSenha, setNovaSenha] = useState('')
  const [erroSenha, setErroSenha] = useState('')
  const [salvandoSenha, setSalvandoSenha] = useState(false)
  const sincronizadoPara = useRef<string | null>(null)
  const sessaoRealPara = useRef<string | null>(null)
  const saindo = useRef(false)
  const [mfaPendente, setMfaPendente] = useState<{ user: User; factorId: string } | null>(null)
  const [codigoMfa, setCodigoMfa] = useState('')
  const [erroMfa, setErroMfa] = useState('')
  const [verificandoMfa, setVerificandoMfa] = useState(false)

  /** Apaga sessão, autorização e cópia financeira local (logout/revogação). */
  const limparAparelho = useCallback(async () => {
    // Na demonstração nada aqui pode rodar: apagar autorização/sessão
    // reais ou limpar o banco fictício como se fosse logout.
    if (demonstracao) return
    pararSync()
    apagarAutorizacaoOffline()
    limparSessaoArmazenada()
    limparChavesLocaisDaConta()
    sincronizadoPara.current = null
    sessaoRealPara.current = null
    setAutorizacaoOffline(null)
    setAcessoOffline(false)
    setUsuario(null)
    await limparTodosOsDados().catch(() => undefined)
  }, [setAcessoOffline])

  const abrirOffline = useCallback(async (autorizacao: AutorizacaoOffline) => {
    setAutorizacaoOffline(autorizacao)
    setAcessoOffline(true)
    setBloqueioOffline(null)
    setUsuario(usuarioDaAutorizacao(autorizacao))
    await ativarModoOffline({
      usuarioId: autorizacao.usuarioId,
      donoId: autorizacao.donoId,
      familia: autorizacao.familia,
      ultimaSincronizacaoEm: autorizacao.ultimaSincronizacaoEm,
    })
    setCarregando(false)
  }, [setAcessoOffline])

  const aoLogar = useCallback(async (user: User) => {
    if (!supabase) return
    // MFA: sessão aal1 com fator verificado não sincroniza, não libera a
    // conta e não cria/renova autorização offline até confirmar o código.
    let nivelMfa: NivelMfaOffline | null = null
    try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal?.currentLevel === 'aal1' && aal.nextLevel === 'aal2') {
        const { data: fatores } = await supabase.auth.mfa.listFactors()
        const fator = fatores?.totp?.find((f) => f.status === 'verified')
        if (fator) {
          // MFA pendente nunca é contornado pela autorização antiga.
          const anterior = lerAutorizacaoOffline()
          if (anterior?.usuarioId === user.id) apagarAutorizacaoOffline()
          setAutorizacaoOffline(null)
          setAcessoOffline(false)
          setMfaPendente({ user, factorId: fator.id })
          setUsuario(null)
          setCarregando(false)
          return
        }
      }
      if (aal?.currentLevel === 'aal2') nivelMfa = 'aal2'
      else if (aal?.currentLevel === 'aal1' && aal.nextLevel === 'aal1') nivelMfa = 'sem-mfa'
    } catch {
      // Sem leitura de AAL, a sessão online segue, mas nenhuma autorização
      // offline nova é criada (fail closed para o offline).
      nivelMfa = null
    }
    setMfaPendente(null)

    // Troca de usuário neste aparelho: a cópia anterior some ANTES de
    // mostrar qualquer dado do novo login.
    const autorizacaoAnterior = lerAutorizacaoOffline()
    let donoAnterior: string | null = null
    try { donoAnterior = localStorage.getItem(CHAVE_DONO_DOS_DADOS) } catch { /* segue */ }
    const outroUsuario =
      (autorizacaoAnterior && autorizacaoAnterior.usuarioId !== user.id) ||
      (!autorizacaoAnterior && donoAnterior && donoAnterior !== user.id && sessaoRealPara.current !== user.id && acessoOffline)
    if (outroUsuario) {
      await limparAparelho()
    }

    sessaoRealPara.current = user.id
    setAcessoOffline(false)
    setBloqueioOffline(null)
    setUsuario(user)
    setCarregando(false)
    if (sincronizadoPara.current === user.id) return
    sincronizadoPara.current = user.id
    try { await registrarAceitePendenteSeHouver() } catch { /* pedido de aceite aparece na tela */ }
    try {
      await sincronizarInicial(user.id)
      await gerarLancamentosPendentes()
      if (nivelMfa) {
        const autorizacao = criarAutorizacaoOffline({
          usuarioId: user.id,
          email: user.email,
          donoId: lerDonoAtual() ?? user.id,
          familia: lerFamiliaAtual(),
          nivelMfa,
          ultimaSincronizacaoEm: lerUltimaAtualizacao(),
        })
        gravarAutorizacaoOffline(autorizacao)
        setAutorizacaoOffline(autorizacao)
      }
    } catch (e) {
      sincronizadoPara.current = null
      if (ehErroDeRede(e) || !estaOnline()) {
        // Token/sessão reais, mas a rede caiu: abre a cópia local pela
        // autorização existente ou cria uma a partir desta autenticação
        // online + dono já conhecido dos dados locais.
        const existente = lerAutorizacaoOffline()
        if (existente && situacaoAutorizacaoOffline(existente, { usuarioEsperadoId: user.id }) === 'valida') {
          await abrirOffline(existente)
        } else if (nivelMfa && donoAnterior) {
          const familia = existente?.usuarioId === user.id ? existente.familia : null
          const donoId = familia?.donoUserId ?? (donoAnterior === user.id ? user.id : donoAnterior)
          const autorizacao = criarAutorizacaoOffline({
            usuarioId: user.id,
            email: user.email,
            donoId,
            familia: donoId === user.id ? null : familia,
            nivelMfa,
            ultimaSincronizacaoEm: existente?.ultimaSincronizacaoEm ?? null,
          })
          // Família sem retrato confiável: só o próprio dono abre assim.
          if (donoId === user.id) {
            gravarAutorizacaoOffline(autorizacao)
            await abrirOffline(autorizacao)
          }
        }
      }
      // Erro de servidor: o estado já aparece na tela; dados locais seguem.
    }
  }, [abrirOffline, acessoOffline, limparAparelho, setAcessoOffline])

  /** Ao reconectar: renova a sessão; revogada/expirada de verdade limpa tudo. */
  const retomarOnline = useCallback(async () => {
    if (!supabase || !estaOnline()) return
    try {
      const resultado = await comTimeout(supabase.auth.getSession(), 8000)
      const sessao = resultado?.data.session
      if (sessao?.user) {
        sincronizadoPara.current = null
        await aoLogar(sessao.user)
        return
      }
      if (resultado && !temSessaoArmazenada() && lerAutorizacaoOffline()) {
        // A sessão foi revogada/encerrada no servidor: a cópia local e a
        // autorização não continuam valendo.
        await limparAparelho()
        setBloqueioOffline('Sua sessão foi encerrada. Entre de novo com internet para continuar.')
        setCarregando(false)
      }
    } catch (e) {
      if (!ehErroDeRede(e) && !temSessaoArmazenada() && lerAutorizacaoOffline()) {
        await limparAparelho()
        setBloqueioOffline('Sua sessão foi encerrada. Entre de novo com internet para continuar.')
        setCarregando(false)
      }
      // Rede ainda instável: continua offline, sem apagar nada.
    }
  }, [aoLogar, limparAparelho])

  useEffect(() => {
    const aoMudarRede = () => {
      const agoraOnline = estaOnline()
      setOnline(agoraOnline)
      if (agoraOnline) void retomarOnline()
    }
    window.addEventListener('online', aoMudarRede)
    window.addEventListener('offline', aoMudarRede)
    return () => {
      window.removeEventListener('online', aoMudarRede)
      window.removeEventListener('offline', aoMudarRede)
    }
  }, [retomarOnline])

  // Renovação manual do token só com rede (autoRefresh desligado para a
  // falha de refresh offline não apagar a sessão guardada).
  useEffect(() => {
    const cliente = supabase
    if (!cliente) return
    const timer = window.setInterval(() => {
      if (!estaOnline() || !sessaoRealPara.current) return
      void cliente.auth.getSession().then(({ data }) => {
        const expiraEm = data.session?.expires_at
        if (expiraEm && expiraEm * 1000 - Date.now() < 10 * 60_000) {
          void cliente.auth.refreshSession()
        }
      }).catch(() => undefined)
    }, 5 * 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!supabase) return
    if (/type=recovery/.test(window.location.hash) || /type=recovery/.test(window.location.search)) setRecuperandoSenha(true)

    let vivo = true
    void (async () => {
      const autorizacao = lerAutorizacaoOffline()
      const situacao = situacaoAutorizacaoOffline(autorizacao)
      if (!estaOnline()) {
        // Sem internet, nem espera o Supabase: autorização válida abre
        // direto nos dados locais; expirada apaga a cópia e pede login.
        if (autorizacao && situacao === 'valida') {
          await abrirOffline(autorizacao)
        } else {
          if (autorizacao && situacao === 'expirada') {
            await limparAparelho()
            if (vivo) setBloqueioOffline('O acesso sem internet venceu (30 dias). Conecte-se e entre de novo para renovar.')
          }
          if (vivo) setCarregando(false)
        }
        return
      }
      const resultado = await comTimeout(supabase.auth.getSession(), 6000)
      if (!vivo) return
      const sessao = resultado?.data.session
      if (sessao?.user) {
        await aoLogar(sessao.user)
        if (vivo) setCarregando(false)
        return
      }
      // Online mas servidor inacessível/timeout (ou refresh falhou sem
      // apagar a sessão guardada): autorização válida abre a cópia
      // local e a retomada acontece quando a rede responder.
      if (autorizacao && situacao === 'valida' && (!resultado || temSessaoArmazenada())) {
        await abrirOffline(autorizacao)
        return
      }
      if (autorizacao && situacao === 'expirada') {
        await limparAparelho()
        if (vivo) setBloqueioOffline('O acesso sem internet venceu (30 dias). Entre de novo para renovar.')
      } else if (autorizacao && resultado && !temSessaoArmazenada()) {
        await limparAparelho()
        if (vivo) setBloqueioOffline('Sua sessão foi encerrada. Entre de novo para continuar.')
      }
      if (vivo) setCarregando(false)
    })()

    const { data: assinatura } = supabase.auth.onAuthStateChange((evento, sessao) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperandoSenha(true)
      if (sessao?.user) {
        if (sessaoRealPara.current !== sessao.user.id || evento === 'SIGNED_IN' || evento === 'TOKEN_REFRESHED') {
          void aoLogar(sessao.user)
        }
      } else if (evento === 'SIGNED_OUT' && !saindo.current) {
        if (!estaOnline()) return // refresh offline não derruba o acesso local
        void (async () => {
          await limparAparelho()
          setBloqueioOffline('Sua sessão foi encerrada. Entre de novo para continuar.')
          setCarregando(false)
        })()
      }
    })
    return () => {
      vivo = false
      assinatura.subscription.unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const entrar = useCallback(async (email: string, senha: string, captchaToken?: string | null) => {
    if (demonstracao) throw new Error('Você está na demonstração, com uma família fictícia. Saia da demonstração em Configurações para entrar na sua conta.')
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    exigirOnlineParaAcaoSensivel('entrar na sua conta')
    // captchaToken só vai quando o widget está ligado (src/cloud/captcha.ts);
    // desligado, a chamada é exatamente a de sempre.
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
    if (data.user) await aoLogar(data.user)
  }, [aoLogar])

  const cadastrar = useCallback(async (email: string, senha: string, origemAceite = 'cadastro', captchaToken?: string | null) => {
    if (demonstracao) throw new Error('Você está na demonstração, com uma família fictícia. Saia da demonstração em Configurações para criar sua conta.')
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    exigirOnlineParaAcaoSensivel('criar sua conta')
    const problema = problemaComSenha(senha)
    if (problema) throw new ErroAuth({ mensagem: problema })
    const { data, error } = await supabase.auth.signUp({
      email,
      password: senha,
      options: {
        emailRedirectTo: window.location.origin + window.location.pathname,
        ...(captchaToken ? { captchaToken } : {}),
      },
    })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
    guardarAceitePendente(origemAceite)
    if (data.session?.user) {
      try { await registrarAceite('termos-privacidade', origemAceite) } catch { /* fica pendente */ }
      await aoLogar(data.session.user)
      return 'entrou' as const
    }
    return 'confirmar-email' as const
  }, [aoLogar])

  const sair = useCallback(async (confirmado = false): Promise<ResultadoSair> => {
    // Sair da conta não existe na demonstração (não há login); sair da
    // demonstração é outro botão, em Configurações, e restaura tudo.
    if (demonstracao) return { saiu: false, pendencias: 0 }
    const pendencias = await contarPendenciasOutbox(lerDonoAtual() ?? autorizacaoOffline?.donoId)
    const decisao = decidirSaida(pendencias, confirmado)
    if (!decisao.saiu) return decisao
    saindo.current = true
    try {
      if (supabase && estaOnline() && temSessaoArmazenada()) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
      }
      await limparAparelho()
      return { saiu: true, pendencias }
    } finally {
      saindo.current = false
    }
  }, [autorizacaoOffline?.donoId, limparAparelho])

  const recuperarSenha = useCallback(async (email: string, captchaToken?: string | null) => {
    if (demonstracao) throw new Error('Na demonstração não há conta nem senha. Saia da demonstração em Configurações para recuperar a senha da sua conta.')
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    exigirOnlineParaAcaoSensivel('recuperar sua senha')
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname,
      ...(captchaToken ? { captchaToken } : {}),
    })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
  }, [])

  const reenviarConfirmacao = useCallback(async (email: string, captchaToken?: string | null) => {
    if (demonstracao) throw new Error('Na demonstração não há conta para confirmar.')
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    exigirOnlineParaAcaoSensivel('reenviar a confirmação')
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: window.location.origin + window.location.pathname,
        ...(captchaToken ? { captchaToken } : {}),
      },
    })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
  }, [])

  const definirNovaSenha = useCallback(async (senha: string) => {
    if (demonstracao) throw new Error('Na demonstração não há senha para trocar.')
    if (!supabase) throw new Error('Nuvem não configurada neste build.')
    exigirOnlineParaAcaoSensivel('trocar sua senha', { acessoOffline })
    const problema = problemaComSenha(senha)
    if (problema) throw new ErroAuth({ mensagem: problema })
    const { error } = await supabase.auth.updateUser({ password: senha })
    if (error) throw new ErroAuth(traduzirErroAuth(error))
    setRecuperandoSenha(false)
  }, [acessoOffline])

  const exigirOnline = useCallback(async (acao: string) => {
    if (demonstracao) throw new Error(`Para ${acao}, saia da demonstração em Configurações e entre na sua conta. Aqui os dados são fictícios e nada vai para a nuvem.`)
    exigirOnlineParaAcaoSensivel(acao, { acessoOffline })
    if (!supabase || !sessaoRealPara.current) {
      throw new Error(`Para ${acao}, entre na sua conta com internet.`)
    }
    const { data } = await supabase.auth.getSession()
    if (!data.session?.user) {
      await retomarOnline()
      if (!sessaoRealPara.current) throw new Error(`Para ${acao}, entre na sua conta com internet.`)
    }
  }, [acessoOffline, retomarOnline])

  const sincronizarAgora = useCallback(async () => {
    if (demonstracao) throw new Error('Na demonstração nada sincroniza: os dados fictícios ficam só neste aparelho.')
    exigirOnlineParaAcaoSensivel('sincronizar')
    if (acessoOffline || !sessaoRealPara.current) {
      await retomarOnline()
      return
    }
    if (!supabase) return
    sincronizadoPara.current = null
    const { data } = await supabase.auth.getSession()
    if (data.session?.user) await aoLogar(data.session.user)
    else await retomarOnline()
  }, [acessoOffline, aoLogar, retomarOnline])

  return (
    <Contexto.Provider value={{ configurada: nuvemConfigurada, demonstracao, usuario, carregando, acessoOffline, online, autorizacaoOffline, bloqueioOffline, limparBloqueioOffline: () => setBloqueioOffline(null), entrar, cadastrar, sair, recuperarSenha, reenviarConfirmacao, recuperandoSenha, definirNovaSenha, exigirOnline, sincronizarAgora }}>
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
            <button type="button" className="mt-3 w-full text-sm opacity-70" onClick={() => { void sair(true); setMfaPendente(null) }}>Cancelar e sair</button>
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

