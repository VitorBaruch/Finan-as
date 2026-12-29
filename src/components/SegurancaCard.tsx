import { useEffect, useState } from 'react'
import { supabase } from '../cloud/supabaseClient'
import { useAuthNuvem } from '../cloud/AuthContext'
import { traduzirErroAuth } from '../cloud/errosAuth'
import { avaliarSenha, DESCRICAO_REQUISITOS } from '../domain/senhaForte'
import { Button, Label } from './ui'
import { CardRecolhivel } from './CardRecolhivel'
import { SegurancaDemonstracaoCard } from './Demonstracao'
import { CampoSenha } from './CampoSenha'
import { Captcha } from './Captcha'
import { captchaExigeToken, MENSAGEM_CAPTCHA } from '../cloud/captcha'
import { hojeISO } from '../domain/format'
import { checklistProtecao } from '../domain/segurancaDicas'
import {
  registrarSenhaTrocada,
  salvarPreferenciasSeguranca,
  usePreferenciasSeguranca,
} from '../cloud/preferenciasSeguranca'
import { verificarEstadoAvisos } from '../pwa/avisosPush'
import MfaCard from './MfaCard'
import { PasskeysCard } from './PasskeysCard'
import { AvisoNuvemOffline } from './EstadoOffline'
import { useRede } from './estadoOfflineUtil'

/**
 * "Segurança" (Configurações): trocar a senha da conta estando logado,
 * ver a sessão deste aparelho e sair de todos os aparelhos.
 *
 * Troca de senha: a senha atual é conferida com um novo login
 * (signInWithPassword) antes de gravar a nova (updateUser) — assim, um
 * aparelho desbloqueado esquecido não basta para trocar a senha.
 * As senhas só passam daqui direto para o Supabase Auth: nunca são
 * guardadas no app, no banco local nem em log.
 *
 * Sessões: o supabase-js não lista as sessões/aparelhos da conta (isso
 * só existe na API administrativa, com chave de servidor, que nunca vai
 * para o navegador). O que dá para fazer daqui é mostrar esta sessão e
 * encerrar todas de uma vez (signOut com escopo global).
 */

const CORES_FORCA = ['bg-hairline-strong', 'bg-[#d03b3b]', 'bg-[#c98500]', 'bg-[#0ca30c]', 'bg-[#0ca30c]']

