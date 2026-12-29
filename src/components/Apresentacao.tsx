import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { Logo } from './Logo'
import { Button, Input, Label } from './ui'
import { useAuthNuvem } from '../cloud/AuthContext'
import { assinarEstadoSync, lerEstadoSync, lerFamiliaAtual } from '../cloud/sync'
import {
  atualizarEstadoApresentacao,
  useEstadoApresentacao,
} from '../cloud/preferenciasApresentacao'
import { adicionarTitular, marcarTitularPrincipal } from '../cloud/titulares'
import { ativarAvisosNesteAparelho, verificarEstadoAvisos } from '../pwa/avisosPush'
import { hojeISO } from '../domain/format'
import { abrirTour } from './TourGuiado'
import { EVENTO_ABRIR_PRIMEIRA_VITORIA, PrimeiraVitoria } from './PrimeiraVitoria'
import {
  concluirApresentacao,
  deveOferecerPrimeiraVitoria,
  escolherPerfil,
  MISSOES_APRENDER,
  telasParaPerfil,
  deveMostrarApresentacao,
  direcaoDoArrasto,
  marcarPasso,
  progressoPassos,
  pularApresentacao,
  registrarTela,
  resolverPassos,
  type EstadoApresentacao,
  type FatosPassos,
  type PassoInicialId,
  type PassoResolvido,
  type PerfilUso,
  type TelaApresentacaoId,
} from '../domain/apresentacao'

/**
 * Apresentação de boas-vindas + primeiros passos.
 *
 * Aparece sozinha para quem nunca viu/concluiu — inclusive quem
 * entrou por convite numa família com dados — depois do sync
 * inicial ler o estado da pessoa. Antes dela, quem nunca viu recebe
 * a primeira vitória em 2 minutos (PrimeiraVitoria.tsx): objetivo →
 * salário/contas ou extrato → resultado, com pular sempre possível.
 * Quem já concluiu ou pulou não é interrompido de novo. Fica
 * acessível em Configurações → "Ver apresentação" e pelo checklist
 * da tela Hoje (que também reabre a primeira vitória).
 * Estado sincronizado por usuário (preferencias_usuario).
 */

const EVENTO_ABRIR = 'financas-familia:abrir-apresentacao'

/** Abre a apresentação de qualquer tela (Configurações, checklist…). */
export function abrirApresentacao() {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR))
}

/** O que já existe de verdade, para o checklist se marcar sozinho. */
export function useFatosPassos(): { fatos: FatosPassos; carregando: boolean } {
  const { usuario } = useAuthNuvem()
  const contagens = useLiveQuery(async () => {
    const [lancamentos, metas, titulares, ponto, freelances, contaPagar, academia, planoDividas, casal] = await Promise.all([
      db.lancamentos.count(),
      db.metas.count(),
      db.titulares.toArray(),
      db.pontoRegistros.count(),
      db.freelances.count(),
      db.lancamentos
        .filter((l) => l.tipo === 'despesa' && l.status === 'previsto')
        .count(),
      db.academiaProgresso.count(),
      db.planoDividas.count(),
      db.casalProsperar.count(),
    ])
    return { lancamentos, metas, titulares, ponto, freelances, contaPagar, academia, planoDividas, casal }
  }, [])
  const [avisosAtivos, setAvisosAtivos] = useState(false)
  const [familiaJunta, setFamiliaJunta] = useState(false)

  useEffect(() => {
    let ativo = true
    verificarEstadoAvisos(Boolean(usuario))
      .then((estado) => {
        if (ativo) setAvisosAtivos(estado === 'ativo')
      })
      .catch(() => {})
    const conferirFamilia = () => {
      const familia = lerFamiliaAtual()
      setFamiliaJunta(Boolean(familia && familia.membros.length > 1))
    }
    conferirFamilia()
    const cancelar = assinarEstadoSync(conferirFamilia)
    return () => {
      ativo = false
      cancelar()
    }
  }, [usuario])

  if (!contagens) {
    return {
      fatos: {
        temTitularPrincipal: false,
        familiaJunta: false,
        temMovimentos: false,
        avisosAtivos: false,
        temContaAPagar: false,
        temMeta: false,
      },
      carregando: true,
    }
  }
  return {
    fatos: {
      temTitularPrincipal: contagens.titulares.some((t) => t.principal),
      familiaJunta,
      temMovimentos: contagens.lancamentos > 0,
      avisosAtivos,
      temContaAPagar: contagens.contaPagar > 0,
      temMeta: contagens.metas > 0,
      temPlanoDividas: contagens.planoDividas > 0,
      temCombinadoCasal: contagens.casal > 0,
      academiaComecou: contagens.academia > 0,
    },
    carregando: false,
  }
}

