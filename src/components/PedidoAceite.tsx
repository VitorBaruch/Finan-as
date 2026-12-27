import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuthNuvem } from '../cloud/AuthContext'
import { buscarAceites, registrarAceite } from '../cloud/aceites'
import { precisaAceitarTermos } from '../domain/juridico'
import { Button } from './ui'

/** Quem já tinha conta: pedido de aceite sem bloquear os dados. */
export function PedidoAceite() {
  const { usuario } = useAuthNuvem()
  const location = useLocation()
  const [mostrar, setMostrar] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [adiado, setAdiado] = useState(false)

  useEffect(() => {
    if (!usuario) { setMostrar(false); return }
    let vivo = true
    void buscarAceites().then((aceites) => {
      if (vivo) setMostrar(precisaAceitarTermos(aceites))
    })
    return () => { vivo = false }
  }, [usuario])

  if (!mostrar || adiado) return null
  if (location.pathname === '/termos' || location.pathname === '/privacidade') return null

  return (
    <div role="region" aria-label="Aceite dos termos" className="mb-4 rounded-2xl border border-hairline bg-surface p-4 shadow-sm">
      <p className="text-sm font-semibold text-ink">Termos e privacidade atualizados</p>
      <p className="mt-1 text-sm text-ink-secondary">
        Para continuar com tudo registrado, confirme que leu os{' '}
        <Link to="/termos" className="font-medium text-ink underline">Termos de Uso</Link> e a{' '}
        <Link to="/privacidade" className="font-medium text-ink underline">Política de Privacidade</Link>.
        Seus dados continuam acessíveis enquanto isso.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          disabled={salvando}
          onClick={async () => {
            setSalvando(true)
            try {
              await registrarAceite('termos-privacidade', 'conta-existente')
              setMostrar(false)
            } catch { setAdiado(false) } finally { setSalvando(false) }
          }}
        >
          {salvando ? 'Registrando…' : 'Li e aceito'}
        </Button>
        <Button variant="secondary" onClick={() => setAdiado(true)}>Agora não</Button>
      </div>
    </div>
  )
}
