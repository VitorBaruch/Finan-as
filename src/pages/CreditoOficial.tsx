import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  salvarEstadoCreditoOficial,
  useEstadoCreditoOficial,
} from '../cloud/creditoOficial'
import { useEstadoPlanoDividas } from '../cloud/planoDividas'
import { Button, Card, Input, Label, Select } from '../components/ui'
import { HeroRelatorio, Selo, TituloPergunta, useDados } from './nova/comum'
import { useModoSimples } from '../components/useModoSimples'
import { demonstracaoAtiva } from '../demonstracao/modo'
import { formatBRL, formatDataCurta, hojeISO } from '../domain/format'
import { listarDividas } from '../domain/planejadorDividas'
import { saldoConta } from '../domain/reports'
import { extrairTextoPdf } from '../domain/pdfTexto'
import { motorOcr } from '../ocr/motorOcr'
import {
  analisarTextoCredito,
  conciliarItensCredito,
  historicoScore,
  incluirPorPadrao,
  mesclarRetratoCredito,
  novoIdCredito,
  posicaoCredito,
  retratosVisiveis,
  sanitizarTextoCredito,
  ROTULO_FONTE_CREDITO,
  ROTULO_SITUACAO_CREDITO,
  type FonteCredito,
  type ItemCredito,
  type MetodoImportacaoCredito,
  type PreviaCredito,
  type RetratoCredito,
  type SituacaoItemCredito,
  type VisibilidadeCredito,
} from '../domain/creditoOficial'

const num = (v: string) =>
  Number(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v) || 0

interface PreviaEditavel {
  previa: PreviaCredito
  metodo: MetodoImportacaoCredito
  fonte: FonteCredito
  dataReferencia: string
  scoreTexto: string
  itens: ItemCredito[]
  incluidos: Record<string, boolean>
  visibilidade: VisibilidadeCredito
}

/**
 * Serasa e Registrato sem conectar conta nenhuma: a pessoa baixa o
 * relatório oficial no canal oficial e traz PDF, foto ou texto para cá.
 * A leitura é no aparelho, com prévia e confirmação; o retrato salvo é
 * posição/alerta — nunca vira lançamento nem duplica dívida do app.
 */
