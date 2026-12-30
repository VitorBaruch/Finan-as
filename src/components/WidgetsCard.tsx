import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { Card } from './ui'
import { useAnaliseFinanceira } from './useAnaliseFinanceira'
import { hojeISO } from '../domain/format'
import { calcularLivrePorDia } from '../domain/livrePorDia'
import { calcularFolego } from '../domain/folego'
import { movimentoDoDia } from '../domain/movimentoDoDia'
import { saldoConta } from '../domain/reports'
import { reaisDe, resumirAssinaturas } from '../domain/assinaturas'
import {
  DEFINICOES_WIDGETS,
  type EntradaWidgetsSnapshot,
  type ModoPrivacidadeWidget,
} from '../domain/widgetsSnapshot'
import {
  lerPrivacidadeWidgets,
  limparSnapshotWidgets,
  obterEstadoWidgets,
  salvarPrivacidadeWidgets,
  salvarSnapshotWidgets,
  type EstadoWidgetsNativo,
} from '../nativo/widgets'

function faixaLivre(valor: number): 'tranquilo' | 'justo' | 'apertado' | 'negativo' {
  if (valor < 0) return 'negativo'
  if (valor < 30) return 'apertado'
  if (valor < 80) return 'justo'
  return 'tranquilo'
}

/** Monta a entrada real dos 12 widgets já sem conta privada/titular oculto. */
export function useEntradaWidgets(): EntradaWidgetsSnapshot {
  const dados = useAnaliseFinanceira()
  const pontoHoje = useLiveQuery(() => db.pontoRegistros.where('data').equals(hojeISO()).first(), [])
  return useMemo(() => {
    const hoje = hojeISO()
    const contasPublicas = dados.contas.filter((c) => !c.privadoDe && !c.arquivada)
    const idsPublicos = new Set(contasPublicas.map((c) => c.id))
    const lancamentosPublicos = dados.lancamentos.filter(
      (l) => !l.privadoDe && idsPublicos.has(l.contaId) && !(l.contaDestinoId != null && !idsPublicos.has(l.contaDestinoId)),
    )
    const titularesOcultos: string[] = []
    const livre = calcularLivrePorDia(contasPublicas, lancamentosPublicos)
    const folego = calcularFolego(contasPublicas, dados.categorias, lancamentosPublicos, dados.recorrentes, dados.orcamentos)
    const movimento = movimentoDoDia(lancamentosPublicos, contasPublicas, dados.categorias, hoje)
    const resumoAssinaturas = resumirAssinaturas(dados.assinaturas.filter((a) => idsPublicos.has(a.contaId)))
    const proximaFatura = dados.centralCartoes.cartoes
      .filter((c) => !c.arquivada && c.faturaAtual)
      .sort((a, b) => a.proximoVencimentoISO.localeCompare(b.proximoVencimentoISO))[0]
    const meta = [...dados.metas].sort((a, b) => a.prioridade - b.prioridade)[0]
    const contaMeta = meta ? contasPublicas.find((c) => c.id === meta.contaId) : undefined
    const orcamento = dados.orcamentos[0]
    const categoriaOrcamento = orcamento ? dados.categorias.find((c) => c.id === orcamento.categoriaId) : undefined
    const mes = hoje.slice(0, 7)
    const gastoOrcamento = orcamento
      ? lancamentosPublicos
          .filter((l) => l.tipo === 'despesa' && l.status === 'realizado' && l.categoriaId === orcamento.categoriaId && l.data.startsWith(mes))
          .reduce((soma, l) => soma + l.valor, 0)
      : null
    const fonte = dados.frescor.fontes.some((f) => f.fonte === 'pluggy') ? 'pluggy' : dados.frescor.provisorios.quantidade > 0 ? 'notificacao' : 'manual'
    const base = {
      demonstracao: dados.demonstracao,
      titularesOcultos,
      contasPrivadasNomes: dados.contas.filter((c) => c.privadoDe).map((c) => c.nome),
      atualizadoEm: dados.frescor.atualizadoEmMaisRecente,
      fonte: fonte as EntradaWidgetsSnapshot['fonte'],
      provisorio: dados.frescor.provisorios.quantidade > 0,
    }
    return {
      ...base,
      livreHoje: { valor: livre.livrePorDiaAntesDaReceitaSeguro, faixa: faixaLivre(livre.livrePorDiaAntesDaReceita), diasRestantesMes: livre.diasAntesDaReceita },
      contasMes: {
        pagas: dados.contasEsperadas.resolvidas,
        total: dados.contasEsperadas.total,
        valorPendente: reaisDe(dados.contasEsperadas.totalFaltanteCentavos),
        valorVencido: reaisDe(dados.contasEsperadas.itens.filter((i) => i.estado === 'vencida').reduce((s, i) => s + i.valorEsperadoCentavos, 0)),
        qtdVencidas: dados.contasEsperadas.vencidas,
        itens: dados.contasEsperadas.itens.filter((i) => idsPublicos.has(i.contaId)).slice(0, 3).map((i) => ({
          rotulo: i.descricao,
          valor: reaisDe(i.valorEsperadoCentavos),
          data: i.dataEsperadaISO,
          status: i.resolvida ? 'paga' : i.estado === 'vencida' ? 'vencida' : 'pendente',
        })),
      },
      proximaFatura: proximaFatura
        ? { rotulo: proximaFatura.nome, contaNome: proximaFatura.nome, valor: reaisDe(proximaFatura.faturaAtual!.totalCentavos), data: proximaFatura.proximoVencimentoISO }
        : {},
      assinaturas: {
        totalMensal: reaisDe(resumoAssinaturas.totalMensalCentavos),
        quantidade: resumoAssinaturas.ativasProvaveis,
        proxima: resumoAssinaturas.proximaCobranca
          ? { rotulo: resumoAssinaturas.proximaCobranca.nome, valor: reaisDe(resumoAssinaturas.proximaCobranca.valorCentavos), data: resumoAssinaturas.proximaCobranca.dataISO }
          : null,
        itens: dados.assinaturas.filter((a) => a.ativaProvavel && idsPublicos.has(a.contaId)).slice(0, 3).map((a) => ({
          rotulo: a.nome,
          valor: a.custoMensal,
          data: a.proximaCobrancaProvavelISO,
        })),
      },
      acoesRapidas: { pontoAtivo: Boolean(pontoHoje?.entrada && !pontoHoje?.saida), pontoDesde: pontoHoje?.entrada ?? null },
      casalFamilia: { pendencias: dados.contasEsperadas.vencidas + dados.contasEsperadas.faltantes },
      folego: { dias: folego.diasFolego, falta: folego.faltaHoje, custoMes: folego.custoMes },
      meta: meta && contaMeta
        ? { nome: meta.nome, atual: saldoConta(contaMeta, lancamentosPublicos, { status: 'realizado', ateData: hoje }), alvo: meta.valorAlvo, dataAlvo: meta.dataAlvo }
        : {},
      meuTrabalho: {
        pontoAtivo: Boolean(pontoHoje?.entrada && !pontoHoje?.saida),
        pontoDesde: pontoHoje?.entrada ?? null,
      },
      orcamento: orcamento && categoriaOrcamento
        ? { categoria: categoriaOrcamento.nome, gasto: gastoOrcamento, limite: orcamento.valorLimite }
        : {},
      movimentoHoje: {
        entradas: movimento.entrou,
        saidas: movimento.saiu,
        quantidade: movimento.quantidadeRealizados,
        itens: movimento.itens.filter((i) => !i.previsto).slice(0, 3).map((i) => ({
          rotulo: i.lancamento.descricao,
          valor: i.lancamento.valor,
          tipo: i.direcao === 'entrou' ? 'entrada' : 'saida',
        })),
      },
      possoComprar: { limiteHoje: livre.livrePorDiaAntesDaReceitaSeguro, faixa: faixaLivre(livre.livrePorDiaAntesDaReceita) },
    }
  }, [dados, pontoHoje])
}

