import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import {
  detectarModoFoto,
  diaFotoParaRegistro,
  interpretarFotoLista,
  interpretarFotoPonto,
  type DiaFotoPonto,
  type ItemFotoLista,
  type LinhaOcr,
  type ModoFoto,
} from '../domain/fotoCaderno'
import { titularesDisponiveis } from '../domain/reports'
import { formatBRL } from '../domain/format'
import { motorOcr } from '../ocr/motorOcr'
import { Button, FormError, Input, Label, Select } from './ui'
import { useRede } from './estadoOfflineUtil'
import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Foto do caderno/comprovante e do cartão de ponto (botão + → Foto).
 *
 * Tira/escolhe a foto, o OCR lê no aparelho (Tesseract português) e
 * tudo fica pré-preparado para aprovar: lista do caderno vira contas
 * a pagar/receitas previstas editáveis linha a linha; cartão de ponto
 * vira dias editáveis para Meu trabalho, sem duplicar dia já lançado.
 * Nada entra sem aprovar. Letra à mão pode errar: confiança por linha,
 * duvidoso destacado, texto bruto visível/editável e reprocessar.
 */

interface ItemEditavel extends ItemFotoLista {
  incluir: boolean
  valorTexto: string
  categoriaId: number
  titular: string
}

interface DiaEditavel extends DiaFotoPonto {
  incluir: boolean
  jaLancado: boolean
}

function valorParaTexto(valor: number): string {
  return valor.toFixed(2).replace('.', ',')
}

