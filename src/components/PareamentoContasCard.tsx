import { useState } from 'react'
import { db } from '../db/db'
import { formatBRL, formatDataCurta } from '../domain/format'
import {
  confirmarPareamento,
  desfazerPareamentoPorTags,
  type CandidatoPareamento,
} from '../domain/pareamentoContas'
import { useAnaliseFinanceira } from './useAnaliseFinanceira'
import { Button, Card } from './ui'
import { Selo } from '../pages/nova/comum'

export function PareamentoContasCard({ compacto = false }: { compacto?: boolean }) {
  const { pareamento, paresConfirmados, contas, carregando } = useAnaliseFinanceira()
  const [aviso, setAviso] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  if (carregando) return null
  const candidatos = pareamento.candidatos.slice(0, compacto ? 3 : 12)
  const nomeConta = (id: number | null) => contas.find((c) => c.id === id)?.nome ?? 'conta'

  async function confirmar(candidato: CandidatoPareamento) {
    const plano = confirmarPareamento(candidato, { modo: 'tags', contas })
    if (!plano.ok) {
      setAviso(plano.motivo)
      return
    }
    setOcupado(candidato.id)
    try {
      await db.transaction('rw', [db.lancamentos, db.auditoria], async () => {
        for (const alteracao of plano.alteracoes) {
          await db.lancamentos.update(alteracao.lancamentoId, { tags: alteracao.tagsDepois })
        }
      })
      setAviso('Pareado. Os dois lançamentos continuam no extrato, mas fora de receita, despesa e acerto. Dá para desfazer abaixo.')
    } finally {
      setOcupado(null)
    }
  }

  async function desfazer(parId: string) {
    const lancamentos = await db.lancamentos.toArray()
    const plano = desfazerPareamentoPorTags(lancamentos, parId)
    if (!plano.ok) {
      setAviso(plano.motivo ?? plano.aviso)
      return
    }
    setOcupado(parId)
    try {
      await db.transaction('rw', [db.lancamentos, db.auditoria], async () => {
        for (const alteracao of plano.alteracoes) {
          await db.lancamentos.update(alteracao.lancamentoId, { tags: alteracao.tagsDepois })
        }
      })
      setAviso('Pareamento desfeito. Os lançamentos voltaram a contar como entrada e saída.')
    } finally {
      setOcupado(null)
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink">Dinheiro que só mudou de conta</h3>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Quando sai de uma conta sua e entra em outra pelo mesmo valor, não é gasto nem renda nova.
            Eu sugiro o par e você confirma; nada é apagado.
          </p>
        </div>
        <Selo tom={candidatos.length ? 'warn' : 'good'}>
          {candidatos.length ? `${candidatos.length} para conferir` : 'nada pendente'}
        </Selo>
      </div>
      {aviso && <p className="mt-3 rounded-2xl bg-[var(--c-good-soft)] px-3 py-2 text-sm text-[var(--c-good)]" aria-live="polite">{aviso}</p>}
      {candidatos.length === 0 ? (
        <p className="mt-3 text-sm text-ink-secondary">Nenhum par provável esperando confirmação agora.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {candidatos.map((c) => (
            <li key={c.id} className="rounded-2xl border border-hairline bg-surface-2/50 p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {formatBRL(c.valor)} · {c.contaOrigem.nome} → {c.contaDestino.nome}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    Saiu {formatDataCurta(c.saida.data)} · entrou {formatDataCurta(c.entrada.data)} · confiança {c.confianca}%
                    {c.ambiguo ? ' · há outro par parecido, confira com calma' : ''}
                  </p>
                  <p className="mt-1 truncate text-xs text-ink-muted">{c.saida.descricao} ↔ {c.entrada.descricao}</p>
                </div>
                <Button onClick={() => void confirmar(c)} disabled={ocupado === c.id}>
                  {ocupado === c.id ? 'Pareando…' : 'É transferência minha'}
                </Button>
              </div>
              <details className="mt-2 text-xs text-ink-secondary">
                <summary className="cursor-pointer font-semibold text-accent">Por que achei isso?</summary>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {c.motivos.map((m) => <li key={m.codigo}>{m.texto}</li>)}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
      {paresConfirmados.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-accent">
            Pareamentos confirmados ({paresConfirmados.length}) — desfazer se precisar
          </summary>
          <ul className="mt-2 space-y-2">
            {paresConfirmados.slice(0, compacto ? 5 : 20).map((par) => (
              <li key={par.parId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-2">
                <span>
                  {par.saida ? formatBRL(par.saida.valor) : 'Transferência'} · {nomeConta(par.contaOrigemId)} → {nomeConta(par.contaDestinoId)}
                  {!par.completo && <span className="text-[var(--c-warn)]"> · sincronização parcial</span>}
                </span>
                <Button variant="secondary" onClick={() => void desfazer(par.parId)} disabled={ocupado === par.parId}>
                  Desfazer
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  )
}
