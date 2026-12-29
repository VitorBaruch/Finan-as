import { Link } from 'react-router-dom'
import { Card } from './ui'
import { Barra, Selo } from '../pages/nova/comum'
import { useAnaliseFinanceira } from './useAnaliseFinanceira'
import { formatBRL, formatDataCurta } from '../domain/format'
import { reaisDe } from '../domain/assinaturas'

export function ContasEsperadasCard({ detalhado = false }: { detalhado?: boolean }) {
  const { contasEsperadas, frescor, carregando } = useAnaliseFinanceira()
  if (carregando || contasEsperadas.total === 0) return null
  const pendentes = contasEsperadas.itens.filter((i) => !i.resolvida)
  return (
    <Card className="animar-subir">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">Contas esperadas do mês</h3>
          <p className="mt-0.5 text-sm text-ink-secondary">
            {contasEsperadas.resolvidas} de {contasEsperadas.total} resolvidas
            {contasEsperadas.faltantes > 0 ? ` · ${contasEsperadas.faltantes} ainda não chegou(aram)` : ''}
            {contasEsperadas.vencidas > 0 ? ` · ${contasEsperadas.vencidas} vencida(s)` : ''}.
          </p>
        </div>
        <Selo tom={contasEsperadas.vencidas || contasEsperadas.faltantes ? 'warn' : 'good'}>
          {contasEsperadas.percentualResolvido}%
        </Selo>
      </div>
      <div className="mt-3">
        <Barra percentual={contasEsperadas.percentualResolvido} tom={contasEsperadas.vencidas || contasEsperadas.faltantes ? 'warn' : 'good'} />
      </div>
      <p className="mt-3 text-sm text-ink-secondary">
        Comprometido até a próxima receita: <strong className="text-ink">{formatBRL(contasEsperadas.comprometidoAteProximaReceita.total)}</strong>
        {contasEsperadas.comprometidoAteProximaReceita.proximaReceita
          ? ` (receita esperada ${formatDataCurta(contasEsperadas.comprometidoAteProximaReceita.proximaReceita.dataISO)})`
          : ' (sem receita prevista conhecida; conta até o fim do mês)'}.
      </p>
      {detalhado && pendentes.length > 0 && (
        <ul className="mt-3 divide-y divide-hairline text-sm">
          {pendentes.slice(0, 8).map((item) => (
            <li key={item.chave} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <strong className="text-ink">{item.descricao}</strong>
                <span className="block text-xs text-ink-muted">
                  esperada {formatDataCurta(item.dataEsperadaISO)} · {item.estado}
                  {item.debitoAutomatico ? ' · débito automático (com evidência)' : ''}
                  {item.valorAnormal ? ' · valor fora do normal' : ''}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{formatBRL(reaisDe(item.valorEsperadoCentavos))}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-muted">{frescor.mensagem}</p>
        <Link to="/caca-vazamentos" className="text-sm font-semibold text-accent hover:underline">Caça-vazamentos →</Link>
      </div>
    </Card>
  )
}
