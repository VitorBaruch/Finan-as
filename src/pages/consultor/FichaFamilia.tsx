import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import {
  excluirRegistroConsultor,
  revogarVinculoConsultor,
  salvarNotaConsultor,
  salvarPlanoAcao,
  salvarReuniaoConsultor,
  type DadosFamiliaRemota,
  type NotaConsultor,
  type PainelConsultorDados,
  type PlanoAcao,
  type ReuniaoConsultor,
  type VinculoConsultor,
} from '../../cloud/consultor'
import {
  criarLancamentoFamilia,
  editarLancamentoFamilia,
  excluirLancamentoFamilia,
  validarLancamentoConsultor,
  type EntradaLancamentoConsultor,
} from '../../cloud/consultorLancamento'
import type { Lancamento, StatusLancamento, TipoLancamento } from '../../domain/types'
import {
  AULAS_ATRIBUIVEIS,
  carregarProgressoFamiliaConsultor,
  type RegistroProgressoAcademia,
} from '../../cloud/academia'
import { formatMesAno } from '../../domain/format'
import { Button, Card, Label, Select } from '../../components/ui'
import { Barra, EstadoVazio, Selo } from '../nova/comum'
import { FolhaHonorario, ListaHonorarios } from './Comercial'
import { gerarRelatorioFamiliaPdf } from './relatorioPdf'
import { montarResumoWhatsApp, type EstadoAnalise } from './tipos'
import {
  BotaoTexto,
  CampoArea,
  CampoData,
  CampoTexto,
  CampoValor,
  ErroFormulario,
  Folha,
  FolhaConfirmar,
  SeloSemaforo,
  SeloUrgencia,
  TituloSecao,
  copiarTexto,
  formatarData,
  formatarQuando,
  formatarTaxa,
  formatBRL,
  hojeISO,
  mensagemErro,
  parseValor,
  valorParaTexto,
} from './comum'

const ROTULO_STATUS_PLANO: Record<PlanoAcao['status'], string> = {
  combinado: 'Combinado',
  cumprido: 'Cumprido',
  atrasado: 'Atrasado',
  cancelado: 'Cancelado',
}
const TOM_STATUS_PLANO: Record<PlanoAcao['status'], 'good' | 'warn' | 'bad' | 'neutro'> = {
  combinado: 'warn',
  cumprido: 'good',
  atrasado: 'bad',
  cancelado: 'neutro',
}
const ROTULO_STATUS_REUNIAO: Record<ReuniaoConsultor['status'], string> = {
  agendada: 'Agendada',
  realizada: 'Realizada',
  cancelada: 'Cancelada',
}

/* ---------- formulários ---------- */