export default function SegurancaCard() {
  const { configurada, usuario, exigirOnline, sair, demonstracao } = useAuthNuvem()
  const online = useRede()
  const [senhaAtual, setSenhaAtual] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [saindoDeTudo, setSaindoDeTudo] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const prefsSeguranca = usePreferenciasSeguranca()
  const [pushAtivo, setPushAtivo] = useState<boolean | null>(null)
  const [bancoConectado, setBancoConectado] = useState(false)
  const [mfaAtivo, setMfaAtivo] = useState<boolean | null>(null)
  const [tokenCaptcha, setTokenCaptcha] = useState<string | null>(null)
  const [reiniciarCaptcha, setReiniciarCaptcha] = useState(0)

  // Fatos reais do checklist (sem inventar estado).
  useEffect(() => {
    if (!usuario) return
    let vivo = true
    verificarEstadoAvisos(true)
      .then((estado) => {
        if (vivo) setPushAtivo(estado === 'ativo' ? true : estado === 'verificando' ? null : false)
      })
      .catch(() => vivo && setPushAtivo(null))
    if (supabase) {
      supabase
        .from('banco_conexoes')
        .select('id')
        .limit(1)
        .then(({ data }) => {
          if (vivo) setBancoConectado((data?.length ?? 0) > 0)
        })
    }
    return () => {
      vivo = false
    }
  }, [usuario])

  if (demonstracao) return <SegurancaDemonstracaoCard />
  if (!configurada) {
    return (
      <CardRecolhivel id="seguranca">
        <p className="text-sm text-ink-secondary">
          A nuvem não está configurada neste build, então não há conta nem senha para trocar aqui. Os dados ficam só
          neste aparelho.
        </p>
      </CardRecolhivel>
    )
  }

  if (!usuario) {
    return (
      <CardRecolhivel id="seguranca">
        <p className="text-sm text-ink-secondary">
          Entre na sua conta para trocar a senha e encerrar sessões em outros aparelhos.
        </p>
      </CardRecolhivel>
    )
  }

  const avaliacao = avaliarSenha(novaSenha)
  const confirmacaoOk = confirmacao.length > 0 && confirmacao === novaSenha
  const podeSalvar = online && senhaAtual.length > 0 && avaliacao.valida && confirmacaoOk && novaSenha !== senhaAtual && !salvando

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault()
    if (!supabase || !usuario?.email || !podeSalvar) return
    if (captchaExigeToken(tokenCaptcha)) { setErro(MENSAGEM_CAPTCHA); return }
    setErro('')
    setAviso('')
    setSalvando(true)
    try {
      // 1) Confere a senha atual (reauth). Se estiver errada, nada muda.
      const { error: erroAtual } = await supabase.auth.signInWithPassword({
        email: usuario.email,
        password: senhaAtual,
        ...(tokenCaptcha ? { options: { captchaToken: tokenCaptcha } } : {}),
      })
      if (erroAtual) throw new Error('A senha atual não confere. Confira e tente de novo.')
      // 2) Grava a nova. O servidor também exige a regra forte e barra
      //    senhas fracas/vazadas quando a proteção está ativa.
      const { error } = await supabase.auth.updateUser({ password: novaSenha })
      if (error) throw new Error(traduzirErroAuth(error).mensagem)
      void registrarSenhaTrocada()
      setSenhaAtual('')
      setNovaSenha('')
      setConfirmacao('')
      setAviso(
        'Senha trocada. Nos outros aparelhos a sessão antiga pode continuar aberta até expirar — se quiser cortar tudo agora, use "Sair de todos os aparelhos" abaixo e entre de novo com a senha nova.',
      )
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível trocar a senha.')
    } finally {
      setSalvando(false)
      setReiniciarCaptcha((n) => n + 1)
    }
  }

  async function sairDeTodosOsAparelhos() {
    if (!supabase) return
    try { await exigirOnline('sair de todos os aparelhos') } catch (err) { setErro(err instanceof Error ? err.message : 'Sem internet.'); return }
    const confirmar = window.confirm(
      'Isso encerra a sessão em TODOS os aparelhos, incluindo este. Você vai precisar entrar de novo com e-mail e senha. Continuar?',
    )
    if (!confirmar) return
    setErro('')
    setAviso('')
    setSaindoDeTudo(true)
    try {
      const { error } = await supabase.auth.signOut({ scope: 'global' })
      if (error) throw new Error(traduzirErroAuth(error).mensagem)
      // Limpeza local garantida aqui (autorização offline + cópia),
      // sem depender só do ouvinte de sessão.
      await sair(true).catch(() => undefined)
      window.location.reload()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível sair de todos os aparelhos.')
      setSaindoDeTudo(false)
    }
  }

  return (
    <CardRecolhivel id="seguranca">
      <p className="mb-3 text-sm text-ink-secondary">
        Conta: <strong>{usuario.email}</strong>
        {usuario.last_sign_in_at && (
          <>
            {' '}
            · último login em {new Date(usuario.last_sign_in_at).toLocaleString('pt-BR')}
          </>
        )}
      </p>

      <AvisoNuvemOffline oQue="trocar senha, authenticator e sessões" />
      <form onSubmit={trocarSenha} className="space-y-3">
        <div>
          <Label>Senha atual</Label>
          <CampoSenha
            rotuloOlho="senha atual"
            autoComplete="current-password"
            value={senhaAtual}
            onChange={(e) => setSenhaAtual(e.target.value)}
            placeholder="A senha que você usa hoje"
          />
        </div>
        <div>
          <Label>Nova senha</Label>
          <CampoSenha
            rotuloOlho="nova senha"
            autoComplete="new-password"
            value={novaSenha}
            onChange={(e) => setNovaSenha(e.target.value)}
            placeholder="Crie uma senha forte, que você não usa em outro lugar"
          />
          {/* Medidor de força */}
          <div className="mt-2 flex items-center gap-2" aria-label={`Força da nova senha: ${avaliacao.rotulo}`}>
            <div className="flex flex-1 gap-1">
              {[1, 2, 3, 4].map((nivel) => (
                <div
                  key={nivel}
                  className={`h-1.5 flex-1 rounded-full ${nivel <= avaliacao.forca ? CORES_FORCA[avaliacao.forca] : 'bg-hairline-strong/40'}`}
                />
              ))}
            </div>
            <span className="text-xs font-medium text-ink-secondary">
              {novaSenha ? avaliacao.rotulo : 'força da senha'}
            </span>
          </div>
          <ul className="mt-2 space-y-0.5 text-xs">
            {DESCRICAO_REQUISITOS.map(({ chave, texto }) => {
              const ok = avaliacao.requisitos[chave]
              return (
                <li key={chave} className={ok ? 'font-medium text-[#0ca30c] dark:text-[#3fc23f]' : 'text-ink-muted'}>
                  {ok ? '✓' : '○'} {texto}
                </li>
              )
            })}
          </ul>
          {novaSenha && novaSenha === senhaAtual && (
            <p className="mt-1 text-xs font-medium text-[#d03b3b]">A nova senha precisa ser diferente da atual.</p>
          )}
        </div>
        <div>
          <Label>Repita a nova senha</Label>
          <CampoSenha
            rotuloOlho="confirmação da nova senha"
            autoComplete="new-password"
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
            placeholder="A mesma senha nova, de novo"
          />
          {confirmacao && !confirmacaoOk && (
            <p className="mt-1 text-xs font-medium text-[#d03b3b]">As duas senhas novas não são iguais.</p>
          )}
        </div>

        <Captcha aoMudarToken={setTokenCaptcha} reiniciar={reiniciarCaptcha} />
        <Button type="submit" disabled={!podeSalvar}>
          {salvando ? 'Trocando…' : 'Trocar senha'}
        </Button>
        <p className="text-xs text-ink-muted">
          A senha vai direto daqui para o servidor da conta. Não mande sua senha para ninguém — nem por chat.
        </p>
      </form>


      <MfaCard onMudou={setMfaAtivo} />
      <PasskeysCard />

      {prefsSeguranca && (
        <div className="mt-5 border-t border-hairline pt-4">
          <h4 className="mb-1 text-sm font-semibold text-ink">Checklist de proteção</h4>
          <p className="mb-3 text-sm text-ink-secondary">
            O que o app sabe aparece conferido; o que só você sabe, você marca. De vez em
            quando uma dica aparece na tela Hoje — no máximo uma por mês, sem bloquear nada.
          </p>
          <ul className="space-y-2">
            {checklistProtecao(
              prefsSeguranca,
              {
                senhaTrocadaEm: prefsSeguranca.senhaTrocadaEm,
                pushAtivo,
                backupBaixadoEm: prefsSeguranca.backupBaixadoEm,
                bancoConectado,
                mfaAtivo,
              },
              hojeISO(),
            ).map((item) => (
              <li key={item.id} className="flex gap-2 text-sm">
                {item.manual ? (
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={item.feito === true}
                    aria-label={item.rotulo}
                    onChange={(e) =>
                      salvarPreferenciasSeguranca({
                        ...prefsSeguranca,
                        checklistManual: {
                          ...prefsSeguranca.checklistManual,
                          [item.id]: e.target.checked,
                        },
                      })
                    }
                  />
                ) : (
                  <span aria-hidden="true">{item.feito === true ? '✓' : item.feito === false ? '○' : '?'}</span>
                )}
                <span>
                  <strong className="text-ink">{item.rotulo}</strong>
                  <span className="block text-xs text-ink-secondary">{item.detalhe}</span>
                </span>
              </li>
            ))}
          </ul>
          <label className="mt-4 flex items-start gap-2 text-sm text-ink-secondary">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={prefsSeguranca.emailMensal}
              onChange={(e) =>
                salvarPreferenciasSeguranca({ ...prefsSeguranca, emailMensal: e.target.checked })
              }
            />
            <span>
              Receber um e-mail de segurança por mês, no máximo. Ele só começa a sair quando o
              envio de e-mails do app estiver ativo; desligar aqui vale na hora.
            </span>
          </label>
        </div>
      )}

      <div className="mt-5 border-t border-hairline pt-4">
        <h4 className="mb-1 text-sm font-semibold text-ink">Aparelhos conectados</h4>
        <p className="mb-3 text-sm text-ink-secondary">
          Este aparelho está conectado como {usuario.email}. O servidor não entrega para o app a lista de outros
          aparelhos conectados, mas dá para encerrar todas as sessões de uma vez — útil se você perdeu um celular ou
          entrou num computador de outra pessoa.
        </p>
        <Button variant="danger" onClick={sairDeTodosOsAparelhos} disabled={saindoDeTudo || !online}>
          {saindoDeTudo ? 'Saindo…' : 'Sair de todos os aparelhos'}
        </Button>
      </div>

      {erro && <p className="mt-3 text-sm font-medium text-[#d03b3b]">{erro}</p>}
      {aviso && <p className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">{aviso}</p>}
    </CardRecolhivel>
  )
}
