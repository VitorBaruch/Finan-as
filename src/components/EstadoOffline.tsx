import { useEffect, useState } from 'react'
import { useAuthNuvem } from '../cloud/AuthContext'
import { assinarEstadoSync, lerEstadoSync } from '../cloud/sync'
import { formatarDataHora, useRede } from './estadoOfflineUtil'

function useEstadoSyncAoVivo() {
  const [, forcar] = useState(0)
  useEffect(() => assinarEstadoSync(() => forcar((n) => n + 1)), [])
  return lerEstadoSync()
}

/**
 * Faixa discreta quando está sem internet ou com alteração aguardando:
 * diz que os dados são os do aparelho, quando sincronizou por último e
 * quantas alterações sobem ao reconectar. Some sozinha no sucesso.
 */
export function FaixaOffline() {
  const { usuario, acessoOffline } = useAuthNuvem()
  const online = useRede()
  const sync = useEstadoSyncAoVivo()
  if (!usuario) return null
  if (online && !acessoOffline && sync.pendencias === 0) return null
  const texto = !online
    ? 'Sem internet — usando os dados guardados neste aparelho.'
    : acessoOffline
      ? 'Conexão com a conta pendente — usando os dados guardados neste aparelho.'
      : 'Sincronizando alterações guardadas neste aparelho…'
  return (
    <div
      role="status"
      className="mb-4 rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
    >
      <strong className="font-semibold">{texto}</strong>{' '}
      Última sincronização: {formatarDataHora(sync.ultimaAtualizacao)}.
      {sync.pendencias > 0 && (
        <> {sync.pendencias} {sync.pendencias === 1 ? 'alteração aguarda' : 'alterações aguardam'} para subir quando a internet voltar.</>
      )}
    </div>
  )
}

/** Aviso padrão de tela que depende da nuvem, offline. */
export function AvisoNuvemOffline({ oQue, retratoEm }: { oQue: string; retratoEm?: number | null }) {
  const online = useRede()
  const { acessoOffline } = useAuthNuvem()
  if (online && !acessoOffline) return null
  return (
    <p role="status" className="mb-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-secondary">
      {retratoEm
        ? `Sem internet: mostrando o último retrato de ${oQue}, de ${formatarDataHora(retratoEm)}. Pode ter mudado depois disso — não é o saldo de agora.`
        : `Sem internet: ${oQue} precisa da nuvem e não tem retrato guardado neste aparelho. O resto do app continua funcionando com os dados locais.`}
    </p>
  )
}