function textoParaValor(texto: string): number {
  const numero = Number(texto.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(numero) ? numero : 0
}

export function FotoCaderno({
  onSucesso,
  arquivoInicial,
}: {
  onSucesso?: () => void
  /** Foto vinda do compartilhamento: entra na leitura/ prévia, sem gravar. */
  arquivoInicial?: File | null
}) {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const pontoRegistros = useLiveQuery(() => db.pontoRegistros.toArray(), [])

  const contasAtivas = (contas ?? []).filter((c) => !c.arquivada)
  const titulares = titularesDisponiveis(contas ?? [], lancamentos ?? [], titularesCadastrados ?? [])

  const inputRef = useRef<HTMLInputElement>(null)
  const [fotoUrl, setFotoUrl] = useState<string | null>(null)
  const [lendo, setLendo] = useState(false)
  const [progresso, setProgresso] = useState(0)
  const [etapa, setEtapa] = useState('')
  const [textoBruto, setTextoBruto] = useState('')
  const [linhasOcr, setLinhasOcr] = useState<LinhaOcr[]>([])
  const [modo, setModo] = useState<ModoFoto>('lista')
  const [itens, setItens] = useState<ItemEditavel[]>([])
  const [dias, setDias] = useState<DiaEditavel[]>([])
  const [contaId, setContaId] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [mostrarTexto, setMostrarTexto] = useState(false)
  const online = useRede()

  const contaPadrao = contaId || contasAtivas[0]?.id || 0

  function processar(linhas: LinhaOcr[], modoForcado?: ModoFoto) {
    const modoFinal = modoForcado ?? detectarModoFoto(linhas)
    setModo(modoFinal)
    if (modoFinal === 'lista') {
      const resultado = interpretarFotoLista(linhas, {
        categorias: categorias ?? [],
        regras: regras ?? [],
      })
      setItens(
        resultado.itens.map((item) => ({
          ...item,
          incluir: true,
          valorTexto: valorParaTexto(item.valor),
          categoriaId: item.categoriaSugeridaId ?? 0,
          titular: '',
        })),
      )
      setDias([])
    } else {
      const resultado = interpretarFotoPonto(linhas)
      const datasLancadas = new Set((pontoRegistros ?? []).map((r) => r.data))
      setDias(
        resultado.dias.map((dia) => ({
          ...dia,
          jaLancado: datasLancadas.has(dia.data),
          incluir: !datasLancadas.has(dia.data),
        })),
      )
      setItens([])
    }
  }

  async function aoEscolherFoto(arquivo: File) {
    setErro(null)
    setSucesso(null)
    setLendo(true)
    setProgresso(0)
    setEtapa('preparando a foto')
    if (fotoUrl) URL.revokeObjectURL(fotoUrl)
    setFotoUrl(URL.createObjectURL(arquivo))
    try {
      const resultado = await motorOcr.reconhecer(arquivo, (p, status) => {
        setProgresso(Math.round(p * 100))
        setEtapa(status)
      })
      setTextoBruto(resultado.texto.trim())
      setLinhasOcr(resultado.linhas)
      if (resultado.linhas.length === 0) {
        setErro(
          'Não consegui ler texto nessa foto. Tente de novo com mais luz, foto reta e perto do papel — ou escreva o texto abaixo e toque em Reprocessar.',
        )
        setItens([])
        setDias([])
      } else {
        processar(resultado.linhas)
      }
    } catch {
      setErro(
        'A leitura da foto falhou neste aparelho. Na web, a primeira leitura baixa o leitor do próprio site (precisa de internet uma vez; depois funciona offline). Confira a conexão e tente de novo, ou escreva o texto abaixo e toque em Reprocessar.',
      )
    } finally {
      setLendo(false)
    }
  }

  // Foto compartilhada de outro app: lê uma vez e cai na mesma prévia.
  const arquivoInicialLido = useRef<File | null>(null)
  useEffect(() => {
    if (arquivoInicial && arquivoInicialLido.current !== arquivoInicial && !demonstracaoAtiva()) {
      arquivoInicialLido.current = arquivoInicial
      void aoEscolherFoto(arquivoInicial)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivoInicial])

  function reprocessar() {
    const linhas = textoBruto
      .split('\n')
      .map((texto) => texto.trim())
      .filter(Boolean)
      .map((texto) => {
        const original = linhasOcr.find((l) => l.texto === texto)
        return { texto, confianca: original?.confianca ?? null }
      })
    setLinhasOcr(linhas)
    processar(linhas, modo)
    setSucesso(null)
    setErro(linhas.length === 0 ? 'Escreva ou cole o texto da foto para reprocessar.' : null)
  }

  const totalDespesas = useMemo(
    () =>
      itens
        .filter((i) => i.incluir && i.tipo === 'despesa')
        .reduce((soma, i) => soma + textoParaValor(i.valorTexto), 0),
    [itens],
  )
  const totalReceitas = useMemo(
    () =>
      itens
        .filter((i) => i.incluir && i.tipo === 'receita')
        .reduce((soma, i) => soma + textoParaValor(i.valorTexto), 0),
    [itens],
  )
  const incluidos = itens.filter((i) => i.incluir).length
  const diasIncluidos = dias.filter((d) => d.incluir).length

  async function confirmarLista() {
    const escolhidos = itens.filter((i) => i.incluir)
    if (escolhidos.length === 0) return setErro('Marque pelo menos uma linha para lançar.')
    if (!contaPadrao) return setErro('Cadastre uma conta primeiro para receber os lançamentos.')
    const invalido = escolhidos.find(
      (i) => !i.descricao.trim() || textoParaValor(i.valorTexto) <= 0 || !i.data || !i.categoriaId,
    )
    if (invalido) {
      return setErro(`Confira a linha "${invalido.linhaOriginal}": descrição, valor, data e categoria são obrigatórios.`)
    }
    setSalvando(true)
    setErro(null)
    try {
      await db.lancamentos.bulkAdd(
        escolhidos.map((item) => ({
          data: item.data,
          descricao: item.descricao.trim(),
          valor: textoParaValor(item.valorTexto),
          tipo: item.tipo,
          categoriaId: item.categoriaId,
          contaId: contaPadrao,
          status: 'previsto' as const,
          titular: item.titular || undefined,
          observacao: 'Lançado pela foto do caderno',
          tags: ['foto-caderno'],
        })),
      )
      setSucesso(
        `${escolhidos.length} lançamento(s) previsto(s) criado(s): ${formatBRL(totalDespesas)} a pagar` +
          (totalReceitas > 0 ? ` e ${formatBRL(totalReceitas)} a receber.` : '.'),
      )
      setItens([])
      onSucesso?.()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível lançar agora.')
    } finally {
      setSalvando(false)
    }
  }

  async function confirmarPonto() {
    const escolhidos = dias.filter((d) => d.incluir)
    if (escolhidos.length === 0) return setErro('Marque pelo menos um dia para lançar.')
    setSalvando(true)
    setErro(null)
    try {
      // Sem duplicar: dia que já existe em Meu trabalho é pulado,
      // mesmo se a prévia foi montada antes dele ser lançado.
      const empresas = await db.empresasTrabalho.toArray()
      const empresaAtual = empresas.find((e) => e.atual) ?? empresas[0]
      const existentes = new Set(
        (await db.pontoRegistros.toArray())
          .filter((r) => (r.empresaId ?? empresaAtual?.id) === empresaAtual?.id)
          .map((r) => r.data),
      )
      const novos = escolhidos.filter((d) => !existentes.has(d.data))
      if (novos.length > 0) {
        await db.pontoRegistros.bulkAdd(
          novos.map((d) => ({ ...diaFotoParaRegistro(d), empresaId: empresaAtual?.id })),
        )
      }
      const pulados = escolhidos.length - novos.length
      setSucesso(
        `${novos.length} dia(s) lançado(s) em Meu trabalho` +
          (pulados > 0 ? `; ${pulados} já estava(m) lançado(s) e foi(ram) pulado(s), sem duplicar.` : '.'),
      )
      setDias([])
      onSucesso?.()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível lançar os dias agora.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-secondary">
        Fotografe a anotação do caderno, um comprovante ou o{' '}
        <strong>cartão de ponto</strong>: o app lê no aparelho e deixa tudo pré-preparado para você
        aprovar linha a linha. <strong>Nada entra sem aprovar.</strong> Letra à mão pode errar —
        confira as linhas destacadas.
      </p>
      <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-secondary">
        {demonstracaoAtiva()
          ? 'Na demonstração, foto real fica desligada para não misturar com a família fictícia. Escreva o texto abaixo para ver como a leitura organiza as linhas.'
          : online
          ? 'A foto é lida neste aparelho e não sai daqui. Só na primeira leitura o app baixa o leitor em português (precisa de internet uma vez); depois ele fica guardado e lê sem internet.'
          : 'Sem internet: se o leitor já foi baixado uma vez, a foto lê aqui mesmo. Se ainda não foi, escreva ou cole o texto abaixo — funciona igual, sem foto.'}
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const arquivo = e.target.files?.[0]
          e.target.value = ''
          if (arquivo) void aoEscolherFoto(arquivo)
        }}
      />
      <Button onClick={() => inputRef.current?.click()} disabled={lendo || demonstracaoAtiva()} className="w-full py-3">
        {demonstracaoAtiva() ? 'Foto desligada na demonstração' : lendo ? `Lendo a foto… ${progresso}%` : fotoUrl ? 'Tirar outra foto' : 'Tirar foto ou escolher da galeria'}
      </Button>
      {!mostrarTexto && !textoBruto && (
        <Button variant="secondary" onClick={() => setMostrarTexto(true)} className="w-full py-3">
          Escrever o texto sem foto
        </Button>
      )}
      {lendo && (
        <p className="text-xs text-ink-muted" aria-live="polite">
          {etapa || 'lendo'} — na primeira vez o leitor é baixado e pode demorar um pouco.
        </p>
      )}
      {fotoUrl && (
        <img src={fotoUrl} alt="Foto enviada para leitura" className="max-h-56 w-full rounded-2xl object-contain" />
      )}

      {(mostrarTexto || textoBruto || itens.length > 0 || dias.length > 0) && (
        <>
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Tipo de foto">
            {(
              [
                ['lista', 'Lista / caderno'],
                ['ponto', 'Cartão de ponto'],
              ] as const
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                role="tab"
                aria-selected={modo === valor}
                onClick={() => processar(linhasOcr, valor)}
                className={
                  modo === valor
                    ? 'rounded-xl bg-gradient-to-b from-accent to-accent-hover px-3 py-2 text-sm font-semibold text-white shadow'
                    : 'rounded-xl px-3 py-2 text-sm font-semibold text-ink-secondary hover:text-ink'
                }
              >
                {rotulo}
              </button>
            ))}
          </div>

          <details open={mostrarTexto && !textoBruto}>
            <summary className="cursor-pointer text-sm font-medium text-accent">
              Texto da foto ou escrito por você (dá para corrigir e reprocessar)
            </summary>
            <textarea
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
              rows={8}
              value={textoBruto}
              onChange={(e) => setTextoBruto(e.target.value)}
              aria-label="Texto lido na foto"
            />
            <Button variant="secondary" onClick={reprocessar} className="mt-2">
              Reprocessar texto
            </Button>
          </details>
        </>
      )}

      {modo === 'lista' && itens.length > 0 && (
        <>
          <div>
            <Label>Conta dos lançamentos</Label>
            <Select value={contaPadrao} onChange={(e) => setContaId(Number(e.target.value))}>
              {contasAtivas.map((conta) => (
                <option key={conta.id} value={conta.id}>
                  {conta.nome}
                  {conta.titular ? ` (${conta.titular})` : ''}
                </option>
              ))}
            </Select>
          </div>
          <ul className="space-y-3">
            {itens.map((item, indice) => (
              <li
                key={`${item.linhaOriginal}-${indice}`}
                className={
                  item.duvidoso
                    ? 'rounded-2xl border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-800 dark:bg-amber-950/30'
                    : 'rounded-2xl border border-hairline p-3'
                }
              >
                <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={item.incluir}
                    onChange={(e) =>
                      setItens(itens.map((i, j) => (j === indice ? { ...i, incluir: e.target.checked } : i)))
                    }
                  />
                  {item.tipo === 'receita' ? 'Receita prevista' : 'Conta a pagar'}
                  {item.confianca != null && (
                    <span className="text-xs font-normal text-ink-muted">
                      leitura {Math.round(item.confianca)}%
                    </span>
                  )}
                </label>
                {item.motivos.length > 0 && (
                  <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                    Confira: {item.motivos.join(' · ')}
                  </p>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <Label>Descrição</Label>
                    <Input
                      value={item.descricao}
                      onChange={(e) =>
                        setItens(itens.map((i, j) => (j === indice ? { ...i, descricao: e.target.value } : i)))
                      }
                    />
                  </div>
                  <div>
                    <Label>Valor (R$)</Label>
                    <Input
                      inputMode="decimal"
                      value={item.valorTexto}
                      onChange={(e) =>
                        setItens(itens.map((i, j) => (j === indice ? { ...i, valorTexto: e.target.value } : i)))
                      }
                    />
                  </div>
                  <div>
                    <Label>Vencimento</Label>
                    <Input
                      type="date"
                      value={item.data}
                      onChange={(e) =>
                        setItens(itens.map((i, j) => (j === indice ? { ...i, data: e.target.value } : i)))
                      }
                    />
                  </div>
                  <div>
                    <Label>Categoria</Label>
                    <Select
                      value={item.categoriaId}
                      onChange={(e) =>
                        setItens(
                          itens.map((i, j) => (j === indice ? { ...i, categoriaId: Number(e.target.value) } : i)),
                        )
                      }
                    >
                      <option value={0}>Escolha…</option>
                      {(categorias ?? [])
                        .filter((c) => c.tipo === item.tipo)
                        .map((categoria) => (
                          <option key={categoria.id} value={categoria.id}>
                            {categoria.grupo} · {categoria.nome}
                          </option>
                        ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Titular</Label>
                    <Select
                      value={item.titular}
                      onChange={(e) =>
                        setItens(itens.map((i, j) => (j === indice ? { ...i, titular: e.target.value } : i)))
                      }
                    >
                      <option value="">Sem titular (Casal)</option>
                      {titulares.map((nome) => (
                        <option key={nome} value={nome}>
                          {nome}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 -mx-1 space-y-2 bg-white/90 px-1 py-3 backdrop-blur-md dark:bg-[#18191a]/90">
            <p className="text-sm font-semibold text-ink" aria-live="polite">
              Total conferido: {formatBRL(totalDespesas)} a pagar
              {totalReceitas > 0 ? ` · ${formatBRL(totalReceitas)} a receber` : ''} ({incluidos}{' '}
              linha(s))
            </p>
            <Button onClick={confirmarLista} disabled={salvando || incluidos === 0} className="w-full py-3">
              {salvando ? 'Lançando…' : `Aprovar e lançar ${incluidos} previsto(s)`}
            </Button>
          </div>
        </>
      )}

      {modo === 'ponto' && dias.length > 0 && (
        <>
          <ul className="space-y-3">
            {dias.map((dia, indice) => (
              <li
                key={`${dia.data}-${indice}`}
                className={
                  dia.duvidoso
                    ? 'rounded-2xl border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-800 dark:bg-amber-950/30'
                    : 'rounded-2xl border border-hairline p-3'
                }
              >
                <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={dia.incluir}
                    disabled={dia.jaLancado}
                    onChange={(e) =>
                      setDias(dias.map((d, j) => (j === indice ? { ...d, incluir: e.target.checked } : d)))
                    }
                  />
                  {dia.data.split('-').reverse().join('/')}
                  {dia.jaLancado && (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-secondary">
                      já lançado — não duplica
                    </span>
                  )}
                  {dia.confianca != null && (
                    <span className="text-xs font-normal text-ink-muted">
                      leitura {Math.round(dia.confianca)}%
                    </span>
                  )}
                </label>
                {dia.motivos.length > 0 && (
                  <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                    Confira: {dia.motivos.join(' · ')}
                  </p>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ['entrada', 'Entrada'],
                      ['saidaAlmoco', 'Saída almoço'],
                      ['voltaAlmoco', 'Volta almoço'],
                      ['saida', 'Saída'],
                    ] as const
                  ).map(([campo, rotulo]) => (
                    <div key={campo}>
                      <Label>{rotulo}</Label>
                      <Input
                        type="time"
                        value={dia[campo] ?? ''}
                        onChange={(e) =>
                          setDias(
                            dias.map((d, j) =>
                              j === indice ? { ...d, [campo]: e.target.value || undefined } : d,
                            ),
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 -mx-1 space-y-2 bg-white/90 px-1 py-3 backdrop-blur-md dark:bg-[#18191a]/90">
            <p className="text-sm font-semibold text-ink" aria-live="polite">
              {diasIncluidos} dia(s) para lançar em Meu trabalho
            </p>
            <Button onClick={confirmarPonto} disabled={salvando || diasIncluidos === 0} className="w-full py-3">
              {salvando ? 'Lançando…' : `Aprovar e lançar ${diasIncluidos} dia(s)`}
            </Button>
          </div>
        </>
      )}

      <FormError>{erro}</FormError>
      {sucesso && (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          {sucesso}
        </p>
      )}
    </div>
  )
}
