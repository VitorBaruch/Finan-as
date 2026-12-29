import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { db } from '../db/db'
import {
  analisarArquivoImportacao,
  decodificarArquivoImportacao,
  detectarContaDoArquivo,
  linhasParaTransacoes,
  parseCSVLinhas,
  textoResumoImportacao,
  type MapeamentoCSV,
  type TransacaoImportada,
} from '../domain/importacao'
import { analisarLinhasApp, type ArquivoAppAnalisado } from '../domain/importacaoApps'
import { ehPlanilhaXlsx, lerPlanilhaComoMatriz } from '../domain/planilhaXlsx'
import { hojeISO } from '../domain/format'
import { ImportacaoApps } from '../components/ImportacaoApps'
import { consumirArquivoParaImportar } from '../nativo/compartilhamento'
import {
  extrairPalavraChaveAprendizado,
  sugerirCategoriaComConfianca,
  type SugestaoCategoria,
} from '../domain/categorizacao'
import { encontrarDuplicata, encontrarLancamentoPrevisto } from '../domain/conciliacao'
import { formatMoeda, moedaDaConta } from '../domain/moeda'
import { formatDataCurta } from '../domain/format'
import type { Lancamento } from '../domain/types'
import { Button, Card, FormError, Label, PageHeader, Select } from '../components/ui'
import { demonstracaoAtiva } from '../demonstracao/modo'

interface LinhaPreview extends TransacaoImportada {
  chave: number
  incluir: boolean
  categoriaId: number | null
  sugestao: SugestaoCategoria
  /** A pessoa escolheu/aceitou a categoria na mão: sai do grupo "precisam de você". */
  categoriaManual: boolean
  /** A pessoa já decidiu sobre esta linha (importar ou pular). */
  revisada: boolean
  duplicata?: { certeza: 'certa' | 'provavel'; motivo: string }
  /** Quando definido, a linha confirma o pagamento deste lançamento previsto em vez de criar um novo. */
  lancamentoConciliado?: Lancamento
  regraSalva?: boolean
  repetidaNoArquivo?: boolean
}

function precisaDeVoce(linha: LinhaPreview): boolean {
  const duvidaDuplicata = linha.duplicata?.certeza === 'provavel' && !linha.revisada
  const duvidaCategoria =
    !linha.lancamentoConciliado && !linha.categoriaManual && linha.sugestao.nivel !== 'certa'
  return duvidaDuplicata || duvidaCategoria
}

function ehCerta(linha: LinhaPreview): boolean {
  return (
    linha.incluir &&
    !precisaDeVoce(linha) &&
    linha.duplicata?.certeza !== 'certa' &&
    (linha.categoriaId != null || linha.lancamentoConciliado != null)
  )
}

