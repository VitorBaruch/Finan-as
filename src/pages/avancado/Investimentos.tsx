import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BANCO_AMPLIADO_VAZIO,
  buscarBancoAmpliado,
  buscarEstadoBanco,
  diasConsentimentoBanco,
  rotuloStatusBanco,
  sincronizarBancoAgora,
  type BancoAmpliado,
  type EstadoBancoConectado,
} from '../../cloud/bancoConectado'
import { useAuthNuvem } from '../../cloud/AuthContext'
import { bancoAmpliadoDemonstracao, estadoBancoDemonstracao } from '../../demonstracao/retrato'
import { useEstadoAvancado } from '../../cloud/avancado'
import {
  resumirInvestimentos,
  type InvestimentoAvancadoEstendido,
} from '../../domain/avancadoInvestimentos'
import {
  ROTULO_TIPO_INVESTIMENTO,
  type InvestimentoAvancado,
  type TipoInvestimento,
} from '../../domain/avancadoEstado'
import { formatBRL, formatDataCurta, hojeISO } from '../../domain/format'
import { EstadoVazio } from '../nova/comum'
import { AvisoNuvemOffline } from '../../components/EstadoOffline'
import { guardarRetratoNuvem, lerRetratoNuvem, useRede } from '../../components/estadoOfflineUtil'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoData, CampoNumero, CampoSelect, CampoTexto,
  Grade, HeroRelatorio, ListaFatias, Secao, Selo,
} from './comum'
import { btn, btn2, btnPerigo, uid } from './estilos'
import {
  alocacao,
  agruparPosicoes,
  chaveParDuplicidade,
  detectarDuplicidades,
  ehBRL,
  faturasProximas,
  normalizarTextoInvestimento,
  posicoesContadas,
  resumirEmprestimosBanco,
  rotuloMovimentoInvestimento,
  totaisBanco,
  totalCombinado,
  unificarPosicoes,
  vencimentosCombinados,
  type CriterioAgrupamento,
  type OrigemPosicao,
  type PosicaoUnificada,
} from './investimentosBanco'

/**
 * Investimentos: posição do banco conectado (Pluggy, só leitura) +
 * cadastro manual como complemento, sem contar duas vezes.
 * Faturas e empréstimos do banco aparecem como resumo (posição, nunca
 * lançamento) ligando para Vencimentos e Planejador de Dívidas.
 */

const VAZIO: Omit<InvestimentoAvancadoEstendido, 'id'> = {
  nome: '', tipo: 'renda-fixa', instituicao: '', valorAplicado: 0,
  valorAtual: 0, objetivo: '', vencimento: '', dataAplicacao: '',
  isentoIr: false, conglomerado: '',
}

