import { useEffect, useState } from 'react'
import { db } from '../db/db'
import {
  avisosDeVencimento,
  estadoPermissaoNotificacao,
  iniciarVigiaVencimentos,
  mostrarAvisos,
  pedirPermissaoNotificacao,
  type EstadoPermissao,
} from '../pwa/notificacoes'
import { Button, Card } from './ui'

const TEXTO_ESTADO: Record<EstadoPermissao, string> = {
  granted: 'Avisos ativados neste aparelho.',
  denied:
    'Avisos bloqueados neste aparelho. Para reativar, libere as notificações deste site nas configurações do navegador.',
  default: 'Avisos ainda não ativados neste aparelho.',
  unsupported:
    'Este navegador não suporta notificações aqui. No iPhone, adicione o app à tela inicial (Compartilhar → Adicionar à Tela de Início) e abra por lá.',
}

/**
 * Card de avisos de vencimento para a UI nova.
 *
 * Ao montar, se a permissão já estiver concedida, dispara os avisos
 * do dia e inicia a vigia (6h + volta à aba). O pedido de permissão
 * só acontece no clique do botão — nunca sozinho ao abrir a tela.
 */
export function AlertasVencimento() {
  const [estado, setEstado] = useState<EstadoPermissao>(() => estadoPermissaoNotificacao())
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [ativando, setAtivando] = useState(false)

  useEffect(() => {
    if (estadoPermissaoNotificacao() !== 'granted') return
    const parar = iniciarVigiaVencimentos(() => db.lancamentos.toArray())
    return parar
  }, [estado])

  async function ativar() {
    setAtivando(true)
    setMensagem(null)
    try {
      const novoEstado = await pedirPermissaoNotificacao()
      setEstado(novoEstado)
      if (novoEstado === 'granted') {
        const lancamentos = await db.lancamentos.toArray()
        const mostrados = await mostrarAvisos(avisosDeVencimento(lancamentos))
        setMensagem(
          mostrados > 0
            ? 'Avisos ativados. Você deve ter recebido o aviso das contas de hoje.'
            : 'Avisos ativados. Nenhuma conta vencida, vencendo hoje ou amanhã para avisar agora.',
        )
      } else if (novoEstado === 'denied') {
        setMensagem(
          'Permissão negada. Sem ela o app não consegue avisar; dá para liberar depois nas configurações do navegador.',
        )
      }
    } finally {
      setAtivando(false)
    }
  }

  return (
    <Card>
      <h3 className="text-sm font-semibold text-ink">Avisos de vencimento</h3>
      <p className="mt-1 text-sm text-ink-secondary" aria-live="polite">
        {TEXTO_ESTADO[estado]}
      </p>
      <p className="mt-2 text-xs text-ink-muted">
        Como funciona de verdade: o app avisa ao abrir e enquanto estiver aberto (contas vencidas,
        vencendo hoje e amanhã, no máximo um aviso de cada por dia). Sem servidor de push, ele não
        acorda o celular com o app fechado — então abrir o app de manhã continua sendo o jeito de
        não perder vencimento. No iPhone, precisa adicionar à tela inicial primeiro.
      </p>
      {estado === 'default' && (
        <div className="mt-3">
          <Button onClick={ativar} disabled={ativando}>
            {ativando ? 'Ativando…' : 'Ativar avisos de vencimento'}
          </Button>
        </div>
      )}
      {mensagem && (
        <p className="mt-3 text-xs font-medium text-ink" aria-live="polite">
          {mensagem}
        </p>
      )}
    </Card>
  )
}
