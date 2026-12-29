import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { baixarBackup, limparTodosOsDados, montarBackup, restaurarBackup } from '../db/backup'
import { registrarBackupBaixado } from '../cloud/preferenciasSeguranca'
import { registrarBackupExternoFeito } from '../db/backupAgendado'
import { exportarPlanilhaCompleta } from '../domain/exportarPlanilha'
import { definirOperadorAtual, obterOperadorAtual } from '../domain/operador'
import { buscarCotacaoOnline, cotacaoAtual, MOEDAS_ESTRANGEIRAS, NOME_MOEDA } from '../domain/moeda'
import type { Moeda } from '../domain/types'
import { Button, Card, Input, Label, PageHeader } from '../components/ui'
import { ThemeToggle } from '../components/ThemeToggle'
import BackupAutomaticoCard from '../components/BackupAutomaticoCard'
import { BackupAgendadoCard } from '../components/BackupAgendadoCard'
import BancoConectadoCard from '../components/BancoConectadoCard'
import FamiliaCard from '../components/FamiliaCard'
import TitularesCard from '../components/TitularesCard'
import ConsultorCard from '../components/ConsultorCard'
import { MeuConsultorProCard } from './consultor/MeuConsultorPro'
import SegurancaCard from '../components/SegurancaCard'
import BiometriaCard from '../components/BiometriaCard'
import UsoSemInternetCard from '../components/UsoSemInternetCard'
import NotificacoesBancoCard from '../components/NotificacoesBancoCard'
import ConectarIaCard from '../components/ConectarIaCard'
import RevisaoDadosCard from '../components/RevisaoDadosCard'
import { WidgetsCard } from '../components/WidgetsCard'
import ComecarDoZeroCard from '../components/ComecarDoZeroCard'
import MeusDadosCard from '../components/MeusDadosCard'
import { AlertasVencimento } from '../components/AlertasVencimento'
import { DemonstracaoCard } from '../components/Demonstracao'
import { demonstracaoAtiva } from '../demonstracao/modo'
import { abrirApresentacao } from '../components/Apresentacao'
import { abrirTour } from '../components/TourGuiado'
import { atualizarEstadoApresentacao, useEstadoApresentacao } from '../cloud/preferenciasApresentacao'
import { progressoPassos, resolverPassos } from '../domain/apresentacao'
import { useFatosPassos } from '../components/Apresentacao'
import { DetalhesTecnicos } from '../components/DetalhesTecnicos'
import { CardRecolhivel, ProvedorCardsRecolhiveis } from '../components/CardRecolhivel'
import {
  abrirCardRecolhivel,
  alternarCardRecolhivel,
  chaveCardRecolhivel,
  estadoInicialCards,
  valorEstadoCard,
} from '../domain/cardsRecolhiveis'
import { useModoSimples } from '../components/useModoSimples'
import { AvisoNuvemOffline } from '../components/EstadoOffline'
import { useRede } from '../components/estadoOfflineUtil'
import {
  buscarItensConfiguracoes,
  grupoDoItem,
  GRUPOS_CONFIGURACOES,
  ITENS_CONFIGURACOES,
  itensDoGrupo,
  type GrupoConfiguracoes,
  type ItemConfiguracoes,
} from '../domain/configuracoesIndice'

