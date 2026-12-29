import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import { encontrarDuplicata } from '../domain/conciliacao'
import { normalizarTexto } from '../domain/importacao'
import {
  impressaoDigitalLinha,
  nomesDeCategoriaDoArquivo,
  nomesDeContaDoArquivo,
  sugerirCategoriaParaNome,
  sugerirContaParaNome,
  tipoContaProvavel,
  type ArquivoAppAnalisado,
  type LinhaImportacaoApp,
} from '../domain/importacaoApps'
import { privadoDeLancamento } from '../domain/casalFamilia'
import { titularesDisponiveis } from '../domain/reports'
import { formatBRL, formatDataCurta } from '../domain/format'
import { Button, Card, FormError, Label, Select } from './ui'

/**
 * Prévia de importação do Mobills/Organizze/planilha: mapear cada
 * conta/cartão e categoria do arquivo para o que já existe aqui (ou
 * criar), conferir duplicados e só gravar depois de confirmar.
 * Nada entra sem confirmação; linha repetida no arquivo e duplicado
 * certo já vêm desmarcados.
 */

type Escolha = number | 'nova' | 0

interface LinhaPrevia extends LinhaImportacaoApp {
  incluir: boolean
  duplicado: string | null
  repetidaNoArquivo: boolean
}

const LIMITE_LINHAS_TELA = 120