export default function Importar() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), [])
  const historicoLancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const inputRef = useRef<HTMLInputElement>(null)

  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null)
  const [formatoDetectado, setFormatoDetectado] = useState<string | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const [linhasCSV, setLinhasCSV] = useState<string[][] | null>(null)
  const [mapeamento, setMapeamento] = useState<MapeamentoCSV>({ colData: 0, colDescricao: 1, colValor: 2, temCabecalho: true })
  const [mostrarMapeamento, setMostrarMapeamento] = useState(false)
  const [linhas, setLinhas] = useState<LinhaPreview[]>([])
  const [contaId, setContaId] = useState(0)
  const [avisoConta, setAvisoConta] = useState<string | null>(null)
  const [categoriaDespesaId, setCategoriaDespesaId] = useState(0)
  const [categoriaReceitaId, setCategoriaReceitaId] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [resultado, setResultado] = useState<string | null>(null)
  const [importando, setImportando] = useState(false)
  // Arquivo do Mobills/Organizze/planilha: fluxo próprio de mapeamento.
  const [analiseApp, setAnaliseApp] = useState<{
    analise: ArquivoAppAnalisado
    nomeArquivo: string
  } | null>(null)

  const contasAtivas = (contas ?? []).filter((c) => !c.arquivada)
  const contaDestino = contasAtivas.find((c) => c.id === contaId)
  const moedaDestino = moedaDaConta(contaDestino)
  const categoriasDespesa = (categorias ?? []).filter((c) => c.tipo === 'despesa')
  const categoriasReceita = (categorias ?? []).filter((c) => c.tipo === 'receita')

  // Categoria de reserva pré-escolhida ("Outras Despesas/Receitas") para não travar a importação;
  // ela só é usada no botão "importar marcadas", nunca nas "certas".
  const categoriaDespesaEfetiva =
    categoriaDespesaId ||
    (categorias ?? []).find((c) => c.tipo === 'despesa' && /outra/.test(c.nome.toLowerCase()))?.id ||
    0
  const categoriaReceitaEfetiva =
    categoriaReceitaId ||
    (categorias ?? []).find((c) => c.tipo === 'receita' && /outra/.test(c.nome.toLowerCase()))?.id ||
    0

  function previewInicial(transacoes: TransacaoImportada[]): LinhaPreview[] {
    const codigosVistos = new Set<string>()
    return transacoes.map((t, i) => {
      const sugestao = sugerirCategoriaComConfianca({
        descricao: t.descricao,
        valor: t.valor,
        categoriaNome: t.categoriaNome,
        regras: regras ?? [],
        historico: historicoLancamentos ?? [],
        categorias: categorias ?? [],
      })
      const repetidaNoArquivo =
        t.identificadorExterno != null && codigosVistos.has(t.identificadorExterno)
      if (t.identificadorExterno) codigosVistos.add(t.identificadorExterno)
      return {
        ...t,
        chave: i,
        incluir: !repetidaNoArquivo,
        categoriaId: sugestao.categoriaId,
        sugestao,
        categoriaManual: false,
        revisada: false,
        repetidaNoArquivo,
        duplicata: repetidaNoArquivo
          ? { certeza: 'certa' as const, motivo: 'esta linha se repete dentro do próprio arquivo' }
          : undefined,
      }
    })
  }

  /**
   * Cruza o arquivo com o que já existe na conta: duplicata explicada (qual lançamento já existe)
   * sai da seleção; lançamento previsto de mesmo valor confirma o pagamento em vez de duplicar.
   */
  async function recalcularConciliacao(preview: LinhaPreview[], conta: number): Promise<LinhaPreview[]> {
    if (!conta) return preview
    const existentes = await db.lancamentos.where('contaId').equals(conta).toArray()
    const realizados = existentes.filter((l) => l.status === 'realizado')
    const previstos = existentes.filter((l) => l.status === 'previsto')
    const previstosUsados = new Set<number>()
    const duplicatasUsadas = new Set<number>()

    return preview.map((linha) => {
      if (linha.repetidaNoArquivo) return linha
      const duplicata = encontrarDuplicata(linha, realizados, duplicatasUsadas)
      if (duplicata) {
        duplicatasUsadas.add(duplicata.lancamento.id!)
        return {
          ...linha,
          duplicata: { certeza: duplicata.certeza, motivo: duplicata.motivo },
          incluir: duplicata.certeza === 'provavel' ? linha.incluir : false,
          lancamentoConciliado: undefined,
        }
      }
      const match = encontrarLancamentoPrevisto(linha, previstos, previstosUsados)
      if (match) {
        previstosUsados.add(match.id!)
        return {
          ...linha,
          duplicata: undefined,
          incluir: true,
          categoriaId: match.categoriaId ?? linha.categoriaId,
          lancamentoConciliado: match,
        }
      }
      return { ...linha, duplicata: undefined, lancamentoConciliado: undefined }
    })
  }

  async function montarPreview(transacoes: TransacaoImportada[], conta: number) {
    const preview = previewInicial(transacoes)
    setLinhas(conta ? await recalcularConciliacao(preview, conta) : preview)
  }

  async function processarArquivo(file: File) {
    setErro(null)
    setResultado(null)
    setNomeArquivo(file.name)
    setLinhas([])
    setAnaliseApp(null)
    setMostrarMapeamento(false)
    try {
      // Planilha XLSX/XLS (Mobills, Organizze ou própria): matriz -> app.
      if (ehPlanilhaXlsx(file.name)) {
        const matriz = await lerPlanilhaComoMatriz(file)
        const analise = analisarLinhasApp(matriz, file.name, hojeISO())
        if (!analise || analise.linhas.length === 0) {
          setErro(
            'Não reconheci essa planilha. Ela precisa de colunas de data, descrição, valor e conta/categoria (exportação do Mobills/Organizze ou planilha própria).',
          )
          return
        }
        setAnaliseApp({ analise, nomeArquivo: file.name })
        return
      }
      const texto = decodificarArquivoImportacao(await file.arrayBuffer())
      // CSV de outro app/planilha (com conta, cartão ou categoria) vai
      // para o mapeamento; extrato/fatura de banco segue o fluxo abaixo.
      if (!/\.(ofx|qfx)$/i.test(file.name)) {
        const analise = analisarLinhasApp(parseCSVLinhas(texto), file.name, hojeISO())
        if (analise && analise.linhas.length > 0) {
          setAnaliseApp({ analise, nomeArquivo: file.name })
          return
        }
      }
      const analise = analisarArquivoImportacao(file.name, texto)
      setFormatoDetectado(analise.formatoDetectado ?? null)
      setLinhasCSV(analise.linhasCSV ?? null)
      if (analise.mapeamento) setMapeamento(analise.mapeamento)

      const sugerida = detectarContaDoArquivo(
        { nomeArquivo: file.name, metadados: analise.metadados },
        contas ?? [],
      )
      const contaEscolhida = sugerida?.contaId ?? contaId
      if (sugerida) {
        setContaId(sugerida.contaId)
        const nomeConta = (contas ?? []).find((c) => c.id === sugerida.contaId)?.nome
        setAvisoConta(`Parece ser da conta "${nomeConta}" (${sugerida.motivo}). Se não for, troque ao lado.`)
      } else {
        setAvisoConta(null)
      }

      if (analise.transacoes.length === 0) {
        if (analise.formato === 'csv' && analise.mapeamentoConfianca === 'baixa') {
          setMostrarMapeamento(true)
          return
        }
        setErro('Não encontrei nenhum lançamento nesse arquivo. Confira se é o extrato ou a fatura certa.')
        return
      }
      await montarPreview(analise.transacoes, contaEscolhida)
    } catch {
      setErro('Não consegui ler esse arquivo. Tente baixar de novo no app do banco, em OFX ou CSV.')
    }
  }

  // Arquivo que veio do compartilhamento (prévia em Entrada e semana):
  // entra aqui uma vez, na mesma prévia. Na demonstração não consome.
  const arquivoCompartilhadoProcessado = useRef(false)
  useEffect(() => {
    if (arquivoCompartilhadoProcessado.current || demonstracaoAtiva()) return
    if (!contas || !categorias) return
    arquivoCompartilhadoProcessado.current = true
    const arquivo = consumirArquivoParaImportar()
    if (arquivo) void processarArquivo(arquivo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contas, categorias])

  async function confirmarMapeamento() {
    if (!linhasCSV) return
    setErro(null)
    const transacoes = linhasParaTransacoes(linhasCSV, mapeamento)
    if (transacoes.length === 0) {
      setErro('Nenhuma linha válida com essas colunas. Confira qual coluna é data, descrição e valor.')
      return
    }
    setMostrarMapeamento(false)
    await montarPreview(transacoes, contaId)
  }

  async function mudarConta(novaContaId: number) {
    setContaId(novaContaId)
    setAvisoConta(null)
    if (linhas.length > 0) setLinhas(await recalcularConciliacao(linhas, novaContaId))
  }

  function atualizarLinha(chave: number, mudanca: Partial<LinhaPreview>) {
    setLinhas((atuais) => atuais.map((l) => (l.chave === chave ? { ...l, ...mudanca } : l)))
  }

  async function lembrarDescricao(linha: LinhaPreview) {
    if (!linha.categoriaId) return
    // Aprende a identidade da loja (CNPJ ou nome limpo), não a descrição inteira.
    const palavraChave = extrairPalavraChaveAprendizado(linha.descricao)
    if (!palavraChave) return
    await db.regrasCategorizacao.add({ palavraChave, categoriaId: linha.categoriaId, ativa: true })
    atualizarLinha(linha.chave, { regraSalva: true })
  }

  const certas = linhas.filter(ehCerta)
  const duvidosas = linhas.filter(precisaDeVoce)
  const jaExistiam = linhas.filter((l) => l.duplicata?.certeza === 'certa')
  const marcadas = linhas.filter((l) => l.incluir && (l.duplicata?.certeza !== 'certa' || l.revisada))
  const totalDespesas = marcadas.filter((l) => l.valor < 0).reduce((a, l) => a + Math.abs(l.valor), 0)
  const totalReceitas = marcadas.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0)

  async function importarLinhas(alvo: LinhaPreview[]) {
    setErro(null)
    if (!contaId) return setErro('Escolha de qual conta é esse arquivo, no cartão "Destino".')
    if (alvo.length === 0) return setErro('Nada para importar ainda.')
    const novas = alvo.filter((l) => !l.lancamentoConciliado)
    const conciliadas = alvo.filter((l) => l.lancamentoConciliado)
    if (novas.some((l) => l.valor < 0 && !l.categoriaId) && !categoriaDespesaEfetiva) {
      return setErro('Escolha a categoria de reserva para despesas, ou categorize as linhas que faltam.')
    }
    if (novas.some((l) => l.valor > 0 && !l.categoriaId) && !categoriaReceitaEfetiva) {
      return setErro('Escolha a categoria de reserva para receitas, ou categorize as linhas que faltam.')
    }

    setImportando(true)
    try {
      await db.transaction('rw', [db.lancamentos, db.auditoria], async () => {
        if (novas.length > 0) {
          await db.lancamentos.bulkAdd(
            novas.map((l) => ({
              data: l.data,
              descricao: l.descricao,
              valor: Math.abs(l.valor),
              tipo: l.valor < 0 ? ('despesa' as const) : ('receita' as const),
              categoriaId: l.categoriaId ?? (l.valor < 0 ? categoriaDespesaEfetiva : categoriaReceitaEfetiva),
              contaId,
              status: 'realizado' as const,
              ...(l.identificadorExterno
                ? { observacao: `Importado do extrato · código ${l.identificadorExterno}` }
                : {}),
            })),
          )
        }
        for (const l of conciliadas) {
          await db.lancamentos.update(l.lancamentoConciliado!.id!, {
            status: 'realizado' as const,
            data: l.data,
            valor: Math.abs(l.valor),
            ...(l.identificadorExterno && !l.lancamentoConciliado!.observacao
              ? { observacao: `Importado do extrato · código ${l.identificadorExterno}` }
              : {}),
          })
        }
      })
    } finally {
      setImportando(false)
    }

    const chavesImportadas = new Set(alvo.map((l) => l.chave))
    const restantes = linhas.filter((l) => !chavesImportadas.has(l.chave))
    setResultado(
      textoResumoImportacao({
        entraram: novas.length,
        conciliados: conciliadas.length,
        jaExistiam: restantes.filter((l) => l.duplicata?.certeza === 'certa').length,
        precisamVoce: restantes.filter(precisaDeVoce).length,
      }),
    )
    if (restantes.every((l) => l.duplicata?.certeza === 'certa')) {
      setLinhas([])
      setLinhasCSV(null)
      setNomeArquivo(null)
      setFormatoDetectado(null)
    } else {
      setLinhas(restantes)
    }
  }

  const cabecalho = useMemo(
    () => linhasCSV?.[mapeamento.linhaInicial != null ? mapeamento.linhaInicial - 1 : 0] ?? [],
    [linhasCSV, mapeamento.linhaInicial],
  )
  const nomeCategoria = (id: number | null) => (categorias ?? []).find((c) => c.id === id)?.nome

  function seloConfianca(linha: LinhaPreview) {
    if (linha.lancamentoConciliado) {
      return (
        <span className="rounded-full bg-[var(--c-accent-soft)] px-2 py-0.5 text-xs font-medium text-accent">
          confirma a conta prevista "{linha.lancamentoConciliado.descricao}"
        </span>
      )
    }
    if (linha.categoriaManual) {
      return <span className="rounded-full bg-[var(--c-good-soft)] px-2 py-0.5 text-xs font-medium text-[var(--c-good)]">você escolheu</span>
    }
    if (linha.sugestao.nivel === 'certa') {
      return (
        <span className="rounded-full bg-[var(--c-good-soft)] px-2 py-0.5 text-xs font-medium text-[var(--c-good)]">
          certeza · {linha.sugestao.motivo}
        </span>
      )
    }
    if (linha.sugestao.nivel === 'provavel') {
      return (
        <span className="rounded-full bg-[var(--c-warn-soft)] px-2 py-0.5 text-xs font-medium text-[var(--c-warn)]">
          acho que é {nomeCategoria(linha.categoriaId) ?? '…'} · {linha.sugestao.motivo}
        </span>
      )
    }
    return (
      <span className="rounded-full bg-[var(--c-warn-soft)] px-2 py-0.5 text-xs font-medium text-[var(--c-warn)]">
        sem palpite · {linha.sugestao.motivo}
      </span>
    )
  }

  function renderLinha(linha: LinhaPreview, comAcoes: boolean) {
    return (
      <li key={linha.chave} className={clsx('px-4 py-3', !linha.incluir && 'opacity-50')}>
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={linha.incluir}
            onChange={() => atualizarLinha(linha.chave, { incluir: !linha.incluir, revisada: true })}
            className="mt-1 h-5 w-5 shrink-0"
            aria-label={`Importar ${linha.descricao}`}
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">{linha.descricao}</p>
            <p className="text-xs text-ink-secondary">
              {formatDataCurta(linha.data)}
              {linha.categoriaId && !linha.lancamentoConciliado && <> · {nomeCategoria(linha.categoriaId)}</>}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {linha.duplicata && (
                <span className="rounded-full bg-[var(--c-warn-soft)] px-2 py-0.5 text-xs font-medium text-[var(--c-warn)]">
                  {linha.duplicata.certeza === 'certa' ? 'já existia: ' : 'pode já existir: '}
                  {linha.duplicata.motivo}
                </span>
              )}
              {!linha.duplicata && seloConfianca(linha)}
            </div>

            {comAcoes && !linha.lancamentoConciliado && (
              <div className="mt-2 space-y-2">
                <Select
                  value={linha.categoriaId ?? ''}
                  onChange={(e) =>
                    atualizarLinha(linha.chave, {
                      categoriaId: Number(e.target.value) || null,
                      categoriaManual: true,
                      revisada: true,
                      incluir: true,
                    })
                  }
                  className="w-full max-w-xs py-2 text-sm"
                  aria-label={`Categoria de ${linha.descricao}`}
                >
                  <option value="">Escolher categoria…</option>
                  {(linha.valor < 0 ? categoriasDespesa : categoriasReceita).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.grupo} · {c.nome}
                    </option>
                  ))}
                </Select>
                <div className="flex flex-wrap gap-2">
                  {linha.sugestao.categoriaId && !linha.categoriaManual && (
                    <button
                      type="button"
                      className="rounded-full bg-[var(--c-good-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--c-good)]"
                      onClick={() =>
                        atualizarLinha(linha.chave, { categoriaManual: true, revisada: true, incluir: true })
                      }
                    >
                      É {nomeCategoria(linha.sugestao.categoriaId)} mesmo
                    </button>
                  )}
                  {linha.duplicata?.certeza === 'provavel' && (
                    <>
                      <button
                        type="button"
                        className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink"
                        onClick={() => atualizarLinha(linha.chave, { incluir: true, revisada: true, duplicata: undefined })}
                      >
                        É lançamento novo
                      </button>
                      <button
                        type="button"
                        className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink"
                        onClick={() => atualizarLinha(linha.chave, { incluir: false, revisada: true })}
                      >
                        Já existe, pular
                      </button>
                    </>
                  )}
                  {linha.categoriaManual && linha.categoriaId && !linha.regraSalva && (
                    <button
                      type="button"
                      className="rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink"
                      onClick={() => lembrarDescricao(linha)}
                    >
                      Lembrar desta descrição
                    </button>
                  )}
                  {linha.regraSalva && <span className="text-xs font-medium text-[var(--c-good)]">Anotado para a próxima vez.</span>}
                </div>
              </div>
            )}
          </div>
          <span
            className={clsx(
              'shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums',
              linha.valor < 0 ? 'text-[var(--c-bad)]' : 'text-[var(--c-good)]',
            )}
          >
            {formatMoeda(linha.valor, moedaDestino)}
          </span>
        </div>
      </li>
    )
  }

  if (demonstracaoAtiva()) {
    return (
      <div>
        <PageHeader
          title="Importar extrato (demonstração)"
          subtitle="Na conta real, você solta o OFX ou CSV do banco e o app categoriza com revisão."
        />
        <Card>
          <p className="text-sm text-ink-secondary">
            Na demonstração, nenhum arquivo real é importado, para a família fictícia não
            misturar com seus dados. Saia da demonstração em Configurações para importar seu extrato.
          </p>
        </Card>
      </div>
    )
  }

  return (
    <div className="pb-40 lg:pb-0">
      <PageHeader
        title="Importar extrato"
        subtitle="Extrato/fatura do banco (OFX ou CSV) ou arquivo do Mobills, Organizze e planilha (CSV/XLSX): solte aqui, confira o mapeamento e a prévia, e confirme. Nada entra sem você confirmar."
      />

      {analiseApp ? (
        <ImportacaoApps
          analise={analiseApp.analise}
          nomeArquivo={analiseApp.nomeArquivo}
          onCancelar={() => {
            setAnaliseApp(null)
            setNomeArquivo(null)
          }}
          onConcluir={(resumo) => {
            setAnaliseApp(null)
            setNomeArquivo(null)
            setResultado(resumo)
          }}
        />
      ) : (
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <h3 className="mb-3 text-sm font-semibold text-ink">1. Solte o arquivo (banco, Mobills, Organizze ou planilha)</h3>
            <input
              ref={inputRef}
              type="file"
              accept=".ofx,.qfx,.csv,.txt,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) processarArquivo(file)
              }}
            />
            <div
              role="button"
              tabIndex={0}
              aria-label="Escolher arquivo de extrato ou fatura"
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setArrastando(true)
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => {
                e.preventDefault()
                setArrastando(false)
                const file = e.dataTransfer.files?.[0]
                if (file) processarArquivo(file)
              }}
              className={clsx(
                'cursor-pointer rounded-2xl border-2 border-dashed px-4 py-8 text-center transition',
                arrastando ? 'border-accent bg-[var(--c-accent-soft)]' : 'border-hairline-strong bg-surface-2/50',
              )}
            >
              <p className="text-base font-semibold text-ink">Toque para escolher o arquivo</p>
              <p className="mt-1 text-sm text-ink-secondary">ou arraste e solte aqui · OFX, CSV ou XLSX</p>
            </div>
            {nomeArquivo && (
              <p className="mt-2 text-xs text-ink-secondary">
                Arquivo: {nomeArquivo}
                {formatoDetectado && <> · reconheci como {formatoDetectado}</>}
              </p>
            )}
            {linhasCSV && linhas.length > 0 && (
              <button
                type="button"
                className="mt-2 text-xs font-medium text-accent hover:underline"
                onClick={() => setMostrarMapeamento(!mostrarMapeamento)}
              >
                {mostrarMapeamento ? 'Esconder ajuste de colunas' : 'As colunas vieram trocadas? Ajustar'}
              </button>
            )}
          </Card>

          {mostrarMapeamento && linhasCSV && (
            <Card>
              <h3 className="mb-3 text-sm font-semibold text-ink">Qual coluna é qual?</h3>
              <div className="mb-3 grid grid-cols-3 gap-3">
                {(
                  [
                    ['Coluna da data', 'colData'],
                    ['Coluna da descrição', 'colDescricao'],
                    ['Coluna do valor', 'colValor'],
                  ] as const
                ).map(([rotulo, campo]) => (
                  <div key={campo}>
                    <Label>{rotulo}</Label>
                    <Select
                      value={mapeamento[campo]}
                      onChange={(e) =>
                        setMapeamento({
                          ...mapeamento,
                          [campo]: Number(e.target.value),
                          linhaInicial: undefined,
                          colDebito: undefined,
                          colCredito: undefined,
                          colCategoria: undefined,
                          colIdentificador: undefined,
                        })
                      }
                    >
                      {cabecalho.map((nome, i) => (
                        <option key={i} value={i}>
                          {i + 1}
                          {nome ? ` · ${nome}` : ''}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
              <label className="mb-3 flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={mapeamento.temCabecalho}
                  onChange={(e) => setMapeamento({ ...mapeamento, temCabecalho: e.target.checked, linhaInicial: undefined })}
                />
                A primeira linha é um título (não é um lançamento)
              </label>
              <label className="mb-3 flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={mapeamento.inverterSinal ?? false}
                  onChange={(e) => setMapeamento({ ...mapeamento, inverterSinal: e.target.checked })}
                />
                É fatura de cartão (compra vem positiva)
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
              <Button onClick={confirmarMapeamento} className="w-full py-3 sm:w-auto sm:py-2">
                Ver os lançamentos
              </Button>
            </Card>
          )}

          {linhas.length > 0 && (
            <>
              <Card className="p-0">
                <div className="px-5 py-4">
                  <h3 className="text-sm font-semibold text-ink">2. Confira rapidinho</h3>
                  <p className="mt-1 text-sm text-ink-secondary" aria-live="polite">
                    {certas.length > 0 && <>{certas.length} já estão certas. </>}
                    {duvidosas.length > 0 ? (
                      <>{duvidosas.length} precisam de você. </>
                    ) : (
                      <>Nada precisa de você. </>
                    )}
                    {jaExistiam.length > 0 && <>{jaExistiam.length} já existiam e ficaram de fora.</>}
                  </p>
                </div>

                {duvidosas.length > 0 && (
                  <>
                    <p className="border-t border-hairline bg-[var(--c-warn-soft)] px-5 py-2 text-xs font-semibold text-[var(--c-warn)]">
                      Precisam de você ({duvidosas.length})
                    </p>
                    <ul className="divide-y divide-hairline">{duvidosas.map((l) => renderLinha(l, true))}</ul>
                  </>
                )}

                {certas.length > 0 && (
                  <details className="border-t border-hairline" open={duvidosas.length === 0}>
                    <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink">
                      Já estão certas ({certas.length}) — toque para espiar
                    </summary>
                    <ul className="divide-y divide-hairline border-t border-hairline">
                      {certas.map((l) => renderLinha(l, false))}
                    </ul>
                  </details>
                )}

                {jaExistiam.length > 0 && (
                  <details className="border-t border-hairline">
                    <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink">
                      Já existiam, não vou duplicar ({jaExistiam.length})
                    </summary>
                    <ul className="divide-y divide-hairline border-t border-hairline">
                      {jaExistiam.map((l) => renderLinha(l, false))}
                    </ul>
                    <p className="px-5 py-3 text-xs text-ink-secondary">
                      Se alguma dessas for lançamento novo de verdade, marque a caixinha dela e use
                      "Importar marcadas".
                    </p>
                  </details>
                )}
              </Card>
            </>
          )}
        </div>

        <Card className="h-fit">
          <h3 className="mb-3 text-sm font-semibold text-ink">Destino</h3>
          <div className="space-y-3">
            <div>
              <Label>De qual conta é esse arquivo?</Label>
              <Select value={contaId || ''} onChange={(e) => mudarConta(Number(e.target.value))}>
                <option value="">Escolha a conta</option>
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
              {avisoConta && <p className="mt-1 text-xs text-ink-secondary">{avisoConta}</p>}
            </div>

            <details>
              <summary className="cursor-pointer text-sm font-medium text-ink">
                Categoria de reserva
              </summary>
              <div className="mt-3 space-y-3">
                <div>
                  <Label>Para despesas sem categoria</Label>
                  <Select value={categoriaDespesaEfetiva || ''} onChange={(e) => setCategoriaDespesaId(Number(e.target.value))}>
                    <option value="">Escolha</option>
                    {categoriasDespesa.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.grupo} · {c.nome}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Para receitas sem categoria</Label>
                  <Select value={categoriaReceitaEfetiva || ''} onChange={(e) => setCategoriaReceitaId(Number(e.target.value))}>
                    <option value="">Escolha</option>
                    {categoriasReceita.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.grupo} · {c.nome}
                      </option>
                    ))}
                  </Select>
                </div>
                <p className="text-xs text-ink-muted">
                  Só entra se você usar "Importar marcadas" com alguma linha ainda sem categoria. As
                  regras que você já cadastrou continuam valendo —{' '}
                  <Link to="/regras" className="text-accent hover:underline">
                    ver regras
                  </Link>
                  .
                </p>
              </div>
            </details>

            {linhas.length > 0 && (
              <div className="border-t border-hairline pt-3 text-sm">
                <p className="flex justify-between text-[var(--c-bad)]">
                  <span>Saiu</span> <span className="tabular-nums">{formatMoeda(totalDespesas, moedaDestino)}</span>
                </p>
                <p className="flex justify-between text-[var(--c-good)]">
                  <span>Entrou</span> <span className="tabular-nums">{formatMoeda(totalReceitas, moedaDestino)}</span>
                </p>
              </div>
            )}

            <FormError>{erro}</FormError>
            {resultado && (
              <p className="rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-sm font-medium text-[var(--c-good)]" aria-live="polite">
                {resultado}
              </p>
            )}
          </div>
        </Card>
      </div>

      )}

      <p className="mt-6 text-sm text-ink-secondary">
        Compartilhou algo de outro app?{' '}
        <Link to="/entrada-semana" className="font-semibold text-accent hover:underline">
          Veja a prévia em Entrada e semana
        </Link>
        .
      </p>

      {linhas.length > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 rounded-3xl border border-hairline bg-surface/95 px-4 py-3 shadow-[0_18px_40px_-12px_rgb(15_23_42/0.35)] backdrop-blur lg:sticky lg:inset-x-auto lg:bottom-4 lg:mt-6">
          <div className="mx-auto flex max-w-3xl flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="secondary"
              className="flex-1 py-3 text-base sm:text-sm"
              disabled={importando || marcadas.length === 0}
              onClick={() => importarLinhas(marcadas)}
            >
              Importar marcadas ({marcadas.length})
            </Button>
            <Button
              className="flex-1 py-3 text-base sm:text-sm"
              disabled={importando || certas.length === 0}
              onClick={() => importarLinhas(certas)}
            >
              {importando ? 'Importando…' : `Confirmar todas as certas (${certas.length})`}
            </Button>
          </div>
          {duvidosas.length > 0 && (
            <p className="mx-auto mt-2 max-w-3xl text-center text-xs text-ink-secondary">
              As {duvidosas.length} que precisam de você ficam aqui esperando, sem travar as certas.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

