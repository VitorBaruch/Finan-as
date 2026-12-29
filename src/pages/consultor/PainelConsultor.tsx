import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import {
  buscarDadosFamiliaRemota,
  buscarPainelConsultor,
  cancelarConviteConsultor,
  criarConviteConsultor,
  gerarCodigoConsultor,
  type PainelConsultorDados,
  type VinculoConsultor,
} from '../../cloud/consultor'
import { Button, Card, Input, Select } from '../../components/ui'
import { BotoesConvite } from '../../components/BotoesConvite'
import { linkConvite, textoConviteConsultor } from '../../cloud/conviteLink'
import { EstadoVazio, Selo, TituloPergunta } from '../nova/comum'
import { AbaAgenda } from './Agenda'
import { AbaCaptacao } from './Captacao'
import { AbaComercial } from './Comercial'
import { FichaFamilia } from './FichaFamilia'
import { AbaFila } from './Fila'
import { AbaMarca } from './Marca'
import { analisar, type ContextoConsultor, type EstadoAnalise, type Semaforo } from './tipos'
import {
  BotaoTexto,
  CampoTexto,
  ErroFormulario,
  Folha,
  FolhaConfirmar,
  PESO_SEMAFORO,
  ROTULO_SEMAFORO,
  SeloSemaforo,
  competenciaAtual,
  formatarCompetencia,
  formatarData,
  formatBRL,
  hojeISO,
  mensagemErro,
} from './comum'
import { demonstracaoAtiva } from '../../demonstracao/modo'
import { RETRATO_DEMONSTRACAO } from '../../demonstracao/retrato'

type Aba = 'carteira' | 'fila' | 'captacao' | 'agenda' | 'comercial' | 'marca'
const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'carteira', rotulo: 'Carteira' },
  { id: 'fila', rotulo: 'Fila de trabalho' },
  { id: 'captacao', rotulo: 'Interessados' },
  { id: 'agenda', rotulo: 'Agenda' },
  { id: 'comercial', rotulo: 'Comercial' },
  { id: 'marca', rotulo: 'Marca' },
]

