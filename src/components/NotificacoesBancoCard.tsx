import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { formatBRL } from '../domain/format'
import { ehNativo } from '../nativo/capacitor'
import {
  abrirConfiguracaoAcessoNotificacoes,
  BANCOS_SUPORTADOS,
  categorizarNotificacaoBanco,
  encontrarJaLancadoNotificacao,
  escutarNotificacoesBanco,
  leituraNotificacoesBancoDisponivel,
  listarNotificacoesBancoPendentes,
  montarLancamentoProvisorio,
  obterConfigNotificacoesBanco,
  removerNotificacaoBancoPendente,
  salvarConfigNotificacoesBanco,
  sugerirContaNotificacao,
  type ConfigNotificacoesBanco,
  type TransacaoNotificacaoExtraida,
} from '../nativo/notificacoesBanco'
import {
  lerConfigLembretesNativos,
  salvarLembretesNativos,
  type ConfigLembretesNativos,
} from '../nativo/pushNativo'
import { Button, Card } from './ui'
import { CardRecolhivel } from './CardRecolhivel'
import { NotificacoesBancoDemonstracaoCard } from './Demonstracao'
import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Controles nativos do Android:
 * 1. Lembretes locais de reunião financeira e esquecimento de ponto.
 * 2. Leitura opcional (opt-in) de notificações apenas de apps bancários
 *    escolhidos, com categorização pelo motor existente
 *    (`sugerirCategoriaComConfianca`). É COMPLEMENTO do Pluggy, não
 *    alternativa: o Pluggy atualiza uma vez por dia (transação pode levar
 *    até 1 dia); a notificação adianta o lançamento como provisório
 *    confirmado e, quando o Pluggy sincronizar, concilia sem duplicar.
 * Na web/PWA (e iOS) a leitura não existe — o navegador/sistema não deixa
 * ler notificação de outro app — então o card explica o limite em vez de
 * sumir. Só o app Android instalado, com permissão explícita, lê.
 */
