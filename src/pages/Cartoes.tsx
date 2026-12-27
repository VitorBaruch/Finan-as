import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { faturaAtual, faturasDoCartao } from '../domain/cartao'
import { formatMoeda, moedaDaConta } from '../domain/moeda'
import { Card, PageHeader, Select } from '../components/ui'
import clsx from 'clsx'

export default function Cartoes() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])

  const cartoes = (contas ?? []).filter((c) => c.tipo === 'cartao' && !c.arquivada)
  const [cartaoId, setCartaoId] = useState<number | null>(null)

  const cartaoSelecionado = cartoes.find((c) => c.id === cartaoId) ?? cartoes[0]

  const faturas =
    cartaoSelecionado && lancamentos && categorias ? faturasDoCartao(cartaoSelecionado, lancamentos, categorias) : []
  const atual = cartaoSelecionado ? faturaAtual(cartaoSelecionado, faturas) : undefined

  return (
    <div>
      <PageHeader
        title="Faturas de cartão"
        subtitle="Faturas agrupadas pelo ciclo de fechamento de cada cartão — não pelo mês calendário. Cadastro e saldo do cartão ficam em Contas."
      />

      {cartoes.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-secondary">
            Nenhum cartão de crédito cadastrado. Crie uma conta do tipo "Cartão de Crédito" em "Contas", com o dia de
            fechamento e vencimento da fatura.
          </p>
        </Card>
      ) : (
        <>
          {cartoes.length > 1 && (
            <div className="mb-4 max-w-xs">
              <Select value={cartaoSelecionado?.id ?? ''} onChange={(e) => setCartaoId(Number(e.target.value))}>
                {cartoes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {cartaoSelecionado && (
            <p className="mb-4 text-xs text-ink-secondary">
              Fecha todo dia {cartaoSelecionado.diaFechamentoFatura ?? 1} · Vence todo dia{' '}
              {cartaoSelecionado.diaVencimentoFatura ?? cartaoSelecionado.diaFechamentoFatura ?? 1}
            </p>
          )}

          {atual && (
            <Card className="mb-6 border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">Fatura atual · {atual.competenciaLabel}</p>
                  <p className="text-2xl font-semibold tabular-nums text-ink">
                    {formatMoeda(atual.total, moedaDaConta(cartaoSelecionado))}
                  </p>
                </div>
                <p className="text-sm text-ink-secondary">
                  Vence em {new Date(atual.vencimento + 'T00:00:00').toLocaleDateString('pt-BR')}
                </p>
              </div>
            </Card>
          )}

          <div className="space-y-4">
            {faturas.map((fatura) => (
              <Card key={fatura.competencia}>
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-ink">{fatura.competenciaLabel}</p>
                    <p className="text-xs text-ink-secondary">
                      Vence em {new Date(fatura.vencimento + 'T00:00:00').toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                  <p
                    className={clsx(
                      'text-lg font-semibold tabular-nums',
                      fatura.competencia === atual?.competencia ? 'text-blue-700 dark:text-blue-300' : 'text-ink',
                    )}
                  >
                    {formatMoeda(fatura.total, moedaDaConta(cartaoSelecionado))}
                  </p>
                </div>
                <ul className="divide-y divide-hairline text-sm">
                  {fatura.linhas.map((linha) => (
                    <li key={linha.categoriaId ?? linha.nome} className="flex items-center justify-between py-1.5">
                      <span className="flex items-center gap-2 text-ink-secondary">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: linha.cor }} />
                        {linha.nome}
                      </span>
                      <span className="tabular-nums text-ink">{formatMoeda(linha.total, moedaDaConta(cartaoSelecionado))}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
            {faturas.length === 0 && (
              <Card>
                <p className="text-sm text-ink-muted">Nenhuma despesa lançada neste cartão ainda.</p>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  )
}
