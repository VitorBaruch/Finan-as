import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  salvarAtalhosPersonalizados,
  useAtalhosPersonalizados,
} from '../cloud/atalhosLancamento'
import {
  atalhosVisiveis,
  moverAtalho,
  MAX_ATALHOS,
  type AtalhoPersonalizado,
  type EscopoAtalho,
} from '../domain/atalhosLancamento'
import { titularesDisponiveis } from '../domain/reports'
import { formatBRL } from '../domain/format'
import { Button, FormError, Input, Label, Select } from './ui'

/**
 * Atalhos de lançamento criados pela pessoa, por pessoa ou para a
 * família toda. Tocar num atalho só preenche a entrada rápida (quem
 * chama recebe em `onAplicar`); nada é lançado sem confirmar.
 * Os automáticos por frequência continuam na entrada rápida.
 */
export function AtalhosPersonalizaveis({
  titularAtual,
  onAplicar,
}: {
  titularAtual?: string
  onAplicar: (atalho: AtalhoPersonalizado) => void
}) {
  const { usuario } = useAuthNuvem()
  const atalhos = useAtalhosPersonalizados()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const titulares = titularesDisponiveis(contas ?? [], lancamentos ?? [], titularesCadastrados ?? [])

  const [gerenciando, setGerenciando] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [valorTexto, setValorTexto] = useState('')
  const [tipo, setTipo] = useState<'despesa' | 'receita'>('despesa')
  const [contaId, setContaId] = useState(0)
  const [categoriaId, setCategoriaId] = useState(0)
  const [escopo, setEscopo] = useState<EscopoAtalho>('familia')
  const [pessoa, setPessoa] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  const lista = atalhos ?? []
  const visiveis = atalhosVisiveis(lista, contas ?? [], {
    titularAtual: titularAtual || null,
    usuarioId: usuario?.id ?? null,
  })
  const gerenciaveis = atalhosVisiveis(lista, contas ?? [], {
    usuarioId: usuario?.id ?? null,
    gerenciando: true,
  })
  const contasAtivas = (contas ?? []).filter((c) => !c.arquivada)
  const categoriasDoTipo = (categorias ?? []).filter((c) => c.tipo === tipo)
  const nomeConta = (id: number) => contas?.find((c) => c.id === id)?.nome ?? 'conta removida'
  const nomeCategoria = (id: number) => categorias?.find((c) => c.id === id)?.nome ?? 'categoria removida'

  function limparFormulario() {
    setEditandoId(null)
    setNome('')
    setDescricao('')
    setValorTexto('')
    setTipo('despesa')
    setContaId(0)
    setCategoriaId(0)
    setEscopo('familia')
    setPessoa('')
    setErro(null)
  }

  function editar(atalho: AtalhoPersonalizado) {
    setEditandoId(atalho.id)
    setNome(atalho.nome)
    setDescricao(atalho.descricao)
    setValorTexto(atalho.valor ? atalho.valor.toFixed(2).replace('.', ',') : '')
    setTipo(atalho.tipo)
    setContaId(atalho.contaId)
    setCategoriaId(atalho.categoriaId)
    setEscopo(atalho.escopo)
    setPessoa(atalho.pessoa ?? '')
    setErro(null)
  }

  async function salvar() {
    setErro(null)
    if (!nome.trim()) return setErro('Dê um nome curto ao atalho (ex.: Mercado).')
    if (!contaId) return setErro('Escolha a conta do atalho.')
    if (!categoriaId) return setErro('Escolha a categoria do atalho.')
    if (escopo === 'pessoa' && !pessoa) return setErro('Escolha de quem é este atalho.')
    const valor = valorTexto.trim()
      ? Number(valorTexto.replace(/\./g, '').replace(',', '.'))
      : undefined
    if (valor !== undefined && (!Number.isFinite(valor) || valor <= 0)) {
      return setErro('Valor típico inválido: deixe vazio para digitar na hora, ou informe um valor.')
    }
    if (!editandoId && lista.length >= MAX_ATALHOS) {
      return setErro(`Limite de ${MAX_ATALHOS} atalhos: apague um antes de criar outro.`)
    }
    const atalho: AtalhoPersonalizado = {
      id: editandoId ?? `atalho-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      nome: nome.trim(),
      descricao: descricao.trim() || nome.trim(),
      ...(valor ? { valor } : {}),
      tipo,
      contaId,
      categoriaId,
      escopo,
      ...(escopo === 'pessoa' ? { pessoa } : {}),
      ordem: editandoId
        ? (lista.find((a) => a.id === editandoId)?.ordem ?? lista.length)
        : lista.length,
    }
    const novaLista = editandoId
      ? lista.map((a) => (a.id === editandoId ? atalho : a))
      : [...lista, atalho]
    await salvarAtalhosPersonalizados(novaLista)
    limparFormulario()
  }

  async function apagar(id: string) {
    await salvarAtalhosPersonalizados(lista.filter((a) => a.id !== id))
    if (editandoId === id) limparFormulario()
  }

  async function mover(id: string, direcao: -1 | 1) {
    await salvarAtalhosPersonalizados(moverAtalho(lista, id, direcao))
  }

  if (atalhos === undefined) return null

  return (
    <div className="mt-3">
      {visiveis.length > 0 && (
        <>
          <p className="mb-1 text-xs font-medium text-ink-secondary">Meus atalhos</p>
          <div className="flex flex-wrap gap-2">
            {visiveis.map((atalho) => (
              <button
                key={atalho.id}
                type="button"
                onClick={() => onAplicar(atalho)}
                className="rounded-full border border-accent/40 bg-[var(--c-accent-soft)] px-3 py-1.5 text-xs font-semibold text-ink active:bg-hairline-strong/40"
                aria-label={`Preencher lançamento ${atalho.nome}`}
              >
                {atalho.nome}
                {atalho.valor ? ` · ${formatBRL(atalho.valor)}` : ''}
                {atalho.escopo === 'pessoa' ? ` · ${atalho.pessoa}` : ''}
              </button>
            ))}
          </div>
        </>
      )}

      <button
        type="button"
        onClick={() => setGerenciando((aberto) => !aberto)}
        aria-expanded={gerenciando}
        className="mt-2 text-xs font-medium text-accent hover:underline"
      >
        {gerenciando ? 'Fechar atalhos' : visiveis.length > 0 ? 'Personalizar atalhos' : 'Criar atalho de lançamento'}
      </button>

      {gerenciando && (
        <div className="mt-2 rounded-2xl border border-hairline p-3">
          <p className="text-xs text-ink-muted">
            Atalho preenche descrição, valor típico, conta e categoria num toque. Você confere e
            confirma no Adicionar — nada lança sozinho. Atalho “para a família” vale para todos os
            titulares; “só para uma pessoa” só aparece para ela.
          </p>

          {gerenciaveis.length > 0 && (
            <ul className="mt-3 divide-y divide-hairline">
              {gerenciaveis.map((atalho, indice) => (
                <li key={atalho.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 text-sm text-ink">
                    <strong>{atalho.nome}</strong>
                    <span className="block text-xs text-ink-secondary">
                      {atalho.tipo === 'receita' ? 'Entrou' : 'Saiu'}
                      {atalho.valor ? ` · ${formatBRL(atalho.valor)}` : ' · valor na hora'} ·{' '}
                      {nomeConta(atalho.contaId)} · {nomeCategoria(atalho.categoriaId)} ·{' '}
                      {atalho.escopo === 'pessoa' ? `só ${atalho.pessoa}` : 'família toda'}
                    </span>
                  </span>
                  <button type="button" className="px-2 py-1 text-xs font-medium text-ink-secondary" disabled={indice === 0} onClick={() => mover(atalho.id, -1)} aria-label={`Subir ${atalho.nome}`}>
                    ↑
                  </button>
                  <button type="button" className="px-2 py-1 text-xs font-medium text-ink-secondary" disabled={indice === gerenciaveis.length - 1} onClick={() => mover(atalho.id, 1)} aria-label={`Descer ${atalho.nome}`}>
                    ↓
                  </button>
                  <button type="button" className="px-2 py-1 text-xs font-medium text-accent" onClick={() => editar(atalho)}>
                    Editar
                  </button>
                  <button type="button" className="px-2 py-1 text-xs font-medium text-[#d03b3b]" onClick={() => apagar(atalho.id)}>
                    Apagar
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Nome do atalho</Label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Mercado" aria-label="Nome do atalho" />
            </div>
            <div>
              <Label>Descrição do lançamento</Label>
              <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Igual ao nome, se vazio" aria-label="Descrição do lançamento" />
            </div>
            <div>
              <Label>Valor típico (opcional)</Label>
              <Input value={valorTexto} onChange={(e) => setValorTexto(e.target.value)} placeholder="Digitar na hora" inputMode="decimal" aria-label="Valor típico" />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={tipo} onChange={(e) => { setTipo(e.target.value as 'despesa' | 'receita'); setCategoriaId(0) }} aria-label="Tipo do atalho">
                <option value="despesa">Saiu (despesa)</option>
                <option value="receita">Entrou (receita)</option>
              </Select>
            </div>
            <div>
              <Label>Conta</Label>
              <Select value={contaId || ''} onChange={(e) => setContaId(Number(e.target.value))} aria-label="Conta do atalho">
                <option value="">Selecione a conta</option>
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Categoria</Label>
              <Select value={categoriaId || ''} onChange={(e) => setCategoriaId(Number(e.target.value))} aria-label="Categoria do atalho">
                <option value="">Selecione a categoria</option>
                {categoriasDoTipo.map((c) => (
                  <option key={c.id} value={c.id}>{c.grupo} · {c.nome}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Para quem</Label>
              <Select value={escopo} onChange={(e) => setEscopo(e.target.value as EscopoAtalho)} aria-label="Escopo do atalho">
                <option value="familia">Família toda</option>
                <option value="pessoa">Só para uma pessoa</option>
              </Select>
            </div>
            {escopo === 'pessoa' && (
              <div>
                <Label>Pessoa</Label>
                <Select value={pessoa} onChange={(e) => setPessoa(e.target.value)} aria-label="Pessoa do atalho">
                  <option value="">Selecione a pessoa</option>
                  {titulares.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          <div className="mt-3 space-y-2">
            <FormError>{erro}</FormError>
            <div className="flex flex-wrap gap-2">
              <Button onClick={salvar}>{editandoId ? 'Salvar atalho' : 'Criar atalho'}</Button>
              {editandoId && (
                <Button variant="secondary" onClick={limparFormulario}>Cancelar edição</Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