export default function CreditoOficial() {
  const hoje = hojeISO()
  const [simples] = useModoSimples()
  const { usuario } = useAuthNuvem()
  const estado = useEstadoCreditoOficial()
  const planoDividas = useEstadoPlanoDividas()
  const { contas, lancamentos } = useDados()
  const titularesQuery = useLiveQuery(() => db.titulares.toArray(), [])
  const itensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])

  const visiveis = useMemo(
    () => (estado ? retratosVisiveis(estado, usuario?.id) : []),
    [estado, usuario?.id],
  )
  const nomesTitulares = useMemo(() => {
    const nomes = new Set<string>()
    for (const t of titularesQuery ?? []) if (t.nome.trim()) nomes.add(t.nome.trim())
    for (const r of visiveis) nomes.add(r.titular)
    if (nomes.size === 0) nomes.add('Você')
    return [...nomes]
  }, [titularesQuery, visiveis])

  const [titularEscolhido, setTitularEscolhido] = useState('')
  const titular = nomesTitulares.includes(titularEscolhido)
    ? titularEscolhido
    : nomesTitulares[0]

  const posicao = useMemo(
    () => posicaoCredito(visiveis, titular, hoje),
    [visiveis, titular, hoje],
  )
  const historico = useMemo(
    () => historicoScore(visiveis, titular),
    [visiveis, titular],
  )

  const dividasDoApp = useMemo(
    () =>
      listarDividas(
        contas,
        lancamentos,
        itensPatrimoniais ?? [],
        cotacoes ?? [],
        saldoConta,
        recorrentes ?? [],
        planoDividas?.dividasManuais ?? [],
      ).map((d) => ({
        chave: d.chave,
        nome: d.nome,
        saldoDevedor: d.saldoDevedor,
        vencimento: d.vencimento,
        origem: d.origem,
      })),
    [contas, lancamentos, itensPatrimoniais, cotacoes, recorrentes, planoDividas],
  )

  const [aba, setAba] = useState<'texto' | 'arquivo' | 'manual'>('texto')
  const [fonteSugerida, setFonteSugerida] = useState<'auto' | FonteCredito>('auto')
  const [texto, setTexto] = useState('')
  const [previa, setPrevia] = useState<PreviaEditavel | null>(null)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')
  const [processando, setProcessando] = useState('')
  const inputArquivo = useRef<HTMLInputElement>(null)
  const [manual, setManual] = useState({
    score: '',
    data: hoje,
    credor: '',
    valor: '',
    vencimento: '',
    situacao: 'desconhecida' as SituacaoItemCredito,
  })

  const conciliados = useMemo(() => {
    if (!previa) return []
    return conciliarItensCredito(previa.itens, {
      dividasDoApp,
      retratosAnteriores: visiveis.filter(
        (r) => r.titular.toLowerCase() === titular.toLowerCase(),
      ),
    })
  }, [previa, dividasDoApp, visiveis, titular])

  function montarPrevia(
    previaLida: PreviaCredito,
    metodo: MetodoImportacaoCredito,
    avisosExtras: string[] = [],
  ) {
    const conciliacao = conciliarItensCredito(previaLida.itens, {
      dividasDoApp,
      retratosAnteriores: visiveis.filter(
        (r) => r.titular.toLowerCase() === titular.toLowerCase(),
      ),
    })
    const incluidos: Record<string, boolean> = {}
    for (const c of conciliacao) {
      incluidos[c.item.id] = incluirPorPadrao(c.situacao)
    }
    setPrevia({
      previa: { ...previaLida, avisos: [...avisosExtras, ...previaLida.avisos] },
      metodo,
      fonte: previaLida.fonte,
      dataReferencia: previaLida.dataReferencia ?? hoje,
      scoreTexto: previaLida.score ? String(previaLida.score.valor) : '',
      itens: previaLida.itens,
      incluidos,
      visibilidade: 'privado',
    })
    setErro('')
    setAviso('Prévia pronta. Confira cada linha: nada foi salvo ainda.')
  }

  function analisarTexto(metodo: MetodoImportacaoCredito, textoBruto: string) {
    const { texto: limpo } = sanitizarTextoCredito(textoBruto)
    setTexto(limpo)
    montarPrevia(
      analisarTextoCredito(limpo, {
        fonteSugerida: fonteSugerida === 'auto' ? undefined : fonteSugerida,
        hoje,
      }),
      metodo,
    )
  }

  async function lerArquivo(arquivo: File) {
    setErro('')
    setAviso('')
    try {
      if (arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name)) {
        setProcessando('Lendo o PDF aqui no aparelho…')
        const resultado = await extrairTextoPdf(arquivo)
        if (resultado.leituraFraca) {
          setErro(
            'Não consegui ler o texto desse PDF (pode ser escaneado ou protegido). Tente uma foto/print da tela oficial, cole o texto, ou informe à mão. Nenhum arquivo foi enviado para servidor.',
          )
          if (resultado.texto.trim()) setTexto(sanitizarTextoCredito(resultado.texto).texto)
          return
        }
        analisarTexto('pdf', resultado.texto)
      } else if (arquivo.type.startsWith('image/')) {
        setProcessando('Lendo a foto aqui no aparelho… 0%')
        const resultado = await motorOcr.reconhecer(arquivo, (progresso) => {
          setProcessando(
            `Lendo a foto aqui no aparelho… ${Math.round(progresso * 100)}%`,
          )
        })
        if (!resultado.texto.trim()) {
          setErro(
            'Não consegui ler texto nessa foto. Tente uma foto mais nítida, cole o texto ou informe à mão.',
          )
          return
        }
        analisarTexto('foto', resultado.texto)
      } else if (/\.txt$/i.test(arquivo.name) || arquivo.type.startsWith('text/')) {
        analisarTexto('texto', await arquivo.text())
      } else {
        setErro('Envie o PDF oficial, uma foto/print ou um arquivo de texto (.txt).')
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui ler esse arquivo.')
    } finally {
      setProcessando('')
    }
  }

  function previaManual() {
    const itens: ItemCredito[] =
      manual.credor.trim() && num(manual.valor) > 0
        ? [
            {
              id: novoIdCredito('item'),
              credor: manual.credor.trim(),
              valor: num(manual.valor),
              vencimento: manual.vencimento || undefined,
              situacao: manual.situacao,
            },
          ]
        : []
    const scoreValor = Math.round(num(manual.score))
    montarPrevia(
      {
        fonte: fonteSugerida === 'auto' ? 'manual' : fonteSugerida,
        dataReferencia: manual.data || hoje,
        score:
          manual.score.trim() && scoreValor >= 0 && scoreValor <= 1000
            ? { valor: scoreValor, data: manual.data || hoje }
            : undefined,
        itens,
        avisos:
          itens.length === 0 && !manual.score.trim()
            ? ['Informe o score, uma dívida, ou os dois, para montar a prévia.']
            : [],
        removidos: [],
      },
      'manual',
    )
  }

  async function confirmarPrevia() {
    if (!previa || !estado) return
    if (demonstracaoAtiva()) {
      setErro(
        'Na demonstração não salvamos retrato de crédito: os dados aqui são fictícios. Saia da demonstração para importar o seu relatório de verdade.',
      )
      return
    }
    const itensConfirmados = previa.itens.filter(
      (item) => previa.incluidos[item.id] && item.credor.trim() && item.valor > 0,
    )
    const scoreValor = Math.round(num(previa.scoreTexto))
    const temScore = previa.scoreTexto.trim() !== '' && scoreValor >= 0 && scoreValor <= 1000
    if (!temScore && itensConfirmados.length === 0 && !previa.previa.resumo) {
      setErro('Marque pelo menos uma dívida ou informe o score para salvar o retrato.')
      return
    }
    const retrato: RetratoCredito = {
      id: novoIdCredito('retrato'),
      fonte: previa.fonte,
      titular,
      donoLoginId: usuario?.id,
      visibilidade: previa.visibilidade,
      dataReferencia: previa.dataReferencia || hoje,
      importadoEm: new Date().toISOString(),
      metodo: previa.metodo,
      score: temScore
        ? { valor: scoreValor, data: previa.dataReferencia || hoje }
        : undefined,
      itens: itensConfirmados,
      resumo: previa.previa.resumo,
    }
    const resultado = mesclarRetratoCredito(estado, retrato)
    if (resultado.duplicado) {
      setAviso(
        'Esse retrato já estava salvo (mesma fonte, data, score e dívidas). Não dupliquei nada.',
      )
      setPrevia(null)
      return
    }
    await salvarEstadoCreditoOficial(resultado.estado)
    setPrevia(null)
    setTexto('')
    setAviso(
      `Retrato de ${titular} salvo como posição/alerta. Nenhum lançamento foi criado e nenhuma dívida foi contada de novo.`,
    )
  }

  async function apagarRetrato(retrato: RetratoCredito) {
    if (!estado) return
    if (!window.confirm(`Apagar o retrato da ${ROTULO_FONTE_CREDITO[retrato.fonte]} de ${formatDataCurta(retrato.dataReferencia)}?`)) return
    await salvarEstadoCreditoOficial({
      ...estado,
      retratos: estado.retratos.filter((r) => r.id !== retrato.id),
      atualizadoEm: new Date().toISOString(),
    })
    setAviso('Retrato apagado.')
  }

  async function alternarVisibilidade(retrato: RetratoCredito) {
    if (!estado) return
    const nova: VisibilidadeCredito =
      retrato.visibilidade === 'privado' ? 'familia' : 'privado'
    await salvarEstadoCreditoOficial({
      ...estado,
      retratos: estado.retratos.map((r) =>
        r.id === retrato.id ? { ...r, visibilidade: nova } : r,
      ),
      atualizadoEm: new Date().toISOString(),
    })
    setAviso(
      nova === 'familia'
        ? 'Retrato marcado como visível para a família nesta conta/aparelho.'
        : 'Retrato voltou a ser privado, só seu.',
    )
  }

  const resumoRegistrato =
    posicao.ultimoRetratoPorFonte.registrato?.resumo

  return (
    <div className="space-y-4">
      <TituloPergunta
        pergunta="Como está meu nome e meu crédito?"
        apoio="Serasa e Registrato sem conectar conta: você baixa o relatório oficial no canal oficial e traz para cá. O app nunca pede sua senha dessas contas."
      />

      {demonstracaoAtiva() && (
        <p className="rounded-2xl bg-[var(--c-warn-soft)] px-4 py-3 text-sm font-medium text-[var(--c-warn)]" role="status">
          Demonstração: o retrato abaixo é fictício. Não cole documento real aqui — na demonstração nada de crédito é salvo.
        </p>
      )}
      {aviso && (
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm font-medium text-ink" role="status">
          {aviso}
        </p>
      )}
      {erro && (
        <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-[#d03b3b] dark:bg-red-950/50 dark:text-red-300" role="alert">
          {erro}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <Label>De quem é o retrato?</Label>
          <Select value={titular} onChange={(e) => setTitularEscolhido(e.target.value)}>
            {nomesTitulares.map((nome) => (
              <option key={nome} value={nome}>
                {nome}
              </option>
            ))}
          </Select>
        </div>
        <p className="pb-2 text-xs text-ink-muted">
          Cada pessoa tem o retrato dela. O padrão é privado: só quem importou vê.
        </p>
      </div>

      <HeroRelatorio
        rotulo={posicao.scoreAtual ? `Score de ${titular}` : `Posição de crédito de ${titular}`}
        valor={
          posicao.scoreAtual
            ? String(posicao.scoreAtual.valor)
            : posicao.totalItens > 0
              ? formatBRL(posicao.totalItens)
              : 'Sem retrato ainda'
        }
        frase={
          posicao.scoreAtual
            ? `Consultado em ${formatDataCurta(posicao.scoreAtual.data)}${posicao.scoreAtual.variacao != null ? ` (${posicao.scoreAtual.variacao >= 0 ? '+' : ''}${posicao.scoreAtual.variacao} desde a consulta anterior)` : ''}. Dívidas no retrato: ${formatBRL(posicao.totalItens)} no total, ${formatBRL(posicao.totalNegativadoVencido)} negativado/vencido e ${formatBRL(posicao.totalAVencer)} a vencer/em dia. Isto é posição para acompanhar — não é lançamento nem entra no saldo.`
            : 'Importe o relatório oficial aqui embaixo para acompanhar score, negativação e dívidas que o banco enxerga. Nada vira lançamento.'
        }
        tom={
          posicao.quantidadeNegativadas > 0
            ? 'bad'
            : posicao.quantidadeVencidas > 0
              ? 'warn'
              : 'neutro'
        }
      />

      {posicao.alertas.map((alerta) => (
        <p key={alerta} className="rounded-2xl bg-[var(--c-warn-soft)] px-4 py-3 text-sm font-medium text-[var(--c-warn)]">
          {alerta}
        </p>
      ))}

      {(historico.length > 0 || resumoRegistrato) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {historico.length > 0 && (
            <Card>
              <h3 className="font-display text-lg font-semibold text-ink">Histórico do score</h3>
              <ul className="mt-2 divide-y divide-hairline">
                {[...historico].reverse().map((ponto) => (
                  <li key={ponto.data} className="flex items-center justify-between py-2">
                    <span className="text-sm text-ink-secondary">{formatDataCurta(ponto.data)}</span>
                    <strong className="tabular-nums text-ink">
                      {ponto.valor}
                      {ponto.variacao != null && (
                        <span className={ponto.variacao >= 0 ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]'}>
                          {' '}
                          ({ponto.variacao >= 0 ? '+' : ''}
                          {ponto.variacao})
                        </span>
                      )}
                    </strong>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {resumoRegistrato && (
            <Card>
              <h3 className="font-display text-lg font-semibold text-ink">
                Resumo do Registrato
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Retrato de{' '}
                {formatDataCurta(
                  posicao.ultimoRetratoPorFonte.registrato!.dataReferencia,
                )}
                . O Registrato mostra o que os bancos informam ao Banco Central; pode levar semanas para atualizar.
              </p>
              <ul className="mt-2 divide-y divide-hairline text-sm">
                {(
                  [
                    ['Total de dívidas/empréstimos', resumoRegistrato.totalDividas],
                    ['A vencer', resumoRegistrato.aVencer],
                    ['Vencido', resumoRegistrato.vencidas],
                    ['Limite de crédito', resumoRegistrato.limiteCredito],
                    ['Coobrigações (avalista/fiador)', resumoRegistrato.coobrigacoes],
                  ] as const
                )
                  .filter(([, valor]) => valor != null)
                  .map(([rotulo, valor]) => (
                    <li key={rotulo} className="flex items-center justify-between py-2">
                      <span className="text-ink-secondary">{rotulo}</span>
                      <strong className="tabular-nums text-ink">{formatBRL(valor!)}</strong>
                    </li>
                  ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      <Card>
        <h3 className="font-display text-lg font-semibold text-ink">
          Trazer relatório oficial de {titular}
        </h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-secondary">
          <li>
            Entre você mesmo no site/app oficial da Serasa ou no Registrato, no site do Banco Central. O app não entra por você e nunca pede essa senha.
          </li>
          <li>Baixe o relatório em PDF, tire foto/print da tela, ou copie o texto.</li>
          <li>Traga aqui embaixo, confira a prévia e confirme. CPF/CNPJ são removidos antes da leitura e não são guardados.</li>
        </ol>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Fonte do relatório</Label>
            <Select
              value={fonteSugerida}
              onChange={(e) => setFonteSugerida(e.target.value as 'auto' | FonteCredito)}
            >
              <option value="auto">Detectar pelo texto</option>
              <option value="serasa">Serasa</option>
              <option value="registrato">Registrato (Banco Central)</option>
              <option value="manual">Informado por mim</option>
            </Select>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Como trazer o relatório">
          {(
            [
              ['texto', 'Colar texto'],
              ['arquivo', 'PDF ou foto'],
              ['manual', 'Informar à mão'],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              role="tab"
              aria-selected={aba === valor}
              onClick={() => setAba(valor)}
              className={`rounded-xl px-2 py-2.5 text-sm font-semibold transition ${aba === valor ? 'bg-surface text-ink shadow' : 'text-ink-secondary hover:text-ink'}`}
            >
              {rotulo}
            </button>
          ))}
        </div>

        {aba === 'texto' && (
          <div className="mt-3">
            <Label>Texto do relatório oficial</Label>
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={8}
              placeholder={'Cole aqui o texto copiado da Serasa ou do Registrato.\nEx.: Seu score é 642\nLoja Exemplo — R$ 349,90 — negativada'}
              className="w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
            />
            <Button className="mt-3" onClick={() => analisarTexto('texto', texto)} disabled={!texto.trim()}>
              Ler e mostrar prévia
            </Button>
          </div>
        )}

        {aba === 'arquivo' && (
          <div className="mt-3">
            <p className="text-sm text-ink-secondary">
              PDF oficial ou foto/print da tela. A leitura acontece aqui no aparelho; o arquivo não é enviado para servidor nem guardado.
            </p>
            <input
              ref={inputArquivo}
              type="file"
              accept="application/pdf,image/*,.txt,text/plain"
              className="hidden"
              onChange={(e) => {
                const arquivo = e.target.files?.[0]
                if (arquivo) void lerArquivo(arquivo)
                e.target.value = ''
              }}
            />
            <Button
              className="mt-3"
              onClick={() => inputArquivo.current?.click()}
              disabled={!!processando}
            >
              {processando || 'Escolher PDF, foto ou texto'}
            </Button>
            {texto.trim() && (
              <details className="mt-3 rounded-2xl bg-surface-2 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-ink">
                  Ver/editar o texto lido (sem documento)
                </summary>
                <textarea
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  rows={8}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink dark:border-white/10 dark:bg-white/5"
                />
                <Button variant="secondary" className="mt-2" onClick={() => analisarTexto('texto', texto)}>
                  Reler texto editado
                </Button>
              </details>
            )}
          </div>
        )}

        {aba === 'manual' && (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <Label>Score (0 a 1000, se souber)</Label>
              <Input inputMode="numeric" value={manual.score} onChange={(e) => setManual({ ...manual, score: e.target.value })} />
            </div>
            <div>
              <Label>Data da consulta</Label>
              <Input type="date" value={manual.data} onChange={(e) => setManual({ ...manual, data: e.target.value })} />
            </div>
            <div>
              <Label>Credor da dívida</Label>
              <Input value={manual.credor} onChange={(e) => setManual({ ...manual, credor: e.target.value })} placeholder="Ex.: Loja Exemplo" />
            </div>
            <div>
              <Label>Valor (R$)</Label>
              <Input inputMode="decimal" value={manual.valor} onChange={(e) => setManual({ ...manual, valor: e.target.value })} />
            </div>
            <div>
              <Label>Vencimento</Label>
              <Input type="date" value={manual.vencimento} onChange={(e) => setManual({ ...manual, vencimento: e.target.value })} />
            </div>
            <div>
              <Label>Situação</Label>
              <Select
                value={manual.situacao}
                onChange={(e) => setManual({ ...manual, situacao: e.target.value as SituacaoItemCredito })}
              >
                {Object.entries(ROTULO_SITUACAO_CREDITO).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </Select>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <Button onClick={previaManual}>Mostrar prévia</Button>
              <p className="mt-2 text-xs text-ink-muted">
                Dá para salvar só o score, só uma dívida, ou os dois. Para várias dívidas, cole o texto ou traga o PDF.
              </p>
            </div>
          </div>
        )}
      </Card>

      {previa && (
        <Card>
          <h3 className="font-display text-lg font-semibold text-ink">
            Prévia — confira antes de salvar
          </h3>
          <p className="mt-1 text-sm text-ink-secondary">
            Isto ainda não foi salvo. Dívida que o app já acompanha nasce desmarcada para não contar de novo; dívida que continua do retrato anterior continua marcada, para não sumir da posição. Salvar cria só o retrato: nenhum lançamento, nenhum saldo muda.
          </p>
          {previa.previa.avisos.map((a) => (
            <p key={a} className="mt-2 rounded-2xl bg-[var(--c-warn-soft)] px-3 py-2 text-sm font-medium text-[var(--c-warn)]">
              {a}
            </p>
          ))}
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <Label>Fonte</Label>
              <Select
                value={previa.fonte}
                onChange={(e) => setPrevia({ ...previa, fonte: e.target.value as FonteCredito })}
              >
                <option value="serasa">Serasa</option>
                <option value="registrato">Registrato (Banco Central)</option>
                <option value="manual">Informado por mim</option>
              </Select>
            </div>
            <div>
              <Label>Data do relatório</Label>
              <Input
                type="date"
                value={previa.dataReferencia}
                onChange={(e) => setPrevia({ ...previa, dataReferencia: e.target.value })}
              />
            </div>
            <div>
              <Label>Score (0 a 1000)</Label>
              <Input
                inputMode="numeric"
                value={previa.scoreTexto}
                onChange={(e) => setPrevia({ ...previa, scoreTexto: e.target.value })}
                placeholder="Sem score"
              />
            </div>
            <div>
              <Label>Quem pode ver</Label>
              <Select
                value={previa.visibilidade}
                onChange={(e) =>
                  setPrevia({ ...previa, visibilidade: e.target.value as VisibilidadeCredito })
                }
              >
                <option value="privado">Só eu (privado)</option>
                <option value="familia">Família nesta conta/aparelho</option>
              </Select>
            </div>
          </div>
          <p className="mt-2 text-xs text-ink-muted">
            Privado é o padrão e o recomendado: retrato de crédito é da pessoa, não da casa. “Família” mostra para quem usa esta conta/aparelho; não envia para o aparelho de outra pessoa.
          </p>

          {conciliados.length === 0 ? (
            <p className="mt-3 text-sm text-ink-secondary">
              Nenhuma dívida na prévia{previa.previa.resumo ? ' — o resumo do Registrato será salvo como posição' : ''}.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {conciliados.map(({ item, situacao, motivo }) => (
                <li key={item.id} className="rounded-2xl bg-surface-2 p-3">
                  <label className="flex items-start gap-2 text-sm font-semibold text-ink">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={!!previa.incluidos[item.id]}
                      onChange={(e) =>
                        setPrevia({
                          ...previa,
                          incluidos: { ...previa.incluidos, [item.id]: e.target.checked },
                        })
                      }
                    />
                    <span>
                      Incluir no retrato{' '}
                      <Selo
                        tom={
                          situacao === 'nova'
                            ? 'neutro'
                            : situacao === 'parecida'
                              ? 'warn'
                              : 'good'
                        }
                      >
                        {situacao === 'nova'
                          ? 'nova para o app'
                          : situacao === 'parecida'
                            ? 'parecida — confira'
                            : situacao === 'ja_no_app'
                              ? 'já está no app'
                              : 'já importada'}
                      </Selo>
                    </span>
                  </label>
                  <p className="mt-1 pl-6 text-xs text-ink-muted">{motivo}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 pl-6 sm:grid-cols-4">
                    <div>
                      <Label>Credor</Label>
                      <Input
                        value={item.credor}
                        onChange={(e) =>
                          setPrevia({
                            ...previa,
                            itens: previa.itens.map((i) =>
                              i.id === item.id ? { ...i, credor: e.target.value } : i,
                            ),
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label>Valor (R$)</Label>
                      <Input
                        inputMode="decimal"
                        value={String(item.valor)}
                        onChange={(e) =>
                          setPrevia({
                            ...previa,
                            itens: previa.itens.map((i) =>
                              i.id === item.id ? { ...i, valor: num(e.target.value) } : i,
                            ),
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label>Vencimento</Label>
                      <Input
                        type="date"
                        value={item.vencimento ?? ''}
                        onChange={(e) =>
                          setPrevia({
                            ...previa,
                            itens: previa.itens.map((i) =>
                              i.id === item.id
                                ? { ...i, vencimento: e.target.value || undefined }
                                : i,
                            ),
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label>Situação</Label>
                      <Select
                        value={item.situacao}
                        onChange={(e) =>
                          setPrevia({
                            ...previa,
                            itens: previa.itens.map((i) =>
                              i.id === item.id
                                ? { ...i, situacao: e.target.value as SituacaoItemCredito }
                                : i,
                            ),
                          })
                        }
                      >
                        {Object.entries(ROTULO_SITUACAO_CREDITO).map(([valor, rotulo]) => (
                          <option key={valor} value={valor}>
                            {rotulo}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="mt-2 pl-6">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setPrevia({
                          ...previa,
                          itens: previa.itens.filter((i) => i.id !== item.id),
                        })
                      }
                    >
                      Tirar da prévia
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={confirmarPrevia} disabled={!estado}>
              Confirmar e salvar retrato de {titular}
            </Button>
            <Button variant="secondary" onClick={() => setPrevia(null)}>
              Descartar prévia
            </Button>
          </div>
        </Card>
      )}

      <Card>
        <h3 className="font-display text-lg font-semibold text-ink">Retratos salvos</h3>
        {visiveis.length === 0 ? (
          <p className="mt-1 text-sm text-ink-secondary">
            Nenhum retrato ainda. Depois da primeira importação, esta tela mostra score, histórico e alertas sem você precisar entrar na Serasa/Registrato toda hora.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {[...visiveis]
              .sort((a, b) => b.dataReferencia.localeCompare(a.dataReferencia))
              .map((retrato) => {
                const podeMexer = !retrato.donoLoginId || retrato.donoLoginId === usuario?.id
                return (
                  <li key={retrato.id} className="py-3">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                      {ROTULO_FONTE_CREDITO[retrato.fonte]} · {retrato.titular} ·{' '}
                      {formatDataCurta(retrato.dataReferencia)}
                      <Selo tom={retrato.visibilidade === 'privado' ? 'neutro' : 'warn'}>
                        {retrato.visibilidade === 'privado' ? 'privado' : 'família'}
                      </Selo>
                      {retrato.score && <Selo tom="neutro">score {retrato.score.valor}</Selo>}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {retrato.itens.length} dívida(s) no retrato
                      {retrato.itens.length
                        ? `: ${retrato.itens.map((i) => `${i.credor} ${formatBRL(i.valor)} (${ROTULO_SITUACAO_CREDITO[i.situacao]})`).join(' · ')}`
                        : ''}
                    </p>
                    {podeMexer && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button variant="secondary" onClick={() => alternarVisibilidade(retrato)}>
                          {retrato.visibilidade === 'privado'
                            ? 'Mostrar para a família nesta conta'
                            : 'Voltar a ser só meu'}
                        </Button>
                        <Button variant="danger" onClick={() => apagarRetrato(retrato)}>
                          Apagar retrato
                        </Button>
                      </div>
                    )}
                  </li>
                )
              })}
          </ul>
        )}
        <p className="mt-3 text-sm text-ink-secondary">
          Achou dívida que o app não conhecia? Cadastre no{' '}
          <Link to="/planejador-dividas" className="font-semibold text-accent hover:underline">
            Planejador de dívidas
          </Link>{' '}
          para ela entrar no plano de quitação — o retrato sozinho não cria dívida nem lançamento.
        </p>
      </Card>

      {!simples && (
        <details className="rounded-3xl border border-hairline bg-surface p-5">
          <summary className="cursor-pointer text-sm font-semibold text-ink">
            Detalhes técnicos e limites
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
            <li>Sem senha, sem scraping, sem endpoint privado: só arquivo/texto/foto que você traz do canal oficial.</li>
            <li>PDF e foto são lidos no aparelho. PDF escaneado/protegido ou foto ruim podem falhar — aí o caminho é colar o texto ou informar à mão.</li>
            <li>CPF, CNPJ, e-mail e telefone são removidos do texto antes da leitura e nunca são guardados. O arquivo também não é guardado.</li>
            <li>O retrato fica na estrutura sincronizável de preferências do usuário, que no banco é só do dono do login; família e consultor não leem retrato privado.</li>
            <li>“Família” mostra nesta conta/aparelho. Enviar o retrato para o aparelho de outra pessoa exigiria uma tabela própria com permissão por pessoa — não é feito aqui para não abrir dado de crédito sem essa proteção.</li>
            <li>Score e dívidas são o retrato da data do relatório, não tempo real. Confira sempre no canal oficial antes de negociar ou pagar.</li>
          </ul>
        </details>
      )}
      {simples && (
        <p className="text-xs text-ink-muted">
          Segurança em resumo: sem senha da Serasa/Registrato, leitura no aparelho, documento removido e retrato privado por padrão.
        </p>
      )}
    </div>
  )
}
