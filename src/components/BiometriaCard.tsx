import { useEffect, useState } from 'react'
import { Button, Card } from './ui'
import {
  biometriaAtivada,
  biometriaDisponivel,
  definirBiometria,
  ehNativo,
} from '../nativo/capacitor'
import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Trava biométrica opcional — só existe no app instalável.
 * No navegador/PWA o cartão nem aparece.
 */
export default function BiometriaCard() {
  const [disponivel, setDisponivel] = useState<boolean | null>(null)
  const [ativa, setAtiva] = useState(() => biometriaAtivada())
  const [mexendo, setMexendo] = useState(false)
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    if (!ehNativo()) return
    let vivo = true
    biometriaDisponivel().then((ok) => vivo && setDisponivel(ok))
    return () => {
      vivo = false
    }
  }, [])

  if (!ehNativo()) return null
  if (demonstracaoAtiva()) {
    return (
      <Card>
        <h3 className="mb-2 text-sm font-semibold text-ink">Segurança do aparelho (demonstração)</h3>
        <p className="text-sm text-ink-secondary">
          A trava com digital, rosto ou PIN continua valendo do jeito que você deixou. Para ativar ou desativar, saia da demonstração.
        </p>
      </Card>
    )
  }

  async function alternar() {
    setMexendo(true)
    setAviso('')
    const ok = await definirBiometria(!ativa)
    if (ok) setAtiva(!ativa)
    else setAviso('Não consegui confirmar no aparelho. Nada foi alterado.')
    setMexendo(false)
  }

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Segurança do aparelho</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        Trava de abertura com digital, rosto ou PIN do aparelho, ao abrir e ao voltar de
        segundo plano. Recomendamos ativar: como o app abre sem internet com os dados já
        guardados, esta trava é a barreira para celular desbloqueado na mão de outra
        pessoa — e sem internet ela nunca é contornada. Não substitui a senha da sua
        conta e não criptografa os dados guardados no aparelho.
      </p>
      {disponivel === false ? (
        <p className="text-sm text-ink-secondary">
          Este aparelho não tem biometria nem PIN configurado, então a trava não pode ser
          ativada aqui. Configure um PIN ou a digital nas configurações do Android e
          volte aqui — é o que protege o acesso sem internet.
        </p>
      ) : (
        <Button onClick={alternar} disabled={mexendo || disponivel === null}>
          {ativa ? 'Desativar trava biométrica' : 'Ativar trava biométrica'}
        </Button>
      )}
      {aviso && <p className="mt-2 text-sm text-ink-secondary">{aviso}</p>}
    </Card>
  )
}
