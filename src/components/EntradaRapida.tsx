import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { interpretarTextoLancamento } from '../domain/parseTexto'
import { titularesDisponiveis } from '../domain/reports'
import { privadoDeLancamento } from '../domain/casalFamilia'
import { atalhosFrequentes, descricoesRecentes, padroesMaisUsados, ultimoLancamentoComDescricao } from '../domain/sugestaoLancamento'
import { formatBRL, hojeISO } from '../domain/format'
import { formatMoeda, moedaDaConta } from '../domain/moeda'
import { Button, Input, Select } from './ui'
import { LancamentoVoz } from './LancamentoVoz'
import { AtalhosPersonalizaveis } from './AtalhosPersonalizaveis'
import { textoDoAtalho, type AtalhoPersonalizado } from '../domain/atalhosLancamento'

type TipoEntrada = 'despesa' | 'receita'

/**
 * Lançamento ultra-rápido por texto ("Uber 25,90", "+Salário 3260", "Mercado 180 Nicole"),
 * reaproveitado no botão + de qualquer tela e na tela Hoje. Entende valor, receita/despesa,
 * titular citado no texto e sugere categoria; o resto vem do último lançamento parecido ou
 * dos padrões mais usados, pra lançar em um toque.
 */
export function EntradaRapida({
  onSucesso,
  tipoInicial,
  focarAoAbrir = false,
}: {
  onSucesso?: () => void
  tipoInicial?: TipoEntrada
  /**
   * Só focar (e abrir o teclado no celular) quando a pessoa pediu para
   * escrever, ex.: tocou no + e na aba "Escrevendo". Na tela Hoje e no
   * Dashboard a entrada rápida é só um card: entrar na aba nunca abre
   * o teclado sozinho.
   */
  focarAoAbrir?: boolean
}) {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])

  const [texto, setTexto] = useState('')
  const [tipoManual, setTipoManual] = useState<TipoEntrada | null>(tipoInicial ?? null)
  const [contaId, setContaId] = useState(0)
  const [categoriaId, setCategoriaId] = useState(0)
  const [titular, setTitular] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [dica, setDica] = useState<string | null>(null)
  const [padroesAplicados, setPadroesAplicados] = useState(false)
  const [ultimaSugestao, setUltimaSugestao] = useState<{ contaId: number; categoriaId: number } | null>(null)
  const [vozAberta, setVozAberta] = useState(false)

  const titulares = useMemo(
    () => titularesDisponiveis(contas ?? [], lancamentos ?? [], titularesCadastrados ?? []),
    [contas, lancamentos, titularesCadastrados],
  )
  const interpretado = useMemo(
    () => interpretarTextoLancamento(texto, categorias ?? [], titulares),
    [texto, categorias, titulares],
  )
  const tipo: TipoEntrada = tipoManual ?? interpretado.tipo
  const categoriasDoTipo = (categorias ?? []).filter((c) => c.tipo === tipo)
  const descricoes = lancamentos ? descricoesRecentes(lancamentos) : []
  const atalhos = lancamentos ? atalhosFrequentes(lancamentos) : []

  // Padrão inteligente: última conta/categoria usadas ou as mais frequentes no histórico.
  useEffect(() => {
    if (padroesAplicados || !lancamentos || !contas || !categorias) return
    const salvo = (() => {
      try {
        return JSON.parse(localStorage.getItem('entrada-rapida-padroes') ?? 'null') as
          | { contaId?: number; categoriaId?: number }
          | null
      } catch {
        return null
      }
    })()
    const frequentes = padroesMaisUsados(lancamentos)
    const contaPadrao =
      salvo?.contaId && contas.some((c) => c.id === salvo.contaId) ? salvo.contaId : frequentes.contaId
    const categoriaPadrao =
      salvo?.categoriaId && categorias.some((c) => c.id === salvo.categoriaId)
        ? salvo.categoriaId
        : frequentes.categoriaId
    if (contaPadrao) setContaId(contaPadrao)
    if (categoriaPadrao) setCategoriaId(categoriaPadrao)
    setPadroesAplicados(true)
  }, [lancamentos, contas, categorias, padroesAplicados])

  // Ao digitar, sugere conta/categoria do último lançamento com a mesma descrição
  // e aplica titular/categoria entendidos do texto, sem atropelar escolha manual recente.
  useEffect(() => {
    if (interpretado.titular) setTitular(interpretado.titular)
    if (interpretado.categoriaSugeridaId) {
      setCategoriaId((atual) =>
        atual === 0 || atual === ultimaSugestao?.categoriaId ? interpretado.categoriaSugeridaId! : atual,
      )
    }
    if (!interpretado.descricao || !lancamentos) {
      setDica(null)
      return
    }
    const match = ultimoLancamentoComDescricao(interpretado.descricao, lancamentos)
    if (!match) {
      setDica(null)
      return
    }
    setContaId((atual) => (atual === 0 || atual === ultimaSugestao?.contaId ? match.contaId : atual))
    if (!interpretado.categoriaSugeridaId && match.categoriaId) {
      setCategoriaId((atual) =>
        atual === 0 || atual === ultimaSugestao?.categoriaId ? match.categoriaId! : atual,
      )
    }
    setUltimaSugestao({ contaId: match.contaId, categoriaId: match.categoriaId ?? 0 })
    const conta = contas?.find((c) => c.id === match.contaId)
    setDica(
      `Última vez: ${formatMoeda(match.valor, moedaDaConta(conta))} · ${categorias?.find((c) => c.id === match.categoriaId)?.nome ?? '—'} · ${conta?.nome ?? '—'}`,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, lancamentos])

  // Se o tipo muda e a categoria escolhida é do outro tipo, limpa para não lançar errado.
  useEffect(() => {
    if (categoriaId && categorias && !categoriasDoTipo.some((c) => c.id === categoriaId)) {
      setCategoriaId(interpretado.categoriaSugeridaId ?? 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo])

  async function adicionar() {
    setErro(null)
    setSucesso(null)
    const { valor, descricao } = interpretado
    if (!valor || valor <= 0) return setErro('Digite um valor (ex: "Uber 25,90" ou "+Salário 3260").')
    if (!descricao) return setErro('Digite uma descrição junto com o valor.')
    if (!contaId) return setErro('Selecione a conta.')
    if (!categoriaId) return setErro('Selecione a categoria.')

    await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
      db.lancamentos.add({
        data: hojeISO(),
        descricao,
        valor,
        tipo,
        categoriaId,
        contaId,
        status: 'realizado',
        ...(titular ? { titular } : {}),
        // Conta privada: lançamento privado da mesma pessoa.
        ...(privadoDeLancamento(contas ?? [], { contaId })
          ? { privadoDe: privadoDeLancamento(contas ?? [], { contaId }) }
          : {}),
      }),
    )
    try {
      localStorage.setItem('entrada-rapida-padroes', JSON.stringify({ contaId, categoriaId }))
    } catch {
      // sem localStorage o padrão volta a ser o mais frequente; não bloqueia o lançamento
    }
    setTexto('')
    setTipoManual(null)
    setUltimaSugestao(null)
    setDica(null)
    setSucesso(`Lançado: ${descricao} · ${tipo === 'receita' ? '+' : '−'}${formatBRL(valor)}`)
    onSucesso?.()
  }

  if ((contas ?? []).length === 0) {
    return <p className="text-sm text-ink-secondary">Cadastre uma conta em Contas para começar a lançar.</p>
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setVozAberta((aberta) => !aberta)}
        aria-expanded={vozAberta}
        className="mb-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-accent to-accent-hover px-4 py-3 text-base font-semibold text-white shadow-md shadow-blue-500/25 transition hover:opacity-90 active:scale-[0.99]"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
        </svg>
        {vozAberta ? 'Fechar o microfone' : 'Falar lançamento: "Uber vinte reais"'}
      </button>
      {vozAberta && (
        <div className="mb-4 rounded-2xl border border-hairline p-3">
          <LancamentoVoz onConcluir={() => setVozAberta(false)} />
        </div>
      )}
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Tipo de lançamento">
        {(['despesa', 'receita'] as TipoEntrada[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tipo === t}
            onClick={() => setTipoManual(t)}
            className={clsx(
              'rounded-xl px-3 py-2 text-sm font-semibold capitalize transition',
              tipo === t
                ? t === 'receita'
                  ? 'bg-[var(--c-good)] text-white shadow'
                  : 'bg-gradient-to-b from-accent to-accent-hover text-white shadow'
                : 'text-ink-secondary hover:text-ink',
            )}
          >
            {t === 'despesa' ? 'Saiu' : 'Entrou'}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-[180px] flex-1">
          <Input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={tipo === 'receita' ? 'Ex: "+Salário 3260" ou "Freelance 400"' : 'Ex: "Uber 25,90" ou "Mercado 180"'}
            list="entrada-rapida-descricoes"
            autoFocus={focarAoAbrir}
            enterKeyHint="done"
            aria-label="Descrição e valor do lançamento"
            onKeyDown={(e) => e.key === 'Enter' && adicionar()}
          />
          <datalist id="entrada-rapida-descricoes">
            {descricoes.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>
        <Select value={contaId || ''} onChange={(e) => setContaId(Number(e.target.value))} className="w-40" aria-label="Conta">
          <option value="">Conta</option>
          {(contas ?? []).filter((c) => !c.arquivada).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
        <Select
          value={categoriaId || ''}
          onChange={(e) => setCategoriaId(Number(e.target.value))}
          className="w-48"
          aria-label="Categoria"
        >
          <option value="">Categoria</option>
          {categoriasDoTipo.map((c) => (
            <option key={c.id} value={c.id}>
              {c.grupo} · {c.nome}
            </option>
          ))}
        </Select>
        {titulares.length > 0 && (
          <Select value={titular} onChange={(e) => setTitular(e.target.value)} className="w-36" aria-label="Titular">
            <option value="">Casal</option>
            {titulares.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        )}
        <Button onClick={adicionar}>Adicionar</Button>
      </div>

      {interpretado.valor != null && interpretado.descricao && (
        <p className="mt-2 text-xs text-ink-secondary" aria-live="polite">
          Entendi: <strong className="text-ink">{interpretado.descricao}</strong> ·{' '}
          {tipo === 'receita' ? 'entrada' : 'saída'} de {formatBRL(interpretado.valor)}
          {titular ? ` · ${titular}` : ''}
          {interpretado.categoriaSugeridaId
            ? ` · ${categorias?.find((c) => c.id === interpretado.categoriaSugeridaId)?.nome ?? ''}`
            : ''}
        </p>
      )}

      <AtalhosPersonalizaveis
        titularAtual={titular}
        onAplicar={(atalho: AtalhoPersonalizado) => {
          // Atalho só preenche; confirmar continua no botão Adicionar.
          setTexto(textoDoAtalho(atalho))
          setTipoManual(atalho.tipo)
          setContaId(atalho.contaId)
          setCategoriaId(atalho.categoriaId)
          if (atalho.escopo === 'pessoa' && atalho.pessoa) setTitular(atalho.pessoa)
          setSucesso(null)
          setErro(null)
        }}
      />

      {atalhos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {atalhos.map((a) => (
            <button
              key={a.descricao}
              type="button"
              onClick={() => {
                setTexto(`${a.descricao} ${a.valor.toFixed(2).replace('.', ',')}`)
                setTipoManual('despesa')
                setContaId(a.contaId)
                if (a.categoriaId) setCategoriaId(a.categoriaId)
                setSucesso(null)
              }}
              className="rounded-full border border-hairline-strong bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink active:bg-hairline-strong/40"
            >
              {a.descricao} · {formatBRL(a.valor)}
            </button>
          ))}
        </div>
      )}
      {sucesso && (
        <p className="mt-2 text-xs font-medium text-[var(--c-good)]" aria-live="polite">
          {sucesso}
        </p>
      )}
      {dica && <p className="mt-2 text-xs text-ink-muted">{dica}</p>}
      {erro && (
        <p className="mt-2 text-xs font-medium text-[var(--c-bad)]" role="alert">
          {erro}
        </p>
      )}
      <p className="mt-2 text-xs text-ink-muted">
        Lança como realizado hoje. Comece com + ou escreva "salário/freelance" para receita; cite o nome de quem
        pagou para marcar o titular.
      </p>
    </div>
  )
}
