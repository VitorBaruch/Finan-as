import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Button } from './ui'
import { CardRecolhivel } from './CardRecolhivel'
import { formatBRL, formatDataCurta } from '../domain/format'
import {
  revisarDados,
  saldosComPessoas,
  sugerirNaturezaPix,
  tagsClassificacaoEntrePessoas,
  type NaturezaEntrePessoas,
} from '../domain/revisaoDados'
import { mesclarContas } from '../cloud/contasMescla'
import { PareamentoContasCard } from './PareamentoContasCard'

/**
 * Revisão assistida (auditoria Gemini 27/12/2026): o app detecta provável
 * duplicidade e Pix entre pessoas, a pessoa confirma cada limpeza.
 * Nada é apagado nem reclassificado automaticamente.
 * Pix com titular (Nicole) = acerto de gasto compartilhado.
 * Mãe/família que empresta = empréstimo com dívida a devolver;
 * devolução abate. Nenhum dos dois infla receita/despesa nem o casal.
 */
export default function RevisaoDadosCard() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titulares = useLiveQuery(() => db.titulares.toArray(), [])
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const revisao = useMemo(
    () =>
      revisarDados(
        contas ?? [],
        categorias ?? [],
        lancamentos ?? [],
        (titulares ?? []).map((t) => t.nome).filter((n) => n.trim() && n.trim() !== 'Casal'),
      ),
    [contas, categorias, lancamentos, titulares],
  )
  const saldos = useMemo(() => saldosComPessoas(lancamentos ?? []), [lancamentos])
  const nomesTitulares = (titulares ?? []).map((t) => t.nome)

  if (!contas || !categorias || !lancamentos) return null
  if (revisao.totalAchados === 0 && saldos.length === 0) {
    return (
      <CardRecolhivel id="revisao-dados">
        <p className="text-sm text-ink-secondary">
          Nenhuma duplicidade provável nem Pix vai-e-vem sem classificar. Seus dados estão limpos.
        </p>
      </CardRecolhivel>
    )
  }

  async function executar(chave: string, acao: () => Promise<string>) {
    if (confirmando !== chave) {
      setConfirmando(chave)
      return
    }
    setOcupado(true)
    try {
      setAviso(await acao())
    } catch (err) {
      setAviso(err instanceof Error ? err.message : 'Não foi possível concluir agora.')
    } finally {
      setOcupado(false)
      setConfirmando(null)
    }
  }

  const botaoConfirmar = (chave: string, rotulo: string, acao: () => Promise<string>) => (
    <Button variant="secondary" disabled={ocupado} onClick={() => void executar(chave, acao)}>
      {confirmando === chave ? 'Confirmar mesmo' : rotulo}
    </Button>
  )

  async function mesclarCategoriaDuplicada(ids: number[], nome: string): Promise<string> {
    const [fica, ...somem] = ids
    await db.transaction(
      'rw',
      [db.categorias, db.lancamentos, db.recorrentes, db.orcamentos, db.regrasCategorizacao, db.contas],
      async () => {
        for (const some of somem) {
          await db.lancamentos.where('categoriaId').equals(some).modify({ categoriaId: fica })
          await db.recorrentes.where('categoriaId').equals(some).modify({ categoriaId: fica })
          await db.regrasCategorizacao.where('categoriaId').equals(some).modify({ categoriaId: fica })
          const orcamentosSome = await db.orcamentos.where('categoriaId').equals(some).toArray()
          const jaTemLimite = (await db.orcamentos.where('categoriaId').equals(fica).count()) > 0
          for (const o of orcamentosSome) {
            if (jaTemLimite) await db.orcamentos.delete(o.id!)
            else await db.orcamentos.update(o.id!, { categoriaId: fica })
          }
          const contasComCategoria = await db.contas.toArray()
          for (const c of contasComCategoria) {
            if (c.categoriasPermitidasIds?.includes(some)) {
              await db.contas.update(c.id!, {
                categoriasPermitidasIds: [...new Set(c.categoriasPermitidasIds.map((id) => (id === some ? fica : id)))],
              })
            }
          }
          await db.categorias.delete(some)
        }
      },
    )
    return `Categorias "${nome}" mescladas: lançamentos e regras passaram para uma só, nada foi apagado além da categoria duplicada.`
  }

  async function classificarPix(ids: number[], pessoa: string, natureza: NaturezaEntrePessoas): Promise<string> {
    await db.transaction('rw', db.lancamentos, async () => {
      for (const id of ids) {
        const l = await db.lancamentos.get(id)
        if (l) await db.lancamentos.update(id, { tags: tagsClassificacaoEntrePessoas(l, natureza, pessoa) })
      }
    })
    const rotulo =
      natureza === 'acerto'
        ? 'acerto entre vocês (não é receita nem despesa nova)'
        : natureza === 'emprestimo'
          ? 'empréstimo familiar (entrada é dívida a devolver)'
          : 'devolução de empréstimo (abate a dívida)'
    return `Pix com ${pessoa} classificado como ${rotulo}. Saldo por pessoa atualizado abaixo.`
  }

  return (
    <>
    <CardRecolhivel id="revisao-dados">
      <p className="mb-3 text-sm text-ink-secondary">
        Prováveis duplicidades e Pix entre pessoas que distorcem saldo, orçamento e acerto do casal.
        O app só detecta: cada limpeza pede sua confirmação e nada sai sem você mandar.
      </p>
      {aviso && (
        <p className="mb-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {aviso}
        </p>
      )}

      {revisao.categoriasDuplicadas.map((g) => (
        <div key={g.chave} className="border-t border-hairline py-3 first:border-t-0">
          <p className="text-sm font-medium text-ink">Categoria duplicada: {g.nome} ({g.itens.length}x)</p>
          <p className="text-xs text-ink-muted">O gasto se divide entre as cópias e o orçamento enxerga metade.</p>
          <div className="mt-2">
            {botaoConfirmar(`cat-${g.chave}`, 'Mesclar numa só', () =>
              mesclarCategoriaDuplicada(g.itens.map((c) => c.id!), g.nome),
            )}
          </div>
        </div>
      ))}

      {revisao.contasDuplicadas.map((g) => {
        const uso = (id: number) => (lancamentos ?? []).filter((l) => l.contaId === id).length
        const ordenadas = [...g.itens].sort((a, b) => uso(b.id!) - uso(a.id!))
        const fica = ordenadas[0]
        return (
          <div key={g.chave} className="border-t border-hairline py-3">
            <p className="text-sm font-medium text-ink">Conta duplicada: {g.nome} ({g.itens.length}x)</p>
            <p className="text-xs text-ink-muted">
              {g.itens.map((c) => `#${c.id} com ${uso(c.id!)} lançamento(s)`).join(' · ')}. Mesclar move os
              lançamentos para a mais usada e o saldo total não muda.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ordenadas.slice(1).map((some) =>
                botaoConfirmar(`conta-${some.id}`, `Mesclar #${some.id} em #${fica.id}`, async () => {
                  const r = await mesclarContas(some.id!, fica.id!)
                  return `${g.nome} mesclada: ${r.lancamentos} lançamento(s) movidos, nenhum apagado.`
                }),
              )}
            </div>
          </div>
        )
      })}

      {revisao.lancamentosProvaveisDuplicados.map((g) => {
        const chave = `lanc-${g.lancamentos.map((l) => l.id).join('-')}`
        const previstos = g.lancamentos.filter((l) => l.status === 'previsto')
        const realizados = g.lancamentos.filter((l) => l.status === 'realizado')
        return (
          <div key={chave} className="border-t border-hairline py-3">
            <p className="text-sm font-medium text-ink">
              Provável duplicidade de {formatBRL(g.valor)} — {g.motivos.join('; ')}
            </p>
            <ul className="mt-1 space-y-0.5 text-xs text-ink-secondary">
              {g.lancamentos.map((l) => (
                <li key={l.id}>
                  {formatDataCurta(l.data)} · {l.descricao.trim()} · {l.status}
                  {l.recorrenteId ? ' · recorrência' : ''}
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-2">
              {previstos.length > 0 && realizados.length > 0 &&
                botaoConfirmar(`${chave}-previsto`, 'Remover previsto já pago', async () => {
                  await db.lancamentos.bulkDelete(previstos.map((l) => l.id!))
                  return 'Previsto duplicado removido: o realizado que já existia continua valendo uma vez só.'
                })}
              {realizados.length > 1 &&
                botaoConfirmar(`${chave}-realizado`, 'Manter só o primeiro realizado', async () => {
                  await db.lancamentos.bulkDelete(realizados.slice(1).map((l) => l.id!))
                  return 'Realizado duplicado removido. Confira o saldo: ele muda pelo valor da duplicidade.'
                })}
            </div>
          </div>
        )
      })}

      {revisao.pixEntrePessoas.filter((pix) => pix.pendentes > 0).map((pix) => {
        const sugestao = sugerirNaturezaPix(pix, nomesTitulares)
        return (
          <div key={pix.pessoa} className="border-t border-hairline py-3">
            <p className="text-sm font-medium text-ink">Pix vai-e-vem com {pix.pessoa}</p>
            <p className="text-xs text-ink-muted">
              Recebido {formatBRL(pix.recebido)} · enviado {formatBRL(pix.enviado)} · líquido{' '}
              {formatBRL(pix.liquido)}.
              {pix.jaMarcados > 0 &&
                ` ${pix.jaMarcados} de ${pix.lancamentoIds.length} já classificados, faltam ${pix.pendentes}.`}{' '}
              {sugestao.motivo}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {botaoConfirmar(`pix-acerto-${pix.pessoa}`, 'É acerto (transporte/comida)', () =>
                classificarPix(pix.lancamentoIds, pix.pessoa, 'acerto'),
              )}
              {botaoConfirmar(`pix-emp-${pix.pessoa}`, 'É empréstimo e devolução', async () => {
                // Entrada = pegou emprestado; saída = devolveu. Quem decide é a pessoa.
                await db.transaction('rw', db.lancamentos, async () => {
                  for (const id of pix.lancamentoIds) {
                    const l = await db.lancamentos.get(id)
                    if (!l) continue
                    const natureza: NaturezaEntrePessoas = l.tipo === 'receita' ? 'emprestimo' : 'devolucao'
                    await db.lancamentos.update(id, {
                      tags: tagsClassificacaoEntrePessoas(l, natureza, pix.pessoa),
                    })
                  }
                })
                return `Pix com ${pix.pessoa}: entrada virou dívida a devolver e saída abateu. Veja o saldo abaixo.`
              })}
            </div>
          </div>
        )
      })}

      {revisao.autoTransferencias.map((auto) => (
        <div key={auto.lancamentoId} className="border-t border-hairline py-3">
          <p className="text-sm font-medium text-ink">Pix para você mesmo</p>
          <p className="text-xs text-ink-muted">
            {formatDataCurta(auto.data)} · {auto.descricao} · {formatBRL(auto.valor)}. {auto.sugestao}{' '}
            Edite o lançamento e escolha a conta destino para virar transferência.
          </p>
        </div>
      ))}

      {revisao.estornosPareados.map((estorno) => (
        <div key={`${estorno.creditoId}-${estorno.despesaId}`} className="border-t border-hairline py-3">
          <p className="text-sm font-medium text-ink">Possível estorno no mesmo dia</p>
          <p className="text-xs text-ink-muted">
            {formatDataCurta(estorno.data)} · {estorno.creditoDescricao} +{formatBRL(estorno.valor)} e{' '}
            {estorno.despesaDescricao} −{formatBRL(estorno.valor)}. {estorno.sugestao}
          </p>
        </div>
      ))}

      {saldos.length > 0 && (
        <div className="border-t border-hairline py-3">
          <p className="text-sm font-medium text-ink">Saldo com cada pessoa</p>
          <ul className="mt-1 space-y-1 text-sm text-ink-secondary">
            {saldos.map((s) => (
              <li key={s.pessoa}>
                <strong className="text-ink">{s.pessoa}</strong>: {s.texto}
                {s.saldoEmprestimo !== 0 && <> · {formatBRL(Math.abs(s.saldoEmprestimo))}</>}
                {(s.acertoRecebido > 0 || s.acertoEnviado > 0) && (
                  <> · acerto recebido {formatBRL(s.acertoRecebido)}, enviado {formatBRL(s.acertoEnviado)}</>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </CardRecolhivel>
    <div className="mt-4"><PareamentoContasCard compacto /></div>
    </>
  )
}
