import { useEffect, useState } from 'react'
import { useAuthNuvem } from '../cloud/AuthContext'
import { assinarEstadoSync, lerEstadoSync } from '../cloud/sync'
import { biometriaAtivada, ehNativo } from '../nativo/capacitor'
import { Button } from './ui'
import { CardRecolhivel } from './CardRecolhivel'
import { UsoSemInternetDemonstracaoCard } from './Demonstracao'
import { formatarDataHora, useRede } from './estadoOfflineUtil'

/**
 * Uso sem internet: validade da autorização offline, última
 * sincronização, alterações aguardando, trava do aparelho e botão
 * sincronizar. Linguagem simples; detalhe de segurança honesto.
 */
export default function UsoSemInternetCard() {
  const { usuario, acessoOffline, autorizacaoOffline, sincronizarAgora, demonstracao } = useAuthNuvem()
  const online = useRede()
  const [, forcar] = useState(0)
  const [sincronizando, setSincronizando] = useState(false)
  const [aviso, setAviso] = useState('')
  useEffect(() => assinarEstadoSync(() => forcar((n) => n + 1)), [])
  const sync = lerEstadoSync()
  const travaAtiva = ehNativo() && biometriaAtivada()

  async function sincronizar() {
    setSincronizando(true)
    setAviso('')
    try {
      await sincronizarAgora()
      setAviso('Sincronização pedida. Se houver alteração aguardando, ela sobe agora.')
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Não foi possível sincronizar agora.')
    } finally {
      setSincronizando(false)
    }
  }

  if (demonstracao) return <UsoSemInternetDemonstracaoCard />

  return (
    <CardRecolhivel id="uso-sem-internet">
      <div className="space-y-3 text-sm text-ink-secondary">
        <p>
          Depois de entrar com internet e sincronizar uma vez, o app abre e funciona sem
          internet com os dados já guardados neste aparelho: Hoje, vencimentos, orçamento,
          lançamentos, contas, ponto e relatórios locais. O que você lançar ou editar
          offline fica guardado aqui e sobe sozinho quando a internet voltar, sem duplicar.
        </p>
        <dl className="grid gap-2">
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-ink-muted">Agora</dt>
            <dd className="font-semibold text-ink">
              {!online ? 'Sem internet' : acessoOffline ? 'Internet de volta, conta reconectando' : 'Com internet'}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-ink-muted">Última sincronização</dt>
            <dd className="font-semibold text-ink">{formatarDataHora(sync.ultimaAtualizacao ?? autorizacaoOffline?.ultimaSincronizacaoEm)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-ink-muted">Alterações aguardando</dt>
            <dd className="font-semibold text-ink">{sync.pendencias}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-ink-muted">Acesso sem internet vale até</dt>
            <dd className="font-semibold text-ink">
              {autorizacaoOffline ? formatarDataHora(autorizacaoOffline.expiraEm) : usuario ? 'renova na próxima sincronização online' : 'entre e sincronize para ativar'}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-ink-muted">Trava do aparelho</dt>
            <dd className="font-semibold text-ink">
              {ehNativo() ? (travaAtiva ? 'Ativada (digital, rosto ou PIN)' : 'Desativada — recomendamos ativar abaixo') : 'Só no app instalado'}
            </dd>
          </div>
        </dl>
        <p>
          O acesso sem internet vale por até 30 dias desde a última entrada/sincronização
          online. Ele não guarda sua senha. Se vencer, se você sair da conta ou se a sessão
          for encerrada no servidor, a cópia dos dados neste aparelho é apagada e é preciso
          entrar de novo com internet. Trocar senha, conectar banco, convidar família,
          mexer em consultor ou chaves de IA continua exigindo internet.
        </p>
        <p>
          Segurança, sem exagero: a sessão e a autorização offline ficam cifradas no cofre
          do aparelho (Android Keystore). Os dados financeiros ficam na área privada do
          app, protegidos pelo bloqueio e pela criptografia do celular, mas não são
          cifrados campo a campo. Aparelho desbloqueado na mão de outra pessoa, ou com
          root, não é uma barreira absoluta — por isso a trava com digital/PIN importa.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void sincronizar()} disabled={!online || sincronizando || !usuario}>
            {sincronizando ? 'Sincronizando…' : 'Sincronizar agora'}
          </Button>
          {!online && <span className="text-xs text-ink-muted">Disponível quando a internet voltar.</span>}
        </div>
        {aviso && <p role="status" className="text-sm text-ink">{aviso}</p>}
      </div>
    </CardRecolhivel>
  )
}
