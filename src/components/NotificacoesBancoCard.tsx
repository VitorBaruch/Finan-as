import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { formatBRL, hojeISO } from '../domain/format'
import { ehNativo } from '../nativo/capacitor'
import {
  abrirConfiguracaoAcessoNotificacoes,
  BANCOS_SUPORTADOS,
  categorizarNotificacaoBanco,
  escutarNotificacoesBanco,
  listarNotificacoesBancoPendentes,
  obterConfigNotificacoesBanco,
  removerNotificacaoBancoPendente,
  salvarConfigNotificacoesBanco,
  type ConfigNotificacoesBanco,
  type TransacaoNotificacaoExtraida,
} from '../nativo/notificacoesBanco'
import {
  lerConfigLembretesNativos,
  salvarLembretesNativos,
  type ConfigLembretesNativos,
} from '../nativo/pushNativo'
import { Button, Card } from './ui'

/**
 * Controles nativos do Android (só aparecem no app instalável, nunca na web/PWA):
 * 1. Lembretes locais de reunião financeira e esquecimento de ponto.
 * 2. Leitura opcional (opt-in) de notificações apenas de apps bancários escolhidos,
 *    com categorização pelo motor existente (`sugerirCategoriaComConfianca`).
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

  const categorias = useLiveQuery(() => db.categorias.toArray(), []) ?? []
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), []) ?? []
  const historico = useLiveQuery(() => db.lancamentos.toArray(), []) ?? []
  const contas = useLiveQuery(() => db.contas.toArray(), []) ?? []

  useEffect(() => {
    if (!ehNativo()) return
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

  if (!ehNativo()) {
    // Na web/PWA o navegador não permite ler notificação de outro app.
    // O card continua visível para a pessoa saber que a alternativa ao
    // Pluggy existe no app instalado, em vez de simplesmente sumir.
    return (
      <Card id="notificacoes-banco">
        <h3 className="mb-2 text-sm font-semibold text-ink">
          Alternativa sem Pluggy: leitura de notificações do banco
        </h3>
        <p className="text-sm text-ink-secondary">
          Quem não quer conectar a conta pelo Pluggy/Open Finance pode, no{' '}
          <strong>app instalado no Android</strong>, ligar a leitura das notificações do banco:
          a compra ou o Pix que o banco avisa vira sugestão de lançamento já categorizada, e só
          entra depois que <strong>você confirmar</strong>. É opcional, desligado por padrão,
          só lê os bancos que você marcar e nunca lê WhatsApp, SMS, e-mail ou conversa pessoal.
        </p>
        <p className="mt-2 text-sm text-ink-secondary">
          Aqui no navegador essa leitura não existe, porque o navegador não permite. Instale o
          aplicativo no celular e volte em Configurações para ligar.
        </p>
      </Card>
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

  async function lancarPendente(item: TransacaoNotificacaoExtraida) {
    const contaPadrao = contas[0]
    if (!contaPadrao?.id) {
      setAviso('Cadastre uma conta antes de lançar uma notificação.')
      return
    }
    const { sugestaoCategoria } = categorizarNotificacaoBanco(item, {
      categorias,
      regras,
      historico,
    })
    await db.lancamentos.add({
      data: hojeISO(new Date(item.recebidoEm)),
      descricao: item.estabelecimento,
      valor: item.valor,
      tipo: item.tipo,
      status: 'realizado',
      contaId: contaPadrao.id,
      categoriaId: sugestaoCategoria.categoriaId ?? undefined,
      observacao: `Capturado de notificação ${item.banco}`,
    })
    await removerNotificacaoBancoPendente(item.id)
    setPendentes((atual) => atual.filter((x) => x.id !== item.id))
    setAviso(`Lançado: ${item.estabelecimento} (${formatBRL(item.valor)}).`)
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
          Alternativa sem Pluggy: leitura de notificações do banco (opcional)
        </h3>
        <p className="mb-3 text-sm text-ink-secondary">
          Para quem não quer conectar a conta pelo Pluggy/Open Finance: quando o app do seu
          banco avisa uma compra ou um Pix, este app reconhece o valor e a loja,{' '}
          <strong>sugere a categoria sozinho</strong> (pelo nome da loja, pelo CNPJ e pelo que
          você já classificou antes) e espera <strong>você confirmar</strong> antes de lançar.
          Nada entra sem a sua confirmação, e dá para usar junto com o Pluggy ou só isto.
        </p>
        <p className="mb-3 text-sm text-ink-secondary">
          Desligado por padrão e só com a sua permissão no Android. Lê apenas alertas com valor
          em R$ dos <strong>bancos que você marcar abaixo</strong>. Nunca lê WhatsApp, SMS,
          e-mail ou conversas pessoais, o reconhecimento acontece neste aparelho e você pode
          desligar quando quiser.
        </p>
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-ink-secondary">
          <li>Marque abaixo só os bancos que você quer permitir.</li>
          <li>Libere o acesso às notificações nas configurações do Android.</li>
          <li>Volte aqui e ligue a leitura. As compras aparecem para você confirmar.</li>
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
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="font-medium text-ink">
                      {item.estabelecimento} · {formatBRL(item.valor)}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {item.banco} · {item.tipo === 'receita' ? 'Receita' : 'Despesa'} · Categoria
                      sugerida: {nomeCat}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={() => void lancarPendente(item)}>Lançar</Button>
                    <Button variant="secondary" onClick={() => void ignorarPendente(item.id)}>
                      Ignorar
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {aviso && <p className="mt-3 text-xs text-ink-secondary">{aviso}</p>}
      </Card>
    </div>
  )
}