/**
 * Porta da apresentação automática. `modoLocal` vem do Layout:
 * logado, só avalia depois do sync inicial concluir com sucesso;
 * local/sem nuvem, avalia direto no aparelho.
 */
export function ApresentacaoAutomatica({ modoLocal }: { modoLocal: boolean }) {
  const { configurada, usuario, carregando, demonstracao } = useAuthNuvem()
  const navegar = useNavigate()
  const estado = useEstadoApresentacao()
  const { carregando: carregandoFatos } = useFatosPassos()
  const [syncOk, setSyncOk] = useState(false)
  const [abertaManual, setAbertaManual] = useState(false)
  const [primeiraVitoriaManual, setPrimeiraVitoriaManual] = useState(false)
  const [fechadaNestaSessao, setFechadaNestaSessao] = useState(false)

  useEffect(() => {
    const conferir = () => {
      if (lerEstadoSync().estado === 'sincronizado') setSyncOk(true)
    }
    conferir()
    return assinarEstadoSync(conferir)
  }, [])

  useEffect(() => {
    const abrir = () => {
      setFechadaNestaSessao(false)
      setAbertaManual(true)
    }
    window.addEventListener(EVENTO_ABRIR, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR, abrir)
  }, [])

  useEffect(() => {
    const abrir = () => setPrimeiraVitoriaManual(true)
    window.addEventListener(EVENTO_ABRIR_PRIMEIRA_VITORIA, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR_PRIMEIRA_VITORIA, abrir)
  }, [])

  const prontoParaAvaliar =
    !carregandoFatos &&
    (!configurada || modoLocal || (Boolean(usuario) && !carregando && syncOk))

  const automatica =
    !fechadaNestaSessao &&
    deveMostrarApresentacao({ estado, prontoParaAvaliar })

  // Primeira vitória antes da apresentação, só para quem nunca
  // viu/pulou e ainda não fez/adiou. Quem já concluiu ou pulou não é
  // interrompido; o caminho manual é o checklist da tela Hoje.
  const oferecerPrimeiraVitoria =
    !fechadaNestaSessao &&
    !abertaManual &&
    deveOferecerPrimeiraVitoria(estado, prontoParaAvaliar)

  if (primeiraVitoriaManual || oferecerPrimeiraVitoria) {
    const manual = primeiraVitoriaManual
    return (
      <PrimeiraVitoria
        modo={manual ? 'manual' : 'automatica'}
        demonstracao={demonstracao}
        aoConhecerApp={() => {
          setPrimeiraVitoriaManual(false)
          setAbertaManual(true)
        }}
        aoPularTudo={() => {
          void atualizarEstadoApresentacao((atual) => pularApresentacao(atual, 0))
          setFechadaNestaSessao(true)
        }}
        aoComecarAUsar={() => {
          setPrimeiraVitoriaManual(false)
          if (!manual) {
            // Vitória vista e "começar a usar": onboarding concluído.
            // Apresentação e tour continuam em Configurações/checklist.
            void atualizarEstadoApresentacao((atual) =>
              concluirApresentacao(atual, hojeISO()),
            )
            setFechadaNestaSessao(true)
          }
        }}
        sairPara={(rota) => {
          setPrimeiraVitoriaManual(false)
          if (!manual) {
            void atualizarEstadoApresentacao((atual) =>
              atual.situacao === 'vista' ? atual : pularApresentacao(atual, 0),
            )
            setFechadaNestaSessao(true)
          }
          navegar(rota)
        }}
      />
    )
  }

  if (!abertaManual && !automatica) return null
  if (!estado) return null

  return (
    <Apresentacao
      estadoInicial={estado}
      retomando={estado.situacao === 'pulada'}
      fechar={() => {
        setAbertaManual(false)
        setFechadaNestaSessao(true)
      }}
    />
  )
}

function Exemplo({ children, rotulo = 'Exemplo' }: { children: React.ReactNode; rotulo?: string }) {
  return (
    <div className="relative rounded-3xl border border-hairline bg-surface/80 p-4 shadow-sm">
      <span className="absolute -top-2.5 right-4 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
        {rotulo}
      </span>
      {children}
    </div>
  )
}

function LinhaExemplo({ esquerda, direita, forte }: { esquerda: string; direita: string; forte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className="text-ink-secondary">{esquerda}</span>
      <span className={clsx('tabular-nums', forte ? 'font-bold text-ink' : 'font-medium text-ink')}>
        {direita}
      </span>
    </div>
  )
}

interface Tela {
  titulo: string
  texto: string
  conteudo: React.ReactNode
}

