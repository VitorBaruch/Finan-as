import { useState } from 'react'
import { Button, Card, Input, Label } from './ui'
import { CampoSenha } from './CampoSenha'
import { Captcha } from './Captcha'
import { captchaExigeToken, MENSAGEM_CAPTCHA } from '../cloud/captcha'
import { useAuthNuvem } from '../cloud/AuthContext'
import { baixarBackup, limparTodosOsDados, montarBackup } from '../db/backup'
import { exportarPlanilhaCompleta } from '../domain/exportarPlanilha'
import {
  ErroMeusDados,
  confirmacaoExclusaoValida,
  excluirMinhaContaServidor,
  exportarMeusDadosServidor,
} from '../cloud/meusDados'
import { AvisoNuvemOffline } from './EstadoOffline'
import { useRede } from './estadoOfflineUtil'
import { MeusDadosDemonstracaoCard } from './Demonstracao'

/**
 * Exportar meus dados + excluir minha conta (LGPD/prontidão pública).
 * Três cópias: completa do servidor (JSON), deste aparelho (JSON local) e
 * planilha. Excluir pede senha atual + EXCLUIR + checkbox; o servidor
 * revoga o banco conectado (Pluggy) antes de apagar e, se a Pluggy não
 * confirmar, nada é apagado até a pessoa tentar de novo ou confirmar
 * explicitamente que revoga no Passport/banco.
 */
