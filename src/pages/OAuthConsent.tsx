import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuthNuvem } from '../cloud/AuthContext'
import { supabase } from '../cloud/supabaseClient'
import { TelaLogin } from '../components/TelaLogin'
import { Logo } from '../components/Logo'
import { Button, Card } from '../components/ui'
import { registrarConcessaoOAuth } from '../cloud/mcpChaves'

/**
 * Tela de consentimento OAuth 2.1 (MCP): o Supabase Auth redireciona para
 * cá (Site URL + /#/oauth/consent?authorization_id=...) quando uma IA
 * (Gemini, Claude…) pede acesso. A pessoa entra com a conta dela, vê quem
 * está pedindo e aprova ou nega. Sem aprovação, nenhum token é emitido.
 */
interface Detalhes {
  client?: { id?: string; client_id?: string; name?: string; client_name?: string; uri?: string; client_uri?: string }
  client_id?: string
  client_name?: string
  scope?: string
  redirect_url?: string
  redirectUrl?: string
  user?: { email?: string }
}

/** Só redireciona para https — nunca javascript:/data:/host disfarçado. */
export function destinoSeguro(destino?: string): string | null {
  if (!destino) return null
  try {
    const url = new URL(destino)
    return url.protocol === 'https:' ? destino : null
  } catch { return null }
}
export function hostDoDestino(destino?: string): string | null {
  const seguro = destinoSeguro(destino)
  return seguro ? new URL(seguro).hostname : null
}

function idDaAutorizacao(search: string): string {
  const doHash = new URLSearchParams(search).get('authorization_id')
  if (doHash) return doHash
  return new URLSearchParams(window.location.search).get('authorization_id') ?? ''
}