export function PainelConsultor() {
  const [dados, setDados] = useState<PainelConsultorDados | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>('carteira')
  const [fichaId, setFichaId] = useState<string | null>(null)
  const [analises, setAnalises] = useState<Record<string, EstadoAnalise>>({})
  const lendoRef = useRef<Set<string>>(new Set())

  const recarregar = useCallback(async () => {
    const painel = await buscarPainelConsultor()
    setDados(painel)
  }, [])

  useEffect(() => {
    if (demonstracaoAtiva()) {
      setCarregando(false)
      return
    }
    let vivo = true
    buscarPainelConsultor()
      .then((painel) => {
        if (vivo) setDados(painel)
      })
      .catch((e) => {
        if (vivo) setErro(mensagemErro(e))
      })
      .finally(() => {
        if (vivo) setCarregando(false)
      })
    return () => {
      vivo = false
    }
  }, [])

  /**
   * Lê os dados remotos de uma família; erro fica só no card dela.
   * Reler uma família já lida mantém a análise na tela até a nova chegar
   * (a ficha não pisca depois de lançar/editar/excluir por ela).
   */
  const lerFamilia = useCallback((vinculo: VinculoConsultor): Promise<void> => {
    if (!vinculo.donoUserId) {
      setAnalises((atual) => ({ ...atual, [vinculo.id]: { estado: 'sem_acesso' } }))
      return Promise.resolve()
    }
    if (lendoRef.current.has(vinculo.id)) return Promise.resolve()
    lendoRef.current.add(vinculo.id)
    setAnalises((atual) =>
      atual[vinculo.id]?.estado === 'ok'
        ? atual
        : { ...atual, [vinculo.id]: { estado: 'carregando' } },
    )
    return buscarDadosFamiliaRemota(vinculo.donoUserId)
      .then((remotos) => {
        const analise = analisar(remotos, hojeISO())
        setAnalises((atual) => ({
          ...atual,
          [vinculo.id]: { estado: 'ok', analise, dados: remotos },
        }))
      })
      .catch((e) => {
        setAnalises((atual) => ({
          ...atual,
          [vinculo.id]: { estado: 'erro', erro: mensagemErro(e) },
        }))
      })
      .finally(() => {
        lendoRef.current.delete(vinculo.id)
      })
  }, [])

  // Ao abrir (e quando surgem vínculos novos), lê cada família ativa uma vez.
  // O resultado fica em cache nesta visita; a ficha relê a família depois
  // de lançar/editar/excluir por ela (relerFamilia).
  useEffect(() => {
    if (!dados) return
    for (const vinculo of dados.vinculos) {
      if (vinculo.status === 'ativo' && !analises[vinculo.id]) lerFamilia(vinculo)
    }
  }, [dados, analises, lerFamilia])

  const relerFamilia = useCallback(
    (vinculoId: string): Promise<void> => {
      const vinculo = dados?.vinculos.find((v) => v.id === vinculoId)
      return vinculo ? lerFamilia(vinculo) : Promise.resolve()
    },
    [dados, lerFamilia],
  )

  const relerTodas = useCallback(() => {
    if (!dados) return
    for (const vinculo of dados.vinculos) {
      if (vinculo.status === 'ativo') lerFamilia(vinculo)
    }
  }, [dados, lerFamilia])

  if (demonstracaoAtiva()) {
    const consultor = RETRATO_DEMONSTRACAO.consultor
    return (
      <div>
        <TituloPergunta
          pergunta="Painel do consultor (demonstração)"
          apoio="Carteira fictícia para mostrar como o acompanhamento fica, sem cliente real."
        />
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <p className="text-sm font-medium text-ink-secondary">Consultora</p>
            <p className="mt-1 text-xl font-semibold text-ink">{consultor.nome}</p>
            <p className="mt-1 text-sm text-ink-secondary">{consultor.papel}</p>
          </Card>
          <Card>
            <p className="text-sm font-medium text-ink-secondary">Família acompanhada</p>
            <p className="mt-1 text-xl font-semibold text-ink">Marina e Rafael</p>
            <p className="mt-1 text-sm text-ink-secondary">{consultor.plano}</p>
          </Card>
          <Card>
            <p className="text-sm font-medium text-ink-secondary">Agenda</p>
            <p className="mt-1 text-xl font-semibold text-ink">Reunião fictícia</p>
            <p className="mt-1 text-sm text-ink-secondary">{consultor.proximaReuniao}</p>
          </Card>
        </div>
        <Card className="mt-4">
          <h3 className="font-semibold text-ink">Como fica na conta real</h3>
          <p className="mt-1 text-sm text-ink-secondary">
            O consultor só enxerga famílias que autorizaram, com escopo e registro do que foi
            combinado. Recomendação individualizada de investimento só para consultor autorizado
            pela CVM; para os demais, o app organiza, calcula e educa — a decisão continua da família.
          </p>
        </Card>
      </div>
    )
  }

  if (carregando) {
    return (
      <div>
        <TituloPergunta pergunta="Painel do consultor" apoio="Abrindo sua carteira…" />
        <Card>
          <p className="text-sm text-ink-secondary">Carregando suas famílias…</p>
        </Card>
      </div>
    )
  }

  if (!dados) {
    return (
      <div>
        <TituloPergunta
          pergunta="Painel do consultor"
          apoio="Suas famílias, sua fila de trabalho e seus honorários, num lugar só."
        />
        <EstadoVazio
          titulo="Entre na sua conta para ver o painel"
          texto="O painel do consultor vive na nuvem: é lá que ficam os convites, as famílias que autorizaram você e seus honorários. Entre com a sua conta (a mesma do app) e volte aqui. Se você já entrou, pode ser a conexão — tente de novo."
          acao={
            <Button
              onClick={() => {
                setCarregando(true)
                setErro(null)
                recarregar()
                  .catch((e) => setErro(mensagemErro(e)))
                  .finally(() => setCarregando(false))
              }}
            >
              Tentar de novo
            </Button>
          }
        />
        {erro && <p className="mt-3 text-center text-xs text-ink-muted">Detalhe: {erro}</p>}
      </div>
    )
  }

  const contexto: ContextoConsultor = {
    dados,
    analises,
    recarregar,
    abrirFicha: (vinculoId) => setFichaId(vinculoId),
  }
  const vinculoFicha = fichaId
    ? dados.vinculos.find((v) => v.id === fichaId && v.status === 'ativo')
    : undefined

  return (
    <div>
      <TituloPergunta
        pergunta="Painel do consultor"
        apoio={
          dados.perfil.nomeEmpresa || dados.perfil.nomeConsultor
            ? `${dados.perfil.nomeEmpresa || dados.perfil.nomeConsultor} · quem precisa de você hoje, primeiro.`
            : 'Quem precisa de você hoje, primeiro. Defina sua marca na aba Marca.'
        }
      />

      {vinculoFicha ? (
        <FichaFamilia
          key={vinculoFicha.id}
          vinculo={vinculoFicha}
          estado={analises[vinculoFicha.id] ?? { estado: 'carregando' }}
          dados={dados}
          recarregar={recarregar}
          relerFamilia={relerFamilia}
          voltar={() => setFichaId(null)}
        />
      ) : (
        <>
          <nav
            aria-label="Seções do painel do consultor"
            className="mb-5 flex gap-1 overflow-x-auto rounded-2xl bg-surface-2/80 p-1"
          >
            {ABAS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAba(item.id)}
                aria-current={aba === item.id ? 'page' : undefined}
                className={clsx(
                  'flex-1 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                  aba === item.id
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-secondary hover:text-ink',
                )}
              >
                {item.rotulo}
              </button>
            ))}
          </nav>

          {aba === 'carteira' && (
            <AbaCarteira
              {...contexto}
              relerFamilia={relerFamilia}
              relerTodas={relerTodas}
            />
          )}
          {aba === 'fila' && <AbaFila {...contexto} />}
          {aba === 'captacao' && <AbaCaptacao {...contexto} />}
          {aba === 'agenda' && <AbaAgenda {...contexto} />}
          {aba === 'comercial' && <AbaComercial {...contexto} />}
          {aba === 'marca' && <AbaMarca {...contexto} />}
        </>
      )}
    </div>
  )
}