export function ImportacaoApps({
  analise,
  nomeArquivo,
  onConcluir,
  onCancelar,
}: {
  analise: ArquivoAppAnalisado
  nomeArquivo: string
  onConcluir: (resumo: string) => void
  onCancelar: () => void
}) {
  const { usuario } = useAuthNuvem()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentosExistentes = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const titulares = titularesDisponiveis(contas ?? [], lancamentosExistentes ?? [], titularesCadastrados ?? [])

  const nomesConta = useMemo(() => nomesDeContaDoArquivo(analise.linhas), [analise])
  const nomesCategoria = useMemo(() => nomesDeCategoriaDoArquivo(analise.linhas), [analise])

  const [mapaContas, setMapaContas] = useState<Record<string, Escolha>>({})
  const [mapaCategorias, setMapaCategorias] = useState<Record<string, Escolha>>({})
  const [contaPadraoId, setContaPadraoId] = useState(0)
  const [categoriaDespesaPadraoId, setCategoriaDespesaPadraoId] = useState(0)
  const [categoriaReceitaPadraoId, setCategoriaReceitaPadraoId] = useState(0)
  const [titular, setTitular] = useState('')
  const [privado, setPrivado] = useState(false)
  const [desmarcadas, setDesmarcadas] = useState<Set<number>>(new Set())
  const [marcadasForcadas, setMarcadasForcadas] = useState<Set<number>>(new Set())
  const [erro, setErro] = useState<string | null>(null)
  const [importando, setImportando] = useState(false)

  const contasAtivas = (contas ?? []).filter((c) => !c.arquivada)

  function escolhaConta(nome: string, ehCartao: boolean): Escolha {
    const chave = normalizarTexto(nome)
    if (chave in mapaContas) return mapaContas[chave]
    return sugerirContaParaNome(nome, ehCartao, contas ?? []) ?? 'nova'
  }

  function escolhaCategoria(nome: string, tipo: 'receita' | 'despesa'): Escolha {
    const chave = `${tipo}|${normalizarTexto(nome)}`
    if (chave in mapaCategorias) return mapaCategorias[chave]
    return sugerirCategoriaParaNome(nome, tipo, categorias ?? []) ?? 'nova'
  }

  // Prévia com duplicados: repetida no arquivo, já lançada (realizado
  // parecido na mesma conta mapeada) ou prevista igual já existente.
  const previas: LinhaPrevia[] = useMemo(() => {
    const impressoes = new Set<string>()
    const usados = new Set<number>()
    return analise.linhas.map((linha) => {
      const impressao = impressaoDigitalLinha(linha)
      const repetidaNoArquivo = impressoes.has(impressao)
      impressoes.add(impressao)

      let duplicado: string | null = repetidaNoArquivo
        ? 'esta linha se repete dentro do próprio arquivo'
        : null
      if (!duplicado && linha.tipo !== 'transferencia' && lancamentosExistentes) {
        const nomeConta = linha.cartaoNome || linha.contaNome
        const escolha = nomeConta ? escolhaConta(nomeConta, !!linha.cartaoNome) : contaPadraoId
        const contaId = typeof escolha === 'number' && escolha > 0 ? escolha : null
        if (contaId) {
          const daConta = lancamentosExistentes.filter((l) => l.contaId === contaId)
          if (linha.status === 'realizado') {
            const achada = encontrarDuplicata(
              { data: linha.data, descricao: linha.descricao, valor: linha.valor },
              daConta.filter((l) => l.status === 'realizado'),
              usados,
            )
            if (achada) {
              usados.add(achada.lancamento.id!)
              duplicado = achada.motivo
            }
          } else {
            const previstaIgual = daConta.find(
              (l) =>
                l.status === 'previsto' &&
                l.tipo === linha.tipo &&
                l.data === linha.data &&
                Math.abs(l.valor - Math.abs(linha.valor)) < 0.01 &&
                normalizarTexto(l.descricao) === normalizarTexto(linha.descricao),
            )
            if (previstaIgual) duplicado = `já existe prevista: "${previstaIgual.descricao}" de ${formatDataCurta(previstaIgual.data)}`
          }
        }
      }
      const incluirPadrao = !duplicado
      return {
        ...linha,
        repetidaNoArquivo,
        duplicado,
        incluir: marcadasForcadas.has(linha.chave)
          ? true
          : desmarcadas.has(linha.chave)
            ? false
            : incluirPadrao,
      }
    })
    // escolhaConta depende de mapaContas/contas: recalcular quando mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analise, lancamentosExistentes, mapaContas, contas, contaPadraoId, desmarcadas, marcadasForcadas])

  const marcadas = previas.filter((l) => l.incluir)
  const duplicadas = previas.filter((l) => l.duplicado)
  const totalSaiu = marcadas.filter((l) => l.valor < 0).reduce((a, l) => a + Math.abs(l.valor), 0)
  const totalEntrou = marcadas.filter((l) => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0)
  const semContaNoArquivo = analise.linhas.some((l) => !l.contaNome && !l.cartaoNome)
  const semCategoriaNoArquivo = analise.linhas.some((l) => l.tipo !== 'transferencia' && !l.categoriaNome)

  function alternarLinha(linha: LinhaPrevia) {
    if (linha.incluir) {
      setDesmarcadas((atual) => new Set(atual).add(linha.chave))
      setMarcadasForcadas((atual) => {
        const novo = new Set(atual)
        novo.delete(linha.chave)
        return novo
      })
    } else {
      setMarcadasForcadas((atual) => new Set(atual).add(linha.chave))
      setDesmarcadas((atual) => {
        const novo = new Set(atual)
        novo.delete(linha.chave)
        return novo
      })
    }
  }

  async function confirmar() {
    setErro(null)
    if (marcadas.length === 0) return setErro('Nada marcado para importar.')
    if (semContaNoArquivo && marcadas.some((l) => !l.contaNome && !l.cartaoNome) && !contaPadraoId) {
      return setErro('Algumas linhas não trazem conta: escolha a conta padrão no mapeamento.')
    }
    const transferenciaSemDestino = marcadas.find(
      (l) => l.tipo === 'transferencia' && !l.contaDestinoNome,
    )
    if (transferenciaSemDestino) {
      return setErro(
        `A transferência "${transferenciaSemDestino.descricao}" não traz conta de destino no arquivo. Desmarque ela ou lance na mão depois.`,
      )
    }

    setImportando(true)
    try {
      let criadasContas = 0
      let criadasCategorias = 0
      await db.transaction(
        'rw',
        [db.contas, db.categorias, db.lancamentos, db.auditoria],
        async () => {
          // 1) Contas/cartões novos do mapeamento.
          const contaIdPorNome = new Map<string, number>()
          for (const item of nomesConta) {
            const escolha = escolhaConta(item.nome, item.ehCartao)
            if (escolha === 'nova') {
              const id = await db.contas.add({
                nome: item.nome,
                tipo: tipoContaProvavel(item.nome, item.ehCartao),
                saldoInicial: 0,
                cor: '#64748b',
                ...(titular ? { titular } : {}),
                ...(privado && usuario?.id ? { privadoDe: usuario.id } : {}),
              })
              if (id == null) throw new Error('Não foi possível criar a conta importada.')
              contaIdPorNome.set(normalizarTexto(item.nome), id)
              criadasContas++
            } else if (typeof escolha === 'number' && escolha > 0) {
              contaIdPorNome.set(normalizarTexto(item.nome), escolha)
            }
          }
          // 2) Categorias novas do mapeamento.
          const categoriaIdPorNome = new Map<string, number>()
          const ordemBase = Math.max(0, ...(categorias ?? []).map((c) => c.ordem))
          let ordem = ordemBase
          for (const item of nomesCategoria) {
            const escolha = escolhaCategoria(item.nome, item.tipo)
            const chave = `${item.tipo}|${normalizarTexto(item.nome)}`
            if (escolha === 'nova') {
              const id = await db.categorias.add({
                nome: item.nome,
                tipo: item.tipo,
                grupo: 'Importado',
                cor: '#64748b',
                ordem: ++ordem,
              })
              if (id == null) throw new Error('Não foi possível criar a categoria importada.')
              categoriaIdPorNome.set(chave, id)
              criadasCategorias++
            } else if (typeof escolha === 'number' && escolha > 0) {
              categoriaIdPorNome.set(chave, escolha)
            }
          }
          // 3) Lançamentos marcados.
          const contasAgora = await db.contas.toArray()
          const novos = marcadas.map((linha) => {
            const nomeConta = linha.cartaoNome || linha.contaNome
            const contaId = nomeConta
              ? contaIdPorNome.get(normalizarTexto(nomeConta))!
              : contaPadraoId
            const contaDestinoId =
              linha.tipo === 'transferencia'
                ? contaIdPorNome.get(normalizarTexto(linha.contaDestinoNome))
                : undefined
            const categoriaId =
              linha.tipo === 'transferencia'
                ? undefined
                : linha.categoriaNome
                  ? categoriaIdPorNome.get(
                      `${linha.tipo}|${normalizarTexto(linha.categoriaNome)}`,
                    )
                  : linha.tipo === 'receita'
                    ? categoriaReceitaPadraoId || undefined
                    : categoriaDespesaPadraoId || undefined
            const privadoDe =
              privado && usuario?.id
                ? usuario.id
                : privadoDeLancamento(contasAgora, { contaId, contaDestinoId })
            return {
              data: linha.data,
              descricao: linha.descricao,
              valor: Math.abs(linha.valor),
              tipo: linha.tipo,
              ...(categoriaId ? { categoriaId } : {}),
              contaId,
              ...(contaDestinoId ? { contaDestinoId } : {}),
              status: linha.status,
              observacao: [
                `Importado do ${analise.rotuloOrigem} (${nomeArquivo})`,
                linha.observacao,
              ]
                .filter(Boolean)
                .join(' · '),
              ...(titular ? { titular } : {}),
              ...(privadoDe ? { privadoDe } : {}),
              ...(linha.tags.length > 0 ? { tags: linha.tags } : {}),
            }
          })
          const semCategoria = novos.find((l) => l.tipo !== 'transferencia' && !l.categoriaId)
          if (semCategoria) {
            throw new Error(
              `A linha "${semCategoria.descricao}" ficou sem categoria: escolha a categoria padrão no mapeamento.`,
            )
          }
          await db.lancamentos.bulkAdd(novos)
        },
      )
      onConcluir(
        `Pronto: entraram ${marcadas.length} lançamentos do ${analise.rotuloOrigem}` +
          (criadasContas > 0 ? `, ${criadasContas} conta(s)/cartão(ões) criado(s)` : '') +
          (criadasCategorias > 0 ? `, ${criadasCategorias} categoria(s) criada(s)` : '') +
          (duplicadas.length > 0 ? `. ${duplicadas.length} duplicado(s) ficaram de fora.` : '.'),
      )
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui importar. Nada foi gravado; tente de novo.')
    } finally {
      setImportando(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <h3 className="text-sm font-semibold text-ink">
          Arquivo do {analise.rotuloOrigem}: {nomeArquivo}
        </h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Achei {analise.linhas.length} lançamentos. Confira para onde vai cada conta, cartão e
          categoria, veja a prévia e confirme — nada entra antes disso.
        </p>
        {analise.ignoradas.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm font-medium text-[var(--c-warn)]">
              {analise.ignoradas.length} linha(s) não deu para ler (ficam de fora)
            </summary>
            <ul className="mt-1 space-y-1 text-xs text-ink-secondary">
              {analise.ignoradas.slice(0, 20).map((i) => (
                <li key={i.linha}>Linha {i.linha}: {i.motivo} — {i.conteudo}</li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card>
        <h3 className="mb-3 text-sm font-semibold text-ink">1. Contas e cartões do arquivo</h3>
        <div className="space-y-3">
          {nomesConta.map((item) => (
            <div key={item.nome} className="grid grid-cols-1 gap-1 sm:grid-cols-2 sm:items-center">
              <Label>
                {item.nome} {item.ehCartao ? '(cartão)' : ''} · {item.quantidade} lançamento(s)
              </Label>
              <Select
                value={String(escolhaConta(item.nome, item.ehCartao))}
                onChange={(e) =>
                  setMapaContas((atual) => ({
                    ...atual,
                    [normalizarTexto(item.nome)]:
                      e.target.value === 'nova' ? 'nova' : Number(e.target.value),
                  }))
                }
                aria-label={`Destino de ${item.nome}`}
              >
                <option value="nova">Criar {item.ehCartao ? 'cartão' : 'conta'} “{item.nome}”</option>
                {contasAtivas
                  .filter((c) => (item.ehCartao ? c.tipo === 'cartao' : c.tipo !== 'cartao'))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      Usar {c.nome}
                    </option>
                  ))}
              </Select>
            </div>
          ))}
          {semContaNoArquivo && (
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 sm:items-center">
              <Label>Linhas sem conta no arquivo vão para</Label>
              <Select value={contaPadraoId || ''} onChange={(e) => setContaPadraoId(Number(e.target.value))} aria-label="Conta padrão">
                <option value="">Selecione a conta</option>
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </Select>
            </div>
          )}
        </div>

        <h3 className="mb-3 mt-6 text-sm font-semibold text-ink">2. Categorias do arquivo</h3>
        <div className="space-y-3">
          {nomesCategoria.map((item) => (
            <div key={`${item.tipo}|${item.nome}`} className="grid grid-cols-1 gap-1 sm:grid-cols-2 sm:items-center">
              <Label>
                {item.nome} ({item.tipo === 'receita' ? 'receita' : 'despesa'}) · {item.quantidade}
              </Label>
              <Select
                value={String(escolhaCategoria(item.nome, item.tipo))}
                onChange={(e) =>
                  setMapaCategorias((atual) => ({
                    ...atual,
                    [`${item.tipo}|${normalizarTexto(item.nome)}`]:
                      e.target.value === 'nova' ? 'nova' : Number(e.target.value),
                  }))
                }
                aria-label={`Destino da categoria ${item.nome}`}
              >
                <option value="nova">Criar categoria “{item.nome}”</option>
                {(categorias ?? [])
                  .filter((c) => c.tipo === item.tipo)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      Usar {c.grupo} · {c.nome}
                    </option>
                  ))}
              </Select>
            </div>
          ))}
          {semCategoriaNoArquivo && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label>Despesas sem categoria vão para</Label>
                <Select value={categoriaDespesaPadraoId || ''} onChange={(e) => setCategoriaDespesaPadraoId(Number(e.target.value))} aria-label="Categoria padrão de despesa">
                  <option value="">Selecione</option>
                  {(categorias ?? []).filter((c) => c.tipo === 'despesa').map((c) => (
                    <option key={c.id} value={c.id}>{c.grupo} · {c.nome}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Receitas sem categoria vão para</Label>
                <Select value={categoriaReceitaPadraoId || ''} onChange={(e) => setCategoriaReceitaPadraoId(Number(e.target.value))} aria-label="Categoria padrão de receita">
                  <option value="">Selecione</option>
                  {(categorias ?? []).filter((c) => c.tipo === 'receita').map((c) => (
                    <option key={c.id} value={c.id}>{c.grupo} · {c.nome}</option>
                  ))}
                </Select>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {titulares.length > 0 && (
            <div>
              <Label>Titular destes lançamentos</Label>
              <Select value={titular} onChange={(e) => setTitular(e.target.value)} aria-label="Titular">
                <option value="">Casal</option>
                {titulares.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </div>
          )}
          {usuario?.id && (
            <label className="flex items-center gap-2 self-end text-sm text-ink">
              <input type="checkbox" checked={privado} onChange={(e) => setPrivado(e.target.checked)} className="h-5 w-5" />
              Só meu (privado): família e consultor não veem
            </label>
          )}
        </div>
      </Card>

      <Card className="p-0">
        <div className="px-5 py-4">
          <h3 className="text-sm font-semibold text-ink">3. Prévia ({marcadas.length} marcados)</h3>
          <p className="mt-1 text-sm text-ink-secondary" aria-live="polite">
            Entrou {formatBRL(totalEntrou)} · Saiu {formatBRL(totalSaiu)}
            {duplicadas.length > 0 && <> · {duplicadas.length} duplicado(s) desmarcado(s)</>}
          </p>
        </div>
        <ul className="divide-y divide-hairline border-t border-hairline">
          {previas.slice(0, LIMITE_LINHAS_TELA).map((linha) => (
            <li key={linha.chave} className={clsx('px-4 py-3', !linha.incluir && 'opacity-50')}>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={linha.incluir}
                  onChange={() => alternarLinha(linha)}
                  className="mt-1 h-5 w-5 shrink-0"
                  aria-label={`Importar ${linha.descricao}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{linha.descricao}</p>
                  <p className="text-xs text-ink-secondary">
                    {formatDataCurta(linha.data)} · {linha.cartaoNome || linha.contaNome || 'sem conta'}
                    {linha.categoriaNome && <> · {linha.categoriaNome}</>}
                    {linha.status === 'previsto' && <> · previsto</>}
                    {linha.tipo === 'transferencia' && <> · transferência{linha.contaDestinoNome ? ` para ${linha.contaDestinoNome}` : ' (sem destino no arquivo)'}</>}
                  </p>
                  {linha.duplicado && (
                    <span className="mt-1 inline-block rounded-full bg-[var(--c-warn-soft)] px-2 py-0.5 text-xs font-medium text-[var(--c-warn)]">
                      duplicado: {linha.duplicado}
                    </span>
                  )}
                </div>
                <span className={clsx('shrink-0 text-sm font-semibold tabular-nums', linha.valor < 0 ? 'text-[var(--c-bad)]' : 'text-[var(--c-good)]')}>
                  {formatBRL(linha.valor)}
                </span>
              </div>
            </li>
          ))}
        </ul>
        {previas.length > LIMITE_LINHAS_TELA && (
          <p className="px-5 py-3 text-xs text-ink-secondary">
            Mostrando as primeiras {LIMITE_LINHAS_TELA} de {previas.length} linhas; os totais e a
            confirmação valem para todas as marcadas.
          </p>
        )}
      </Card>

      <div className="space-y-2">
        <FormError>{erro}</FormError>
        <div className="flex flex-wrap gap-2">
          <Button onClick={confirmar} disabled={importando || marcadas.length === 0} className="flex-1 py-3 text-base sm:text-sm">
            {importando ? 'Importando…' : `Confirmar importação (${marcadas.length})`}
          </Button>
          <Button variant="secondary" onClick={onCancelar} disabled={importando}>
            Voltar
          </Button>
        </div>
      </div>
    </div>
  )
}