export default function OAuthConsent() {
  const { usuario, carregando, demonstracao } = useAuthNuvem()
  const location = useLocation()
  const authorizationId = idDaAutorizacao(location.search)
  const [detalhes, setDetalhes] = useState<Detalhes | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  // Padrão só leitura: escrita é opt-in explícito nesta tela. Os escopos
  // do Supabase Auth são só de identidade (openid/email); esta escolha é
  // preferência do app, registrada por cliente e revogável depois.
  const [escrita, setEscrita] = useState(false)

  const oauth = (supabase?.auth as unknown as {
    oauth?: {
      getAuthorizationDetails: (id: string) => Promise<{ data: Detalhes | null; error: { message: string } | null }>
      approveAuthorization: (id: string) => Promise<{ data: Detalhes | null; error: { message: string } | null }>
      denyAuthorization: (id: string) => Promise<{ data: Detalhes | null; error: { message: string } | null }>
    }
  } | undefined)?.oauth

  const carregar = useCallback(async () => {
    if (demonstracao || !authorizationId || !oauth) return
    const { data, error } = await oauth.getAuthorizationDetails(authorizationId)
    if (error) {
      setErro('Não foi possível carregar o pedido de acesso. Ele pode ter expirado; volte à IA e tente conectar de novo.')
      return
    }
    const destino = destinoSeguro(data?.redirect_url ?? data?.redirectUrl)
    if (destino && !data?.client && !data?.client_name) {
      window.location.href = destino
      return
    }
    setDetalhes(data)
  }, [authorizationId, oauth, demonstracao])

  useEffect(() => {
    if (usuario) void carregar()
  }, [usuario, carregar])

  async function decidir(aprovar: boolean) {
    if (!oauth) return
    setOcupado(true)
    setErro('')
    if (aprovar) {
      // Registra a escolha (só leitura × leitura+escrita) ANTES de emitir
      // token: se falhar, não aprova no escuro. Se a aprovação falhar
      // depois, sobra só a preferência registrada, sem acesso concedido.
      const clientId = detalhes?.client?.id ?? detalhes?.client?.client_id ?? detalhes?.client_id
      if (clientId) {
        try {
          await registrarConcessaoOAuth(
            clientId,
            detalhes?.client?.name ?? detalhes?.client?.client_name ?? detalhes?.client_name ?? null,
            hostDoDestino(detalhes?.redirect_url ?? detalhes?.redirectUrl),
            escrita,
          )
        } catch {
          setErro('Não foi possível registrar sua escolha de acesso. Tente de novo; nada foi aprovado ainda.')
          setOcupado(false)
          return
        }
      } else if (escrita) {
        setErro('Não foi possível identificar esta IA para liberar escrita. Aprove só leitura ou volte à IA e recomece a conexão.')
        setOcupado(false)
        return
      }
    }
    const { data, error } = aprovar
      ? await oauth.approveAuthorization(authorizationId)
      : await oauth.denyAuthorization(authorizationId)
    if (error) {
      setErro('Não foi possível concluir. Tente de novo; se repetir, volte à IA e recomece a conexão.')
      setOcupado(false)
      return
    }
    const destino = destinoSeguro(data?.redirect_url ?? data?.redirectUrl)
    if (destino) window.location.href = destino
    else setOcupado(false)
  }

  const nomeCliente =
    detalhes?.client?.name ?? detalhes?.client?.client_name ?? detalhes?.client_name ?? 'Uma inteligência artificial'

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <Logo className="mx-auto mb-3 h-16 w-16" />
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Finanças da Família</h1>
        </div>
        <Card>
          {demonstracao ? (
            <p className="text-sm text-ink-secondary">
              Você está na <strong className="text-ink">demonstração com família fictícia</strong>:
              nenhuma IA está conectada, nenhuma chave foi gerada e nenhum acesso pode ser
              aprovado daqui. Para conectar uma IA de verdade, saia da demonstração em
              Configurações e comece a conexão de novo.
            </p>
          ) : !authorizationId ? (
            <p className="text-sm text-ink-secondary">
              Este endereço é a tela de aprovação para conectar uma IA. Comece a conexão pelo Gemini ou pelo
              Claude, colando o endereço do servidor que está em Configurações → Conectar IA.
            </p>
          ) : !oauth ? (
            <p className="text-sm text-ink-secondary">Conexão com IA ainda não está ativa neste aplicativo.</p>
          ) : carregando ? (
            <p className="text-sm text-ink-secondary">Carregando…</p>
          ) : !usuario ? (
            <>
              <p className="mb-4 text-sm text-ink-secondary">
                Uma IA quer acessar suas finanças. Entre com a sua conta para ver o pedido e decidir.
              </p>
              <TelaLogin embutida mostrarModoLocal={false} onModoLocal={() => {}} />
            </>
          ) : (
            <>
              <h2 className="mb-2 text-base font-semibold text-ink">{nomeCliente} quer acessar suas finanças</h2>
              <p className="mb-3 text-sm text-ink-secondary">
                Conta: <strong className="text-ink">{usuario.email}</strong>
              </p>
              <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
                <li>Ver resumos: quanto pode gastar por dia, vencimentos, orçamento, fôlego, dívidas e ponto.</li>
                <li>Nunca apaga nada, nunca move dinheiro e nunca recomenda investimento.</li>
              </ul>
              <fieldset className="mb-4 space-y-2">
                <legend className="mb-1 text-sm font-semibold text-ink">O que esta IA pode fazer</legend>
                <label className="flex items-start gap-2 text-sm text-ink-secondary">
                  <input type="radio" name="escopo-oauth" className="mt-1" checked={!escrita} onChange={() => setEscrita(false)} />
                  <span><strong className="text-ink">Só leitura</strong> (recomendado): vê os resumos e responde, sem lançar nada.</span>
                </label>
                <label className="flex items-start gap-2 text-sm text-ink-secondary">
                  <input type="radio" name="escopo-oauth" className="mt-1" checked={escrita} onChange={() => setEscrita(true)} />
                  <span>
                    <strong className="text-ink">Leitura e escrita com a minha aprovação</strong>: pode preparar
                    lançamento, marcar pago, editar e bater ponto, mas <strong>cada escrita só acontece depois
                    que você aprovar o pedido dentro do app</strong> (Configurações → Conectar IA). A IA sozinha
                    não executa nada.
                  </span>
                </label>
              </fieldset>
              {hostDoDestino(detalhes?.redirect_url ?? detalhes?.redirectUrl) && (
                <p className="mb-2 text-xs text-ink-muted">
                  Depois de aprovar, você volta para{' '}
                  <strong className="text-ink">{hostDoDestino(detalhes?.redirect_url ?? detalhes?.redirectUrl)}</strong>.
                  O nome acima é declarado pelo próprio aplicativo que pede acesso — confira se o destino é o da
                  IA que você abriu.
                </p>
              )}
              <p className="mb-4 text-xs text-ink-muted">
                Você corta este acesso quando quiser em Configurações → Conectar IA (IAs conectadas por login),
                inclusive voltando para só leitura. Só aprove se foi você que começou esta conexão na IA.
              </p>
              {erro && <p role="alert" className="mb-3 text-sm font-medium text-[#d03b3b]">{erro}</p>}
              <div className="flex gap-2">
                <Button className="flex-1 py-2.5" disabled={ocupado || !detalhes} onClick={() => void decidir(true)}>
                  {ocupado ? 'Aguarde…' : 'Permitir acesso'}
                </Button>
                <Button variant="secondary" className="flex-1 py-2.5" disabled={ocupado} onClick={() => void decidir(false)}>
                  Negar
                </Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
