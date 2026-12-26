import { hojeISO } from '../domain/format'
import { dicaParaMostrar, dispensarDica } from '../domain/segurancaDicas'
import {
  salvarPreferenciasSeguranca,
  usePreferenciasSeguranca,
} from '../cloud/preferenciasSeguranca'
import { Button, Card } from './ui'

/**
 * Dica de segurança discreta na tela Hoje: no máximo uma por vez,
 * espaçada (~30 dias), dispensável. Nunca bloqueia o uso.
 */
export function DicaSegurancaCard() {
  const prefs = usePreferenciasSeguranca()
  if (!prefs) return null
  const dica = dicaParaMostrar(prefs, hojeISO())
  if (!dica) return null

  async function dispensar(tipo: 'entendi' | 'nunca') {
    if (!prefs || !dica) return
    await salvarPreferenciasSeguranca(dispensarDica(prefs, dica.id, tipo, hojeISO()))
  }

  return (
    <Card className="animar-subir animar-subir-2 mt-4" aria-label="Dica de segurança">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Segurança, de vez em quando
      </p>
      <h3 className="mt-1 font-display text-lg font-semibold text-ink">{dica.titulo}</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{dica.texto}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => dispensar('entendi')}>
          Entendi
        </Button>
        <Button variant="secondary" onClick={() => dispensar('nunca')}>
          Não mostrar de novo
        </Button>
      </div>
    </Card>
  )
}