function CotacoesCard() {
  const online = useRede()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const [valores, setValores] = useState<Partial<Record<Moeda, string>>>({})
  const [carregando, setCarregando] = useState<Moeda | null>(null)
  const [erros, setErros] = useState<Partial<Record<Moeda, string>>>({})

  const moedasEmUso = MOEDAS_ESTRANGEIRAS.filter((m) => (contas ?? []).some((c) => c.moeda === m))
  if (moedasEmUso.length === 0) return null

  function valorAtual(moeda: Moeda): string {
    if (valores[moeda] !== undefined) return valores[moeda]!
    return String(cotacaoAtual(moeda, cotacoes ?? []))
  }

  async function salvarManual(moeda: Moeda) {
    const numero = Number(valorAtual(moeda).replace(',', '.'))
    if (!Number.isFinite(numero) || numero <= 0) {
      setErros({ ...erros, [moeda]: 'Informe um número maior que zero.' })
      return
    }
    setErros({ ...erros, [moeda]: '' })
    const existente = cotacoes?.find((c) => c.moeda === moeda)
    if (existente) {
      await db.cotacoes.update(existente.id!, { paraBRL: numero, atualizadoEm: new Date().toISOString() })
    } else {
      await db.cotacoes.add({ moeda, paraBRL: numero, atualizadoEm: new Date().toISOString() })
    }
  }

  async function atualizarOnline(moeda: Moeda) {
    setCarregando(moeda)
    setErros({ ...erros, [moeda]: '' })
    try {
      const valor = await buscarCotacaoOnline(moeda)
      setValores({ ...valores, [moeda]: String(valor) })
      const existente = cotacoes?.find((c) => c.moeda === moeda)
      if (existente) {
        await db.cotacoes.update(existente.id!, { paraBRL: valor, atualizadoEm: new Date().toISOString() })
      } else {
        await db.cotacoes.add({ moeda, paraBRL: valor, atualizadoEm: new Date().toISOString() })
      }
    } catch (err) {
      setErros({ ...erros, [moeda]: err instanceof Error ? err.message : 'Não foi possível buscar a cotação.' })
    } finally {
      setCarregando(null)
    }
  }

  return (
    <CardRecolhivel id="cotacoes">
      <AvisoNuvemOffline oQue="a cotação online" retratoEm={cotacoes?.[0] ? new Date(cotacoes[0].atualizadoEm).getTime() : null} />
      <p className="mb-3 text-sm text-ink-secondary">
        Quanto vale 1 unidade dessa moeda em Reais — usado pra converter contas em moeda estrangeira nos totais
        consolidados (Dashboard, Indicadores, Patrimônio). "Atualizar" busca a cotação do dia numa fonte pública
        (Frankfurter/Banco Central Europeu); sem internet ou se o serviço estiver fora do ar, informe manualmente.
      </p>
      <div className="space-y-3">
        {moedasEmUso.map((moeda) => {
          const registro = cotacoes?.find((c) => c.moeda === moeda)
          return (
            <div key={moeda} className="border-t border-hairline pt-3 first:border-t-0 first:pt-0">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Label>
                    1 {moeda} ({NOME_MOEDA[moeda]}) =
                  </Label>
                  <Input value={valorAtual(moeda)} onChange={(e) => setValores({ ...valores, [moeda]: e.target.value })} />
                </div>
                <Button variant="secondary" onClick={() => salvarManual(moeda)}>
                  Salvar
                </Button>
                <Button onClick={() => atualizarOnline(moeda)} disabled={carregando === moeda || !online}>
                  {carregando === moeda ? 'Buscando...' : 'Atualizar'}
                </Button>
              </div>
              {erros[moeda] && <p className="mt-1 text-xs font-medium text-[#d03b3b]">{erros[moeda]}</p>}
              <p className="mt-1 text-xs text-ink-muted">
                {registro ? `Atualizado em ${new Date(registro.atualizadoEm).toLocaleString('pt-BR')}` : 'Nunca cadastrada'}
              </p>
            </div>
          )
        })}
      </div>
    </CardRecolhivel>
  )
}

function ApresentacaoCard() {
  const estado = useEstadoApresentacao()
  const { fatos } = useFatosPassos()
  const passos = estado ? resolverPassos(estado, fatos) : []
  const progresso = progressoPassos(passos)
  const pendentes = passos.filter((p) => p.situacao === 'pendente').length
  return (
    <CardRecolhivel id="apresentacao">
      <p className="mb-3 text-sm text-ink-secondary">
        O passeio de boas-vindas pelo app inteiro — as quatro perguntas, casal e família,
        dívidas, relatórios, trabalho e Academia, na ordem do seu perfil — a configuração
        guiada de quem está chegando e o tour nas telas de verdade.
        {estado && estado.situacao !== 'nova'
          ? ` Primeiros passos: ${progresso.resolvidos} de ${progresso.total} resolvidos.`
          : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={abrirApresentacao}>Ver apresentação</Button>
        <Button variant="secondary" onClick={abrirTour}>Passeio guiado pelas telas</Button>
        {estado?.checklistDispensado && pendentes > 0 && (
          <Button
            variant="secondary"
            onClick={() =>
              atualizarEstadoApresentacao((atual) => ({
                ...atual,
                checklistDispensado: false,
                situacao: atual.situacao === 'nova' ? 'pulada' : atual.situacao,
              }))
            }
          >
            Mostrar checklist na tela Hoje
          </Button>
        )}
      </div>
    </CardRecolhivel>
  )
}

/**
 * Modo simples (padrão): tela limpa para quem só usa o app. Detalhe
 * técnico/admin fica atrás de "Detalhes técnicos", nomeado no título —
 * nada some, só sai da frente. A escolha vale neste aparelho, então
 * cada pessoa da família deixa do seu jeito no próprio celular.
 */
function ModoSimplesCard() {
  const [simples, definirSimples] = useModoSimples()
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Modo simples</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        {simples
          ? 'Ligado: o app mostra só o uso do dia a dia, em português comum. Detalhes técnicos (como a conexão do banco funciona por dentro, onde os dados ficam, registros) ficam guardados atrás de “Detalhes técnicos”, para abrir quando quiser.'
          : 'Desligado: todos os detalhes técnicos e de administração aparecem direto nas telas. Ligue para voltar à tela limpa do dia a dia.'}
      </p>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
        <input
          type="checkbox"
          checked={simples}
          onChange={(e) => definirSimples(e.target.checked)}
          className="h-5 w-5 shrink-0"
          aria-label="Modo simples"
        />
        Usar o modo simples neste aparelho
      </label>
    </Card>
  )
}