function telasApresentacao(
  perfil: PerfilUso | null | undefined,
  aoEscolherPerfil: (perfil: PerfilUso) => void,
): Record<TelaApresentacaoId, Tela> {
  const opcoesPerfil: { id: PerfilUso; titulo: string; texto: string }[] = [
    {
      id: 'sozinho',
      titulo: 'Só eu, por enquanto',
      texto: 'Minhas contas, meu orçamento, minhas dívidas e metas. Direto ao ponto.',
    },
    {
      id: 'familia',
      titulo: 'Casal ou família',
      texto: 'A casa junta: combinado, contas compartilhadas, acerto e prosperar a dois.',
    },
    {
      id: 'consultor',
      titulo: 'Cuido do dinheiro de clientes',
      texto: 'Tudo da família, mais o painel para acompanhar várias casas com consentimento.',
    },
  ]
  return {
    'boas-vindas': {
      titulo: 'Sua casa, cuidada como uma empresa boa',
      texto:
        'Sem complicar e sem nome difícil. O Finanças da Família junta o dinheiro da casa num lugar só e responde, em português claro, quanto dá para gastar, o que vence e para onde o dinheiro foi. O app é completo, então este passeio ensina a mexer, sem maratona: pule quando quiser.',
      conteudo: (
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <Logo className="h-28 w-28 drop-shadow-[0_18px_30px_rgba(109,40,217,0.45)]" />
          <p className="max-w-sm text-sm leading-relaxed text-ink-secondary">
            A casa com coração é a marca: família no centro, o telhado subindo como o dinheiro
            deve subir, e o pontinho verde é a folga no fim do mês.
          </p>
        </div>
      ),
    },
    perfil: {
      titulo: 'Quem vai usar com você?',
      texto:
        'Isso só muda a ordem do passeio e dos primeiros passos: você vê primeiro o que é relevante para o seu momento. Dá para mudar depois, e nada fica escondido.',
      conteudo: (
        <div className="grid gap-3" role="radiogroup" aria-label="Quem vai usar o app">
          {opcoesPerfil.map((opcao) => {
            const escolhido = perfil === opcao.id
            return (
              <button
                key={opcao.id}
                type="button"
                role="radio"
                aria-checked={escolhido}
                onClick={() => aoEscolherPerfil(opcao.id)}
                className={clsx(
                  'rounded-3xl border p-4 text-left transition',
                  escolhido
                    ? 'border-accent bg-accent-soft shadow-sm'
                    : 'border-hairline bg-surface/80 hover:border-accent/50',
                )}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="font-display text-lg font-semibold text-ink">{opcao.titulo}</span>
                  <span
                    aria-hidden="true"
                    className={clsx(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                      escolhido ? 'bg-accent text-white' : 'bg-surface-2 text-ink-muted',
                    )}
                  >
                    {escolhido ? '✓' : ''}
                  </span>
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">
                  {opcao.texto}
                </span>
              </button>
            )
          })}
        </div>
      ),
    },
    perguntas: {
      titulo: 'Quatro perguntas, quatro telas',
      texto:
        'Você não precisa caçar número em menu. O app abre respondendo o que importa no dia a dia:',
      conteudo: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Exemplo>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Hoje</p>
            <p className="numero-grande mt-1 text-4xl font-extrabold text-[var(--c-good)]">R$ 86</p>
            <p className="mt-1 text-sm text-ink-secondary">
              livres por dia até o salário cair, já descontando contas e fatura.
            </p>
          </Exemplo>
          <Exemplo>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Vencimentos</p>
            <LinhaExemplo esquerda="Aluguel · dia 10" direita="R$ 1.200" />
            <LinhaExemplo esquerda="Luz · amanhã" direita="R$ 148" forte />
            <p className="mt-1 text-sm text-ink-secondary">O que vence, na ordem, com botão “paguei”.</p>
          </Exemplo>
          <Exemplo>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Orçamento</p>
            <LinhaExemplo esquerda="Mercado" direita="R$ 640 de R$ 900" />
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full w-[71%] rounded-full bg-gradient-to-r from-[#65a30d] to-[#a3e635]" />
            </div>
            <p className="mt-1.5 text-sm text-ink-secondary">Quanto já foi e quanto ainda cabe, por área da casa.</p>
          </Exemplo>
          <Exemplo>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Casal e família</p>
            <p className="mt-1 text-base font-semibold text-ink">Está tudo acertado este mês.</p>
            <p className="mt-1 text-sm text-ink-secondary">
              O combinado da casa, as contas de cada um e as compartilhadas, quem pagou o quê e, se precisar, quem transfere quanto para quem.
            </p>
          </Exemplo>
        </div>
      ),
    },
    dados: {
      titulo: 'Os dados entram sem você digitar tudo',
      texto:
        'Do jeito que for mais fácil para você. E com segurança: a conexão com o banco é só leitura — o app enxerga os movimentos, mas não move um real. Seus dados são seus: exportar uma cópia e excluir a conta ficam em Configurações.',
      conteudo: (
        <ul className="grid gap-3 sm:grid-cols-2">
          {[
            ['Banco conectado', 'Os movimentos chegam sozinhos, todo dia. Só leitura, e você revoga quando quiser, no app do banco.'],
            ['Importar extrato', 'Arquivo do banco (OFX ou CSV) entra com as categorias já sugeridas e sem duplicar o que já existe.'],
            ['Foto do caderno', 'Fotografe a lista, o comprovante ou o cartão de ponto: o app lê, monta tudo e só entra depois que você aprovar.'],
            ['Escrevendo rapidinho', '“Mercado 180” ou “+Salário 3260” no botão + vira lançamento na hora.'],
            ['Ele aprende com você', 'Corrigiu a categoria de um lançamento, o app aprende a regra e aplica nos semelhantes, sempre perguntando antes.'],
          ].map(([titulo, texto]) => (
            <li key={titulo} className="rounded-3xl border border-hairline bg-surface/80 p-4">
              <p className="font-display font-semibold text-ink">{titulo}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{texto}</p>
            </li>
          ))}
        </ul>
      ),
    },
    'casal-familia': {
      titulo: 'A família junto, e prosperando junta',
      texto:
        'Convide quem divide a casa — esposa, marido, mãe, filho, quem for. Cada um entra com a própria conta, vê os mesmos números na hora e pode lançar ou só acompanhar, você escolhe. E o Casal que prospera transforma o combinado em plano: rateio justo pela renda, dinheiro livre de cada um sem prestação de contas e para onde vai o próximo real que sobrar.',
      conteudo: (
        <div className="grid gap-3">
          <Exemplo>
            <div className="flex items-center gap-3">
              <span className="avatar-titular" data-cor="0">V</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">Mercado da semana</p>
                <p className="text-xs text-ink-muted">lançado agora há pouco · dividido meio a meio</p>
              </div>
              <span className="font-semibold tabular-nums text-ink">R$ 312</span>
            </div>
            <div className="mt-3 flex items-center gap-3 border-t border-hairline pt-3">
              <span className="avatar-titular" data-cor="1">N</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">Conta de luz paga</p>
                <p className="text-xs text-ink-muted">apareceu no seu celular na mesma hora</p>
              </div>
              <span className="font-semibold tabular-nums text-ink">R$ 148</span>
            </div>
          </Exemplo>
          <Exemplo>
            <LinhaExemplo esquerda="Rateio proporcional à renda" direita="60% · 40%" />
            <LinhaExemplo esquerda="Dinheiro livre de cada um" direita="R$ 300" />
            <LinhaExemplo esquerda="Próximo real que sobrar vai para" direita="quitar o cartão" forte />
          </Exemplo>
        </div>
      ),
    },
    dividas: {
      titulo: 'Dívida tem plano, não só preocupação',
      texto:
        'O Planejador de Dívidas junta cartão, parceladas, empréstimos e contas vencidas num inventário só, compara a ordem de ataque e monta o plano mês a mês sem sufocar a casa. E o Simulador responde a dúvida clássica: vale quitar as parcelas antes ou guardar o dinheiro rendendo? Com o caixa liberado na conta.',
      conteudo: (
        <Exemplo>
          <LinhaExemplo esquerda="Livre de dívidas em" direita="março de 2027" forte />
          <LinhaExemplo esquerda="Juros no caminho" direita="R$ 412" />
          <LinhaExemplo esquerda="Caixa que libera no fim" direita="R$ 500/mês" />
          <div className="mt-2 border-t border-hairline pt-2">
            <LinhaExemplo esquerda="Quitar o carro antes?" direita="só com 2% de desconto" forte />
          </div>
        </Exemplo>
      ),
    },
    'relatorios-trabalho': {
      titulo: 'Relatórios na sua língua, trabalho junto',
      texto:
        'Por trás tem a contabilidade da casa inteira, mas na tela é conversa: a casa deu lucro esse mês? O que a gente tem e o que a gente deve? Quanto guardar se as contas subirem 25%? E o Meu trabalho mora aqui também: ponto, extras, holerite conferido e o próximo pagamento já entrando no livre por dia.',
      conteudo: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Exemplo>
            <LinhaExemplo esquerda="Entrou no mês" direita="R$ 4.800" />
            <LinhaExemplo esquerda="Saiu no mês" direita="R$ 3.395" />
            <LinhaExemplo esquerda="Sobrou" direita="R$ 1.405" forte />
          </Exemplo>
          <Exemplo>
            <LinhaExemplo esquerda="Você já ganhou este mês" direita="R$ 946" forte />
            <LinhaExemplo esquerda="Horas extras" direita="12 h · R$ 185" />
            <LinhaExemplo esquerda="Próximo pagamento" direita="dia 15 · estimativa" />
          </Exemplo>
        </div>
      ),
    },
    academia: {
      titulo: 'Aprender fazendo, com os seus números',
      texto:
        'App completo se aprende usando. A Academia CFO tem aulas curtas a partir dos números da sua casa, com missões práticas, e uma trilha do zero para quem nunca mexeu com isso. No fim deste passeio, um tour guiado mostra cada tela de verdade, e o checklist da tela Hoje guarda o caminho.',
      conteudo: (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-3xl border border-hairline bg-surface/80 p-4">
            <p className="font-display font-semibold text-ink">Sua casa, seus números</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              Aulas a partir do seu fôlego, do seu cartão e do seu orçamento de verdade.
            </p>
          </div>
          <div className="rounded-3xl border border-hairline bg-surface/80 p-4">
            <p className="font-display font-semibold text-ink">Aprender do zero</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              Do orçamento à reserva e à vida a dois, em linguagem simples, com certificado no fim.
            </p>
          </div>
        </div>
      ),
    },
    consultor: {
      titulo: 'Para quem cuida do dinheiro dos outros',
      texto:
        'O painel do consultor acompanha várias famílias com consentimento de cada uma: semáforo de saúde, fila de trabalho, plano de ação, reuniões, honorários e relatório com a sua marca. Você lança direto na ficha de quem autorizou, e a família pode cortar o acesso quando quiser.',
      conteudo: (
        <Exemplo>
          <LinhaExemplo esquerda="Família Silva" direita="● saudável" forte />
          <LinhaExemplo esquerda="Família Costa" direita="● atenção: 2 contas vencidas" />
          <LinhaExemplo esquerda="Família Prado" direita="● reunião amanhã" />
        </Exemplo>
      ),
    },
    configuracao: {
      titulo: 'Vamos deixar a casa pronta?',
      texto: '',
      conteudo: null,
    },
  }
}