function FolhaPlano({
  vinculoId,
  editando,
  fechar,
  aoSalvar,
}: {
  vinculoId: string
  editando?: PlanoAcao
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [titulo, setTitulo] = useState(editando?.titulo ?? '')
  const [descricao, setDescricao] = useState(editando?.descricao ?? '')
  const [categoriaNome, setCategoriaNome] = useState(editando?.categoriaNome ?? '')
  const [teto, setTeto] = useState(valorParaTexto(editando?.tetoValor))
  const [prazo, setPrazo] = useState(editando?.prazo?.slice(0, 10) ?? '')
  const [status, setStatus] = useState<PlanoAcao['status']>(editando?.status ?? 'combinado')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro(null)
    if (!titulo.trim()) return setErro('Escreva o combinado em poucas palavras.')
    const tetoValor = teto.trim() ? parseValor(teto) : null
    if (teto.trim() && (tetoValor == null || tetoValor <= 0)) {
      return setErro('O teto precisa ser um valor maior que zero, ou deixe em branco.')
    }
    setSalvando(true)
    try {
      await salvarPlanoAcao({
        id: editando?.id,
        vinculoId,
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        categoriaNome: categoriaNome.trim(),
        tetoValor,
        prazo: prazo || null,
        status,
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar combinado' : 'Novo combinado do plano'} fechar={fechar}>
      <div className="grid gap-3">
        <CampoTexto
          rotulo="Combinado"
          valor={titulo}
          aoMudar={setTitulo}
          placeholder="Ex.: Segurar delivery em R$ 300 este mês"
        />
        <CampoArea rotulo="Detalhes (opcional)" valor={descricao} aoMudar={setDescricao} />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoTexto
            rotulo="Categoria (opcional)"
            valor={categoriaNome}
            aoMudar={setCategoriaNome}
            placeholder="Ex.: Alimentação"
          />
          <CampoValor rotulo="Teto de gasto (opcional)" valor={teto} aoMudar={setTeto} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoData rotulo="Prazo (opcional)" valor={prazo} aoMudar={setPrazo} />
          <div>
            <Label>Situação</Label>
            <Select value={status} onChange={(e) => setStatus(e.target.value as PlanoAcao['status'])}>
              {(Object.keys(ROTULO_STATUS_PLANO) as PlanoAcao['status'][]).map((s) => (
                <option key={s} value={s}>
                  {ROTULO_STATUS_PLANO[s]}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Salvando…' : 'Salvar combinado'}
        </Button>
      </div>
    </Folha>
  )
}

function FolhaReuniao({
  vinculoId,
  editando,
  fechar,
  aoSalvar,
}: {
  vinculoId: string
  editando?: ReuniaoConsultor
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [quando, setQuando] = useState(editando?.quando.slice(0, 16) ?? '')
  const [pauta, setPauta] = useState(editando?.pauta ?? '')
  const [decisoes, setDecisoes] = useState(editando?.decisoes ?? '')
  const [proximaData, setProximaData] = useState(editando?.proximaData?.slice(0, 10) ?? '')
  const [status, setStatus] = useState<ReuniaoConsultor['status']>(editando?.status ?? 'agendada')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro(null)
    if (!quando) return setErro('Informe o dia e a hora da reunião.')
    setSalvando(true)
    try {
      await salvarReuniaoConsultor({
        id: editando?.id,
        vinculoId,
        quando,
        pauta: pauta.trim(),
        decisoes: decisoes.trim(),
        proximaData: proximaData || null,
        status,
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar reunião' : 'Agendar reunião'} fechar={fechar}>
      <div className="grid gap-3">
        <div>
          <Label>Dia e hora</Label>
          <input
            type="datetime-local"
            value={quando}
            onChange={(e) => setQuando(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
          />
        </div>
        <CampoArea
          rotulo="Pauta"
          valor={pauta}
          aoMudar={setPauta}
          placeholder="O que vocês vão conversar"
        />
        <CampoArea
          rotulo="Decisões (preencha depois da reunião)"
          valor={decisoes}
          aoMudar={setDecisoes}
          placeholder="O que ficou combinado"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoData rotulo="Próxima reunião (opcional)" valor={proximaData} aoMudar={setProximaData} />
          <div>
            <Label>Situação</Label>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as ReuniaoConsultor['status'])}
            >
              {(Object.keys(ROTULO_STATUS_REUNIAO) as ReuniaoConsultor['status'][]).map((s) => (
                <option key={s} value={s}>
                  {ROTULO_STATUS_REUNIAO[s]}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Salvando…' : 'Salvar reunião'}
        </Button>
      </div>
    </Folha>
  )
}

function FolhaNota({
  vinculoId,
  editando,
  fechar,
  aoSalvar,
}: {
  vinculoId: string
  editando?: NotaConsultor
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [texto, setTexto] = useState(editando?.texto ?? '')
  const [visivelFamilia, setVisivelFamilia] = useState(editando?.visivelFamilia ?? true)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro(null)
    if (!texto.trim()) return setErro('Escreva a orientação ou a nota.')
    setSalvando(true)
    try {
      await salvarNotaConsultor({
        id: editando?.id,
        vinculoId,
        texto: texto.trim(),
        visivelFamilia,
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar nota' : 'Nova orientação / nota'} fechar={fechar}>
      <div className="grid gap-3">
        <CampoArea
          rotulo="Texto"
          valor={texto}
          aoMudar={setTexto}
          linhas={5}
          placeholder="Ex.: Esta semana, foquem em lançar tudo no dia. Sem julgar o gasto, só registrar."
        />
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2/70 px-3.5 py-3">
          <input
            type="checkbox"
            checked={visivelFamilia}
            onChange={(e) => setVisivelFamilia(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--c-accent,#2563eb)]"
          />
          <span className="text-sm text-ink">
            <strong>Mostrar para a família</strong>
            <span className="block text-ink-secondary">
              Ligado: vira uma orientação que a família lê no app dela. Desligado: nota só sua,
              ninguém mais vê.
            </span>
          </span>
        </label>
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Salvando…' : visivelFamilia ? 'Enviar orientação' : 'Salvar nota privada'}
        </Button>
      </div>
    </Folha>
  )
}

/**
 * Atribuir uma aula da Academia CFO: vira um item do plano de ação
 * (categoria "Academia CFO"), que a família vê em Configurações >
 * Meu consultor, com atalho para a Academia. O acompanhamento fica na
 * seção "Academia CFO" da ficha (progresso lido da nuvem).
 */
function FolhaAtribuirAula({
  vinculoId,
  fechar,
  aoSalvar,
}: {
  vinculoId: string
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [modo, setModo] = useState<'casa' | 'zero'>('casa')
  const aulasDoModo = AULAS_ATRIBUIVEIS.filter((a) => a.modo === modo)
  const [slug, setSlug] = useState(aulasDoModo[0]?.slug ?? '')
  const [prazo, setPrazo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  function trocarModo(novoModo: 'casa' | 'zero') {
    setModo(novoModo)
    setSlug(AULAS_ATRIBUIVEIS.find((a) => a.modo === novoModo)?.slug ?? '')
  }

  async function salvar() {
    const aula = AULAS_ATRIBUIVEIS.find((a) => a.modo === modo && a.slug === slug)
    if (!aula) return setErro('Escolha uma aula da lista.')
    setErro(null)
    setSalvando(true)
    try {
      await salvarPlanoAcao({
        vinculoId,
        titulo: `Academia CFO: ${aula.titulo}`,
        descricao:
          `Faça a aula "${aula.titulo}" na Academia CFO ` +
          `(modo ${modo === 'casa' ? 'da casa' : 'do zero'}, aula ${aula.slug}) ` +
          'e complete a missão dela. O progresso aparece aqui para o consultor acompanhar.',
        categoriaNome: 'Academia CFO',
        prazo: prazo || null,
        status: 'combinado',
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo="Atribuir aula da Academia" fechar={fechar}>
      <div className="grid gap-3">
        <p className="text-sm text-ink-secondary">
          A aula entra no plano de ação da família, que a vê no app dela com atalho para a
          Academia CFO. Você acompanha a conclusão na seção Academia CFO desta ficha.
        </p>
        <div>
          <Label>Modo</Label>
          <Select value={modo} onChange={(e) => trocarModo(e.target.value as 'casa' | 'zero')}>
            <option value="casa">Da casa (organizar o que já existe)</option>
            <option value="zero">Do zero (começando agora)</option>
          </Select>
        </div>
        <div>
          <Label>Aula</Label>
          <Select value={slug} onChange={(e) => setSlug(e.target.value)}>
            {aulasDoModo.map((aula) => (
              <option key={aula.slug} value={aula.slug}>
                {aula.titulo}
              </option>
            ))}
          </Select>
        </div>
        <CampoData rotulo="Prazo (opcional)" valor={prazo} aoMudar={setPrazo} />
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Atribuindo…' : 'Atribuir aula'}
        </Button>
      </div>
    </Folha>
  )
}

/** Resumo do progresso da Academia por modo, para a ficha. */
function resumirAcademia(progresso: RegistroProgressoAcademia[], modo: 'casa' | 'zero') {
  const doModo = progresso.filter((p) => p.modo === modo)
  return {
    concluidas: doModo.filter((p) => p.status !== 'em-andamento').length,
    emAndamento: doModo.filter((p) => p.status === 'em-andamento').length,
    xp: doModo.reduce((soma, p) => soma + (p.xp || 0), 0),
  }
}

/**
 * Lançar/editar pela ficha (só com acesso pode_lancar): formulário
 * simples que grava direto nos dados da família na nuvem, com o
 * user_id do dono — nunca no aparelho do consultor. Ver
 * src/cloud/consultorLancamento.ts (validação, payload e barra só_ver).
 */
function FolhaLancamento({
  vinculo,
  dadosRemotos,
  editando,
  fechar,
  aoSalvar,
}: {
  vinculo: VinculoConsultor
  dadosRemotos: DadosFamiliaRemota
  editando?: Lancamento
  fechar: () => void
  aoSalvar: (aviso: string) => Promise<void>
}) {
  const contasOrdenadas = [...dadosRemotos.contas].sort(
    (a, b) =>
      Number(!!a.arquivada) - Number(!!b.arquivada) || a.nome.localeCompare(b.nome, 'pt-BR'),
  )
  const categoriasDe = (tipo: TipoLancamento) =>
    dadosRemotos.categorias
      .filter((c) => c.tipo === tipo)
      .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'))

  const [tipo, setTipo] = useState<TipoLancamento>(editando?.tipo ?? 'despesa')
  const [descricao, setDescricao] = useState(editando?.descricao ?? '')
  const [valor, setValor] = useState(valorParaTexto(editando?.valor))
  const [data, setData] = useState(editando?.data?.slice(0, 10) ?? hojeISO())
  const [categoriaId, setCategoriaId] = useState<number | null>(
    editando?.categoriaId ?? categoriasDe('despesa')[0]?.id ?? null,
  )
  const [contaId, setContaId] = useState<number | null>(
    editando?.contaId ?? contasOrdenadas.find((c) => !c.arquivada)?.id ?? contasOrdenadas[0]?.id ?? null,
  )
  const [status, setStatus] = useState<StatusLancamento>(editando?.status ?? 'realizado')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const ehTransferencia = tipo === 'transferencia'
  const categoriasDoTipo = ehTransferencia ? [] : categoriasDe(tipo)
  const contaDestinoNome = editando?.contaDestinoId
    ? dadosRemotos.contas.find((c) => c.id === editando.contaDestinoId)?.nome
    : undefined

  function trocarTipo(novoTipo: TipoLancamento) {
    setTipo(novoTipo)
    const atual = dadosRemotos.categorias.find((c) => c.id === categoriaId)
    if (!atual || atual.tipo !== novoTipo) {
      setCategoriaId(categoriasDe(novoTipo)[0]?.id ?? null)
    }
  }

  async function salvar() {
    setErro(null)
    const valorNumero = parseValor(valor)
    if (valorNumero == null) return setErro('Informe o valor do lançamento (ex.: 150,00).')
    const entrada: EntradaLancamentoConsultor = {
      descricao,
      valor: valorNumero,
      tipo,
      data,
      categoriaId: ehTransferencia ? null : categoriaId,
      contaId,
      status,
    }
    const erroValidacao = validarLancamentoConsultor(entrada, dadosRemotos, editando)
    if (erroValidacao) return setErro(erroValidacao)
    setSalvando(true)
    try {
      const alvo = { acesso: vinculo.acesso, donoUserId: vinculo.donoUserId }
      if (editando) {
        await editarLancamentoFamilia(alvo, editando, entrada, dadosRemotos)
      } else {
        await criarLancamentoFamilia(alvo, entrada, {
          ...dadosRemotos,
          idsExistentes: dadosRemotos.lancamentos
            .map((l) => l.id)
            .filter((id): id is number => id != null),
        })
      }
      await aoSalvar(
        editando
          ? 'Lançamento atualizado nos dados da família.'
          : 'Lançamento salvo nos dados da família.',
      )
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar lançamento' : 'Novo lançamento'} fechar={fechar}>
      <div className="grid gap-3">
        <p className="text-sm text-ink-secondary">
          Vai direto para os dados de {vinculo.nomeFamilia} na nuvem e fica registrado na
          auditoria. Nada fica gravado neste aparelho.
        </p>
        {(contasOrdenadas.length === 0 || dadosRemotos.categorias.length === 0) && (
          <p className="rounded-xl bg-[var(--c-warn-soft)] px-3 py-2 text-xs font-semibold text-[var(--c-warn)]">
            A família ainda não tem {contasOrdenadas.length === 0 ? 'conta' : 'categoria'}{' '}
            cadastrada. Peça para ela cadastrar no app dela antes de você lançar.
          </p>
        )}
        <div>
          <Label>Tipo</Label>
          {ehTransferencia ? (
            <>
              <Select value="transferencia" disabled>
                <option value="transferencia">Transferência entre contas</option>
              </Select>
              <p className="mt-1 text-xs text-ink-muted">
                Transferência{contaDestinoNome ? ` para ${contaDestinoNome}` : ''}: pela ficha você
                ajusta descrição, valor, data, conta de origem e situação. O tipo e a conta que
                recebe continuam os mesmos.
              </p>
            </>
          ) : (
            <Select value={tipo} onChange={(e) => trocarTipo(e.target.value as TipoLancamento)}>
              <option value="despesa">Despesa (saiu)</option>
              <option value="receita">Receita (entrou)</option>
            </Select>
          )}
        </div>
        <CampoTexto
          rotulo="Descrição"
          valor={descricao}
          aoMudar={setDescricao}
          placeholder={tipo === 'receita' ? 'Ex.: Salário' : 'Ex.: Mercado'}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoValor rotulo="Valor" valor={valor} aoMudar={setValor} />
          <CampoData rotulo="Data" valor={data} aoMudar={setData} />
        </div>
        {!ehTransferencia && (
          <div>
            <Label>Categoria</Label>
            <Select
              value={categoriaId ?? ''}
              disabled={categoriasDoTipo.length === 0}
              onChange={(e) => setCategoriaId(e.target.value ? Number(e.target.value) : null)}
            >
              {categoriasDoTipo.length === 0 && (
                <option value="">
                  Sem categoria de {tipo === 'receita' ? 'receita' : 'despesa'} cadastrada
                </option>
              )}
              {categoriaId == null && categoriasDoTipo.length > 0 && (
                <option value="">Escolha a categoria</option>
              )}
              {categoriasDoTipo.map((categoria) => (
                <option key={categoria.id} value={categoria.id}>
                  {categoria.nome}
                  {categoria.grupo ? ` · ${categoria.grupo}` : ''}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>{ehTransferencia ? 'Conta de origem' : 'Conta'}</Label>
            <Select
              value={contaId ?? ''}
              disabled={contasOrdenadas.length === 0}
              onChange={(e) => setContaId(e.target.value ? Number(e.target.value) : null)}
            >
              {contasOrdenadas.length === 0 && <option value="">Sem conta cadastrada</option>}
              {contaId == null && contasOrdenadas.length > 0 && (
                <option value="">Escolha a conta</option>
              )}
              {contasOrdenadas.map((conta) => (
                <option key={conta.id} value={conta.id}>
                  {conta.nome}
                  {conta.arquivada ? ' (arquivada)' : ''}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Situação</Label>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusLancamento)}
            >
              <option value="realizado">Realizado (já aconteceu)</option>
              <option value="previsto">Previsto (ainda vai acontecer)</option>
            </Select>
          </div>
        </div>
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando
            ? 'Salvando…'
            : editando
              ? 'Salvar alterações'
              : 'Lançar nos dados da família'}
        </Button>
      </div>
    </Folha>
  )
}

/* ---------- ficha ---------- */

export function FichaFamilia({
  vinculo,
  estado,
  dados,
  recarregar,
  relerFamilia,
  voltar,
}: {
  vinculo: VinculoConsultor
  estado: EstadoAnalise
  dados: PainelConsultorDados
  recarregar: () => Promise<void>
  relerFamilia: (vinculoId: string) => Promise<void>
  voltar: () => void
}) {
  const plano = dados.plano.filter((p) => p.vinculoId === vinculo.id)
  const reunioes = [...dados.reunioes.filter((r) => r.vinculoId === vinculo.id)].sort((a, b) =>
    b.quando.localeCompare(a.quando),
  )
  const notas = [...dados.notas.filter((n) => n.vinculoId === vinculo.id)].sort((a, b) =>
    b.criadoEm.localeCompare(a.criadoEm),
  )
  const honorarios = dados.honorarios.filter((h) => h.vinculoId === vinculo.id)

  const analise = estado.estado === 'ok' ? estado.analise : null
  const dadosRemotos = estado.estado === 'ok' ? estado.dados : null
  // Lançar pela ficha só com pode_lancar; só_ver nem vê os botões (e a
  // escrita é barrada em consultorLancamento.ts e pelo RLS no banco).
  const podeLancar = vinculo.acesso === 'pode_lancar' && !!vinculo.donoUserId
  const lancamentosOrdenados = dadosRemotos
    ? [...dadosRemotos.lancamentos].sort(
        (a, b) => b.data.localeCompare(a.data) || (b.id ?? 0) - (a.id ?? 0),
      )
    : []
  const nomeCategoria = (id: number | undefined) =>
    dadosRemotos?.categorias.find((c) => c.id === id)?.nome
  const nomeConta = (id: number | undefined) =>
    dadosRemotos?.contas.find((c) => c.id === id)?.nome

  /** Depois de lançar/editar/excluir: relê a família da nuvem e avisa. */
  async function recarregarAposLancamento(avisoTexto: string) {
    await relerFamilia(vinculo.id)
    setAvisoLancamento(avisoTexto)
  }
  const proximoPassoSugerido =
    plano.find((p) => p.status === 'combinado')?.titulo ??
    analise?.alertas.find((a) => a.urgencia === 'alta')?.titulo ??
    ''
  const [proximoPasso, setProximoPasso] = useState('')
  const passoFinal = proximoPasso.trim() || proximoPassoSugerido

  const [folha, setFolha] = useState<
    | { tipo: 'lancamento'; editando?: Lancamento }
    | { tipo: 'plano'; editando?: PlanoAcao }
    | { tipo: 'reuniao'; editando?: ReuniaoConsultor }
    | { tipo: 'nota'; editando?: NotaConsultor }
    | { tipo: 'honorario' }
    | { tipo: 'atribuirAula' }
    | { tipo: 'revogar' }
    | { tipo: 'excluir'; rotulo: string; acao: () => Promise<void> }
    | null
  >(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [avisoLancamento, setAvisoLancamento] = useState<string | null>(null)
  const [mostrarLancamentos, setMostrarLancamentos] = useState(20)
  const [gerandoPdf, setGerandoPdf] = useState(false)
  const [progressoAcademia, setProgressoAcademia] = useState<RegistroProgressoAcademia[] | null>(
    null,
  )

  // Progresso da Academia da família, direto da nuvem (o RLS só libera
  // com vínculo ativo). Nada é gravado no aparelho do consultor.
  useEffect(() => {
    let vivo = true
    if (!vinculo.donoUserId) {
      setProgressoAcademia([])
      return
    }
    void carregarProgressoFamiliaConsultor(vinculo.donoUserId).then((progresso) => {
      if (vivo) setProgressoAcademia(progresso)
    })
    return () => {
      vivo = false
    }
  }, [vinculo.donoUserId])

  const indicadores = useMemo(() => {
    if (!analise) return []
    const ind = analise.indicadores
    const itens: { rotulo: string; valor: string; tom?: 'good' | 'bad' }[] = [
      { rotulo: 'Entrou no mês', valor: formatBRL(ind.receitaMes) },
      { rotulo: 'Saiu no mês', valor: formatBRL(ind.despesaMes) },
      {
        rotulo: 'Resultado do mês',
        valor: formatBRL(ind.resultadoMes),
        tom: ind.resultadoMes >= 0 ? 'good' : 'bad',
      },
      { rotulo: 'Parte da renda que sobrou', valor: formatarTaxa(ind.taxaPoupanca) },
      { rotulo: 'Saldo de hoje', valor: formatBRL(ind.saldo), tom: ind.saldo >= 0 ? undefined : 'bad' },
      {
        rotulo: 'Livre por dia',
        valor: ind.livrePorDia == null ? '—' : formatBRL(ind.livrePorDia),
        tom: ind.livrePorDia != null && ind.livrePorDia < 0 ? 'bad' : undefined,
      },
      {
        rotulo: 'Fôlego sem renda',
        valor: ind.folegoDias == null ? '—' : `${Math.round(ind.folegoDias)} dias`,
      },
      { rotulo: 'Fatura de cartão no caminho', valor: formatBRL(ind.faturaCartao) },
      {
        rotulo: 'Contas vencidas',
        valor: ind.vencidasQtd > 0 ? `${ind.vencidasQtd} · ${formatBRL(ind.vencidasValor)}` : 'Nenhuma',
        tom: ind.vencidasQtd > 0 ? 'bad' : 'good',
      },
      { rotulo: 'Endividamento', valor: formatarTaxa(ind.endividamento) },
      { rotulo: 'Patrimônio líquido', valor: formatBRL(ind.patrimonioLiquido) },
      {
        rotulo: 'Dias sem lançar',
        valor: ind.diasSemLancar == null ? '—' : String(ind.diasSemLancar),
        tom: ind.diasSemLancar != null && ind.diasSemLancar >= 7 ? 'bad' : undefined,
      },
    ]
    if (typeof ind.dividas === 'number') {
      itens.push({ rotulo: 'Dívidas em aberto', valor: formatBRL(ind.dividas) })
    }
    return itens
  }, [analise])

  async function baixarPdf() {
    if (!analise) return
    setErro(null)
    setGerandoPdf(true)
    try {
      await gerarRelatorioFamiliaPdf({
        perfil: dados.perfil,
        nomeFamilia: vinculo.nomeFamilia,
        analise,
        proximoPasso: passoFinal || undefined,
      })
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setGerandoPdf(false)
    }
  }

  function resumoWhatsApp(): string | null {
    if (!analise) return null
    return montarResumoWhatsApp(vinculo.nomeFamilia, analise, passoFinal || undefined)
  }

  async function copiarResumo() {
    const texto = resumoWhatsApp()
    if (!texto) return
    if (await copiarTexto(texto)) {
      setAviso('Resumo copiado. É só colar onde quiser.')
    } else {
      setErro('Não consegui copiar automaticamente neste aparelho.')
    }
  }

  async function mudarPlano(planoItem: PlanoAcao, status: PlanoAcao['status']) {
    setErro(null)
    try {
      await salvarPlanoAcao({ ...planoItem, status })
      await recarregar()
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }

  const maximoEvolucao = analise
    ? Math.max(1, ...analise.indicadores.evolucao6m.flatMap((m) => [m.receita, m.despesa]))
    : 1
  const maximoCategoria = analise
    ? Math.max(1, ...analise.indicadores.maioresCategorias.map((c) => c.valor))
    : 1

  return (
    <div className="grid gap-4">
      <div>
        <BotaoTexto onClick={voltar}>← Voltar para a carteira</BotaoTexto>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="font-display text-3xl font-bold tracking-tight text-ink">
            {vinculo.nomeFamilia}
          </h2>
          {analise && <SeloSemaforo semaforo={analise.semaforo} pontuacao={analise.pontuacao} />}
          <Selo tom="neutro">
            {vinculo.acesso === 'pode_lancar' ? 'Você pode lançar por ela' : 'Você só vê os dados'}
          </Selo>
        </div>
        <p className="mt-1 text-sm text-ink-secondary">
          {vinculo.consentidoEm && <>Autorizou em {formatarData(vinculo.consentidoEm)}. </>}
          {vinculo.expiraEm && <>Acesso até {formatarData(vinculo.expiraEm)}. </>}
          {vinculo.honorarioMensal != null && (
            <>Honorário combinado: {formatBRL(vinculo.honorarioMensal)}/mês.</>
          )}
        </p>
        <p className="mt-2 rounded-2xl border border-[var(--c-accent)]/30 bg-[var(--c-accent-soft)] px-3.5 py-2.5 text-sm text-ink">
          Você está lendo os dados que a família autorizou compartilhar, direto da nuvem. Nada
          fica gravado neste aparelho.
          {podeLancar &&
            ' Como ela autorizou você a lançar, o que você salvar aqui vai direto para os dados dela e fica registrado na auditoria.'}
        </p>
      </div>

      <ErroFormulario erro={erro} />
      {aviso && (
        <p className="rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-xs font-semibold text-[var(--c-good)]">
          {aviso}
        </p>
      )}

      {estado.estado === 'carregando' && (
        <Card>
          <p className="text-sm text-ink-secondary">Lendo os dados da família…</p>
        </Card>
      )}
      {estado.estado === 'sem_acesso' && (
        <EstadoVazio
          titulo="Ainda sem acesso aos dados"
          texto="A família aceitou o vínculo, mas a leitura dos dados ainda não foi liberada. Peça para ela conferir em Configurações > Meu consultor."
        />
      )}
      {estado.estado === 'erro' && (
        <Card>
          <p className="font-display font-semibold text-ink">Não consegui ler os dados desta família</p>
          <p className="mt-1 text-sm text-ink-secondary">{estado.erro}</p>
          <Button variant="secondary" onClick={() => relerFamilia(vinculo.id)} className="mt-3">
            Tentar ler de novo
          </Button>
        </Card>
      )}

      {analise && (
        <>
          <Card className="hero-relatorio animar-subir" data-tom={analise.semaforo === 'verde' ? 'good' : analise.semaforo === 'amarelo' ? 'warn' : analise.semaforo === 'vermelho' ? 'bad' : 'good'}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink-secondary">Resultado do mês</p>
                <p
                  className={clsx(
                    'numero-grande mt-1 text-5xl font-extrabold',
                    analise.indicadores.resultadoMes >= 0
                      ? 'text-[var(--c-good)]'
                      : 'text-[var(--c-bad)]',
                  )}
                >
                  {formatBRL(analise.indicadores.resultadoMes)}
                </p>
              </div>
              <SeloSemaforo semaforo={analise.semaforo} pontuacao={analise.pontuacao} />
            </div>
            {analise.motivos.length > 0 && (
              <ul className="mt-3 grid gap-1 text-sm text-ink-secondary">
                {analise.motivos.map((motivo) => (
                  <li key={motivo}>• {motivo}</li>
                ))}
              </ul>
            )}
            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
              {indicadores.map((item) => (
                <div key={item.rotulo} className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
                  <dt className="text-xs text-ink-secondary">{item.rotulo}</dt>
                  <dd
                    className={clsx(
                      'numero-grande mt-0.5 text-lg font-bold tabular-nums',
                      item.tom === 'bad'
                        ? 'text-[var(--c-bad)]'
                        : item.tom === 'good'
                          ? 'text-[var(--c-good)]'
                          : 'text-ink',
                    )}
                  >
                    {item.valor}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>

          {analise.alertas.length > 0 && (
            <Card>
              <TituloSecao>Pontos de atenção</TituloSecao>
              <ul className="grid gap-2">
                {analise.alertas.map((alerta) => (
                  <li
                    key={alerta.chave}
                    className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-2xl bg-surface-2/70 px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{alerta.titulo}</p>
                      {alerta.descricao && (
                        <p className="mt-0.5 text-sm text-ink-secondary">{alerta.descricao}</p>
                      )}
                    </div>
                    <SeloUrgencia urgencia={alerta.urgencia} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <TituloSecao>Últimos 6 meses</TituloSecao>
              {analise.indicadores.evolucao6m.length === 0 ? (
                <p className="text-sm text-ink-secondary">Ainda não há meses para comparar.</p>
              ) : (
                <ul className="grid gap-3">
                  {analise.indicadores.evolucao6m.map((mes) => (
                    <li key={mes.mes}>
                      <div className="flex flex-wrap justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink">
                          {/^\d{4}-\d{2}/.test(mes.mes) ? formatMesAno(mes.mes.slice(0, 7)) : mes.mes}
                        </span>
                        <span className="tabular-nums text-ink-secondary">
                          entrou {formatBRL(mes.receita)} · saiu {formatBRL(mes.despesa)} ·{' '}
                          <strong className={mes.resultado >= 0 ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]'}>
                            {formatBRL(mes.resultado)}
                          </strong>
                        </span>
                      </div>
                      <div className="mt-1 grid gap-1">
                        <Barra percentual={(mes.receita / maximoEvolucao) * 100} tom="good" />
                        <Barra percentual={(mes.despesa / maximoEvolucao) * 100} tom="bad" />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-ink-muted">Barra verde: entrou. Barra vermelha: saiu.</p>
            </Card>

            <Card>
              <TituloSecao>Onde o dinheiro mais saiu</TituloSecao>
              {analise.indicadores.maioresCategorias.length === 0 ? (
                <p className="text-sm text-ink-secondary">Sem gastos lançados neste mês ainda.</p>
              ) : (
                <ul className="grid gap-3">
                  {analise.indicadores.maioresCategorias.slice(0, 6).map((categoria) => (
                    <li key={categoria.categoria}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="font-medium text-ink">{categoria.categoria}</span>
                        <span className="font-semibold tabular-nums text-ink">
                          {formatBRL(categoria.valor)}
                        </span>
                      </div>
                      <div className="mt-1">
                        <Barra percentual={(categoria.valor / maximoCategoria) * 100} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {analise.indicadores.orcamentosEstourados.length > 0 && (
                <div className="mt-4 rounded-2xl bg-[var(--c-bad-soft)] px-3.5 py-3">
                  <p className="text-sm font-semibold text-[var(--c-bad)]">
                    Orçamentos que passaram do limite
                  </p>
                  <ul className="mt-1 grid gap-0.5 text-sm text-ink">
                    {analise.indicadores.orcamentosEstourados.map((orcamento) => (
                      <li key={orcamento.categoria}>
                        {orcamento.categoria}: {formatBRL(orcamento.gasto)} de{' '}
                        {formatBRL(orcamento.limite)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>

          <Card>
            <TituloSecao>Relatório e resumo para a família</TituloSecao>
            <CampoTexto
              rotulo="Próximo passo combinado"
              valor={proximoPasso}
              aoMudar={setProximoPasso}
              placeholder={proximoPassoSugerido || 'Ex.: Lançar tudo no dia, por 7 dias seguidos'}
            />
            {proximoPassoSugerido && !proximoPasso.trim() && (
              <p className="mt-1 text-xs text-ink-muted">
                Se deixar em branco, uso: “{proximoPassoSugerido}”.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={baixarPdf} disabled={gerandoPdf}>
                {gerandoPdf ? 'Gerando PDF…' : 'Baixar relatório em PDF'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  const texto = resumoWhatsApp()
                  if (texto) {
                    window.open(
                      `https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`,
                      '_blank',
                      'noopener',
                    )
                  }
                }}
              >
                Enviar pelo WhatsApp
              </Button>
              <Button variant="secondary" onClick={copiarResumo}>
                Copiar resumo
              </Button>
            </div>
          </Card>
        </>
      )}

      {dadosRemotos && (
        <Card>
          <TituloSecao
            acao={
              podeLancar ? (
                <Button
                  variant="secondary"
                  onClick={() => setFolha({ tipo: 'lancamento' })}
                  className="px-3 py-1.5 text-xs"
                >
                  Novo lançamento
                </Button>
              ) : undefined
            }
          >
            Lançamentos da família
          </TituloSecao>
          {podeLancar ? (
            <p className="mb-2 text-sm text-ink-secondary">
              Você pode lançar, editar e excluir por esta família. Tudo vai direto para os dados
              dela na nuvem (nada fica neste aparelho) e fica registrado na auditoria.
            </p>
          ) : (
            <p className="mb-2 text-sm text-ink-secondary">
              Esta família autorizou você só a ver os dados — lançar, editar e excluir por ela
              está barrado. Para mudar, ela ajusta em Configurações &gt; Meu consultor.
            </p>
          )}
          {avisoLancamento && (
            <p className="mb-2 rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-xs font-semibold text-[var(--c-good)]">
              {avisoLancamento}
            </p>
          )}
          {lancamentosOrdenados.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              Nenhum lançamento nos dados desta família ainda.
              {podeLancar ? ' Use “Novo lançamento” para registrar o primeiro por ela.' : ''}
            </p>
          ) : (
            <>
              <ul className="divide-y divide-hairline">
                {lancamentosOrdenados.slice(0, mostrarLancamentos).map((lancamento) => (
                  <li key={lancamento.id} className="py-3">
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink">{lancamento.descricao}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {[
                            formatarData(lancamento.data),
                            lancamento.tipo === 'transferencia'
                              ? `Transferência${nomeConta(lancamento.contaDestinoId) ? ` para ${nomeConta(lancamento.contaDestinoId)}` : ''}`
                              : nomeCategoria(lancamento.categoriaId),
                            nomeConta(lancamento.contaId),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {lancamento.status === 'previsto' && <Selo tom="warn">Previsto</Selo>}
                      <p
                        className={clsx(
                          'text-sm font-bold tabular-nums',
                          lancamento.tipo === 'receita'
                            ? 'text-[var(--c-good)]'
                            : lancamento.tipo === 'despesa'
                              ? 'text-[var(--c-bad)]'
                              : 'text-ink',
                        )}
                      >
                        {lancamento.tipo === 'receita'
                          ? '+'
                          : lancamento.tipo === 'despesa'
                            ? '−'
                            : ''}
                        {formatBRL(lancamento.valor)}
                      </p>
                    </div>
                    {podeLancar && (
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                        <BotaoTexto
                          onClick={() => setFolha({ tipo: 'lancamento', editando: lancamento })}
                        >
                          Editar
                        </BotaoTexto>
                        <BotaoTexto
                          perigo
                          onClick={() =>
                            setFolha({
                              tipo: 'excluir',
                              rotulo: `O lançamento "${lancamento.descricao}" (${formatBRL(lancamento.valor)}, ${formatarData(lancamento.data)}) sai dos dados de ${vinculo.nomeFamilia}. Isso fica registrado na auditoria.`,
                              acao: async () => {
                                if (lancamento.id == null) {
                                  throw new Error('Esse lançamento não tem código. Recarregue a ficha.')
                                }
                                await excluirLancamentoFamilia(
                                  { acesso: vinculo.acesso, donoUserId: vinculo.donoUserId },
                                  lancamento.id,
                                )
                                await recarregarAposLancamento(
                                  'Lançamento excluído dos dados da família.',
                                )
                              },
                            })
                          }
                        >
                          Excluir
                        </BotaoTexto>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-ink-muted">
                Mostrando {Math.min(mostrarLancamentos, lancamentosOrdenados.length)} de{' '}
                {lancamentosOrdenados.length} lançamento(s), do mais recente para o mais antigo.
              </p>
              {mostrarLancamentos < lancamentosOrdenados.length && (
                <Button
                  variant="secondary"
                  onClick={() => setMostrarLancamentos((qtd) => qtd + 20)}
                  className="mt-2 px-3 py-1.5 text-xs"
                >
                  Mostrar mais antigos
                </Button>
              )}
            </>
          )}
        </Card>
      )}

      <Card>
        <TituloSecao
          acao={
            <Button
              variant="secondary"
              onClick={() => setFolha({ tipo: 'plano' })}
              className="px-3 py-1.5 text-xs"
            >
              Novo combinado
            </Button>
          }
        >
          Plano de ação
        </TituloSecao>
        {plano.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            Nenhum combinado ainda. Comece com um passo pequeno e com prazo — é o que a família
            consegue cumprir.
          </p>
        ) : (
          <ul className="divide-y divide-hairline">
            {plano.map((item) => (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p
                      className={clsx(
                        'text-sm font-semibold text-ink',
                        item.status === 'cumprido' && 'text-ink-muted line-through',
                      )}
                    >
                      {item.titulo}
                    </p>
                    {item.descricao && (
                      <p className="mt-0.5 text-sm text-ink-secondary">{item.descricao}</p>
                    )}
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {[
                        item.categoriaNome || null,
                        item.tetoValor != null ? `teto de ${formatBRL(item.tetoValor)}` : null,
                        item.prazo ? `até ${formatarData(item.prazo)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Sem prazo definido'}
                    </p>
                  </div>
                  <Selo tom={TOM_STATUS_PLANO[item.status]}>{ROTULO_STATUS_PLANO[item.status]}</Selo>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {item.status !== 'cumprido' && (
                    <BotaoTexto onClick={() => mudarPlano(item, 'cumprido')}>
                      Marcar cumprido
                    </BotaoTexto>
                  )}
                  {item.status === 'combinado' && (
                    <BotaoTexto onClick={() => mudarPlano(item, 'atrasado')}>
                      Marcar atrasado
                    </BotaoTexto>
                  )}
                  <BotaoTexto onClick={() => setFolha({ tipo: 'plano', editando: item })}>
                    Editar
                  </BotaoTexto>
                  <BotaoTexto
                    perigo
                    onClick={() =>
                      setFolha({
                        tipo: 'excluir',
                        rotulo: `O combinado "${item.titulo}" sai do plano.`,
                        acao: async () => {
                          await excluirRegistroConsultor('plano', item.id)
                          await recarregar()
                        },
                      })
                    }
                  >
                    Excluir
                  </BotaoTexto>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <TituloSecao
          acao={
            <Button
              variant="secondary"
              onClick={() => setFolha({ tipo: 'atribuirAula' })}
              className="px-3 py-1.5 text-xs"
            >
              Atribuir aula da Academia
            </Button>
          }
        >
          Academia CFO
        </TituloSecao>
        {progressoAcademia == null ? (
          <p className="text-sm text-ink-secondary">Lendo o progresso da família na Academia…</p>
        ) : progressoAcademia.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            A família ainda não registrou progresso na Academia CFO (ou ainda não entrou com login
            no app). Atribua uma aula para começar — ela aparece no plano de ação dela.
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {(['casa', 'zero'] as const).map((modo) => {
                const resumo = resumirAcademia(progressoAcademia, modo)
                return (
                  <div key={modo} className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
                    <dt className="text-xs text-ink-secondary">
                      Modo {modo === 'casa' ? 'da casa' : 'do zero'}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-ink">
                      {resumo.concluidas} aula(s) concluída(s) · {resumo.xp} XP
                    </dd>
                    {resumo.emAndamento > 0 && (
                      <dd className="text-xs text-ink-secondary">
                        {resumo.emAndamento} em andamento
                      </dd>
                    )}
                  </div>
                )
              })}
            </dl>
            <ul className="mt-3 grid gap-1 text-sm text-ink-secondary">
              {progressoAcademia
                .filter((p) => p.status !== 'em-andamento')
                .slice(-8)
                .map((p) => (
                  <li key={`${p.modo}-${p.aulaSlug}-${p.membroNome ?? ''}`}>
                    ✓{' '}
                    {AULAS_ATRIBUIVEIS.find((a) => a.modo === p.modo && a.slug === p.aulaSlug)
                      ?.titulo ?? p.aulaSlug}
                    {p.membroNome ? ` — ${p.membroNome}` : ''}
                    {p.status === 'missao-concluida' ? ' (missão feita)' : ''}
                    {p.xp ? ` · ${p.xp} XP` : ''}
                  </li>
                ))}
            </ul>
          </>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <TituloSecao
            acao={
              <Button
                variant="secondary"
                onClick={() => setFolha({ tipo: 'reuniao' })}
                className="px-3 py-1.5 text-xs"
              >
                Agendar
              </Button>
            }
          >
            Reuniões
          </TituloSecao>
          {reunioes.length === 0 ? (
            <p className="text-sm text-ink-secondary">Nenhuma reunião registrada ainda.</p>
          ) : (
            <ul className="divide-y divide-hairline">
              {reunioes.map((reuniao) => (
                <li key={reuniao.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="flex-1 text-sm font-semibold text-ink">
                      {formatarQuando(reuniao.quando)}
                    </p>
                    <Selo
                      tom={
                        reuniao.status === 'realizada'
                          ? 'good'
                          : reuniao.status === 'agendada'
                            ? 'warn'
                            : 'neutro'
                      }
                    >
                      {ROTULO_STATUS_REUNIAO[reuniao.status]}
                    </Selo>
                  </div>
                  {reuniao.pauta && (
                    <p className="mt-1 text-sm text-ink-secondary">
                      <strong className="text-ink">Pauta:</strong> {reuniao.pauta}
                    </p>
                  )}
                  {reuniao.decisoes && (
                    <p className="mt-1 text-sm text-ink-secondary">
                      <strong className="text-ink">Decisões:</strong> {reuniao.decisoes}
                    </p>
                  )}
                  {reuniao.proximaData && (
                    <p className="mt-1 text-xs text-ink-muted">
                      Próxima: {formatarData(reuniao.proximaData)}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-x-4">
                    <BotaoTexto onClick={() => setFolha({ tipo: 'reuniao', editando: reuniao })}>
                      Editar / registrar decisões
                    </BotaoTexto>
                    <BotaoTexto
                      perigo
                      onClick={() =>
                        setFolha({
                          tipo: 'excluir',
                          rotulo: `A reunião de ${formatarQuando(reuniao.quando)} sai do histórico.`,
                          acao: async () => {
                            await excluirRegistroConsultor('reuniao', reuniao.id)
                            await recarregar()
                          },
                        })
                      }
                    >
                      Excluir
                    </BotaoTexto>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <TituloSecao
            acao={
              <Button
                variant="secondary"
                onClick={() => setFolha({ tipo: 'nota' })}
                className="px-3 py-1.5 text-xs"
              >
                Nova nota
              </Button>
            }
          >
            Orientações e notas
          </TituloSecao>
          {notas.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              Nenhuma orientação ainda. Uma frase curta e clara vale mais que um textão.
            </p>
          ) : (
            <ul className="divide-y divide-hairline">
              {notas.map((nota) => (
                <li key={nota.id} className="py-3">
                  <p className="whitespace-pre-wrap text-sm text-ink">{nota.texto}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Selo tom={nota.visivelFamilia ? 'good' : 'neutro'}>
                      {nota.visivelFamilia ? 'A família vê' : 'Só você vê'}
                    </Selo>
                    <span className="text-xs text-ink-muted">{formatarData(nota.criadoEm)}</span>
                    <BotaoTexto onClick={() => setFolha({ tipo: 'nota', editando: nota })}>
                      Editar
                    </BotaoTexto>
                    <BotaoTexto
                      perigo
                      onClick={() =>
                        setFolha({
                          tipo: 'excluir',
                          rotulo: 'Esta nota sai da ficha da família.',
                          acao: async () => {
                            await excluirRegistroConsultor('nota', nota.id)
                            await recarregar()
                          },
                        })
                      }
                    >
                      Excluir
                    </BotaoTexto>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <TituloSecao
          acao={
            <Button
              variant="secondary"
              onClick={() => setFolha({ tipo: 'honorario' })}
              className="px-3 py-1.5 text-xs"
            >
              Lançar honorário
            </Button>
          }
        >
          Honorários desta família
        </TituloSecao>
        <ListaHonorarios honorarios={honorarios} aoMudar={recarregar} />
      </Card>

      <Card>
        <TituloSecao>Encerrar o acompanhamento</TituloSecao>
        <p className="text-sm text-ink-secondary">
          Ao revogar, você perde o acesso aos dados desta família na hora. O plano, as reuniões e
          os honorários que você registrou continuam no seu painel.
        </p>
        <Button variant="danger" onClick={() => setFolha({ tipo: 'revogar' })} className="mt-3">
          Revogar acesso a esta família
        </Button>
      </Card>

      {folha?.tipo === 'lancamento' && dadosRemotos && podeLancar && (
        <FolhaLancamento
          vinculo={vinculo}
          dadosRemotos={dadosRemotos}
          editando={folha.editando}
          fechar={() => setFolha(null)}
          aoSalvar={recarregarAposLancamento}
        />
      )}
      {folha?.tipo === 'plano' && (
        <FolhaPlano
          vinculoId={vinculo.id}
          editando={folha.editando}
          fechar={() => setFolha(null)}
          aoSalvar={recarregar}
        />
      )}
      {folha?.tipo === 'reuniao' && (
        <FolhaReuniao
          vinculoId={vinculo.id}
          editando={folha.editando}
          fechar={() => setFolha(null)}
          aoSalvar={recarregar}
        />
      )}
      {folha?.tipo === 'nota' && (
        <FolhaNota
          vinculoId={vinculo.id}
          editando={folha.editando}
          fechar={() => setFolha(null)}
          aoSalvar={recarregar}
        />
      )}
      {folha?.tipo === 'atribuirAula' && (
        <FolhaAtribuirAula
          vinculoId={vinculo.id}
          fechar={() => setFolha(null)}
          aoSalvar={recarregar}
        />
      )}
      {folha?.tipo === 'honorario' && (
        <FolhaHonorario
          vinculos={[vinculo]}
          vinculoFixo={vinculo.id}
          fechar={() => setFolha(null)}
          aoSalvar={recarregar}
        />
      )}
      {folha?.tipo === 'revogar' && (
        <FolhaConfirmar
          titulo={`Revogar acesso a ${vinculo.nomeFamilia}?`}
          texto="Você deixa de ver os dados desta família imediatamente. Para voltar a acompanhar, será preciso um novo convite e uma nova autorização dela."
          rotuloConfirmar="Sim, revogar acesso"
          fechar={() => setFolha(null)}
          aoConfirmar={async () => {
            await revogarVinculoConsultor(vinculo.id)
            await recarregar()
            voltar()
          }}
        />
      )}
      {folha?.tipo === 'excluir' && (
        <FolhaConfirmar
          titulo="Excluir mesmo?"
          texto={folha.rotulo}
          rotuloConfirmar="Excluir"
          fechar={() => setFolha(null)}
          aoConfirmar={folha.acao}
        />
      )}
    </div>
  )
}