export default function MeusDadosCard() {
  const { usuario, sair, exigirOnline, demonstracao } = useAuthNuvem()
  const online = useRede()
  const [confirmacao, setConfirmacao] = useState('')
  const [senhaAtual, setSenhaAtual] = useState('')
  const [entendi, setEntendi] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [pluggyPendente, setPluggyPendente] = useState(false)
  const [seguirSemPluggy, setSeguirSemPluggy] = useState(false)
  const [tokenCaptcha, setTokenCaptcha] = useState<string | null>(null)
  const [reiniciarCaptcha, setReiniciarCaptcha] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  async function exportarServidor() {
    try { await exigirOnline('exportar seus dados') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return }
    setExportando(true); setErro(null); setMsg(null)
    try {
      const resultado = await exportarMeusDadosServidor()
      setMsg(
        resultado.completo
          ? `Cópia completa do servidor baixada (${resultado.totalLinhas} registros). Guarde esse arquivo em lugar seguro: ele tem seus dados financeiros.`
          : 'Cópia baixada, mas ela veio incompleta pelo tamanho. Fale com o suporte para receber o restante.',
      )
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível exportar agora.')
    } finally {
      setExportando(false)
    }
  }

  async function exportarLocal() {
    try { await exigirOnline('exportar seus dados') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return }
    baixarBackup(await montarBackup())
    setMsg('Arquivo com os dados deste aparelho baixado.')
  }

  async function excluir() {
    if (!usuario?.email) return
    if (captchaExigeToken(tokenCaptcha)) { setErro(MENSAGEM_CAPTCHA); return }
    try { await exigirOnline('excluir sua conta') } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.'); return }
    setExcluindo(true); setErro(null); setMsg(null)
    try {
      await excluirMinhaContaServidor({
        email: usuario.email,
        senhaAtual,
        confirmacao,
        entendi,
        seguirSemPluggy: pluggyPendente && seguirSemPluggy,
        captchaToken: tokenCaptcha,
      })
      setSenhaAtual('')
      await limparTodosOsDados().catch(() => undefined)
      await sair(true).catch(() => undefined)
      window.location.reload()
    } catch (e) {
      if (e instanceof ErroMeusDados && e.pluggyPendente) {
        // Conta intacta: mostra a saída explícita (revogar por conta
        // própria) sem apagar nada silenciosamente.
        setPluggyPendente(true)
        setSeguirSemPluggy(false)
      }
      if (e instanceof ErroMeusDados && e.codigo === 'reautenticacao_necessaria') {
        setSenhaAtual('')
      }
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir agora.')
      setExcluindo(false)
      setReiniciarCaptcha((n) => n + 1)
    }
  }

  if (demonstracao) return <MeusDadosDemonstracaoCard />

  const podeExcluir =
    online &&
    Boolean(senhaAtual) &&
    confirmacaoExclusaoValida(confirmacao, entendi) &&
    (!pluggyPendente || seguirSemPluggy) &&
    !excluindo

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Meus dados</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        Baixe uma cópia completa dos seus dados quando quiser: a do servidor traz tudo o que está
        sincronizado (incluindo o espaço da família que você vê e o seu banco conectado, sem
        senhas nem chaves). Se decidir sair de vez, excluir a conta revoga o banco conectado e
        apaga login e dados sincronizados no servidor e os dados deste aparelho. Não tem volta —
        baixe a cópia antes. Cópias de segurança do servidor saem no ciclo de retenção.
      </p>
      <AvisoNuvemOffline oQue="exportar ou excluir a conta" />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!online || exportando} onClick={() => void exportarServidor()}>
          {exportando ? 'Gerando cópia…' : 'Exportar tudo do servidor (JSON)'}
        </Button>
        <Button variant="secondary" disabled={!online} onClick={() => void exportarLocal()}>Exportar deste aparelho (JSON)</Button>
        <Button variant="secondary" disabled={!online} onClick={() => { void (async () => { try { await exigirOnline('exportar seus dados'); await exportarPlanilhaCompleta() } catch (e) { setErro(e instanceof Error ? e.message : 'Sem internet.') } })() }}>Exportar planilha</Button>
      </div>
      {msg && <p className="mt-2 text-sm text-emerald-600">{msg}</p>}
      {usuario && (
        <div className="mt-5 border-t border-hairline pt-4">
          <p className="mb-2 text-sm font-semibold text-ink">Excluir minha conta</p>
          <p className="mb-3 text-sm text-ink-secondary">
            Conta: {usuario.email}. Família e consultor perdem o acesso junto, as conexões do
            banco conectado são revogadas e as chaves da sua IA param de funcionar. Antes de
            excluir, baixe a cópia completa acima. Para confirmar, digite sua senha atual e{' '}
            <strong>EXCLUIR</strong> abaixo. Se sua conta tem verificação em duas etapas, confirme
            o código do autenticador antes (em Segurança).
          </p>
          <Label>Senha atual</Label>
          <CampoSenha
            value={senhaAtual}
            onChange={(e) => setSenhaAtual(e.target.value)}
            placeholder="Sua senha de entrar"
            autoComplete="current-password"
            rotuloOlho="senha atual"
          />
          <div className="mt-3">
            <Label>Confirmação</Label>
            <Input value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} placeholder="EXCLUIR" autoComplete="off" />
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm text-ink-secondary">
            <input type="checkbox" checked={entendi} onChange={(e) => setEntendi(e.target.checked)} className="mt-1" />
            Entendi que apaga tudo e não dá para desfazer.
          </label>
          {pluggyPendente && (
            <label className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <input
                type="checkbox"
                checked={seguirSemPluggy}
                onChange={(e) => setSeguirSemPluggy(e.target.checked)}
                className="mt-1"
              />
              A revogação automática do banco conectado não foi confirmada. Entendi que preciso
              revogar a conexão no Passport e no meu banco, e quero excluir a conta mesmo assim.
            </label>
          )}
          <div className="mt-3">
            <Captcha aoMudarToken={setTokenCaptcha} reiniciar={reiniciarCaptcha} />
          </div>
          {erro && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{erro}</p>}
          <Button variant="danger" className="mt-3" disabled={!podeExcluir} onClick={() => void excluir()}>
            {excluindo ? 'Excluindo…' : pluggyPendente ? 'Tentar excluir de novo' : 'Excluir minha conta e meus dados'}
          </Button>
        </div>
      )}
    </Card>
  )
}