function numeroDoTexto(texto: string): number {
  return Number(texto.replace(/\./g, '').replace(',', '.'))
}

function ConfiguracaoGuiada({
  estado,
  sairPara,
}: {
  estado: EstadoApresentacao
  sairPara: (rota: string) => Promise<void>
}) {
  const { usuario } = useAuthNuvem()
  const { fatos } = useFatosPassos()
  const passos = useMemo(() => resolverPassos(estado, fatos), [estado, fatos])
  const progresso = progressoPassos(passos)
  const [aberto, setAberto] = useState<PassoInicialId | null>(null)
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [nome, setNome] = useState('')
  const [contaDescricao, setContaDescricao] = useState('')
  const [contaValor, setContaValor] = useState('')
  const [contaData, setContaData] = useState(hojeISO())
  const [metaNome, setMetaNome] = useState('')
  const [metaValor, setMetaValor] = useState('')
  const [metaData, setMetaData] = useState('')

  async function executar(acao: () => Promise<string>) {
    setOcupado(true)
    setErro(null)
    setMensagem(null)
    try {
      setMensagem(await acao())
      setAberto(null)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível agora. Tente de novo.')
    } finally {
      setOcupado(false)
    }
  }

  async function alternarPulado(passo: PassoResolvido) {
    await atualizarEstadoApresentacao((atual) =>
      marcarPasso(atual, passo.id, passo.situacao === 'pulado' ? 'pendente' : 'pulado'),
    )
  }

  const salvarTitular = () =>
    executar(async () => {
      const limpo = nome.trim()
      if (!limpo) throw new Error('Escreva seu nome para continuar.')
      try {
        await adicionarTitular(limpo)
      } catch {
        // Já existe (ex.: veio do banco conectado): só marca principal.
      }
      await marcarTitularPrincipal(limpo)
      await atualizarEstadoApresentacao((atual) => marcarPasso(atual, 'titular', 'feito'))
      return `Pronto: ${limpo} é o titular principal.`
    })

  const ativarAvisos = () =>
    executar(async () => {
      await ativarAvisosNesteAparelho()
      await atualizarEstadoApresentacao((atual) => marcarPasso(atual, 'avisos', 'feito'))
      return 'Avisos ativados neste aparelho.'
    })

  const salvarContaPagar = () =>
    executar(async () => {
      const valor = numeroDoTexto(contaValor)
      if (!contaDescricao.trim()) throw new Error('Escreva o que é a conta (ex.: Aluguel).')
      if (!(valor > 0)) throw new Error('Informe o valor da conta.')
      if (!contaData) throw new Error('Informe o dia do vencimento.')
      const contas = await db.contas.toArray()
      const conta = contas.find((c) => !c.arquivada && c.tipo !== 'cartao') ?? contas[0]
      if (!conta?.id) throw new Error('Cadastre uma conta primeiro, em Contas.')
      const categorias = await db.categorias.toArray()
      const categoria =
        categorias.find((c) => c.tipo === 'despesa' && /contas|moradia/i.test(c.nome)) ??
        categorias.find((c) => c.tipo === 'despesa')
      await db.lancamentos.add({
        data: contaData,
        descricao: contaDescricao.trim(),
        valor,
        tipo: 'despesa',
        categoriaId: categoria?.id,
        contaId: conta.id,
        status: 'previsto',
      })
      await atualizarEstadoApresentacao((atual) => marcarPasso(atual, 'conta-pagar', 'feito'))
      return 'Conta lançada. Ela já entra no livre por dia.'
    })

  const salvarMeta = () =>
    executar(async () => {
      const valor = numeroDoTexto(metaValor)
      if (!metaNome.trim()) throw new Error('Dê um nome para a meta (ex.: Reserva).')
      if (!(valor > 0)) throw new Error('Informe quanto quer guardar.')
      if (!metaData) throw new Error('Informe até quando quer chegar lá.')
      const contas = await db.contas.toArray()
      const conta = contas.find((c) => !c.arquivada && c.tipo !== 'cartao') ?? contas[0]
      if (!conta?.id) throw new Error('Cadastre uma conta primeiro, em Contas.')
      await db.metas.add({
        nome: metaNome.trim(),
        contaId: conta.id,
        valorAlvo: valor,
        dataAlvo: metaData,
        cor: '#65a30d',
        prioridade: 10,
      })
      await atualizarEstadoApresentacao((atual) => marcarPasso(atual, 'meta', 'feito'))
      return 'Meta criada. O app mostra quanto guardar por mês.'
    })

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-ink-secondary">
          {progresso.resolvidos} de {progresso.total} passos resolvidos
        </span>
        <span className="font-semibold text-accent">{progresso.percentual}%</span>
      </div>
      <div
        className="mb-4 h-2.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={progresso.percentual}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progresso dos primeiros passos"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#65a30d] via-[#a3e635] to-[#6d28d9] transition-all"
          style={{ width: `${progresso.percentual}%` }}
        />
      </div>

      {mensagem && (
        <p className="mb-3 rounded-2xl bg-[var(--c-good-soft)] px-3 py-2 text-sm font-medium text-[var(--c-good)]">
          {mensagem}
        </p>
      )}
      {erro && (
        <p className="mb-3 rounded-2xl bg-[var(--c-bad-soft)] px-3 py-2 text-sm font-medium text-[var(--c-bad)]">
          {erro}
        </p>
      )}

      <ul className="grid gap-2.5">
        {passos.map((passo) => (
          <li key={passo.id} className="rounded-3xl border border-hairline bg-surface/80 p-3.5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={clsx(
                  'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  passo.situacao === 'feito'
                    ? 'bg-[#65a30d] text-white'
                    : passo.situacao === 'pulado'
                      ? 'bg-surface-2 text-ink-muted'
                      : 'bg-accent-soft text-accent',
                )}
              >
                {passo.situacao === 'feito' ? '✓' : passo.situacao === 'pulado' ? '–' : '•'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display font-semibold text-ink">{passo.titulo}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-ink-secondary">{passo.texto}</p>
                {passo.situacao === 'pendente' && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {passo.id !== 'titular' && passo.id !== 'conta-pagar' && passo.id !== 'meta' && passo.id !== 'avisos' ? (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          if (passo.id === 'tour') {
                            sairPara(passo.rota).then(() => abrirTour())
                          } else {
                            sairPara(passo.rota)
                          }
                        }}
                      >
                        {passo.rotuloAcao}
                      </Button>
                    ) : passo.id === 'avisos' ? (
                      <Button variant="secondary" disabled={ocupado || !usuario} onClick={ativarAvisos}>
                        {usuario ? passo.rotuloAcao : 'Entre na conta para ativar'}
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        onClick={() => setAberto(aberto === passo.id ? null : passo.id)}
                        aria-expanded={aberto === passo.id}
                      >
                        {passo.rotuloAcao}
                      </Button>
                    )}
                    <button
                      type="button"
                      className="rounded-xl px-3 py-2 text-sm font-medium text-ink-muted underline-offset-2 hover:underline"
                      onClick={() => alternarPulado(passo)}
                    >
                      Pular por agora
                    </button>
                  </div>
                )}
                {passo.situacao === 'pulado' && (
                  <button
                    type="button"
                    className="mt-1 text-sm font-medium text-accent underline-offset-2 hover:underline"
                    onClick={() => alternarPulado(passo)}
                  >
                    Voltar a este passo
                  </button>
                )}

                {aberto === passo.id && passo.id === 'titular' && (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <div className="min-w-44 flex-1">
                      <Label>Seu nome</Label>
                      <Input
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        placeholder="Ex.: Maria Silva"
                        autoComplete="name"
                      />
                    </div>
                    <Button disabled={ocupado} onClick={salvarTitular}>
                      Salvar
                    </Button>
                  </div>
                )}
                {aberto === passo.id && passo.id === 'conta-pagar' && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <div>
                      <Label>O que é</Label>
                      <Input
                        value={contaDescricao}
                        onChange={(e) => setContaDescricao(e.target.value)}
                        placeholder="Ex.: Aluguel"
                      />
                    </div>
                    <div>
                      <Label>Valor (R$)</Label>
                      <Input
                        value={contaValor}
                        onChange={(e) => setContaValor(e.target.value)}
                        placeholder="1.200,00"
                        inputMode="decimal"
                      />
                    </div>
                    <div>
                      <Label>Vence em</Label>
                      <Input
                        type="date"
                        value={contaData}
                        onChange={(e) => setContaData(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Button disabled={ocupado} onClick={salvarContaPagar}>
                        Lançar conta a pagar
                      </Button>
                    </div>
                  </div>
                )}
                {aberto === passo.id && passo.id === 'meta' && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <div>
                      <Label>Nome da meta</Label>
                      <Input
                        value={metaNome}
                        onChange={(e) => setMetaNome(e.target.value)}
                        placeholder="Ex.: Reserva"
                      />
                    </div>
                    <div>
                      <Label>Quanto guardar (R$)</Label>
                      <Input
                        value={metaValor}
                        onChange={(e) => setMetaValor(e.target.value)}
                        placeholder="3.000,00"
                        inputMode="decimal"
                      />
                    </div>
                    <div>
                      <Label>Até quando</Label>
                      <Input type="date" value={metaData} onChange={(e) => setMetaData(e.target.value)} />
                    </div>
                    <div className="sm:col-span-3">
                      <Button disabled={ocupado} onClick={salvarMeta}>
                        Criar meta
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-muted">
        Nada aqui é obrigatório. O que ficar pendente continua no checklist da tela Hoje, para
        retomar quando quiser.
      </p>
    </div>
  )
}