function formatMoeda(valor: number, moeda: string): string {
  if (ehBRL(moeda)) return formatBRL(valor)
  try {
    return valor.toLocaleString('pt-BR', { style: 'currency', currency: moeda })
  } catch {
    return `${moeda} ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
  }
}

/** yyyy-MM-dd → dd/mm/aaaa sem fuso no meio. */
function formatDataAno(dataISO: string): string {
  const [ano, mes, dia] = dataISO.slice(0, 10).split('-')
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : dataISO
}

function formatQuando(iso: string | null): string {
  if (!iso) return 'ainda não'
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return 'ainda não'
  return data.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

function textoDias(dias: number): string {
  if (dias < 0) return `venceu há ${-dias} dia(s)`
  if (dias === 0) return 'vence hoje'
  if (dias === 1) return 'vence amanhã'
  return `em ${dias} dia(s)`
}

function textoConsentimento(conexao: EstadoBancoConectado['conexoes'][number]): string | null {
  const dias = diasConsentimentoBanco(conexao)
  if (dias != null) {
    if (dias < 0) return 'Consentimento expirado: renove a autorização no Passport/banco.'
    if (dias <= 30) return `Consentimento expira em ${dias} dia(s): renove no Passport antes de vencer.`
    return `Consentimento válido por mais ${dias} dia(s).`
  }
  if (conexao.consentimentoStatus) return `Consentimento: ${conexao.consentimentoStatus}.`
  return null
}

const classeCartao =
  'animar-subir rounded-3xl border border-hairline bg-surface p-4 shadow-sm sm:p-5'
const classeChip = (ativo: boolean) =>
  `rounded-full px-3 py-1.5 text-xs font-semibold transition ${
    ativo
      ? 'bg-gradient-to-b from-accent to-accent-hover text-white'
      : 'bg-surface-2 text-ink-secondary hover:text-ink'
  }`

export default function Investimentos() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const { estado, atualizar, origem } = useEstadoAvancado()
  const [novo, setNovo] = useState(VAZIO)
  const [inflacaoPremissa, setInflacaoPremissa] = useState(5)
  const [limiteFgc, setLimiteFgc] = useState(250000)
  const [agrupamento, setAgrupamento] = useState<CriterioAgrupamento>('tipo')
  const [filtroOrigem, setFiltroOrigem] = useState<'tudo' | OrigemPosicao>('tudo')
  const [busca, setBusca] = useState('')

  const [estadoBanco, setEstadoBanco] = useState<EstadoBancoConectado | null>(() =>
    demonstracao ? estadoBancoDemonstracao() : null,
  )
  const [ampliado, setAmpliado] = useState<BancoAmpliado>(() =>
    demonstracao ? bancoAmpliadoDemonstracao() : BANCO_AMPLIADO_VAZIO,
  )
  const [carregandoBanco, setCarregandoBanco] = useState(false)
  const [sincronizando, setSincronizando] = useState(false)
  const [mensagemSync, setMensagemSync] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [retratoEm, setRetratoEm] = useState<number | null>(null)
  const online = useRede()

  const recarregarBanco = useCallback(async () => {
    if (demonstracao || !usuario) return
    const chave = `investimentos-banco:${usuario.id}`
    type Retrato = { estadoBanco: EstadoBancoConectado; ampliado: BancoAmpliado }
    const usarRetrato = async () => {
      const retrato = await lerRetratoNuvem<Retrato>(chave, usuario.id)
      if (!retrato) return false
      setEstadoBanco(retrato.dados.estadoBanco)
      setAmpliado(retrato.dados.ampliado)
      setRetratoEm(retrato.atualizadoEm)
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await usarRetrato()
      return
    }
    setCarregandoBanco(true)
    try {
      const [estadoLido, ampliadoLido] = await Promise.all([
        buscarEstadoBanco(),
        buscarBancoAmpliado(),
      ])
      setEstadoBanco(estadoLido)
      setAmpliado(ampliadoLido)
      setRetratoEm(null)
      void guardarRetratoNuvem(chave, usuario.id, { estadoBanco: estadoLido, ampliado: ampliadoLido })
    } catch {
      if (!(await usarRetrato())) {
        setMensagemSync({
          tipo: 'erro',
          texto: 'Não foi possível ler as posições do banco agora. O cadastro manual segue valendo.',
        })
      }
    } finally {
      setCarregandoBanco(false)
    }
  }, [usuario, demonstracao])

  useEffect(() => {
    void recarregarBanco()
  }, [recarregarBanco])

  async function sincronizarAgora() {
    setSincronizando(true)
    setMensagemSync(null)
    try {
      const resultado = await sincronizarBancoAgora()
      const partes = [
        `${resultado.investimentos} investimento(s)`,
        `${resultado.faturas} fatura(s)`,
        `${resultado.emprestimos} empréstimo(s)`,
        `${resultado.novas} lançamento(s) novo(s)`,
      ]
      setMensagemSync({
        tipo: resultado.erros.length > 0 ? 'erro' : 'ok',
        texto:
          (resultado.erros.length > 0
            ? `Sincronização com problema: ${resultado.erros.join(' · ')}`
            : `Sincronizado: ${partes.join(', ')} lido(s) do banco.`) +
          (resultado.avisos.length > 0 ? ` Avisos: ${resultado.avisos.join(' · ')}` : ''),
      })
      await recarregarBanco()
    } catch (e) {
      setMensagemSync({
        tipo: 'erro',
        texto: e instanceof Error ? e.message : 'A sincronização falhou.',
      })
    } finally {
      setSincronizando(false)
    }
  }

  const conexoesAtivas = useMemo(
    () => (estadoBanco?.conexoes ?? []).filter((c) => c.status !== 'desconectado'),
    [estadoBanco],
  )
  const instituicaoPorConexao = useMemo(
    () => Object.fromEntries(conexoesAtivas.map((c) => [c.id, c.instituicao])),
    [conexoesAtivas],
  )
  const contaPorId = useMemo(
    () => new Map((estadoBanco?.contas ?? []).map((c) => [c.id, c])),
    [estadoBanco],
  )
  const objetivosBanco = useMemo(
    () => estado.investimentosBanco?.objetivos ?? {},
    [estado.investimentosBanco],
  )
  const paresDistintos = useMemo(
    () => estado.investimentosBanco?.paresDistintos ?? [],
    [estado.investimentosBanco],
  )

  const duplicidades = useMemo(
    () => detectarDuplicidades(estado.investimentos, ampliado.investimentos, instituicaoPorConexao, paresDistintos),
    [estado.investimentos, ampliado.investimentos, instituicaoPorConexao, paresDistintos],
  )
  const posicoes = useMemo(
    () =>
      unificarPosicoes({
        banco: ampliado.investimentos,
        manuais: estado.investimentos,
        instituicaoPorConexao,
        objetivosBanco,
        duplicidades,
      }),
    [ampliado.investimentos, estado.investimentos, instituicaoPorConexao, objetivosBanco, duplicidades],
  )
  const contadas = useMemo(() => posicoesContadas(posicoes), [posicoes])
  const combinado = useMemo(() => totalCombinado(posicoes), [posicoes])
  const bancoTotais = useMemo(() => totaisBanco(ampliado.investimentos), [ampliado.investimentos])
  const resumoManual = useMemo(
    () =>
      resumirInvestimentos(
        estado.investimentos as InvestimentoAvancadoEstendido[],
        hojeISO(),
        180,
        { inflacaoAnualPct: inflacaoPremissa, limiteFgcPorInstituicao: limiteFgc },
      ),
    [estado.investimentos, inflacaoPremissa, limiteFgc],
  )
  const hoje = hojeISO()
  const vencimentos = useMemo(() => vencimentosCombinados(posicoes, hoje, 180), [posicoes, hoje])
  const faturas = useMemo(() => faturasProximas(ampliado.faturas, hoje, 4), [ampliado.faturas, hoje])
  const emprestimos = useMemo(
    () => resumirEmprestimosBanco(ampliado.emprestimos),
    [ampliado.emprestimos],
  )
  const movimentosRecentes = useMemo(() => {
    const nomePorId = new Map(ampliado.investimentos.map((i) => [i.id, i.nome]))
    return [...ampliado.movimentosInvestimento]
      .sort((a, b) => b.data.localeCompare(a.data))
      .slice(0, 15)
      .map((m) => ({ ...m, nomeInvestimento: nomePorId.get(m.investimentoId) ?? 'Investimento' }))
  }, [ampliado])
  const objetivosExistentes = useMemo(
    () =>
      [...new Set([
        ...estado.investimentos.map((i) => i.objetivo.trim()),
        ...Object.values(objetivosBanco).map((o) => o.trim()),
      ].filter(Boolean))].sort(),
    [estado.investimentos, objetivosBanco],
  )

  const posicoesFiltradas = useMemo(() => {
    const termo = normalizarTextoInvestimento(busca)
    return contadas.filter((p) => {
      if (filtroOrigem !== 'tudo' && p.origem !== filtroOrigem) return false
      if (!termo) return true
      const alvo = normalizarTextoInvestimento(
        `${p.nome} ${p.tipoRotulo} ${p.instituicao} ${p.objetivo} ${p.banco?.codigo ?? ''} ${p.banco?.emissor ?? ''}`,
      )
      return termo.split(' ').every((t) => alvo.includes(t))
    })
  }, [contadas, filtroOrigem, busca])
  const grupos = useMemo(
    () => agruparPosicoes(posicoesFiltradas, agrupamento),
    [posicoesFiltradas, agrupamento],
  )
  const alocacaoInstituicao = useMemo(() => alocacao(posicoes, 'instituicao'), [posicoes])

  const editarManual = (id: string, patch: Partial<InvestimentoAvancadoEstendido>) =>
    atualizar((e) => ({
      ...e,
      investimentos: e.investimentos.map((i) =>
        i.id === id ? ({ ...i, ...patch } as InvestimentoAvancado) : i,
      ),
    }))

  const salvarObjetivoBanco = (bancoId: string, objetivo: string) =>
    atualizar((e) => {
      const objetivos = { ...(e.investimentosBanco?.objetivos ?? {}) }
      if (objetivo.trim()) objetivos[bancoId] = objetivo.trim()
      else delete objetivos[bancoId]
      return {
        ...e,
        investimentosBanco: {
          objetivos,
          paresDistintos: e.investimentosBanco?.paresDistintos ?? [],
        },
      }
    })

  const marcarDistintos = (manualId: string, bancoId: string) =>
    atualizar((e) => ({
      ...e,
      investimentosBanco: {
        objetivos: e.investimentosBanco?.objetivos ?? {},
        paresDistintos: [
          ...new Set([
            ...(e.investimentosBanco?.paresDistintos ?? []),
            chaveParDuplicidade(manualId, bancoId),
          ]),
        ],
      },
    }))

  const removerManual = (id: string) =>
    atualizar((e) => ({ ...e, investimentos: e.investimentos.filter((x) => x.id !== id) }))

  const temBanco = conexoesAtivas.length > 0
  const podeSincronizar = Boolean(usuario && estadoBanco?.tenhoCredencial)
  const ultimaSync = estadoBanco?.ultimaSincronizacao
  const suspeitas = posicoes.filter((p) => p.duplicidadeDe)

  function renderPosicao(p: PosicaoUnificada) {
    const b = p.banco
    return (
      <li key={p.chave} className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="min-w-0 font-medium text-ink">
            {p.nome}{' '}
            <Selo tom={p.origem === 'banco' ? 'good' : 'neutro'}>
              {p.origem === 'banco' ? 'Banco' : 'Manual'}
            </Selo>
            {b && !b.ehMinha && (
              <span className="ml-1 text-xs font-normal text-ink-secondary">(de outro membro)</span>
            )}
          </p>
          <p className="shrink-0 font-semibold text-ink">
            {p.valorOriginal == null ? 'sem valor' : formatMoeda(p.valorOriginal, p.moeda)}
            {p.valor == null && p.valorOriginal != null && (
              <span className="ml-1 text-xs font-normal text-ink-muted">(fora do total em R$)</span>
            )}
          </p>
        </div>
        <p className="mt-0.5 text-sm text-ink-secondary">
          {p.tipoRotulo}
          {b?.subtipoPluggy ? ` · ${b.subtipoPluggy}` : ''} · {p.instituicao}
          {p.objetivo ? ` · objetivo: ${p.objetivo}` : ''}
          {p.vencimento ? ` · vence ${formatDataAno(p.vencimento)}` : ''}
          {p.lucro != null && (
            <span className={p.lucro < 0 ? 'text-[var(--c-bad)]' : 'text-[var(--c-good)]'}>
              {' '}· {p.origem === 'banco' ? 'lucro' : 'ganho'} {formatBRL(p.lucro)}
            </span>
          )}
        </p>
        {b && (
          <p className="mt-0.5 text-xs text-ink-muted">
            {[
              b.codigo ? `código ${b.codigo}` : '',
              b.emissor && b.emissor !== p.instituicao ? `emissor ${b.emissor}` : '',
              b.quantidade != null
                ? `${b.quantidade.toLocaleString('pt-BR')} cota(s)${b.precoUnitario != null ? ` × ${formatMoeda(b.precoUnitario, b.moeda)}` : ''}`
                : '',
              b.valorBruto != null && ehBRL(b.moeda) ? `bruto ${formatBRL(b.valorBruto)}` : '',
              b.impostos != null && ehBRL(b.moeda) ? `impostos ${formatBRL(b.impostos)}` : '',
              b.atualizadaEm ? `lido em ${formatQuando(b.atualizadaEm)}` : '',
            ].filter(Boolean).join(' · ')}
          </p>
        )}
        {p.manual && (
          <p className="mt-0.5 text-xs text-ink-muted">
            Aplicado {formatBRL(p.manual.valorAplicado)} · edição no cadastro manual abaixo.
          </p>
        )}
        {b && (
          <label className="mt-2 flex max-w-sm items-center gap-2 text-xs font-medium text-ink-secondary">
            Objetivo
            <input
              key={`${b.id}:${p.objetivo}`}
              type="text"
              list="objetivos-investimentos"
              defaultValue={p.objetivo}
              placeholder="Reserva, casa… (anotação sua)"
              aria-label={`Objetivo de ${p.nome}`}
              className="w-full rounded-xl border border-hairline-strong bg-white/60 px-2.5 py-1.5 text-sm text-ink dark:bg-white/5"
              onBlur={(e) => {
                if (e.target.value.trim() !== p.objetivo) salvarObjetivoBanco(b.id, e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              }}
            />
          </label>
        )}
      </li>
    )
  }

  return (
    <div className="space-y-4">
      <CabecalhoAvancado
        pergunta="Quanto você tem investido?"
        apoio={demonstracao ? 'Retrato fictício do Banco Exemplo e cadastro manual da família da demonstração, sem conexão real.' : 'Posição do banco conectado e cadastro manual num lugar só, por tipo, instituição e objetivo.'}
        ajuda="Com o banco conectado, as posições vêm do Pluggy Passport em somente leitura: ninguém movimenta seu dinheiro. O cadastro manual é complemento para o que o banco não mostra — se um manual parecer repetir uma posição do banco, a tela avisa e não conta duas vezes. Faturas e empréstimos do banco são resumo de posição, nunca lançamento. Sem recomendação de onde investir."
        primeiroPasso="Conecte o banco em Configurações ou cadastre um investimento manual abaixo."
      />

      <HeroRelatorio
        tom={combinado.total > 0 ? 'good' : 'neutro'}
        rotulo="Total investido hoje (líquido)"
        valor={formatBRL(combinado.total)}
        frase={
          contadas.length === 0
            ? 'Nenhuma posição ainda — conecte o banco ou cadastre na mão abaixo.'
            : `${bancoTotais.quantidade} posição(ões) no banco · ${estado.investimentos.length - suspeitas.length} manual(is) contada(s)` +
              (suspeitas.length > 0
                ? ` · ${suspeitas.length} manual(is) fora do total por possível duplicidade`
                : '') +
              ` · manual ${origem === 'nuvem' ? 'salvo na nuvem' : 'salvo neste aparelho'}`
        }
        contas={[
          { rotulo: 'No banco (líquido)', valor: formatBRL(combinado.banco) },
          { rotulo: 'Manual (complemento)', valor: formatBRL(combinado.manual) },
          {
            rotulo: bancoTotais.brutoParcial ? 'Bruto no banco (parcial)' : 'Bruto no banco',
            valor: bancoTotais.bruto == null ? '—' : formatBRL(bancoTotais.bruto),
          },
          {
            rotulo: bancoTotais.lucroParcial ? 'Lucro no banco (parcial)' : 'Lucro no banco',
            valor: bancoTotais.lucro == null ? '—' : formatBRL(bancoTotais.lucro),
          },
          {
            rotulo: 'Impostos no banco',
            valor: bancoTotais.impostos == null ? '—' : formatBRL(bancoTotais.impostos),
          },
          { rotulo: 'Aplicado (manual)', valor: formatBRL(resumoManual.totalAplicado) },
          {
            rotulo: 'Ganho manual (estimativa)',
            valor:
              resumoManual.rentabilidadeSimplesPct == null
                ? formatBRL(resumoManual.ganho)
                : `${formatBRL(resumoManual.ganho)} (${resumoManual.rentabilidadeSimplesPct.toLocaleString('pt-BR')}%)`,
          },
          { rotulo: 'IR estimado (manual)', valor: formatBRL(resumoManual.irEstimadoTotal) },
        ]}
      />
      {bancoTotais.outrasMoedas > 0 && (
        <p className="-mt-2 text-sm text-ink-secondary">
          {bancoTotais.outrasMoedas} posição(ões) em outra moeda aparece(m) na lista, mas fica(m)
          fora do total em reais — sem câmbio inventado.
        </p>
      )}

      <AvisoNuvemOffline oQue="as posições do banco" retratoEm={retratoEm} />
      {/* Consentimento e sincronização: sempre visível nesta tela. */}
      <section className={classeCartao} aria-label="Banco conectado, somente leitura">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink">Banco conectado</h3>
          <Selo tom="good">Somente leitura</Selo>
        </div>
        {demonstracao ? (
          <p className="mt-1 text-sm text-ink-secondary">
            Este é o <strong className="font-semibold text-ink">Banco Exemplo (demonstração)</strong>:
            posições, fatura e empréstimos fictícios para mostrar a tela cheia. Nenhum banco real
            está conectado, nenhuma credencial foi pedida e nada sincroniza daqui. Na conta real,
            a leitura é somente leitura e você pode revogar quando quiser.
          </p>
        ) : (
        <p className="mt-1 text-sm text-ink-secondary">
          A leitura é pelo Pluggy Passport, com a autorização que você deu no app do seu banco
          (Open Finance): o app lê saldos, investimentos, faturas e empréstimos, mas{' '}
          <strong className="font-semibold text-ink">ninguém paga, transfere ou movimenta</strong>{' '}
          seu dinheiro. Posição lida não vira lançamento — a aplicação já saiu da conta como
          transação. Você revoga em Configurações → Banco conectado, no Passport ou no banco.
        </p>
        )}

        {carregandoBanco && !estadoBanco ? (
          <p className="mt-3 text-sm text-ink-muted">Consultando suas conexões…</p>
        ) : !demonstracao && (!configurada || !usuario) ? (
          <p className="mt-3 text-sm text-ink-secondary">
            Você está sem login na nuvem: o cadastro manual funciona aqui, mas a posição do banco
            só aparece depois de entrar e conectar.{' '}
            <Link to="/configuracoes" className="font-semibold text-accent underline">
              Ir para Configurações
            </Link>
          </p>
        ) : !temBanco ? (
          <p className="mt-3 text-sm text-ink-secondary">
            Nenhum banco conectado ainda. Conectando, investimentos, faturas e empréstimos entram
            sozinhos na sincronização diária.{' '}
            <Link to="/configuracoes" className="font-semibold text-accent underline">
              Conectar em Configurações → Banco conectado
            </Link>
          </p>
        ) : (
          <>
            <ul className="mt-3 space-y-2">
              {conexoesAtivas.map((conexao) => {
                const consentimento = textoConsentimento(conexao)
                return (
                  <li key={conexao.id} className="rounded-2xl bg-surface-2/70 px-3 py-2.5 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium text-ink">
                        {conexao.instituicao}
                        {conexao.titular ? (
                          <span className="font-normal text-ink-secondary"> · {conexao.titular}</span>
                        ) : null}
                        {!conexao.ehMinha && (
                          <span className="font-normal text-ink-secondary"> (conexão de outro membro)</span>
                        )}
                      </p>
                      <span className="text-xs font-semibold text-ink-secondary">
                        {rotuloStatusBanco(conexao.status)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Última sincronização: {formatQuando(conexao.ultimaSincronizacao)}
                      {consentimento ? ` · ${consentimento}` : ''}
                    </p>
                    {conexao.ultimoErro && (
                      <p className="mt-0.5 text-xs font-medium text-[var(--c-bad)]">{conexao.ultimoErro}</p>
                    )}
                  </li>
                )
              })}
            </ul>
            {ultimaSync && (
              <p className="mt-2 text-xs text-ink-muted">
                Última execução ({ultimaSync.origem === 'agendado' ? 'automática' : 'manual'}) em{' '}
                {formatQuando(ultimaSync.iniciadaEm)}: {ultimaSync.investimentos ?? 0}{' '}
                investimento(s), {ultimaSync.faturas ?? 0} fatura(s), {ultimaSync.emprestimos ?? 0}{' '}
                empréstimo(s) lido(s).
                {ultimaSync.avisos ? ` Avisos: ${ultimaSync.avisos}` : ''}
                {ultimaSync.erro ? ` Erro: ${ultimaSync.erro}` : ''}
              </p>
            )}
            {bancoTotais.quantidade === 0 && !carregandoBanco && (
              <p className="mt-2 text-sm text-ink-secondary">
                O banco ainda não mandou investimentos nesta leitura. Pode ser a primeira
                sincronização (transação nova leva até 1 dia) ou o Passport não liberar esse
                endpoint para a sua conexão — o aviso da sincronização, quando houver, aparece
                acima. Nada foi inventado aqui.
              </p>
            )}
          </>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {podeSincronizar && (
            <button type="button" className={btn} disabled={sincronizando || !online} onClick={() => void sincronizarAgora()}>
              {sincronizando ? 'Sincronizando…' : 'Sincronizar agora'}
            </button>
          )}
          <Link to="/configuracoes" className={btn2}>
            Gerenciar conexão
          </Link>
        </div>
        {temBanco && usuario && !estadoBanco?.tenhoCredencial && (
          <p className="mt-2 text-xs text-ink-muted">
            A conexão é de outro membro da família: só quem conectou sincroniza na mão. A leitura
            automática continua todo dia.
          </p>
        )}
        {mensagemSync && (
          <p
            className={
              mensagemSync.tipo === 'ok'
                ? 'mt-3 rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-sm text-[var(--c-good)]'
                : 'mt-3 rounded-xl bg-[var(--c-bad-soft)] px-3 py-2 text-sm text-[var(--c-bad)]'
            }
          >
            {mensagemSync.texto}
          </p>
        )}
      </section>

      {contadas.length === 0 && !carregandoBanco && (
        <EstadoVazio
          titulo="Nenhum investimento por aqui ainda"
          texto={
            temBanco
              ? 'O banco conectado ainda não mandou posições. Sincronize agora ou espere a leitura diária; enquanto isso, o cadastro manual abaixo já organiza o que você tem.'
              : 'Conecte seu banco para as posições entrarem sozinhas, ou cadastre na mão abaixo o que você já tem investido.'
          }
          acao={
            podeSincronizar ? (
              <button type="button" className={btn} disabled={sincronizando || !online} onClick={() => void sincronizarAgora()}>
                {sincronizando ? 'Sincronizando…' : 'Sincronizar agora'}
              </button>
            ) : (
              <Link to="/configuracoes" className={btn}>
                Conectar o banco
              </Link>
            )
          }
        />
      )}

      {suspeitas.length > 0 && (
        <section className={classeCartao} aria-label="Possível duplicidade entre manual e banco">
          <h3 className="font-display text-lg font-semibold text-ink">Possível duplicidade</h3>
          <p className="mt-1 text-sm text-ink-secondary">
            Estes cadastros manuais parecem repetir uma posição que o banco já manda. Para não
            contar duas vezes, eles estão <strong className="font-semibold text-ink">fora do
            total</strong> ({formatBRL(combinado.manualForaPorDuplicidade)}). Se for o mesmo
            investimento, remova o manual; se forem diferentes, marque e os dois voltam a contar.
          </p>
          <ul className="mt-3 space-y-2">
            {suspeitas.map((p) => (
              <li key={p.chave} className="rounded-2xl bg-surface-2/70 px-3 py-2.5 text-sm">
                <p className="text-ink">
                  <Selo tom="warn">Possível duplicidade</Selo>{' '}
                  <strong className="font-semibold">{p.nome}</strong> (manual,{' '}
                  {formatBRL(p.valor ?? 0)}) ×{' '}
                  <strong className="font-semibold">{p.duplicidadeDe?.nome}</strong> (banco,{' '}
                  {formatBRL(p.duplicidadeDe?.saldoLiquido ?? 0)})
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={btn2}
                    onClick={() => p.manual && p.duplicidadeDe && marcarDistintos(p.manual.id, p.duplicidadeDe.id)}
                  >
                    São investimentos diferentes
                  </button>
                  <button
                    type="button"
                    className={btnPerigo}
                    onClick={() => p.manual && removerManual(p.manual.id)}
                  >
                    Remover o manual
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {contadas.length > 0 && (
        <Secao
          titulo="Suas posições"
          apoio="Banco e manual juntos, com a origem marcada. Objetivo da posição do banco é anotação sua."
          aberta
        >
          <datalist id="objetivos-investimentos">
            {objetivosExistentes.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Agrupar por</span>
            {(
              [
                ['tipo', 'Tipo'],
                ['instituicao', 'Instituição'],
                ['objetivo', 'Objetivo'],
              ] as [CriterioAgrupamento, string][]
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                className={classeChip(agrupamento === valor)}
                aria-pressed={agrupamento === valor}
                onClick={() => setAgrupamento(valor)}
              >
                {rotulo}
              </button>
            ))}
            <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Origem</span>
            {(
              [
                ['tudo', 'Tudo'],
                ['banco', 'Banco'],
                ['manual', 'Manual'],
              ] as ['tudo' | OrigemPosicao, string][]
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                className={classeChip(filtroOrigem === valor)}
                aria-pressed={filtroOrigem === valor}
                onClick={() => setFiltroOrigem(valor)}
              >
                {rotulo}
              </button>
            ))}
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar posição…"
              aria-label="Buscar posição"
              className="min-w-40 flex-1 rounded-xl border border-hairline-strong bg-white/60 px-3 py-1.5 text-sm text-ink dark:bg-white/5 sm:max-w-56"
            />
          </div>

          {grupos.length === 0 ? (
            <p className="text-sm text-ink-secondary">Nenhuma posição com esse filtro.</p>
          ) : (
            grupos.map((grupo) => (
              <div key={grupo.rotulo}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold text-ink">{grupo.rotulo}</p>
                  <p className="text-sm text-ink-secondary">
                    {formatBRL(grupo.total)} · {grupo.percentual.toLocaleString('pt-BR')}% do total
                  </p>
                </div>
                <div className="mb-2 h-2 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-[var(--c-accent)]"
                    style={{ width: `${Math.min(100, Math.max(0, grupo.percentual))}%` }}
                  />
                </div>
                <ul className="space-y-2">{grupo.posicoes.map(renderPosicao)}</ul>
              </div>
            ))
          )}

          {bancoTotais.encerradas.length > 0 && (
            <details className="rounded-2xl border border-hairline px-3 py-2.5">
              <summary className="cursor-pointer text-sm font-semibold text-ink">
                Encerradas no banco ({bancoTotais.encerradas.length}) — fora do total
              </summary>
              <p className="mt-1 text-sm text-ink-secondary">
                Sumiram da leitura do banco (resgatadas ou encerradas). Ficam como histórico, sem
                somar no patrimônio.
              </p>
              <ul className="mt-2 space-y-1 text-sm text-ink-secondary">
                {bancoTotais.encerradas.map((i) => (
                  <li key={i.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      {i.nome} · {instituicaoPorConexao[i.conexaoId] ?? 'Banco'}
                    </span>
                    <span>
                      {i.saldoLiquido == null ? 'sem valor' : formatMoeda(i.saldoLiquido, i.moeda)}
                      {i.atualizadaEm ? ` · visto por último em ${formatQuando(i.atualizadaEm)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Secao>
      )}

      {contadas.length > 0 && (
        <Secao titulo="Alocação" apoio="Para onde o dinheiro está apontando: objetivo, tipo e instituição." aberta>
          <div className="grid gap-6 md:grid-cols-3">
            <ListaFatias titulo="Por objetivo" fatias={alocacao(posicoes, 'objetivo')} />
            <ListaFatias titulo="Por tipo" fatias={alocacao(posicoes, 'tipo')} />
            <ListaFatias titulo="Por instituição" fatias={alocacaoInstituicao} />
          </div>
          {(alocacaoInstituicao[0]?.percentual ?? 0) > 70 && (
            <p className="text-sm text-ink-secondary">
              Mais de 70% está numa instituição só ({alocacaoInstituicao[0].rotulo}). Não é erro,
              mas vale saber: se ela travar, trava quase tudo.
            </p>
          )}
        </Secao>
      )}

      {vencimentos.length > 0 && (
        <Secao titulo="Vencimentos próximos" apoio="Nos próximos 180 dias (ou já vencidos): decida antes o que fazer com o dinheiro." aberta>
          <ul className="space-y-2 text-sm">
            {vencimentos.map(({ posicao: p, diasParaVencer }) => (
              <li key={p.chave} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5">
                <span className="font-medium text-ink">
                  {p.nome} · {p.instituicao}{' '}
                  <Selo tom={p.origem === 'banco' ? 'good' : 'neutro'}>
                    {p.origem === 'banco' ? 'Banco' : 'Manual'}
                  </Selo>
                </span>
                <span className={diasParaVencer < 0 ? 'font-medium text-[var(--c-bad)]' : 'text-ink-secondary'}>
                  {p.valorOriginal == null ? '' : `${formatMoeda(p.valorOriginal, p.moeda)} · `}
                  vence {formatDataCurta(p.vencimento)} ({textoDias(diasParaVencer)})
                </span>
              </li>
            ))}
          </ul>
        </Secao>
      )}

      {(movimentosRecentes.length > 0 || (temBanco && bancoTotais.quantidade > 0)) && (
        <Secao titulo="Movimentos recentes no banco" apoio="Aplicações, resgates e proventos que o banco mandou. Só leitura: nada aqui vira lançamento." aberta={movimentosRecentes.length > 0}>
          {movimentosRecentes.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              O banco ainda não mandou movimentos das posições. Quando mandar, eles aparecem aqui
              do mais novo para o mais antigo.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {movimentosRecentes.map((m) => (
                <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5">
                  <span className="min-w-0 text-ink">
                    <span className="font-medium">{rotuloMovimentoInvestimento(m.tipoPluggy)}</span>
                    {' · '}
                    {m.nomeInvestimento}
                    {m.descricao && m.descricao !== m.nomeInvestimento ? (
                      <span className="text-ink-secondary"> · {m.descricao}</span>
                    ) : null}
                    <span className="block text-xs text-ink-muted">{formatDataAno(m.data)}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-ink">
                    {m.valor == null ? '—' : formatMoeda(m.valor, m.moeda)}
                    {m.quantidade != null && (
                      <span className="block text-right text-xs font-normal text-ink-muted">
                        {m.quantidade.toLocaleString('pt-BR')} cota(s)
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Secao>
      )}

      {(temBanco || faturas.length > 0 || emprestimos.quantidade > 0) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={classeCartao} aria-label="Faturas de cartão do banco">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-ink">Faturas do cartão</h3>
              <Selo tom="neutro">Banco</Selo>
            </div>
            {faturas.length === 0 ? (
              <p className="mt-2 text-sm text-ink-secondary">
                Nenhuma fatura aberta lida do banco ainda. Quando a sincronização trouxer, a
                próxima aparece aqui com vencimento e total.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {faturas.map(({ fatura, diasParaVencer, vencida }) => {
                  const conta = contaPorId.get(fatura.bancoContaId)
                  return (
                    <li key={fatura.id} className="rounded-2xl bg-surface-2/70 px-3 py-2.5 text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-medium text-ink">
                          {conta?.nome ?? 'Cartão'}
                          {instituicaoPorConexao[fatura.conexaoId] ? (
                            <span className="font-normal text-ink-secondary">
                              {' '}· {instituicaoPorConexao[fatura.conexaoId]}
                            </span>
                          ) : null}{' '}
                          <Selo tom={vencida ? 'bad' : 'warn'}>{vencida ? 'Vencida' : 'Aberta'}</Selo>
                        </p>
                        <p className="font-semibold text-ink">
                          {fatura.total == null ? 'sem total' : formatMoeda(fatura.total, fatura.moeda)}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {[
                          fatura.vencimento
                            ? `vence ${formatDataAno(fatura.vencimento)}${diasParaVencer != null ? ` (${textoDias(diasParaVencer)})` : ''}`
                            : 'sem vencimento informado',
                          fatura.fechamento ? `fechou ${formatDataAno(fatura.fechamento)}` : '',
                          fatura.minimo != null ? `mínimo ${formatMoeda(fatura.minimo, fatura.moeda)}` : '',
                          fatura.encargos != null && fatura.encargos > 0
                            ? `encargos ${formatMoeda(fatura.encargos, fatura.moeda)}`
                            : '',
                          fatura.pagamentos != null && fatura.pagamentos > 0
                            ? `já pago ${formatMoeda(fatura.pagamentos, fatura.moeda)}`
                            : '',
                          conta?.limiteDisponivel != null
                            ? `limite disponível ${formatBRL(conta.limiteDisponivel)}`
                            : '',
                        ].filter(Boolean).join(' · ')}
                      </p>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="mt-3 text-sm text-ink-secondary">
              A fatura é resumo do banco: as compras já são lançamentos do cartão, então nada é
              lançado de novo aqui.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/vencimentos" className={btn2}>Ver em Vencimentos</Link>
              <Link to="/cartoes" className={btn2}>Cartões</Link>
            </div>
          </section>

          <section className={classeCartao} aria-label="Empréstimos do banco">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-ink">Empréstimos no banco</h3>
              <Selo tom="neutro">Banco</Selo>
            </div>
            {emprestimos.quantidade === 0 ? (
              <p className="mt-2 text-sm text-ink-secondary">
                Nenhum empréstimo lido do banco. O Passport gratuito nem sempre libera esse dado —
                se recusar, o aviso fica na sincronização acima e o resto segue normal.
              </p>
            ) : (
              <>
                <p className="mt-2 text-sm text-ink-secondary">
                  {emprestimos.saldoDevedor != null ? (
                    <>
                      Saldo devedor de{' '}
                      <strong className="font-semibold text-ink">
                        {formatBRL(emprestimos.saldoDevedor)}
                      </strong>
                      {emprestimos.semSaldo > 0
                        ? ` (sem contar ${emprestimos.semSaldo} contrato(s) que o banco não detalhou)`
                        : ''}
                    </>
                  ) : (
                    <>
                      O banco listou {emprestimos.quantidade} contrato(s), mas não compartilhou
                      saldo devedor, parcela nem vencimento nesta leitura. Não é dívida zerada: é
                      dado que não veio. Confira no app do banco e cadastre no Planejador se
                      precisar do valor.
                    </>
                  )}
                  {emprestimos.parcelasMensais != null
                    ? ` · parcelas somam ${formatBRL(emprestimos.parcelasMensais)}/mês`
                    : ''}
                  {emprestimos.proximoVencimento
                    ? ` · próximo vencimento ${formatDataAno(emprestimos.proximoVencimento)}`
                    : ''}
                  .
                </p>
                <ul className="mt-3 space-y-2">
                  {emprestimos.lista.map((e) => (
                    <li key={e.id} className="rounded-2xl bg-surface-2/70 px-3 py-2.5 text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-medium text-ink">
                          {e.nome}
                          {instituicaoPorConexao[e.conexaoId] ? (
                            <span className="font-normal text-ink-secondary">
                              {' '}· {instituicaoPorConexao[e.conexaoId]}
                            </span>
                          ) : null}
                          {!e.ehMinha && (
                            <span className="font-normal text-ink-secondary"> (de outro membro)</span>
                          )}
                        </p>
                        <p className="font-semibold text-ink">
                          {e.saldoDevedor == null ? 'sem saldo' : formatMoeda(e.saldoDevedor, e.moeda)}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {[
                          e.valorParcela != null ? `parcela ${formatMoeda(e.valorParcela, e.moeda)}` : '',
                          e.parcelasRestantes != null
                            ? `${e.parcelasRestantes} parcela(s) restante(s)${e.parcelasTotal != null ? ` de ${e.parcelasTotal}` : ''}`
                            : '',
                          e.proximoVencimento ? `vence ${formatDataAno(e.proximoVencimento)}` : '',
                          e.cetAnual != null ? `CET ${e.cetAnual.toLocaleString('pt-BR')}% ao ano` : '',
                          e.cetAnual == null && e.taxaJuros != null
                            ? `taxa ${e.taxaJuros.toLocaleString('pt-BR')}%`
                            : '',
                          e.valorContratado != null
                            ? `contratado ${formatMoeda(e.valorContratado, e.moeda)}`
                            : '',
                        ].filter(Boolean).join(' · ')}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-sm text-ink-secondary">
              Saldo devedor é posição, não lançamento. Para montar o plano de quitação, use o
              Planejador com esses números.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/planejador-dividas" className={btn2}>Abrir Planejador de Dívidas</Link>
              <Link to="/vencimentos" className={btn2}>Ver em Vencimentos</Link>
            </div>
          </section>
        </div>
      )}

      <Secao titulo="Premissas da conta manual" apoio="Inflação para o ganho real e limite do FGC por instituição/conglomerado. Valem para o cadastro manual.">
        <Grade>
          <CampoNumero rotulo="Inflação premissa (% ao ano)" valor={inflacaoPremissa} aoMudar={setInflacaoPremissa} />
          <CampoNumero rotulo="Limite do FGC por instituição (R$)" valor={limiteFgc} aoMudar={setLimiteFgc} />
        </Grade>
        <p className="text-sm text-ink-secondary">
          Rentabilidade anualizada (CAGR) do manual:{' '}
          {resumoManual.cagrCarteiraAnualPct == null
            ? 'informe a data de aplicação'
            : `${resumoManual.cagrCarteiraAnualPct.toLocaleString('pt-BR')}% ao ano`}
          {' · '}ganho real vs inflação premissa:{' '}
          {resumoManual.ganhoReal == null ? '—' : formatBRL(resumoManual.ganhoReal)}
          {' · '}líquido estimado após IR: {formatBRL(resumoManual.totalLiquidoEstimado)}
        </p>
        {resumoManual.alertasFgc.map((alerta) => (
          <p key={alerta.instituicao} className="text-sm font-medium text-ink">
            Acima do FGC em {alerta.instituicao}: {formatBRL(alerta.valorCoberto)} em renda
            fixa/poupança, {formatBRL(alerta.excedente)} acima do limite de{' '}
            {formatBRL(alerta.limite)} — esse excedente não tem a garantia.
          </p>
        ))}
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">
          {resumoManual.premissas.map((premissa) => (
            <li key={premissa}>{premissa}</li>
          ))}
        </ul>
      </Secao>

      <Secao
        titulo="Adicionar investimento manual"
        apoio="Complemento para o que o banco não mostra. Valor aplicado é o que saiu do bolso; valor atual é quanto vale hoje. Se já está no banco conectado, não cadastre de novo."
        aberta={contadas.length === 0}
      >
        <Grade>
          <CampoTexto rotulo="Nome" valor={novo.nome} aoMudar={(nome) => setNovo({ ...novo, nome })} placeholder="Ex.: CDB 110% CDI" />
          <CampoSelect<TipoInvestimento>
            rotulo="Tipo"
            valor={novo.tipo}
            opcoes={(Object.keys(ROTULO_TIPO_INVESTIMENTO) as TipoInvestimento[]).map((t) => ({ valor: t, rotulo: ROTULO_TIPO_INVESTIMENTO[t] }))}
            aoMudar={(tipo) => setNovo({ ...novo, tipo })}
          />
          <CampoTexto rotulo="Instituição" valor={novo.instituicao} aoMudar={(instituicao) => setNovo({ ...novo, instituicao })} />
          <CampoTexto rotulo="Objetivo" valor={novo.objetivo} aoMudar={(objetivo) => setNovo({ ...novo, objetivo })} placeholder="Reserva, casa…" />
          <CampoNumero rotulo="Valor aplicado (R$)" valor={novo.valorAplicado} aoMudar={(valorAplicado) => setNovo({ ...novo, valorAplicado })} />
          <CampoNumero rotulo="Valor atual (R$)" valor={novo.valorAtual} aoMudar={(valorAtual) => setNovo({ ...novo, valorAtual })} />
          <CampoData rotulo="Vencimento (se tiver)" valor={novo.vencimento} aoMudar={(vencimento) => setNovo({ ...novo, vencimento })} />
          <CampoData rotulo="Data da aplicação" valor={novo.dataAplicacao} aoMudar={(dataAplicacao) => setNovo({ ...novo, dataAplicacao })} />
          <CampoTexto rotulo="Conglomerado (se souber)" valor={novo.conglomerado ?? ''} aoMudar={(conglomerado) => setNovo({ ...novo, conglomerado })} placeholder="Grupo financeiro do banco" />
          <CampoSelect
            rotulo="Imposto de renda"
            valor={novo.isentoIr ? 'isento' : 'tributavel'}
            opcoes={[
              { valor: 'tributavel', rotulo: 'Tributável (CDB, Tesouro…)' },
              { valor: 'isento', rotulo: 'Isento (LCI/LCA…)' },
            ]}
            aoMudar={(v) => setNovo({ ...novo, isentoIr: v === 'isento' })}
          />
        </Grade>
        <button
          type="button"
          className={btn}
          disabled={!novo.nome.trim()}
          onClick={() => {
            atualizar((e) => ({ ...e, investimentos: [...e.investimentos, { ...novo, id: uid() }] }))
            setNovo(VAZIO)
          }}
        >
          Adicionar manual
        </button>
      </Secao>

      {estado.investimentos.length > 0 && (
        <Secao titulo="Cadastro manual" apoio="Atualize o valor atual de vez em quando para a conta ficar honesta. Posição do banco não se edita aqui — ela vem da leitura.">
          <ul className="space-y-4">
            {(estado.investimentos as InvestimentoAvancadoEstendido[]).map((i) => {
              const detalhe = resumoManual.detalhes.find((d) => d.investimento.id === i.id)
              const duplicada = duplicidades.get(i.id)
              return (
                <li key={i.id} className="rounded-2xl border border-hairline p-3">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-ink">
                      {i.nome || 'Sem nome'} <Selo tom="neutro">Manual</Selo>{' '}
                      <span className="text-sm font-normal text-ink-secondary">
                        {ROTULO_TIPO_INVESTIMENTO[i.tipo]} · {i.instituicao || 'sem instituição'}
                        {i.objetivo ? ` · ${i.objetivo}` : ''}
                      </span>
                    </p>
                    <button type="button" className={btnPerigo} onClick={() => removerManual(i.id)}>
                      Remover
                    </button>
                  </div>
                  {duplicada && (
                    <p className="mb-3 rounded-xl bg-[var(--c-warn-soft)] px-3 py-2 text-sm text-[var(--c-warn)]">
                      Possível duplicidade com “{duplicada.nome}” do banco: fora do total até você
                      remover este manual ou marcar que são investimentos diferentes (aviso no topo
                      da tela).
                    </p>
                  )}
                  <Grade>
                    <CampoNumero rotulo="Valor aplicado (R$)" valor={i.valorAplicado} aoMudar={(valorAplicado) => editarManual(i.id, { valorAplicado })} />
                    <CampoNumero rotulo="Valor atual (R$)" valor={i.valorAtual} aoMudar={(valorAtual) => editarManual(i.id, { valorAtual })} />
                    <CampoTexto rotulo="Objetivo" valor={i.objetivo} aoMudar={(objetivo) => editarManual(i.id, { objetivo })} />
                    <CampoData rotulo="Vencimento" valor={i.vencimento} aoMudar={(vencimento) => editarManual(i.id, { vencimento })} />
                    <CampoData rotulo="Data da aplicação" valor={i.dataAplicacao} aoMudar={(dataAplicacao) => editarManual(i.id, { dataAplicacao })} />
                    <CampoTexto rotulo="Conglomerado" valor={i.conglomerado ?? ''} aoMudar={(conglomerado) => editarManual(i.id, { conglomerado })} />
                    <CampoSelect
                      rotulo="Imposto de renda"
                      valor={i.isentoIr ? 'isento' : 'tributavel'}
                      opcoes={[
                        { valor: 'tributavel', rotulo: 'Tributável' },
                        { valor: 'isento', rotulo: 'Isento (LCI/LCA…)' },
                      ]}
                      aoMudar={(v) => editarManual(i.id, { isentoIr: v === 'isento' })}
                    />
                  </Grade>
                  {detalhe && (
                    <p className="mt-2 text-sm text-ink-secondary">
                      Ganho {formatBRL(detalhe.ganho)}
                      {detalhe.cagrAnualPct != null &&
                        ` · ${detalhe.cagrAnualPct.toLocaleString('pt-BR')}% ao ano desde a aplicação`}
                      {detalhe.ganhoReal != null &&
                        ` · ganho real ${formatBRL(detalhe.ganhoReal)}`}
                      {detalhe.irEstimado != null &&
                        ` · IR estimado ${formatBRL(detalhe.irEstimado)} (${detalhe.aliquotaIrPct?.toLocaleString('pt-BR')}%)`}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="text-sm text-ink-secondary">
            <button type="button" className={btn2} onClick={() => atualizar((e) => ({ ...e, investimentos: e.investimentos.map((i) => ({ ...i, valorAtual: i.valorAtual || i.valorAplicado })) }))}>
              Preencher valor atual vazio com o aplicado
            </button>
          </p>
        </Secao>
      )}

      <AvisoEstimativa texto="Posição do banco é a leitura mais recente do Pluggy Passport (somente leitura; pode atrasar até 1 dia). Rentabilidade anualizada, ganho real e IR do cadastro manual são estimativas pelas premissas da tela. Nada aqui é recomendação de investimento." />
    </div>
  )
}
