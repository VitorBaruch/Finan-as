import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db/db'
import { linhasParaTransacoes, parseCSVLinhas, parseOFX, type TransacaoImportada } from '../domain/importacao'
import { categorizarPorRegra, sugerirCategoriaPorHistorico } from '../domain/categorizacao'
import { encontrarLancamentoPrevisto } from '../domain/conciliacao'
import { formatMoeda, moedaDaConta } from '../domain/moeda'
import type { Lancamento } from '../domain/types'
import { Button, Card, FormError, Label, PageHeader, Select } from '../components/ui'
import clsx from 'clsx'

interface LinhaPreview extends TransacaoImportada {
  incluir: boolean
  possivelDuplicata: boolean
  categoriaId: number | null
  /** De onde veio a categoria: regra explícita do usuário, ou sugestão por semelhança com lançamentos passados. */
  origemCategoria: 'regra' | 'historico' | null
  /** Quando definido, esta linha não vira um lançamento novo — ela confirma o pagamento deste lançamento previsto. */
  lancamentoConciliado?: Lancamento
}

export default function Importar() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), [])
  const historicoLancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const inputRef = useRef<HTMLInputElement>(null)

  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null)
  const [linhasCSV, setLinhasCSV] = useState<string[][] | null>(null)
  const [mapeamento, setMapeamento] = useState({ colData: 0, colDescricao: 1, colValor: 2, temCabecalho: true })
  const [linhas, setLinhas] = useState<LinhaPreview[]>([])
  const [contaId, setContaId] = useState(0)
  const contaDestino = (contas ?? []).find((c) => c.id === contaId)
  const moedaDestino = moedaDaConta(contaDestino)
  const [categoriaDespesaId, setCategoriaDespesaId] = useState(0)
  const [categoriaReceitaId, setCategoriaReceitaId] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [resultado, setResultado] = useState<string | null>(null)

  const categoriasDespesa = (categorias ?? []).filter((c) => c.tipo === 'despesa')
  const categoriasReceita = (categorias ?? []).filter((c) => c.tipo === 'receita')

  function previewInicial(transacoes: TransacaoImportada[]): LinhaPreview[] {
    return transacoes.map((t) => {
      const porRegra = categorizarPorRegra(t.descricao, regras ?? [])
      if (porRegra) return { ...t, incluir: true, possivelDuplicata: false, categoriaId: porRegra, origemCategoria: 'regra' as const }

      const porHistorico = sugerirCategoriaPorHistorico(t.descricao, historicoLancamentos ?? [])
      return {
        ...t,
        incluir: true,
        possivelDuplicata: false,
        categoriaId: porHistorico,
        origemCategoria: porHistorico ? ('historico' as const) : null,
      }
    })
  }

  function nomeCategoria(id: number) {
    return categorias?.find((c) => c.id === id)?.nome ?? '—'
  }

  /**
   * Cruza as transações importadas com o que já existe naquela conta: se já foi lançada como "realizado"
   * (mesma data/valor), marca como possível duplicata; senão, tenta casar com um lançamento "previsto"
   * (parcelamento, assinatura, conta fixa já cadastrada) para confirmar o pagamento em vez de duplicar.
   */
  async function recalcularConciliacao(transacoes: LinhaPreview[], conta: number) {
    if (!conta) return transacoes
    const existentes = await db.lancamentos.where('contaId').equals(conta).toArray()
    const realizados = existentes.filter((l) => l.status === 'realizado')
    const previstos = existentes.filter((l) => l.status === 'previsto')
    const previstosUsados = new Set<number>()

    return transacoes.map((t) => {
      const duplicata = realizados.some((l) => l.data === t.data && Math.abs(l.valor - Math.abs(t.valor)) < 0.005)
      if (duplicata) {
        return { ...t, possivelDuplicata: true, incluir: false, lancamentoConciliado: undefined }
      }

      const match = encontrarLancamentoPrevisto(t, previstos, previstosUsados)
      if (match) {
        previstosUsados.add(match.id!)
        return {
          ...t,
          possivelDuplicata: false,
          incluir: true,
          categoriaId: match.categoriaId ?? t.categoriaId,
          origemCategoria: null,
          lancamentoConciliado: match,
        }
      }

      return { ...t, possivelDuplicata: false, incluir: true, lancamentoConciliado: undefined }
    })
  }

  async function processarArquivo(file: File) {
    setErro(null)
    setResultado(null)
    setNomeArquivo(file.name)
    const texto = await file.text()
    const ext = file.name.split('.').pop()?.toLowerCase()

    if (ext === 'ofx' || ext === 'qfx') {
      const transacoes = parseOFX(texto)
      if (transacoes.length === 0) {
        setErro('Não encontrei transações nesse arquivo OFX. Confira se é o arquivo certo.')
        return
      }
      setLinhasCSV(null)
      const preview = previewInicial(transacoes)
      setLinhas(contaId ? await recalcularConciliacao(preview, contaId) : preview)
    } else {
      const linhasBrutas = parseCSVLinhas(texto)
      if (linhasBrutas.length === 0) {
        setErro('Não consegui ler esse CSV.')
        return
      }
      setLinhasCSV(linhasBrutas)
      setLinhas([])
    }
  }

  async function confirmarMapeamento() {
    if (!linhasCSV) return
    setErro(null)
    const transacoes = linhasParaTransacoes(linhasCSV, mapeamento)
    if (transacoes.length === 0) {
      setErro('Nenhuma linha válida com esse mapeamento de colunas. Confira as colunas escolhidas.')
      return
    }
    const preview = previewInicial(transacoes)
    setLinhas(contaId ? await recalcularConciliacao(preview, contaId) : preview)
  }

  async function mudarConta(novaContaId: number) {
    setContaId(novaContaId)
    if (linhas.length > 0) {
      setLinhas(await recalcularConciliacao(linhas, novaContaId))
    }
  }

  function alternarLinha(i: number) {
    setLinhas(linhas.map((l, idx) => (idx === i ? { ...l, incluir: !l.incluir } : l)))
  }

  const selecionadas = linhas.filter((l) => l.incluir)
  const totalDespesas = selecionadas.filter((l) => l.valor < 0).reduce((a, l) => a + Math.abs(l.valor), 0)
  const totalReceitas = selecionadas.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0)

  async function importar() {
    setErro(null)
    if (!contaId) return setErro('Selecione a conta de destino.')
    const novas = selecionadas.filter((l) => !l.lancamentoConciliado)
    const conciliadas = selecionadas.filter((l) => l.lancamentoConciliado)
    if (novas.some((l) => l.valor < 0) && !categoriaDespesaId) return setErro('Selecione a categoria padrão para despesas.')
    if (novas.some((l) => l.valor > 0) && !categoriaReceitaId) return setErro('Selecione a categoria padrão para receitas.')
    if (selecionadas.length === 0) return setErro('Nenhuma linha selecionada para importar.')

    await db.transaction('rw', [db.lancamentos, db.auditoria], async () => {
      await Promise.all([
        novas.length > 0
          ? db.lancamentos.bulkAdd(
              novas.map((l) => ({
                data: l.data,
                descricao: l.descricao,
                valor: Math.abs(l.valor),
                tipo: l.valor < 0 ? ('despesa' as const) : ('receita' as const),
                categoriaId: l.categoriaId ?? (l.valor < 0 ? categoriaDespesaId : categoriaReceitaId),
                contaId,
                status: 'realizado' as const,
              })),
            )
          : Promise.resolve(),
        ...conciliadas.map((l) =>
          db.lancamentos.update(l.lancamentoConciliado!.id!, {
            status: 'realizado' as const,
            data: l.data,
            valor: Math.abs(l.valor),
          }),
        ),
      ])
    })

    setResultado(
      conciliadas.length > 0
        ? `${novas.length} lançamento(s) importado(s) e ${conciliadas.length} conciliado(s) com contas que já estavam previstas.`
        : `${novas.length} lançamento(s) importado(s) com sucesso.`,
    )
    setLinhas([])
    setLinhasCSV(null)
    setNomeArquivo(null)
  }

  const cabecalho = useMemo(() => linhasCSV?.[0] ?? [], [linhasCSV])

  return (
    <div>
      <PageHeader
        title="Importar Extrato"
        subtitle="Traga um arquivo .OFX do banco ou .CSV (extrato ou fatura de cartão) para lançar tudo de uma vez."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <h3 className="mb-3 text-sm font-semibold text-ink">1. Escolha o arquivo</h3>
            <input
              ref={inputRef}
              type="file"
              accept=".ofx,.qfx,.csv,.txt"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && processarArquivo(e.target.files[0])}
            />
            <Button variant="secondary" onClick={() => inputRef.current?.click()}>
              Escolher arquivo .ofx ou .csv
            </Button>
            {nomeArquivo && <p className="mt-2 text-xs text-ink-secondary">Arquivo: {nomeArquivo}</p>}
          </Card>

          {linhasCSV && (
            <Card>
              <h3 className="mb-3 text-sm font-semibold text-ink">2. Diga qual coluna é qual</h3>
              <div className="mb-3 grid grid-cols-3 gap-3">
                <div>
                  <Label>Coluna da data</Label>
                  <Select value={mapeamento.colData} onChange={(e) => setMapeamento({ ...mapeamento, colData: Number(e.target.value) })}>
                    {cabecalho.map((_, i) => (
                      <option key={i} value={i}>
                        Coluna {i + 1}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Coluna da descrição</Label>
                  <Select
                    value={mapeamento.colDescricao}
                    onChange={(e) => setMapeamento({ ...mapeamento, colDescricao: Number(e.target.value) })}
                  >
                    {cabecalho.map((_, i) => (
                      <option key={i} value={i}>
                        Coluna {i + 1}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Coluna do valor</Label>
                  <Select value={mapeamento.colValor} onChange={(e) => setMapeamento({ ...mapeamento, colValor: Number(e.target.value) })}>
                    {cabecalho.map((_, i) => (
                      <option key={i} value={i}>
                        Coluna {i + 1}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <label className="mb-3 flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={mapeamento.temCabecalho}
                  onChange={(e) => setMapeamento({ ...mapeamento, temCabecalho: e.target.checked })}
                />
                A primeira linha é um cabeçalho (não é uma transação)
              </label>

              <div className="mb-3 overflow-x-auto rounded-md border border-hairline">
                <table className="w-full text-xs">
                  <tbody>
                    {linhasCSV.slice(0, 4).map((linha, i) => (
                      <tr key={i} className={clsx(i === 0 && mapeamento.temCabecalho && 'bg-surface-2 font-medium')}>
                        {linha.map((campo, j) => (
                          <td key={j} className="border-b border-hairline px-2 py-1">
                            {campo}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Button onClick={confirmarMapeamento}>Prévia das transações</Button>
            </Card>
          )}

          {linhas.length > 0 && (
            <Card className="overflow-x-auto p-0">
              <div className="flex items-center justify-between px-5 py-3">
                <h3 className="text-sm font-semibold text-ink">3. Confira e importe</h3>
                <p className="text-xs text-ink-secondary">
                  {selecionadas.length} de {linhas.length} selecionadas ·{' '}
                  <Link to="/regras" className="text-accent hover:underline">
                    Gerenciar regras
                  </Link>
                </p>
              </div>
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2"></th>
                    <th className="px-3 py-2">Data</th>
                    <th className="px-3 py-2">Descrição</th>
                    <th className="px-3 py-2">Categoria</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {linhas.map((l, i) => (
                    <tr key={i} className={clsx(!l.incluir && 'opacity-50')}>
                      <td className="px-3 py-2">
                        <input type="checkbox" checked={l.incluir} onChange={() => alternarLinha(i)} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-ink-secondary">
                        {new Date(l.data + 'T00:00:00').toLocaleDateString('pt-BR')}
                      </td>
                      <td className="px-3 py-2 text-ink">
                        {l.descricao}
                        {l.possivelDuplicata && (
                          <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                            Possível duplicata
                          </span>
                        )}
                        {l.lancamentoConciliado && (
                          <span
                            className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                            title={`Confirma o pagamento de "${l.lancamentoConciliado.descricao}", já cadastrado como previsto`}
                          >
                            Concilia com previsto
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-ink-secondary">
                        {l.categoriaId ? (
                          <>
                            {nomeCategoria(l.categoriaId)}
                            {l.origemCategoria === 'historico' && (
                              <span
                                className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300"
                                title="Nenhuma regra bateu — sugestão baseada em lançamentos parecidos que você já categorizou antes"
                              >
                                Sugestão
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-ink-muted">(padrão)</span>
                        )}
                      </td>
                      <td
                        className={clsx(
                          'whitespace-nowrap px-3 py-2 text-right tabular-nums font-medium',
                          l.valor < 0 ? 'text-[#d03b3b]' : 'text-[#0ca30c]',
                        )}
                      >
                        {formatMoeda(l.valor, moedaDestino)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">Destino</h3>
          <div className="space-y-3">
            <div>
              <Label>Conta</Label>
              <Select value={contaId || ''} onChange={(e) => mudarConta(Number(e.target.value))}>
                <option value="">Selecione</option>
                {(contas ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Categoria padrão p/ despesas</Label>
              <Select value={categoriaDespesaId || ''} onChange={(e) => setCategoriaDespesaId(Number(e.target.value))}>
                <option value="">Selecione</option>
                {categoriasDespesa.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.grupo} · {c.nome}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Categoria padrão p/ receitas</Label>
              <Select value={categoriaReceitaId || ''} onChange={(e) => setCategoriaReceitaId(Number(e.target.value))}>
                <option value="">Selecione</option>
                {categoriasReceita.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.grupo} · {c.nome}
                  </option>
                ))}
              </Select>
            </div>
            <p className="text-xs text-ink-muted">
              Usada só nas linhas sem regra de categorização aplicada (marcadas como "padrão" na prévia). Você também
              pode recategorizar depois em "Lançamentos".
            </p>

            {linhas.length > 0 && (
              <div className="border-t border-hairline pt-3 text-sm">
                <p className="flex justify-between text-[#d03b3b]">
                  <span>Despesas</span> <span className="tabular-nums">{formatMoeda(totalDespesas, moedaDestino)}</span>
                </p>
                <p className="flex justify-between text-[#0ca30c]">
                  <span>Receitas</span> <span className="tabular-nums">{formatMoeda(totalReceitas, moedaDestino)}</span>
                </p>
              </div>
            )}

            <FormError>{erro}</FormError>
            {resultado && <p className="text-xs font-medium text-[#0ca30c]">{resultado}</p>}

            {linhas.length > 0 && (
              <Button onClick={importar} className="w-full">
                {selecionadas.some((l) => l.lancamentoConciliado)
                  ? `Importar e conciliar ${selecionadas.length} lançamento(s)`
                  : `Importar ${selecionadas.length} lançamento(s)`}
              </Button>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
