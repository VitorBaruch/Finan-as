import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  extrairPalavraChaveAprendizado,
  formatarCnpj,
  montarFilaCategorizacao,
  planejarAprendizadoCategoria,
  type GrupoFilaCategorizacao,
} from '../domain/categorizacao'
import { normalizarTexto } from '../domain/importacao'
import { formatBRL } from '../domain/format'
import { Button, Select } from './ui'

/**
 * Fila "precisam de você": só compras automáticas (banco conectado/importação)
 * que o app não soube categorizar, agrupadas por loja. Uma decisão resolve
 * todas as compras daquela loja, ensina a regra (CNPJ ou nome da loja) para
 * as próximas entrarem categorizadas sozinhas e ajusta previstas semelhantes.
 * O que o app já categorizou sozinho não aparece aqui.
 */
export default function FilaCategorizacao() {
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const [escolha, setEscolha] = useState<Record<string, number>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const [aplicando, setAplicando] = useState<string | null>(null)

  if (!lancamentos || !categorias || !regras) return null
  const fila = montarFilaCategorizacao({ lancamentos, categorias, regras })
  if (fila.length === 0 && !feedback) return null

  const nomeCategoria = (id: number | null) => categorias.find((c) => c.id === id)?.nome

  async function aplicar(grupo: GrupoFilaCategorizacao, categoriaId: number) {
    if (!categoriaId || aplicando) return
    setAplicando(grupo.chave)
    setFeedback(null)
    try {
      let previstasAjustadas = 0
      await db.transaction('rw', [db.lancamentos, db.regrasCategorizacao, db.auditoria], async () => {
        const [todos, regrasAtuais] = await Promise.all([
          db.lancamentos.toArray(),
          db.regrasCategorizacao.toArray(),
        ])
        for (const id of grupo.lancamentoIds) {
          await db.lancamentos.update(id, { categoriaId } as Partial<(typeof todos)[number]>)
        }
        // Aprende para as próximas: CNPJ quando houver, senão o nome limpo da loja.
        const palavraChave = extrairPalavraChaveAprendizado(grupo.exemploDescricao)
        if (palavraChave) {
          const existente = regrasAtuais.find(
            (r) => normalizarTexto(r.palavraChave) === normalizarTexto(palavraChave),
          )
          if (existente?.id != null) {
            await db.regrasCategorizacao.update(existente.id, { categoriaId, ativa: true })
          } else {
            await db.regrasCategorizacao.add({ palavraChave, categoriaId, ativa: true })
          }
        }
        // Previstas semelhantes fora da fila (já tinham outra categoria) acompanham.
        const representante = todos.find((l) => l.id === grupo.lancamentoIds[0])
        if (representante) {
          const plano = planejarAprendizadoCategoria({
            corrigido: {
              ...representante,
              categoriaId,
              categoriaAnteriorId: representante.categoriaId,
            },
            lancamentos: todos.map((l) =>
              grupo.lancamentoIds.includes(l.id!) ? { ...l, categoriaId } : l,
            ),
            regras: regrasAtuais,
            categorias,
            contas: contas ?? [],
          })
          for (const semelhante of plano?.semelhantesPendentes ?? []) {
            const atual = await db.lancamentos.get(semelhante.lancamentoId)
            if (!atual || atual.status !== 'previsto' || atual.categoriaId === categoriaId) continue
            await db.lancamentos.update(semelhante.lancamentoId, { categoriaId } as Partial<typeof atual>)
            previstasAjustadas += 1
          }
        }
      })
      setFeedback(
        `Pronto: ${grupo.quantidade} compra(s) de "${grupo.exemploDescricao}" em ${nomeCategoria(categoriaId)}` +
          `${previstasAjustadas > 0 ? `, mais ${previstasAjustadas} prevista(s) semelhante(s)` : ''}. ` +
          'Aprendi essa loja: as próximas entram categorizadas sozinhas.',
      )
    } finally {
      setAplicando(null)
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/60 dark:bg-amber-950/30">
      <h4 className="text-sm font-semibold text-ink">
        Precisam de você{fila.length > 0 ? ` (${fila.length} loja${fila.length > 1 ? 's' : ''})` : ''}
      </h4>
      <p className="mt-1 text-xs text-ink-secondary">
        Só o que entrou do banco e eu não soube categorizar. Você decide uma vez por loja e eu
        aprendo: a próxima compra na mesma loja (mesmo nome ou mesmo CNPJ) entra categorizada
        sozinha.
      </p>
      {feedback && (
        <p className="mt-2 rounded-md bg-emerald-50 px-2 py-1.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          {feedback}
        </p>
      )}
      <ul className="mt-3 space-y-3">
        {fila.slice(0, 10).map((grupo) => {
          const categoriasDoTipo = categorias.filter((c) => c.tipo === grupo.tipo)
          const escolhida = escolha[grupo.chave] ?? grupo.sugestao.categoriaId ?? 0
          return (
            <li key={grupo.chave} className="rounded-lg bg-surface p-3">
              <p className="text-sm font-medium text-ink">{grupo.exemploDescricao}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {grupo.quantidade} compra(s) · {formatBRL(grupo.total)}
                {grupo.cnpj ? ` · CNPJ ${formatarCnpj(grupo.cnpj)}` : ''}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                {grupo.sugestao.categoriaId
                  ? `Acho que é ${nomeCategoria(grupo.sugestao.categoriaId)} · ${grupo.sugestao.motivo}`
                  : 'Não tenho palpite para esta loja ainda.'}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Select
                  className="max-w-56"
                  value={escolhida || ''}
                  onChange={(e) =>
                    setEscolha((atual) => ({ ...atual, [grupo.chave]: Number(e.target.value) }))
                  }
                  aria-label={`Categoria para ${grupo.exemploDescricao}`}
                >
                  <option value="" disabled>
                    Escolha a categoria
                  </option>
                  {categoriasDoTipo.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Select>
                <Button
                  disabled={!escolhida || aplicando !== null}
                  onClick={() => void aplicar(grupo, escolhida)}
                >
                  {aplicando === grupo.chave ? 'Aplicando…' : 'É isso, aprende aí'}
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      {fila.length > 10 && (
        <p className="mt-2 text-xs text-ink-muted">
          E mais {fila.length - 10} loja(s) esperando — resolvendo estas, as próximas aparecem.
        </p>
      )}
    </div>
  )
}