/**
 * Organização da tela (domain/configuracoesIndice é a fonte da ordem):
 * essencial aberto primeiro (conta, família, banco), avançado/admin
 * recolhido no fim, busca/índice no topo para ir direto ao cartão.
 * Grupo recolhido continua montado, só escondido — nenhum cartão some,
 * nenhum formulário preenchido se perde ao recolher e abrir de novo.
 * Cartão condicional que não aparece (ex.: biometria fora do app
 * instalado) deixa a âncora vazia, e `empty:hidden` não abre buraco.
 */
function ItemConfig({
  id,
  destacado,
  className,
  children,
}: {
  id: string
  destacado: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      id={`config-${id}`}
      tabIndex={-1}
      className={`scroll-mt-24 rounded-3xl empty:hidden focus:outline-none ${
        destacado ? 'ring-2 ring-accent ring-offset-4 ring-offset-transparent' : ''
      } ${className ?? ''}`}
    >
      {children}
    </div>
  )
}

function SecaoGrupo({
  grupo,
  aberto,
  aoAlternar,
  children,
}: {
  grupo: GrupoConfiguracoes
  aberto: boolean
  aoAlternar: () => void
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`config-grupo-${grupo.id}-titulo`} className="scroll-mt-24" id={`config-grupo-${grupo.id}`}>
      <button
        type="button"
        onClick={aoAlternar}
        aria-expanded={aberto}
        aria-controls={`config-grupo-${grupo.id}-conteudo`}
        className="flex w-full items-center justify-between gap-3 rounded-2xl px-1 py-2 text-left hover:bg-surface-2/60"
      >
        <span>
          <span id={`config-grupo-${grupo.id}-titulo`} className="block text-base font-semibold text-ink">
            {grupo.titulo}
          </span>
          <span className="block text-sm text-ink-secondary">{grupo.descricao}</span>
        </span>
        <span
          aria-hidden="true"
          className={`shrink-0 text-lg text-ink-muted transition-transform ${aberto ? 'rotate-90' : ''}`}
        >
          ▸
        </span>
      </button>
      <div
        id={`config-grupo-${grupo.id}-conteudo`}
        hidden={!aberto}
        className={aberto ? 'mt-3 grid gap-6 lg:grid-cols-2' : undefined}
      >
        {children}
      </div>
    </section>
  )
}

function BotaoItemIndice({
  item,
  aoIr,
}: {
  item: ItemConfiguracoes
  aoIr: (item: ItemConfiguracoes) => void
}) {
  return (
    <button
      type="button"
      onClick={() => aoIr(item)}
      className="rounded-xl bg-surface-2 px-3 py-2 text-left text-sm font-medium text-ink hover:bg-hairline-strong/40"
    >
      {item.titulo}
      <span className="block text-xs font-normal text-ink-muted">
        {grupoDoItem(item).titulo}
        {item.nota ? ` · ${item.nota}` : ''}
      </span>
    </button>
  )
}