/** Grava o snapshot ao abrir e sempre que os dados mudam; demo/logout limpa. */
export function SincronizadorWidgets() {
  const entrada = useEntradaWidgets()
  const { usuario, demonstracao, carregando } = useAnaliseFinanceira()
  const ultimaChave = useRef('')
  useEffect(() => {
    if (carregando) return
    if (demonstracao || !usuario) {
      void limparSnapshotWidgets()
      ultimaChave.current = ''
      return
    }
    const chave = JSON.stringify(entrada)
    if (chave === ultimaChave.current) return
    ultimaChave.current = chave
    void salvarSnapshotWidgets(entrada)
  }, [entrada, usuario, demonstracao, carregando])
  return null
}

const ROTULOS_PRIVACIDADE: { id: ModoPrivacidadeWidget; titulo: string; texto: string }[] = [
  { id: 'discreto', titulo: 'Discreto (recomendado)', texto: 'Sem valores nem nomes: só contagens, percentuais e prazos.' },
  { id: 'completo', titulo: 'Completo', texto: 'Valores e nomes na tela inicial. Conta privada e titular oculto continuam fora.' },
  { id: 'oculto', titulo: 'Oculto', texto: 'Nenhum número: só o convite para abrir o app. Ações rápidas continuam.' },
]

export function WidgetsCard() {
  const entrada = useEntradaWidgets()
  const [privacidade, setPrivacidade] = useState<ModoPrivacidadeWidget>(() => lerPrivacidadeWidgets())
  const [estado, setEstado] = useState<EstadoWidgetsNativo | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    void obterEstadoWidgets().then(setEstado)
  }, [])

  async function escolher(modo: ModoPrivacidadeWidget) {
    setPrivacidade(salvarPrivacidadeWidgets(modo))
    const resultado = await salvarSnapshotWidgets({ ...entrada, privacidade: modo })
    setAviso(
      resultado.gravado
        ? 'Privacidade salva e widgets atualizados.'
        : 'Privacidade salva neste aparelho. Na web não há widget; no Android ela vale ao abrir o app.',
    )
    void obterEstadoWidgets().then(setEstado)
  }

  return (
    <Card>
      <h3 className="font-display text-lg font-semibold text-ink">Widgets na tela inicial (Android)</h3>
      <p className="mt-1 text-sm text-ink-secondary">
        Segure um espaço vazio da tela inicial do celular → Widgets → Finanças da Família → escolha e arraste.
        Toque num widget para abrir a tela certa; voz, foto, boleto e ponto abrem direto na ação.
        {estado && estado.totalInstalados > 0 ? ` Instalados agora: ${estado.totalInstalados}.` : ' Nenhum instalado detectado neste aparelho.'}
      </p>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-ink">Privacidade dos widgets</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {ROTULOS_PRIVACIDADE.map((opcao) => (
            <button
              key={opcao.id}
              type="button"
              aria-pressed={privacidade === opcao.id}
              onClick={() => void escolher(opcao.id)}
              className={clsx(
                'rounded-2xl border p-3 text-left transition',
                privacidade === opcao.id ? 'border-accent bg-accent/10 ring-1 ring-accent/40' : 'border-hairline bg-surface-2/50 hover:border-accent/50',
              )}
            >
              <span className="block text-sm font-semibold text-ink">{opcao.titulo}</span>
              <span className="mt-0.5 block text-xs text-ink-secondary">{opcao.texto}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {aviso && <p className="mt-3 text-sm text-[var(--c-good)]" aria-live="polite">{aviso}</p>}
      <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        {DEFINICOES_WIDGETS.map((widget) => (
          <li key={widget.id} className="rounded-2xl bg-surface-2/60 px-3 py-2">
            <span className="font-semibold text-ink">{widget.titulo}</span>
            <span className="text-ink-muted"> · {widget.celulas.largura}×{widget.celulas.altura}</span>
            {estado?.instalados[widget.id] ? <span className="text-[var(--c-good)]"> · instalado</span> : null}
            <span className="block text-xs text-ink-secondary">{widget.descricao}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-ink-muted">
        O widget mostra a última foto dos números gerada pelo app, com carimbo de atualização; ele não acessa o banco sozinho.
        Na demonstração e ao sair da conta, o conteúdo é limpo. Widgets são só do Android instalado: não há aplicativo nem widgets para iPhone.
      </p>
    </Card>
  )
}
