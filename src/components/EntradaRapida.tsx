import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { interpretarEntradaRapida } from '../domain/entradaRapida'
import { atalhosFrequentes, descricoesRecentes, padroesMaisUsados, ultimoLancamentoComDescricao } from '../domain/sugestaoLancamento'
import { formatBRL } from '../domain/format'
import { formatMoeda, moedaDaConta } from '../domain/moeda'
import { Button, Input, Select } from './ui'

function hoje() {
  return new Date().toISOString().slice(0, 10)
}

/**
 * Lançamento ultra-rápido de uma despesa (ex: "Uber 25,90"), reaproveitado tanto no card do Dashboard quanto
 * no botão flutuante disponível em qualquer tela. Enquanto o usuário digita, sugere categoria e conta com base
 * no último lançamento com a mesma descrição — pra não ter que escolher tudo de novo toda vez que repete o
 * mesmo tipo de gasto pequeno do dia a dia.
 */
export function EntradaRapida({ onSucesso }: { onSucesso?: () => void }) {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categoriasDespesa = (categorias ?? []).filter((c) => c.tipo === 'despesa')

  const [textoRapido, setTextoRapido] = useState('')
  const [contaRapida, setContaRapida] = useState(0)
  const [categoriaRapida, setCategoriaRapida] = useState(0)
  const [erroRapido, setErroRapido] = useState<string | null>(null)
  const [ultimaSugestao, setUltimaSugestao] = useState<{ contaId: number; categoriaId: number } | null>(null)
  const [dicaUltimoUso, setDicaUltimoUso] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [padroesAplicados, setPadroesAplicados] = useState(false)

  const descricoes = lancamentos ? descricoesRecentes(lancamentos) : []
  const atalhos = lancamentos ? atalhosFrequentes(lancamentos) : []

  // Padrão inteligente: última conta/categoria usadas (localStorage) ou as mais frequentes no histórico.
  // Assim o lançamento do dia a dia é digitar "Uber 25,90" e tocar em Adicionar, sem escolher nada.
  useEffect(() => {
    if (padroesAplicados || !lancamentos || !contas) return
    const salvo = (() => {
      try {
        return JSON.parse(localStorage.getItem('entrada-rapida-padroes') ?? 'null') as { contaId?: number; categoriaId?: number } | null
      } catch {
        return null
      }
    })()
    const frequentes = padroesMaisUsados(lancamentos)
    const contaId = salvo?.contaId && contas.some((c) => c.id === salvo.contaId) ? salvo.contaId : frequentes.contaId
    const categoriaId =
      salvo?.categoriaId && categoriasDespesa.some((c) => c.id === salvo.categoriaId) ? salvo.categoriaId : frequentes.categoriaId
    if (contaId) setContaRapida(contaId)
    if (categoriaId) setCategoriaRapida(categoriaId)
    setPadroesAplicados(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lancamentos, contas, categorias])

  useEffect(() => {
    const { descricao } = interpretarEntradaRapida(textoRapido)
    if (!descricao || !lancamentos) {
      setDicaUltimoUso(null)
      return
    }
    const match = ultimoLancamentoComDescricao(descricao, lancamentos)
    if (!match) {
      setDicaUltimoUso(null)
      return
    }

    setContaRapida((atual) => (atual === 0 || atual === ultimaSugestao?.contaId ? match.contaId : atual))
    setCategoriaRapida((atual) =>
      atual === 0 || atual === ultimaSugestao?.categoriaId ? (match.categoriaId ?? atual) : atual,
    )
    setUltimaSugestao({ contaId: match.contaId, categoriaId: match.categoriaId ?? 0 })

    const conta = contas?.find((c) => c.id === match.contaId)
    setDicaUltimoUso(
      `Última vez: ${formatMoeda(match.valor, moedaDaConta(conta))} · ${categorias?.find((c) => c.id === match.categoriaId)?.nome ?? '—'} · ${conta?.nome ?? '—'}`,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textoRapido, lancamentos])

  async function adicionarRapido() {
    setErroRapido(null)
    setSucesso(null)
    const { valor, descricao } = interpretarEntradaRapida(textoRapido)
    if (!valor || valor <= 0) return setErroRapido('Digite um valor (ex: "Uber 25,90").')
    if (!descricao) return setErroRapido('Digite uma descrição junto com o valor.')
    if (!contaRapida) return setErroRapido('Selecione a conta.')
    if (!categoriaRapida) return setErroRapido('Selecione a categoria.')

    await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
      db.lancamentos.add({
        data: hoje(),
        descricao,
        valor,
        tipo: 'despesa',
        categoriaId: categoriaRapida,
        contaId: contaRapida,
        status: 'realizado',
      }),
    )
    try {
      localStorage.setItem('entrada-rapida-padroes', JSON.stringify({ contaId: contaRapida, categoriaId: categoriaRapida }))
    } catch {
      // sem localStorage o padrão volta a ser o mais frequente; não bloqueia o lançamento
    }
    setTextoRapido('')
    setUltimaSugestao(null)
    setDicaUltimoUso(null)
    setSucesso(`Lançado: ${descricao} · ${formatBRL(valor)}`)
    onSucesso?.()
  }

  if ((contas ?? []).length === 0) return null

  return (
    <div>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-[180px] flex-1">
          <Input
            value={textoRapido}
            onChange={(e) => setTextoRapido(e.target.value)}
            placeholder='Ex: "Uber 25,90"'
            list="entrada-rapida-descricoes"
            autoFocus
            enterKeyHint="done"
            onKeyDown={(e) => e.key === 'Enter' && adicionarRapido()}
          />
          <datalist id="entrada-rapida-descricoes">
            {descricoes.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>
        <Select value={contaRapida || ''} onChange={(e) => setContaRapida(Number(e.target.value))} className="w-40">
          <option value="">Conta</option>
          {(contas ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
        <Select value={categoriaRapida || ''} onChange={(e) => setCategoriaRapida(Number(e.target.value))} className="w-48">
          <option value="">Categoria</option>
          {categoriasDespesa.map((c) => (
            <option key={c.id} value={c.id}>
              {c.grupo} · {c.nome}
            </option>
          ))}
        </Select>
        <Button onClick={adicionarRapido}>Adicionar</Button>
      </div>
      {atalhos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {atalhos.map((a) => (
            <button
              key={a.descricao}
              type="button"
              onClick={() => {
                setTextoRapido(`${a.descricao} ${a.valor.toFixed(2).replace('.', ',')}`)
                setContaRapida(a.contaId)
                if (a.categoriaId) setCategoriaRapida(a.categoriaId)
                setSucesso(null)
              }}
              className="rounded-full border border-hairline-strong bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink active:bg-hairline-strong/40"
            >
              {a.descricao} · {formatBRL(a.valor)}
            </button>
          ))}
        </div>
      )}
      {sucesso && <p className="mt-2 text-xs font-medium text-[#0ca30c]">{sucesso}</p>}
      {dicaUltimoUso && <p className="mt-2 text-xs text-ink-muted">{dicaUltimoUso}</p>}
      {erroRapido && <p className="mt-2 text-xs font-medium text-[#d03b3b]">{erroRapido}</p>}
      <p className="mt-2 text-xs text-ink-muted">Lança como despesa realizada hoje. Para receitas ou transferências, use "Lançamentos".</p>
    </div>
  )
}