/* ---------- convite ---------- */

function FolhaConvite({
  fechar,
  aoCriar,
  nomeConsultor,
  nomeEmpresa,
}: {
  fechar: () => void
  aoCriar: () => Promise<void>
  nomeConsultor: string
  nomeEmpresa: string
}) {
  const [nomeFamilia, setNomeFamilia] = useState('')
  const [codigo, setCodigo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [criando, setCriando] = useState(false)

  async function criar() {
    setErro(null)
    if (!nomeFamilia.trim()) return setErro('Informe o nome da família, do seu jeito.')
    setCriando(true)
    try {
      const novoCodigo = gerarCodigoConsultor()
      await criarConviteConsultor(novoCodigo, nomeFamilia.trim())
      setCodigo(novoCodigo)
      await aoCriar()
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setCriando(false)
    }
  }

  const link = codigo ? linkConvite('consultor', codigo) : ''
  const textoConvite = codigo
    ? textoConviteConsultor({ nomeConsultor, nomeEmpresa, nomeFamilia: nomeFamilia.trim(), link })
    : ''

  return (
    <Folha titulo="Convidar família" fechar={fechar}>
      {!codigo ? (
        <div className="grid gap-3">
          <p className="text-sm text-ink-secondary">
            Você gera um link de convite e manda para a família. Ela abre, cria a conta e aceita
            sem digitar nada, escolhendo o que você pode fazer:{' '}
            <strong className="text-ink">só ver</strong> os dados ou{' '}
            <strong className="text-ink">também lançar</strong> por ela. Sem o aceite dela, você
            não vê nada.
          </p>
          <CampoTexto
            rotulo="Nome da família"
            valor={nomeFamilia}
            aoMudar={setNomeFamilia}
            placeholder="Ex.: Família Silva"
          />
          <ErroFormulario erro={erro} />
          <Button onClick={criar} disabled={criando} className="w-full py-3">
            {criando ? 'Gerando…' : 'Enviar convite'}
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-sm text-ink-secondary">
            Link para <strong className="text-ink">{nomeFamilia.trim()}</strong>. Guarde ou envie
            agora: ele aparece só nesta tela, vale por 7 dias e só pode ser usado uma vez.
          </p>
          <BotoesConvite link={link} texto={textoConvite} />
          <p className="text-center text-xs text-ink-muted">
            Código do convite: <span className="font-semibold tracking-widest">{codigo}</span>
          </p>
          <ol className="grid gap-1.5 text-sm text-ink-secondary">
            <li>1. A família abre o link.</li>
            <li>2. Cria a conta ou entra — o convite é aceito sozinho.</li>
            <li>
              3. Ela escolhe <strong className="text-ink">só ver</strong> ou{' '}
              <strong className="text-ink">pode lançar</strong>. Aí ela aparece na sua carteira.
            </li>
          </ol>
          <Button variant="secondary" onClick={fechar} className="w-full py-3">
            Pronto
          </Button>
        </div>
      )}
    </Folha>
  )
}

/* ---------- carteira ---------- */

type FiltroSemaforo = 'todos' | Semaforo
type Ordenacao = 'urgencia' | 'nome'

function AbaCarteira({
  dados,
  analises,
  recarregar,
  abrirFicha,
  relerFamilia,
  relerTodas,
}: ContextoConsultor & {
  relerFamilia: (vinculoId: string) => void
  relerTodas: () => void
}) {
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<FiltroSemaforo>('todos')
  const [ordenacao, setOrdenacao] = useState<Ordenacao>('urgencia')
  const [convidando, setConvidando] = useState(false)
  const [cancelando, setCancelando] = useState<VinculoConsultor | null>(null)

  const ativas = dados.vinculos.filter((v) => v.status === 'ativo')
  const convites = dados.vinculos.filter((v) => v.status === 'convidado')
  const mes = competenciaAtual()

  const resumo = useMemo(() => {
    const emAtencao = ativas.filter((v) => {
      const estado = analises[v.id]
      return (
        estado?.estado === 'ok' &&
        (estado.analise.semaforo === 'amarelo' || estado.analise.semaforo === 'vermelho')
      )
    }).length
    const lendo = ativas.some((v) => !analises[v.id] || analises[v.id].estado === 'carregando')
    const honorariosMes = dados.honorarios
      .filter((h) => h.competencia === mes)
      .reduce((s, h) => s + h.valor, 0)
    return { emAtencao, lendo, honorariosMes }
    // ativas deriva de dados.vinculos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados.vinculos, dados.honorarios, analises, mes])

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR')
    const filtradas = ativas.filter((v) => {
      if (termo && !v.nomeFamilia.toLocaleLowerCase('pt-BR').includes(termo)) return false
      if (filtro === 'todos') return true
      const estado = analises[v.id]
      if (!estado || estado.estado !== 'ok') return filtro === 'sem_dados'
      return estado.analise.semaforo === filtro
    })
    return [...filtradas].sort((a, b) => {
      if (ordenacao === 'nome') return a.nomeFamilia.localeCompare(b.nomeFamilia, 'pt-BR')
      const estadoA = analises[a.id]
      const estadoB = analises[b.id]
      const pesoA =
        estadoA?.estado === 'ok' ? PESO_SEMAFORO[estadoA.analise.semaforo] : PESO_SEMAFORO.sem_dados
      const pesoB =
        estadoB?.estado === 'ok' ? PESO_SEMAFORO[estadoB.analise.semaforo] : PESO_SEMAFORO.sem_dados
      if (pesoA !== pesoB) return pesoA - pesoB
      const pontosA = estadoA?.estado === 'ok' ? estadoA.analise.pontuacao : 100
      const pontosB = estadoB?.estado === 'ok' ? estadoB.analise.pontuacao : 100
      return pontosA - pontosB
    })
    // ativas deriva de dados.vinculos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados.vinculos, analises, busca, filtro, ordenacao])

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-3 gap-3">
        <Card className="animar-subir p-4">
          <p className="text-xs text-ink-secondary">Famílias ativas</p>
          <p className="numero-grande mt-1 text-3xl font-extrabold text-ink">{ativas.length}</p>
        </Card>
        <Card className="animar-subir animar-subir-1 p-4">
          <p className="text-xs text-ink-secondary">Em atenção</p>
          <p
            className={clsx(
              'numero-grande mt-1 text-3xl font-extrabold',
              resumo.emAtencao > 0 ? 'text-[var(--c-warn)]' : 'text-ink',
            )}
          >
            {resumo.lendo && resumo.emAtencao === 0 ? '…' : resumo.emAtencao}
          </p>
        </Card>
        <Card className="animar-subir animar-subir-2 p-4">
          <p className="text-xs text-ink-secondary">
            Honorários de {formatarCompetencia(mes)}
          </p>
          <p className="numero-grande mt-1 truncate text-2xl font-extrabold text-ink sm:text-3xl">
            {formatBRL(resumo.honorariosMes)}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-44 flex-1">
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar família pelo nome"
            aria-label="Buscar família pelo nome"
          />
        </div>
        <div className="w-44">
          <Select
            value={filtro}
            onChange={(e) => setFiltro(e.target.value as FiltroSemaforo)}
            aria-label="Filtrar pela situação"
          >
            <option value="todos">Todas as situações</option>
            {(Object.keys(ROTULO_SEMAFORO) as Semaforo[]).map((s) => (
              <option key={s} value={s}>
                {ROTULO_SEMAFORO[s]}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-40">
          <Select
            value={ordenacao}
            onChange={(e) => setOrdenacao(e.target.value as Ordenacao)}
            aria-label="Ordenar carteira"
          >
            <option value="urgencia">Mais urgente primeiro</option>
            <option value="nome">Nome (A–Z)</option>
          </Select>
        </div>
        <Button onClick={() => setConvidando(true)}>Convidar família</Button>
      </div>

      {ativas.length === 0 && convites.length === 0 ? (
        <EstadoVazio
          titulo="Sua carteira está vazia — por enquanto"
          texto="Convide sua primeira família: você gera um código, ela aceita no app dela escolhendo se você só vê ou também lança, e os números dela aparecem aqui com semáforo, alertas e plano de ação. Nada é lido sem a autorização dela."
          acao={<Button onClick={() => setConvidando(true)}>Convidar a primeira família</Button>}
        />
      ) : visiveis.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma família neste filtro"
          texto="Troque a busca ou a situação para ver o resto da carteira."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visiveis.map((vinculo) => (
            <CardFamilia
              key={vinculo.id}
              vinculo={vinculo}
              estado={analises[vinculo.id]}
              abrir={() => abrirFicha(vinculo.id)}
              reler={() => relerFamilia(vinculo.id)}
            />
          ))}
        </div>
      )}

      {ativas.length > 0 && (
        <div className="flex justify-end">
          <BotaoTexto onClick={relerTodas}>Atualizar dados das famílias</BotaoTexto>
        </div>
      )}

      {convites.length > 0 && (
        <Card>
          <h3 className="mb-2 font-display text-base font-semibold text-ink">
            Convites esperando aceite ({convites.length})
          </h3>
          <ul className="divide-y divide-hairline">
            {convites.map((convite) => (
              <li key={convite.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{convite.nomeFamilia}</p>
                  <p className="text-xs text-ink-secondary">
                    Convidada em {formatarData(convite.criadoEm)}
                    {convite.expiraEm ? ` · link vale até ${formatarData(convite.expiraEm)}` : ''}
                  </p>
                </div>
                <Selo tom="warn">Esperando aceite</Selo>
                <BotaoTexto perigo onClick={() => setCancelando(convite)}>
                  Cancelar convite
                </BotaoTexto>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-muted">
            A família aceita abrindo o link que você enviou (ou digitando o código em Configurações &gt; Meu consultor).
          </p>
        </Card>
      )}

      {convidando && (
        <FolhaConvite fechar={() => setConvidando(false)} aoCriar={recarregar} nomeConsultor={dados.perfil.nomeConsultor} nomeEmpresa={dados.perfil.nomeEmpresa} />
      )}
      {cancelando && (
        <FolhaConfirmar
          titulo={`Cancelar o convite de ${cancelando.nomeFamilia}?`}
          texto="O link para de valer na hora. Se mudar de ideia, é só enviar um convite novo."
          rotuloConfirmar="Cancelar convite"
          fechar={() => setCancelando(null)}
          aoConfirmar={async () => {
            await cancelarConviteConsultor(cancelando.id)
            await recarregar()
          }}
        />
      )}
    </div>
  )
}

function CardFamilia({
  vinculo,
  estado,
  abrir,
  reler,
}: {
  vinculo: VinculoConsultor
  estado: EstadoAnalise | undefined
  abrir: () => void
  reler: () => void
}) {
  const analise = estado?.estado === 'ok' ? estado.analise : null
  return (
    <Card className="animar-subir flex flex-col p-4">
      <button type="button" onClick={abrir} className="flex-1 text-left">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-lg font-bold text-ink">{vinculo.nomeFamilia}</span>
          {analise ? (
            <SeloSemaforo semaforo={analise.semaforo} pontuacao={analise.pontuacao} />
          ) : (
            <Selo tom="neutro">
              {!estado || estado.estado === 'carregando'
                ? 'Lendo dados…'
                : estado.estado === 'erro'
                  ? 'Não consegui ler'
                  : 'Sem acesso ainda'}
            </Selo>
          )}
        </span>

        {analise ? (
          <span className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <span>
              <span className="block text-xs text-ink-secondary">Resultado do mês</span>
              <strong
                className={clsx(
                  'tabular-nums',
                  analise.indicadores.resultadoMes >= 0
                    ? 'text-[var(--c-good)]'
                    : 'text-[var(--c-bad)]',
                )}
              >
                {formatBRL(analise.indicadores.resultadoMes)}
              </strong>
            </span>
            <span>
              <span className="block text-xs text-ink-secondary">Fôlego</span>
              <strong className="tabular-nums text-ink">
                {analise.indicadores.folegoDias == null
                  ? '—'
                  : `${Math.round(analise.indicadores.folegoDias)} dias`}
              </strong>
            </span>
            <span>
              <span className="block text-xs text-ink-secondary">Contas vencidas</span>
              <strong
                className={clsx(
                  'tabular-nums',
                  analise.indicadores.vencidasQtd > 0 ? 'text-[var(--c-bad)]' : 'text-ink',
                )}
              >
                {analise.indicadores.vencidasQtd > 0
                  ? `${analise.indicadores.vencidasQtd} · ${formatBRL(analise.indicadores.vencidasValor)}`
                  : 'Nenhuma'}
              </strong>
            </span>
            <span>
              <span className="block text-xs text-ink-secondary">Dias sem lançar</span>
              <strong
                className={clsx(
                  'tabular-nums',
                  analise.indicadores.diasSemLancar != null &&
                    analise.indicadores.diasSemLancar >= 7
                    ? 'text-[var(--c-bad)]'
                    : 'text-ink',
                )}
              >
                {analise.indicadores.diasSemLancar ?? '—'}
              </strong>
            </span>
          </span>
        ) : (
          <span className="mt-2 block text-sm text-ink-secondary">
            {!estado || estado.estado === 'carregando'
              ? 'Buscando os números que a família autorizou compartilhar…'
              : estado.estado === 'erro'
                ? estado.erro
                : 'A família ainda não liberou a leitura dos dados.'}
          </span>
        )}
        <span className="mt-3 block text-sm font-semibold text-accent">Abrir ficha →</span>
      </button>
      {estado?.estado === 'erro' && (
        <div className="mt-1">
          <BotaoTexto onClick={reler}>Tentar ler de novo</BotaoTexto>
        </div>
      )}
    </Card>
  )
}