export function Apresentacao({
  estadoInicial,
  retomando,
  fechar,
}: {
  estadoInicial: EstadoApresentacao
  retomando?: boolean
  fechar: () => void
}) {
  const navegar = useNavigate()
  const estadoVivo = useEstadoApresentacao()
  const estado = estadoVivo ?? estadoInicial
  const [tela, setTela] = useState(() =>
    retomando ? estadoInicial.telaAtual : 0,
  )
  const toqueInicio = useRef<{ x: number; y: number } | null>(null)
  const roteiro = telasParaPerfil(estado.perfil)
  const totalTelas = roteiro.length
  const telaSegura = Math.min(tela, totalTelas - 1)
  const telas = useMemo(
    () =>
      telasApresentacao(estado.perfil, (perfil) => {
        void atualizarEstadoApresentacao((atual) => escolherPerfil(atual, perfil))
      }),
    [estado.perfil],
  )
  const ultima = telaSegura === totalTelas - 1

  const irPara = useCallback(
    (nova: number) => {
      const limitada = Math.min(totalTelas - 1, Math.max(0, nova))
      setTela(limitada)
      void atualizarEstadoApresentacao((atual) => registrarTela(atual, limitada))
    },
    [totalTelas],
  )

  const fecharPulando = useCallback(async () => {
    await atualizarEstadoApresentacao((atual) => pularApresentacao(atual, telaSegura))
    fechar()
  }, [fechar, telaSegura])

  const concluir = useCallback(async () => {
    await atualizarEstadoApresentacao((atual) => concluirApresentacao(atual, hojeISO()))
    fechar()
  }, [fechar])

  const sairPara = useCallback(
    async (rota: string) => {
      await atualizarEstadoApresentacao((atual) =>
        atual.situacao === 'vista' ? atual : pularApresentacao(atual, telaSegura),
      )
      fechar()
      navegar(rota)
    },
    [fechar, navegar, telaSegura],
  )

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      // A apresentação manda no teclado enquanto está aberta: os
      // atalhos globais do Layout não disparam por baixo dela.
      e.stopPropagation()
      const alvo = e.target as HTMLElement | null
      const digitando =
        alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable)
      if (e.key === 'Escape') void fecharPulando()
      else if (digitando) return
      else if (e.key === 'ArrowRight' && !ultima) irPara(telaSegura + 1)
      else if (e.key === 'ArrowLeft' && telaSegura > 0) irPara(telaSegura - 1)
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [fecharPulando, irPara, telaSegura, ultima])

  const atual = telas[roteiro[telaSegura]]

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-page/95 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label="Apresentação do Finanças da Família"
      onTouchStart={(e) => {
        const t = e.touches[0]
        toqueInicio.current = t ? { x: t.clientX, y: t.clientY } : null
      }}
      onTouchEnd={(e) => {
        const inicio = toqueInicio.current
        toqueInicio.current = null
        const t = e.changedTouches[0]
        if (!inicio || !t) return
        const direcao = direcaoDoArrasto(t.clientX - inicio.x, t.clientY - inicio.y)
        if (direcao === 'avancar' && !ultima) irPara(telaSegura + 1)
        if (direcao === 'voltar' && telaSegura > 0) irPara(telaSegura - 1)
      }}
    >
      <div className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-3 px-4 pt-4 sm:px-6">
        <Logo className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display font-bold text-ink">Finanças da Família</p>
          <p className="text-xs text-ink-muted">
            Tela {telaSegura + 1} de {totalTelas}
          </p>
        </div>
        <button
          type="button"
          onClick={fecharPulando}
          className="rounded-xl bg-surface-2 px-3 py-2 text-sm font-semibold text-ink-secondary hover:text-ink"
        >
          Pular apresentação
        </button>
      </div>

      <div
        className="mx-auto mt-3 w-full max-w-3xl shrink-0 px-4 sm:px-6"
        role="progressbar"
        aria-valuenow={telaSegura + 1}
        aria-valuemin={1}
        aria-valuemax={totalTelas}
        aria-label="Progresso da apresentação"
      >
        <div className="flex gap-1.5">
          {Array.from({ length: totalTelas }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Ir para a tela ${i + 1}`}
              onClick={() => irPara(i)}
              className={clsx(
                'h-2 flex-1 rounded-full transition-all',
                i <= telaSegura
                  ? 'bg-gradient-to-r from-[#6d28d9] to-[#db2777]'
                  : 'bg-surface-2',
              )}
            />
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div key={roteiro[telaSegura]} className="animar-subir mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          {ultima ? (
            <>
              <h2 className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                Vamos deixar a casa pronta?
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-secondary">
                Passos curtos, todos opcionais e puláveis, já na ordem do seu perfil. Faça agora
                o que fizer sentido e retome o resto pelo checklist da tela Hoje.
              </p>
              <div className="mt-5">
                <ConfiguracaoGuiada estado={estado} sairPara={sairPara} />
              </div>
              <div className="mt-6 rounded-3xl border border-hairline bg-surface/80 p-4">
                <p className="font-display text-lg font-semibold text-ink">
                  Aprender mexendo, nas telas de verdade
                </p>
                <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                  Um passeio guiado de dois minutos destaca cada parte do app. Você sai quando
                  quiser e retoma de onde parou.
                </p>
                <div className="mt-3">
                  <Button
                    onClick={async () => {
                      await concluir()
                      abrirTour()
                    }}
                  >
                    Fazer o passeio guiado
                  </Button>
                </div>
                <ul className="mt-4 grid gap-2">
                  {MISSOES_APRENDER.map((missao) => (
                    <li key={missao.id}>
                      <button
                        type="button"
                        onClick={() => sairPara(missao.rota)}
                        className="flex w-full items-center gap-3 rounded-2xl bg-surface-2/70 px-3 py-2.5 text-left transition hover:bg-surface-2"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-ink">{missao.titulo}</span>
                          <span className="block text-sm text-ink-secondary">{missao.texto}</span>
                        </span>
                        <span className="shrink-0 text-xs font-semibold text-ink-muted">
                          {missao.minutos} min
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <>
              <h2 className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                {atual.titulo}
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-secondary">
                {atual.texto}
              </p>
              <div className="mt-6">{atual.conteudo}</div>
            </>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-hairline bg-surface/90 backdrop-blur-xl">
        <div
          className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3 sm:px-6"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <Button
            variant="secondary"
            disabled={telaSegura === 0}
            onClick={() => irPara(telaSegura - 1)}
            className="min-h-12 flex-1 sm:flex-none sm:px-6"
          >
            Voltar
          </Button>
          {ultima ? (
            <Button onClick={concluir} className="min-h-12 flex-[2] text-base sm:px-8">
              Começar a usar
            </Button>
          ) : (
            <Button onClick={() => irPara(telaSegura + 1)} className="min-h-12 flex-[2] text-base sm:px-8">
              {telaSegura === 0 ? 'Conhecer o app' : 'Continuar'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