export default function NotificacoesBancoCard() {
  const [config, setConfig] = useState<ConfigNotificacoesBanco>({
    enabled: false,
    allowedPackages: [],
    permissionGranted: false,
  })
  const [pendentes, setPendentes] = useState<TransacaoNotificacaoExtraida[]>([])
  const [lembretes, setLembretes] = useState<ConfigLembretesNativos>(() =>
    lerConfigLembretesNativos(),
  )
  const [aviso, setAviso] = useState('')
  const [contaPorPendente, setContaPorPendente] = useState<Record<string, number>>({})
  const [confirmando, setConfirmando] = useState<Set<string>>(new Set())

  const categorias = useLiveQuery(() => db.categorias.toArray(), []) ?? []
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), []) ?? []
  const historico = useLiveQuery(() => db.lancamentos.toArray(), []) ?? []
  const contas = useLiveQuery(() => db.contas.toArray(), []) ?? []

  useEffect(() => {
    if (demonstracaoAtiva()) return
    if (!leituraNotificacoesBancoDisponivel()) return
    let vivo = true
    const carregar = async () => {
      const [cfg, itens] = await Promise.all([
        obterConfigNotificacoesBanco(),
        listarNotificacoesBancoPendentes(),
      ])
      if (!vivo) return
      setConfig(cfg)
      setPendentes(itens)
    }
    void carregar()

    let removerListener: (() => void) | undefined
    void escutarNotificacoesBanco((nova) => {
      if (!vivo) return
      setPendentes((atual) => [nova, ...atual.filter((x) => x.id !== nova.id)])
    }).then((fn) => {
      removerListener = fn
    })

    return () => {
      vivo = false
      removerListener?.()
    }
  }, [])

  if (demonstracaoAtiva()) return <NotificacoesBancoDemonstracaoCard />

  if (!leituraNotificacoesBancoDisponivel()) {
    // Na web/PWA o navegador não permite ler notificação de outro app, e no
    // iOS também não existe esse acesso. O card continua visível para a
    // pessoa saber que o complemento existe no app Android instalado, em
    // vez de simplesmente sumir.
    return (
      <CardRecolhivel id="notificacoes-banco">
        <h3 className="mb-2 text-sm font-semibold text-ink">
          Complemento do Pluggy: leitura de notificações do banco (Android)
        </h3>
        <p className="text-sm text-ink-secondary">
          O Pluggy atualiza o banco uma vez por dia, então uma compra ou Pix pode levar{' '}
          <strong>até 1 dia</strong> para aparecer aqui. No <strong>app instalado no Android</strong>,
          a leitura das notificações do banco <strong>adianta</strong> esse lançamento: o aviso do
          banco vira um lançamento <strong>provisório</strong> já categorizado, que só entra depois
          que <strong>você confirmar</strong> — e quando o Pluggy sincronizar, ele concilia com o
          provisório em vez de lançar de novo, sem duplicar saldo nem acerto. É opcional, desligado
          por padrão, só lê os bancos que você marcar e nunca lê WhatsApp, SMS, e-mail ou conversa
          pessoal.
        </p>
        <p className="mt-2 text-sm text-ink-secondary">
          Aqui {ehNativo() ? 'neste aparelho' : 'no navegador/PWA'} essa leitura não existe: o{' '}
          {ehNativo() ? 'sistema' : 'navegador'} não permite ler a notificação de outro aplicativo.
          Instale o aplicativo no Android e volte em Configurações para ligar — o Pluggy continua
          funcionando normalmente nos dois.
        </p>
      </CardRecolhivel>
    )
  }

  async function alternarLeitura() {
    setAviso('')
    if (!config.permissionGranted) {
      await abrirConfiguracaoAcessoNotificacoes()
      setAviso('Libere o acesso às notificações no Android e volte aqui para ligar.')
      return
    }
    const proximo = !config.enabled
    await salvarConfigNotificacoesBanco(proximo, config.allowedPackages)
    setConfig((c) => ({ ...c, enabled: proximo }))
  }

  async function alternarBanco(pacote: string) {
    const jaTem = config.allowedPackages.includes(pacote)
    const novaLista = jaTem
      ? config.allowedPackages.filter((p) => p !== pacote)
      : [...config.allowedPackages, pacote]
    await salvarConfigNotificacoesBanco(config.enabled, novaLista)
    setConfig((c) => ({ ...c, allowedPackages: novaLista }))
  }

  function contaDoPendente(item: TransacaoNotificacaoExtraida): number | null {
    return contaPorPendente[item.id] ?? sugerirContaNotificacao(item, contas)
  }

  async function lancarPendente(item: TransacaoNotificacaoExtraida) {
    if (confirmando.has(item.id)) return
    const contaId = contaDoPendente(item)
    if (contaId == null) {
      setAviso(
        `Escolha em qual conta do ${item.banco} este lançamento entra — é nela que o Pluggy ` +
          'vai conciliar depois, sem duplicar.',
      )
      return
    }
    setConfirmando((atual) => new Set(atual).add(item.id))
    try {
      // Dedupe reverso: se o Pluggy já sincronizou (ou você já lançou na
      // mão / já confirmou esta notificação), não nasce provisório.
      const jaLancado = encontrarJaLancadoNotificacao(item, historico, contaId)
      if (jaLancado) {
        await removerNotificacaoBancoPendente(item.id)
        setPendentes((atual) => atual.filter((x) => x.id !== item.id))
        setAviso(
          `Já estava lançado ("${jaLancado.descricao}", ${formatBRL(jaLancado.valor)}) — ` +
            'não lancei de novo para não duplicar.',
        )
        return
      }
      const { sugestaoCategoria } = categorizarNotificacaoBanco(item, {
        categorias,
        regras,
        historico,
      })
      await db.lancamentos.add(
        montarLancamentoProvisorio(item, contaId, sugestaoCategoria.categoriaId ?? undefined),
      )
      await removerNotificacaoBancoPendente(item.id)
      setPendentes((atual) => atual.filter((x) => x.id !== item.id))
      setAviso(
        `Lançado como provisório: ${item.estabelecimento} (${formatBRL(item.valor)}). ` +
          'Já conta no saldo; quando o Pluggy sincronizar, concilia sem duplicar.',
      )
    } finally {
      setConfirmando((atual) => {
        const proximo = new Set(atual)
        proximo.delete(item.id)
        return proximo
      })
    }
  }

  async function ignorarPendente(id: string) {
    await removerNotificacaoBancoPendente(id)
    setPendentes((atual) => atual.filter((x) => x.id !== id))
  }

  async function alternarLembrete(campo: 'reuniaoAtiva' | 'pontoAtivo') {
    setAviso('')
    const atualizado = { ...lembretes, [campo]: !lembretes[campo] }
    try {
      await salvarLembretesNativos(atualizado)
      setLembretes(atualizado)
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Não consegui salvar o lembrete.')
    }
  }

  return (
    <CardRecolhivel id="notificacoes-banco" sinalAbrir={pendentes.length}>
    <div className="space-y-6" id="notificacoes-banco">
      <Card>
        <h3 className="mb-2 text-sm font-semibold text-ink">Lembretes no aparelho</h3>
        <p className="mb-3 text-sm text-ink-secondary">
          Avisos locais para não esquecer a reunião financeira da família nem o registro de ponto.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={lembretes.reuniaoAtiva ? 'primary' : 'secondary'}
            onClick={() => void alternarLembrete('reuniaoAtiva')}
          >
            {lembretes.reuniaoAtiva
              ? 'Reunião semanal: ligada (dom 19h)'
              : 'Ligar lembrete de reunião'}
          </Button>
          <Button
            variant={lembretes.pontoAtivo ? 'primary' : 'secondary'}
            onClick={() => void alternarLembrete('pontoAtivo')}
          >
            {lembretes.pontoAtivo
              ? 'Esquecimento de ponto: ligado (18h15)'
              : 'Ligar lembrete de ponto'}
          </Button>
        </div>
      </Card>

      <Card>
        <h3 className="mb-2 text-sm font-semibold text-ink">
          Complemento do Pluggy: leitura de notificações do banco (opcional)
        </h3>
        <p className="mb-3 text-sm text-ink-secondary">
          O Pluggy atualiza o banco uma vez por dia — uma compra ou Pix pode levar{' '}
          <strong>até 1 dia</strong> para aparecer. Esta leitura <strong>adianta</strong> o
          lançamento: quando o app do seu banco avisa, este app reconhece valor e loja (ou quem
          enviou o Pix), <strong>sugere a categoria sozinho</strong> e espera{' '}
          <strong>você confirmar</strong>. Confirmado, entra como lançamento{' '}
          <strong>provisório</strong> já contando no saldo; quando o Pluggy sincronizar a mesma
          transação, ele <strong>concilia com o provisório em vez de lançar de novo</strong> —
          sem duplicar saldo nem acerto. Sem Pluggy, o provisório confirmado vale como lançamento
          normal.
        </p>
        <p className="mb-3 text-sm text-ink-secondary">
          Só existe neste <strong>app Android instalado</strong>: na web/PWA o navegador não
          permite ler notificação de outro app. Desligado por padrão e só com a sua permissão
          explícita no Android (Acesso a notificações). Lê apenas alertas com valor em R$ dos{' '}
          <strong>bancos que você marcar abaixo</strong> — se o banco não avisar, ou o aviso
          estiver desligado/silenciado no app dele, nada é capturado. Nunca lê WhatsApp, SMS,
          e-mail ou conversas pessoais, o reconhecimento acontece neste aparelho e você pode
          desligar quando quiser.
        </p>
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-ink-secondary">
          <li>Marque abaixo só os bancos que você quer permitir.</li>
          <li>Libere o acesso às notificações nas configurações do Android.</li>
          <li>Volte aqui e ligue a leitura. Compras e Pix aparecem para você confirmar.</li>
        </ol>

        <div className="mb-4 flex flex-wrap gap-2">
          <Button onClick={() => void alternarLeitura()}>
            {!config.permissionGranted
              ? 'Liberar acesso nas configurações do Android'
              : config.enabled
                ? 'Desligar leitura de bancos'
                : 'Ligar leitura de bancos'}
          </Button>
        </div>

        <div className="mb-4">
          <p className="mb-2 text-xs font-medium text-ink-muted">
            Escolha somente os apps bancários permitidos:
          </p>
          <div className="flex flex-wrap gap-2">
            {BANCOS_SUPORTADOS.map((banco) => {
              const marcado = config.allowedPackages.includes(banco.pacote)
              return (
                <button
                  key={banco.pacote}
                  type="button"
                  onClick={() => void alternarBanco(banco.pacote)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    marcado
                      ? 'border-purple-600 bg-purple-600 text-white'
                      : 'border-border bg-surface text-ink-secondary'
                  }`}
                >
                  {marcado ? '✓ ' : ''}
                  {banco.nome}
                </button>
              )
            })}
          </div>
        </div>

        {pendentes.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs font-semibold text-ink">
              Notificações bancárias aguardando confirmação ({pendentes.length})
            </p>
            {pendentes.map((item) => {
              const { sugestaoCategoria } = categorizarNotificacaoBanco(item, {
                categorias,
                regras,
                historico,
              })
              const nomeCat =
                categorias.find((c) => c.id === sugestaoCategoria.categoriaId)?.nome ??
                'Sem categoria'
              const contaId = contaDoPendente(item)
              const contasAtivas = contas.filter((c) => c.id != null && !c.arquivada)
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="font-medium text-ink">
                        {item.estabelecimento} · {formatBRL(item.valor)}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {item.banco} · {item.tipo === 'receita' ? 'Receita' : 'Despesa'}
                        {item.meio === 'pix'
                          ? ' · Pix'
                          : item.meio === 'credito'
                            ? ' · Cartão de crédito'
                            : item.meio === 'debito'
                              ? ' · Débito'
                              : ''}{' '}
                        · Categoria sugerida: {nomeCat}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        onClick={() => void lancarPendente(item)}
                        disabled={confirmando.has(item.id)}
                      >
                        Lançar provisório
                      </Button>
                      <Button variant="secondary" onClick={() => void ignorarPendente(item.id)}>
                        Ignorar
                      </Button>
                    </div>
                  </div>
                  <label className="flex flex-col gap-1 text-xs text-ink-muted sm:flex-row sm:items-center sm:gap-2">
                    Conta em que entra (a mesma do Pluggy, para conciliar sem duplicar):
                    <select
                      className="rounded-md border border-border bg-surface px-2 py-1.5 text-sm text-ink"
                      value={contaId ?? ''}
                      onChange={(e) =>
                        setContaPorPendente((atual) => ({
                          ...atual,
                          [item.id]: Number(e.target.value),
                        }))
                      }
                    >
                      <option value="" disabled>
                        Escolha a conta
                      </option>
                      {contasAtivas.map((conta) => (
                        <option key={conta.id} value={conta.id}>
                          {conta.nome}
                          {conta.titular ? ` · ${conta.titular}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )
            })}
          </div>
        )}

        {aviso && <p className="mt-3 text-xs text-ink-secondary">{aviso}</p>}
      </Card>
    </div>
    </CardRecolhivel>
  )
}