/** Busca + índice no topo: a pessoa digita o que quer e cai no cartão. */
function IndiceConfiguracoes({
  busca,
  aoBuscar,
  resultados,
  indiceCompleto,
  aoAlternarIndice,
  aoIrParaItem,
  aoIrParaGrupo,
}: {
  busca: string
  aoBuscar: (valor: string) => void
  resultados: ItemConfiguracoes[]
  indiceCompleto: boolean
  aoAlternarIndice: () => void
  aoIrParaItem: (item: ItemConfiguracoes) => void
  aoIrParaGrupo: (grupo: GrupoConfiguracoes) => void
}) {
  const buscando = busca.trim().length > 0
  return (
    <div className="mb-8 rounded-3xl border border-hairline bg-surface/60 p-4">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (resultados[0]) aoIrParaItem(resultados[0])
        }}
      >
        <label htmlFor="busca-configuracoes" className="mb-1 block text-sm font-semibold text-ink">
          O que você quer ajustar?
        </label>
        <div className="flex gap-2">
          <Input
            id="busca-configuracoes"
            type="search"
            value={busca}
            onChange={(e) => aoBuscar(e.target.value)}
            placeholder="Ex.: senha, convidar família, banco, backup…"
            autoComplete="off"
          />
          {buscando && (
            <Button type="button" variant="secondary" onClick={() => aoBuscar('')}>
              Limpar
            </Button>
          )}
        </div>
      </form>

      {buscando ? (
        resultados.length > 0 ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
            {resultados.map((item) => (
              <BotaoItemIndice key={item.id} item={item} aoIr={aoIrParaItem} />
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink-secondary" aria-live="polite">
            Nada com esse nome por aqui. Tente “senha”, “família”, “banco” ou “backup” — ou abra o índice
            completo abaixo.
          </p>
        )
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {GRUPOS_CONFIGURACOES.map((grupo) => (
            <button
              key={grupo.id}
              type="button"
              onClick={() => aoIrParaGrupo(grupo)}
              className="rounded-full bg-surface-2 px-3 py-1.5 text-sm font-medium text-ink hover:bg-hairline-strong/40"
            >
              {grupo.titulo}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={aoAlternarIndice}
        aria-expanded={indiceCompleto}
        className="mt-3 text-sm font-semibold text-accent hover:underline"
      >
        {indiceCompleto ? 'Esconder índice completo' : 'Ver índice completo'}
      </button>
      {indiceCompleto && (
        <div className="mt-3 space-y-4">
          {GRUPOS_CONFIGURACOES.map((grupo) => (
            <div key={grupo.id}>
              <p className="mb-2 text-xs font-semibold tracking-wide text-ink-muted uppercase">{grupo.titulo}</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {itensDoGrupo(grupo.id).map((item) => (
                  <BotaoItemIndice key={item.id} item={item} aoIr={aoIrParaItem} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Configuracoes() {
  const demonstracao = demonstracaoAtiva()
  const [simples] = useModoSimples()
  const totalContas = useLiveQuery(() => db.contas.count(), [])
  const totalLancamentos = useLiveQuery(() => db.lancamentos.count(), [])
  const totalCategorias = useLiveQuery(() => db.categorias.count(), [])
  const totalMetas = useLiveQuery(() => db.metas.count(), [])
  const totalItensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.count(), [])

  const inputRef = useRef<HTMLInputElement>(null)
  const [mensagem, setMensagem] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [operador, setOperador] = useState(obterOperadorAtual())

  // Grupos: essencial aberto, resto recolhido (ver configuracoesIndice).
  const [gruposAbertos, setGruposAbertos] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(GRUPOS_CONFIGURACOES.map((g) => [g.id, g.abertoPorPadrao])),
  )
  // Cards extensos e ocasionais: fechados por padrão, escolha salva
  // neste aparelho; busca/índice/link direto abrem o card encontrado.
  const [cardsAbertos, setCardsAbertos] = useState<Record<string, boolean>>(() =>
    estadoInicialCards(
      ITENS_CONFIGURACOES.filter((i) => i.recolhivel).map((i) => i.id),
      (chave) => {
        try {
          return localStorage.getItem(chave)
        } catch {
          return null
        }
      },
    ),
  )
  function salvarCard(id: string, aberto: boolean) {
    try {
      localStorage.setItem(chaveCardRecolhivel(id), valorEstadoCard(aberto))
    } catch {
      // vale só nesta visita
    }
  }
  const controleCards = useMemo(
    () => ({
      abertos: cardsAbertos,
      alternar: (id: string) =>
        setCardsAbertos((atual) => {
          const proximo = alternarCardRecolhivel(atual, id)
          salvarCard(id, !!proximo[id])
          return proximo
        }),
      abrir: (id: string) =>
        setCardsAbertos((atual) => {
          salvarCard(id, true)
          return abrirCardRecolhivel(atual, id)
        }),
    }),
    [cardsAbertos],
  )
  const [busca, setBusca] = useState('')
  const [indiceCompleto, setIndiceCompleto] = useState(false)
  const [destacado, setDestacado] = useState<string | null>(null)
  const resultadosBusca = useMemo(() => buscarItensConfiguracoes(busca), [busca])

  useEffect(() => {
    if (!destacado) return
    const timer = window.setTimeout(() => setDestacado(null), 3000)
    return () => window.clearTimeout(timer)
  }, [destacado])

  /** Abre o grupo (e qualquer "Detalhes técnicos" no caminho) e rola até lá. */
  function rolarParaAncora(idAncora: string) {
    window.setTimeout(() => {
      const elemento = document.getElementById(idAncora)
      if (!elemento) return
      let ancestral = elemento.parentElement
      while (ancestral) {
        if (ancestral instanceof HTMLDetailsElement) ancestral.open = true
        ancestral = ancestral.parentElement
      }
      elemento.scrollIntoView({ behavior: 'smooth', block: 'start' })
      // Card recolhível: o foco cai no botão de abrir/fechar, que é
      // onde a pessoa (e o leitor de tela) entende onde chegou.
      const botao = elemento.querySelector<HTMLElement>('[data-card-recolhivel-botao]')
      ;(botao ?? elemento).focus({ preventScroll: true })
    }, 60)
  }

  function irParaItem(item: ItemConfiguracoes) {
    setGruposAbertos((atual) => ({ ...atual, [item.grupoId]: true }))
    // Quem procurou quer ver o conteúdo: card recolhível abre sozinho.
    if (item.recolhivel) controleCards.abrir(item.id)
    setDestacado(item.id)
    rolarParaAncora(`config-${item.id}`)
  }

  function irParaGrupo(grupo: GrupoConfiguracoes) {
    setGruposAbertos((atual) => ({ ...atual, [grupo.id]: true }))
    rolarParaAncora(`config-grupo-${grupo.id}`)
  }

  // Link direto (#config-familia) cai no cartão, já com o grupo aberto.
  useEffect(() => {
    const ancora = window.location.hash.replace('#', '')
    const item = ITENS_CONFIGURACOES.find((i) => `config-${i.id}` === ancora)
    if (item) irParaItem(item)
    // Só na chegada à tela; irParaItem usa apenas setters estáveis.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function salvarOperador() {
    definirOperadorAtual(operador)
    setMensagem({ tipo: 'ok', texto: 'Nome salvo. Novas alterações vão aparecer com esse nome na Auditoria.' })
  }

  async function exportar() {
    if (demonstracao) {
      setMensagem({ tipo: 'erro', texto: 'Na demonstração, o backup é fictício e nenhum arquivo real é baixado.' })
      return
    }
    const backup = await montarBackup()
    baixarBackup(backup)
    registrarBackupExternoFeito()
    void registrarBackupBaixado()
    setMensagem({ tipo: 'ok', texto: 'Backup baixado com sucesso.' })
  }

  async function exportarPlanilha() {
    if (demonstracao) {
      setMensagem({ tipo: 'erro', texto: 'Na demonstração, a planilha é fictícia e nenhum arquivo real é baixado.' })
      return
    }
    await exportarPlanilhaCompleta()
    setMensagem({ tipo: 'ok', texto: 'Planilha baixada com sucesso.' })
  }

  function abrirSeletorDeArquivo() {
    if (demonstracao) {
      setMensagem({ tipo: 'erro', texto: 'Na demonstração, não dá para restaurar um backup real. Saia da demonstração para usar seus dados.' })
      return
    }
    inputRef.current?.click()
  }

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return

    const confirmar = window.confirm(
      'Importar este backup vai APAGAR todos os dados atuais do app e substituir pelo conteúdo do arquivo. Tem certeza que quer continuar?',
    )
    if (!confirmar) return

    try {
      const texto = await arquivo.text()
      const json = JSON.parse(texto)
      await restaurarBackup(json)
      setMensagem({ tipo: 'ok', texto: 'Backup restaurado com sucesso.' })
    } catch (err) {
      setMensagem({ tipo: 'erro', texto: err instanceof Error ? err.message : 'Não foi possível importar o arquivo.' })
    }
  }

  async function limparTudo() {
    if (demonstracao) {
      setMensagem({ tipo: 'erro', texto: 'Na demonstração, use “Restaurar demonstração” para recomeçar só a família fictícia.' })
      return
    }
    const confirmar = window.confirm(
      'Isso vai apagar TODOS os dados do app (contas, lançamentos, categorias, metas, patrimônio) permanentemente. Não é possível desfazer. Tem certeza?',
    )
    if (!confirmar) return
    await limparTodosOsDados()
    setMensagem({ tipo: 'ok', texto: 'Todos os dados foram apagados.' })
  }

  const grupo = (id: string) => GRUPOS_CONFIGURACOES.find((g) => g.id === id)!
  const alternarGrupo = (id: string) =>
    setGruposAbertos((atual) => ({ ...atual, [id]: !atual[id] }))

  return (
    <ProvedorCardsRecolhiveis valor={controleCards}>
    <div>
      <PageHeader
        title="Configurações"
        subtitle={
          simples
            ? 'Sua conta, sua família e seu banco primeiro. Use a busca para ir direto ao que você precisa.'
            : 'Conta, família e banco primeiro; avançado e administração recolhidos no fim.'
        }
      />

      <IndiceConfiguracoes
        busca={busca}
        aoBuscar={setBusca}
        resultados={resultadosBusca}
        indiceCompleto={indiceCompleto}
        aoAlternarIndice={() => setIndiceCompleto((v) => !v)}
        aoIrParaItem={irParaItem}
        aoIrParaGrupo={irParaGrupo}
      />

      <div className="mb-8">
        <ItemConfig id="demonstracao" destacado={destacado === 'demonstracao'}>
          <DemonstracaoCard />
        </ItemConfig>
      </div>

      <div className="space-y-8">
        <SecaoGrupo
          grupo={grupo('conta-seguranca')}
          aberto={!!gruposAbertos['conta-seguranca']}
          aoAlternar={() => alternarGrupo('conta-seguranca')}
        >
          <ItemConfig id="seguranca" destacado={destacado === 'seguranca'}>
            <SegurancaCard />
          </ItemConfig>
          <ItemConfig id="uso-sem-internet" destacado={destacado === 'uso-sem-internet'}>
            <UsoSemInternetCard />
          </ItemConfig>
          <ItemConfig id="biometria" destacado={destacado === 'biometria'}>
            <BiometriaCard />
          </ItemConfig>
        </SecaoGrupo>

        <SecaoGrupo
          grupo={grupo('familia-pessoas')}
          aberto={!!gruposAbertos['familia-pessoas']}
          aoAlternar={() => alternarGrupo('familia-pessoas')}
        >
          <ItemConfig id="familia" destacado={destacado === 'familia'}>
            <FamiliaCard />
          </ItemConfig>
          <ItemConfig id="titulares" destacado={destacado === 'titulares'}>
            <TitularesCard />
          </ItemConfig>
          <ItemConfig id="consultor" destacado={destacado === 'consultor'}>
            <ConsultorCard />
          </ItemConfig>
        </SecaoGrupo>

        <SecaoGrupo
          grupo={grupo('banco-avisos')}
          aberto={!!gruposAbertos['banco-avisos']}
          aoAlternar={() => alternarGrupo('banco-avisos')}
        >
          <ItemConfig id="banco-conectado" destacado={destacado === 'banco-conectado'}>
            <BancoConectadoCard />
          </ItemConfig>
          <ItemConfig id="notificacoes-banco" destacado={destacado === 'notificacoes-banco'}>
            <NotificacoesBancoCard />
          </ItemConfig>
          <ItemConfig id="avisos-vencimento" destacado={destacado === 'avisos-vencimento'}>
            <AlertasVencimento />
          </ItemConfig>
        </SecaoGrupo>

        <SecaoGrupo
          grupo={grupo('aparencia-ajuda')}
          aberto={!!gruposAbertos['aparencia-ajuda']}
          aoAlternar={() => alternarGrupo('aparencia-ajuda')}
        >
          <ItemConfig id="widgets" destacado={destacado === 'widgets'}>
            <WidgetsCard />
          </ItemConfig>

          <ItemConfig id="modo-simples" destacado={destacado === 'modo-simples'}>
            <ModoSimplesCard />
          </ItemConfig>
          <ItemConfig id="aparencia" destacado={destacado === 'aparencia'}>
            <Card>
              <h3 className="mb-2 text-sm font-semibold text-ink">Aparência</h3>
              <p className="mb-3 text-sm text-ink-secondary">
                <strong>Colorido</strong> é o visual novo, com cor por significado. <strong>Essencial</strong> é a opção
                anterior, sem cores. Nos dois dá para usar claro, escuro ou seguir o aparelho.
              </p>
              <ThemeToggle comDescricao />
            </Card>
          </ItemConfig>
          <ItemConfig id="apresentacao" destacado={destacado === 'apresentacao'}>
            <ApresentacaoCard />
          </ItemConfig>
          <ItemConfig id="suporte-beta" destacado={destacado === 'suporte-beta'}>
            <CardRecolhivel id="suporte-beta">
              <p className="mb-3 text-sm text-ink-secondary">
                Canal provisório de suporte e privacidade, perguntas frequentes, feedback que você revisa e
                envia (nada sai automaticamente) e o teste guiado do beta, com convite para outras pessoas
                testarem começando pela demonstração.
              </p>
              <Link
                to="/suporte"
                className="inline-block rounded-xl bg-gradient-to-b from-accent to-accent-hover px-3 py-2 text-sm font-medium text-accent-ink shadow-md shadow-blue-500/20 transition hover:opacity-90"
              >
                Abrir Suporte e beta
              </Link>
            </CardRecolhivel>
          </ItemConfig>
        </SecaoGrupo>

        <SecaoGrupo
          grupo={grupo('dados-backup')}
          aberto={!!gruposAbertos['dados-backup']}
          aoAlternar={() => alternarGrupo('dados-backup')}
        >
          <ItemConfig id="onde-ficam" destacado={destacado === 'onde-ficam'}>
            <CardRecolhivel id="onde-ficam">
              {demonstracao ? (
                <p className="mb-3 text-sm text-ink-secondary">
                  Estes são dados fictícios guardados separados neste aparelho. Eles não sobem para
                  sua conta, não misturam com seus dados reais e somem do caminho ao sair da demonstração.
                </p>
              ) : simples ? (
                <p className="mb-3 text-sm text-ink-secondary">
                  Neste aparelho e, quando você está logado, também na sua conta — assim a família vê os
                  mesmos números. Sem login, vale só este aparelho. De vez em quando, baixe um backup
                  aqui embaixo e guarde em lugar seguro.
                </p>
              ) : (
                <p className="mb-3 text-sm text-ink-secondary">
                  Seus dados ficam salvos neste aparelho e, quando você está logado, sincronizam com a sua conta na nuvem
                  (Supabase). Sem login, vale só o aparelho: limpar os dados de navegação ou trocar de navegador apaga o
                  que não foi sincronizado. Mesmo logado, faça backup com frequência e guarde o arquivo em lugar seguro
                  (ex: Google Drive) — o backup inclui anexos e ajustes que não vão para a nuvem.
                </p>
              )}
              <DetalhesTecnicos titulo="Detalhes técnicos: onde os dados ficam e quantos são">
                {simples && (
                  <p className="text-sm text-ink-secondary">
                    Por dentro: os dados ficam neste aparelho e, logado, sincronizam com a sua conta na
                    nuvem (Supabase). Sem login, limpar os dados de navegação ou trocar de navegador
                    apaga o que não foi sincronizado. O backup inclui anexos e ajustes que não vão
                    para a nuvem.
                  </p>
                )}
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-ink-muted">Contas</dt>
                    <dd className="font-semibold text-ink">{totalContas ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Categorias</dt>
                    <dd className="font-semibold text-ink">{totalCategorias ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Lançamentos</dt>
                    <dd className="font-semibold text-ink">{totalLancamentos ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Metas</dt>
                    <dd className="font-semibold text-ink">{totalMetas ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-muted">Itens de patrimônio</dt>
                    <dd className="font-semibold text-ink">{totalItensPatrimoniais ?? '—'}</dd>
                  </div>
                </dl>
              </DetalhesTecnicos>
            </CardRecolhivel>
          </ItemConfig>

          <ItemConfig id="backup" destacado={destacado === 'backup'}>
            <Card>
              <h3 className="mb-2 text-sm font-semibold text-ink">Backup</h3>
              <p className="mb-3 text-sm text-ink-secondary">
                {simples
                  ? 'Baixa uma cópia de todos os seus dados. Guarde em um lugar seguro, como seu Google Drive.'
                  : 'Baixa um arquivo .json com todos os seus dados. Guarde-o em um lugar seguro.'}
              </p>
              <Button onClick={exportar}>Baixar backup</Button>
              <BackupAgendadoCard />
            </Card>
          </ItemConfig>

          <ItemConfig id="planilha" destacado={destacado === 'planilha'}>
            <Card>
              <h3 className="mb-2 text-sm font-semibold text-ink">Planilha (Excel)</h3>
              <p className="mb-3 text-sm text-ink-secondary">
                {simples
                  ? 'Baixa seus números em planilha, para abrir no Excel ou compartilhar. É só para olhar: para guardar cópia de verdade, use o backup acima.'
                  : 'Baixa um .xlsx com uma aba pra cada área do app — Lançamentos, Contas, Plano de Contas, Metas, Patrimônio, Orçamento, Recorrências e um resumo mensal — pronto pra abrir no Excel, analisar ou compartilhar. Diferente do backup, esse arquivo não serve para restaurar os dados aqui no app depois.'}
              </p>
              <Button onClick={exportarPlanilha}>Baixar planilha (.xlsx)</Button>
            </Card>
          </ItemConfig>

          <ItemConfig id="revisao-dados" destacado={destacado === 'revisao-dados'}>
            <RevisaoDadosCard />
          </ItemConfig>
        </SecaoGrupo>

        <SecaoGrupo
          grupo={grupo('avancado-admin')}
          aberto={!!gruposAbertos['avancado-admin']}
          aoAlternar={() => alternarGrupo('avancado-admin')}
        >
          <ItemConfig id="cotacoes" destacado={destacado === 'cotacoes'}>
            <CotacoesCard />
          </ItemConfig>

          <ItemConfig id="conectar-ia" destacado={destacado === 'conectar-ia'}>
            <DetalhesTecnicos titulo="Detalhes técnicos: conectar uma IA aos seus dados">
              <ConectarIaCard />
            </DetalhesTecnicos>
          </ItemConfig>

          <ItemConfig id="painel-consultor" destacado={destacado === 'painel-consultor'}>
            <DetalhesTecnicos titulo="Administração: painel do consultor">
              <MeuConsultorProCard />
            </DetalhesTecnicos>
          </ItemConfig>

          <ItemConfig id="operador" destacado={destacado === 'operador'}>
            <DetalhesTecnicos titulo="Registros: quem está usando agora (auditoria)">
              <Card>
                <h3 className="mb-2 text-sm font-semibold text-ink">Quem está usando agora</h3>
                <p className="mb-3 text-sm text-ink-secondary">
                  Esse nome aparece como "operador" nos registros da Trilha de Auditoria a partir de agora. Não é uma senha
                  nem um login — é só um rótulo pra saber quem mexeu no quê quando mais de uma pessoa usa o mesmo
                  computador. Qualquer pessoa pode trocar esse nome a qualquer momento.
                </p>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Label>Nome</Label>
                    <Input value={operador} onChange={(e) => setOperador(e.target.value)} placeholder="Ex: Você, Cônjuge..." />
                  </div>
                  <Button onClick={salvarOperador}>Salvar</Button>
                </div>
              </Card>
            </DetalhesTecnicos>
          </ItemConfig>

          <ItemConfig id="backup-automatico" destacado={destacado === 'backup-automatico'}>
            <DetalhesTecnicos titulo="Administração: backup automático do servidor">
              <BackupAutomaticoCard />
            </DetalhesTecnicos>
          </ItemConfig>

          <div className="lg:col-span-2">
            <DetalhesTecnicos titulo="Ações delicadas: restaurar backup, meus dados, começar do zero e apagar tudo">
              <div className="grid gap-6 lg:grid-cols-2">
                <ItemConfig id="restaurar-backup" destacado={destacado === 'restaurar-backup'}>
                  <Card>
                    <h3 className="mb-2 text-sm font-semibold text-ink">Restaurar backup</h3>
                    <p className="mb-3 text-sm text-ink-secondary">
                      Escolhe um arquivo .json exportado anteriormente. <strong>Isso substitui todos os dados atuais.</strong>
                    </p>
                    <input ref={inputRef} type="file" accept="application/json" onChange={importar} className="hidden" />
                    <Button variant="secondary" onClick={abrirSeletorDeArquivo}>
                      Escolher arquivo e restaurar
                    </Button>
                  </Card>
                </ItemConfig>

                <ItemConfig id="meus-dados" destacado={destacado === 'meus-dados'}>
                  <MeusDadosCard />
                </ItemConfig>

                <ItemConfig id="comecar-do-zero" destacado={destacado === 'comecar-do-zero'}>
                  <ComecarDoZeroCard />
                </ItemConfig>

                <ItemConfig id="zona-de-risco" destacado={destacado === 'zona-de-risco'}>
                  <Card>
                    <h3 className="mb-2 text-sm font-semibold text-ink">Zona de risco</h3>
                    <p className="mb-3 text-sm text-ink-secondary">
                      Apaga todos os dados deste aparelho, incluindo categorias, contas e regras de categorização. É
                      diferente de começar do zero, que preserva essa estrutura. Faça um backup antes.
                    </p>
                    <Button variant="danger" onClick={limparTudo}>
                      Apagar todos os dados deste aparelho
                    </Button>
                  </Card>
                </ItemConfig>
              </div>
            </DetalhesTecnicos>
          </div>
        </SecaoGrupo>
      </div>

      {mensagem && (
        <div
          role={mensagem.tipo === 'ok' ? 'status' : 'alert'}
          className={
            mensagem.tipo === 'ok'
              ? 'fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 shadow-lg dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300 lg:bottom-6'
              : 'fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-lg dark:border-red-900 dark:bg-red-950 dark:text-red-300 lg:bottom-6'
          }
        >
          <span>{mensagem.texto}</span>
          <button
            type="button"
            onClick={() => setMensagem(null)}
            aria-label="Fechar aviso"
            className="shrink-0 rounded-lg px-2 py-1 font-semibold hover:bg-black/5 dark:hover:bg-white/10"
          >
            ✕
          </button>
        </div>
      )}
    </div>
    </ProvedorCardsRecolhiveis>
  )
}
