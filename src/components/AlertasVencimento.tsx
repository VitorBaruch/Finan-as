import { useCallback, useEffect, useState } from 'react'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import { iniciarVigiaVencimentos } from '../pwa/notificacoes'
import {
  ativarAvisosNesteAparelho,
  desativarAvisosNesteAparelho,
  verificarEstadoAvisos,
  type EstadoAvisos,
} from '../pwa/avisosPush'
import { Capacitor } from '@capacitor/core'
import { MENSAGEM_PUSH_NATIVO_INDISPONIVEL } from '../nativo/pushNativo'
import { Button, Card } from './ui'
import { AvisosDemonstracaoCard } from './Demonstracao'

const TEXTO_ESTADO: Record<EstadoAvisos, string> = {
  verificando: 'Conferindo os avisos neste aparelho…',
  'nao-ativado': 'Avisos ainda não ativados neste aparelho.',
  ativando: 'Ativando os avisos neste aparelho…',
  ativo: 'Avisos ativos neste aparelho. Você recebe um aviso de manhã, mesmo com o app fechado.',
  bloqueado:
    'Avisos bloqueados neste aparelho. Para reativar, libere as notificações deste site nas configurações do navegador e volte aqui.',
  'precisa-tela-inicial':
    'Não há aplicativo para iPhone/iPad: o acesso é eventual, pela web. Nesse acesso, aviso com a página fechada só funciona com o atalho na tela inicial: Compartilhar → Adicionar à Tela de Início, abra pelo ícone e ative aqui.',
  'precisa-login':
    'Entre na sua conta para ativar: é nela que este aparelho fica guardado para receber o aviso da manhã.',
  'sem-suporte': 'Este navegador não consegue receber avisos com o app fechado.',
  indisponivel: Capacitor.isNativePlatform()
    ? MENSAGEM_PUSH_NATIVO_INDISPONIVEL
    : 'Avisos ainda não configurados nesta versão do app. O app continua avisando ao abrir.',
}

/**
 * Card de avisos de vencimento (Vencimentos, Hoje e Configurações).
 *
 * Ativado neste aparelho: o servidor manda um aviso por manhã
 * (vencidas, vencendo hoje e amanhã), mesmo com o app fechado.
 * Não ativado: vale a reserva local — aviso ao abrir o app, sem
 * acordar o celular fechado. As duas vias não rodam juntas no
 * mesmo aparelho, para não avisar duas vezes.
 */
export function AlertasVencimento() {
  const { usuario, carregando: carregandoLogin, demonstracao } = useAuthNuvem()
  const [estado, setEstado] = useState<EstadoAvisos>('verificando')
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const conferir = useCallback(async () => {
    try {
      setEstado(await verificarEstadoAvisos(Boolean(usuario)))
    } catch {
      setEstado('indisponivel')
    }
  }, [usuario])

  useEffect(() => {
    if (demonstracao || carregandoLogin) return
    let ativo = true
    verificarEstadoAvisos(Boolean(usuario))
      .then((novoEstado) => {
        if (ativo) setEstado(novoEstado)
      })
      .catch(() => {
        if (ativo) setEstado('indisponivel')
      })
    return () => {
      ativo = false
    }
  }, [carregandoLogin, usuario, demonstracao])

  // Reserva local só quando o aviso do servidor não está ativo aqui.
  useEffect(() => {
    if (demonstracao || estado === 'ativo' || estado === 'verificando' || estado === 'ativando') return
    const parar = iniciarVigiaVencimentos(() => db.lancamentos.toArray(), async () => ({ contas: await db.contas.toArray(), categorias: await db.categorias.toArray() }))
    return parar
  }, [estado, demonstracao])

  async function ativar() {
    setEstado('ativando')
    setMensagem(null)
    setErro(null)
    try {
      await ativarAvisosNesteAparelho()
      setEstado('ativo')
      setMensagem(
        'Pronto. A partir de amanhã de manhã, se houver conta vencida, vencendo hoje ou amanhã, o aviso chega neste aparelho mesmo com o app fechado.',
      )
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui ativar os avisos agora.')
      await conferir()
    }
  }

  async function desativar() {
    setMensagem(null)
    setErro(null)
    try {
      await desativarAvisosNesteAparelho()
      setEstado('nao-ativado')
      setMensagem('Avisos desativados neste aparelho. Os outros aparelhos continuam como estão.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui desativar os avisos agora.')
      await conferir()
    }
  }

  if (demonstracao) return <AvisosDemonstracaoCard />

  return (
    <Card>
      <h3 className="text-sm font-semibold text-ink">Avisos de vencimento</h3>
      <p className="mt-1 text-sm text-ink-secondary" aria-live="polite">
        {TEXTO_ESTADO[estado]}
      </p>
      <p className="mt-2 text-xs text-ink-muted">
        Como funciona: com os avisos ativos neste aparelho, toda manhã chega um aviso só — contas
        vencidas, vencendo hoje e vencendo amanhã — mesmo com o app fechado. Sem ativar, o app só
        avisa quando você abre. Cada aparelho ativa separado, e precisa estar logado.
      </p>
      {mensagem && (
        <p className="mt-3 text-xs font-medium text-ink" aria-live="polite">
          {mensagem}
        </p>
      )}
      {erro && (
        <p className="mt-3 text-xs font-medium text-[#d03b3b]" role="alert">
          {erro}
        </p>
      )}
      {(estado === 'nao-ativado' || estado === 'ativando') && (
        <div className="mt-4">
          <Button
            onClick={ativar}
            disabled={estado === 'ativando'}
            className="w-full py-3 sm:w-auto sm:py-2"
          >
            {estado === 'ativando' ? 'Ativando…' : 'Ativar avisos neste aparelho'}
          </Button>
        </div>
      )}
      {estado === 'ativo' && (
        <div className="mt-4">
          <Button variant="secondary" onClick={desativar} className="w-full py-3 sm:w-auto sm:py-2">
            Desativar avisos neste aparelho
          </Button>
        </div>
      )}
    </Card>
  )
}
