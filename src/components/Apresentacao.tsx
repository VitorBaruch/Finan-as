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
import {
  concluirApresentacao,
  deveMostrarApresentacao,
  direcaoDoArrasto,
  marcarPasso,
  progressoPassos,
  pularApresentacao,
  registrarTela,
  resolverPassos,
  TOTAL_TELAS_APRESENTACAO,
  type EstadoApresentacao,
  type FatosPassos,
  type PassoInicialId,
  type PassoResolvido,
} from '../domain/apresentacao'

/**
 * Apresentação de boas-vindas + primeiros passos.
 *
 * Aparece sozinha só para conta nova/sem dados (depois do sync
 * inicial, para não interromper quem já usa). Fica acessível em
 * Configurações → "Ver apresentação" e pelo checklist da tela Hoje.
 * Estado sincronizado por usuário (preferencias_usuario).
 */

const EVENTO_ABRIR = 'financas-familia:abrir-apresentacao'

/** Abre a apresentação de qualquer tela (Configurações, checklist…). */
export function abrirApresentacao() {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR))
}

/** O que já existe de verdade, para o checklist se marcar sozinho. */
export function useFatosPassos(): { fatos: FatosPassos; temDadosReais: boolean; carregando: boolean } {
  const { usuario } = useAuthNuvem()
  const contagens = useLiveQuery(async () => {
    const [lancamentos, metas, titulares, ponto, freelances, contaPagar] = await Promise.all([
      db.lancamentos.count(),
      db.metas.count(),
      db.titulares.toArray(),
      db.pontoRegistros.count(),
      db.freelances.count(),
      db.lancamentos
        .filter((l) => l.tipo === 'despesa' && l.status === 'previsto')
        .count(),
    ])
    return { lancamentos, metas, titulares, ponto, freelances, contaPagar }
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
      temDadosReais: false,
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
    },
    // Seed (contas/categorias padrão) não conta: movimento de verdade é
    // lançamento, meta, ponto ou freelance.
    temDadosReais:
      contagens.lancamentos > 0 ||
      contagens.metas > 0 ||
      contagens.ponto > 0 ||
      contagens.freelances > 0,
    carregando: false,
  }
}

/**
 * Porta da apresentação automática. `modoLocal` vem do Layout:
 * logado, só avalia depois do sync inicial concluir com sucesso;
 * local/sem nuvem, avalia direto no aparelho.
 */
export function ApresentacaoAutomatica({ modoLocal }: { modoLocal: boolean }) {
  const { configurada, usuario, carregando } = useAuthNuvem()
  const estado = useEstadoApresentacao()
  const { temDadosReais, carregando: carregandoFatos } = useFatosPassos()
  const [syncOk, setSyncOk] = useState(false)
  const [abertaManual, setAbertaManual] = useState(false)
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

  const prontoParaAvaliar =
    !carregandoFatos &&
    (!configurada || modoLocal || (Boolean(usuario) && !carregando && syncOk))

  const automatica =
    !fechadaNestaSessao &&
    deveMostrarApresentacao({ estado, prontoParaAvaliar, temDadosReais })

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

function telasApresentacao(): Tela[] {
  return [
    {
      titulo: 'Sua casa, cuidada como uma empresa boa',
      texto:
        'Sem complicar e sem nome difícil. O Finanças da Família junta o dinheiro da casa num lugar só e responde, em português claro, quanto dá para gastar, o que vence e para onde o dinheiro foi.',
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
    {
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
    {
      titulo: 'Os dados entram sem você digitar tudo',
      texto:
        'Do jeito que for mais fácil para você. E com segurança: a conexão com o banco é só leitura — o app enxerga os movimentos, mas não move um real.',
      conteudo: (
        <ul className="grid gap-3 sm:grid-cols-2">
          {[
            ['Banco conectado', 'Os movimentos chegam sozinhos, todo dia. Só leitura, e você revoga quando quiser, no app do banco.'],
            ['Importar extrato', 'Arquivo do banco (OFX ou CSV) entra com as categorias já sugeridas e sem duplicar o que já existe.'],
            ['Foto do caderno', 'Fotografe a lista ou o comprovante: o app lê, monta tudo e só entra depois que você aprovar.'],
            ['Escrevendo rapidinho', '“Mercado 180” ou “+Salário 3260” no botão + vira lançamento na hora.'],
          ].map(([titulo, texto]) => (
            <li key={titulo} className="rounded-3xl border border-hairline bg-surface/80 p-4">
              <p className="font-display font-semibold text-ink">{titulo}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{texto}</p>
            </li>
          ))}
        </ul>
      ),
    },
    {
      titulo: 'A família junto, ao mesmo tempo',
      texto:
        'Convide quem divide a casa — esposa, marido, mãe, filho, quem for. Cada um entra com a própria conta, vê os mesmos números na hora e pode lançar ou só acompanhar, você escolhe. A divisão das contas fica clara, sem planilha de acerto no fim do mês.',
      conteudo: (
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
      ),
    },
    {
      titulo: 'Relatórios que falam a sua língua',
      texto:
        'Por trás tem a contabilidade da casa inteira, mas na tela é conversa: a casa deu lucro esse mês? Quando o dinheiro entra e sai? O que a gente tem e o que a gente deve? E o fôlego: quanto guardar para passar o mês sem faltar, inclusive se as contas subirem 25%.',
      conteudo: (
        <Exemplo>
          <LinhaExemplo esquerda="Entrou no mês" direita="R$ 4.800" />
          <LinhaExemplo esquerda="Saiu no mês" direita="R$ 3.395" />
          <LinhaExemplo esquerda="Sobrou" direita="R$ 1.405" forte />
          <div className="mt-2 border-t border-hairline pt-2">
            <LinhaExemplo esquerda="Se as contas subirem 25%, guarde" direita="R$ 4.244" forte />
          </div>
        </Exemplo>
      ),
    },
    {
      titulo: 'Seu trabalho também mora aqui',
      texto:
        'Bata o ponto, veja horas extras, DSR e descontos com a conta aberta, confira o holerite quando cair e saiba quanto vai receber e quando. Freelance fica separado do salário, e o próximo pagamento já entra no livre por dia.',
      conteudo: (
        <Exemplo>
          <LinhaExemplo esquerda="Você já ganhou este mês" direita="R$ 946" forte />
          <LinhaExemplo esquerda="Horas extras" direita="12 h · R$ 185" />
          <LinhaExemplo esquerda="Próximo pagamento" direita="dia 15 · estimativa" />
        </Exemplo>
      ),
    },
    {
      titulo: 'Aprender com os seus números',
      texto:
        'A Academia CFO tem dois caminhos: um usa os números da sua casa para ensinar na prática, com missões curtas; o outro ensina do zero, passo a passo, para quem nunca mexeu com isso. Sem prova chata e sem nome técnico assustando.',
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
              Do orçamento à reserva, em linguagem simples, com exemplos e certificado no fim.
            </p>
          </div>
        </div>
      ),
    },
    {
      titulo: 'Para quem cuida do dinheiro dos outros',
      texto:
        'Se você presta serviço de gestão financeira, o painel do consultor acompanha várias famílias com consentimento de cada uma: semáforo de saúde, fila de trabalho, plano de ação, reuniões, honorários e relatório com a sua marca. A família pode cortar o acesso quando quiser.',
      conteudo: (
        <Exemplo>
          <LinhaExemplo esquerda="Família Silva" direita="● saudável" forte />
          <LinhaExemplo esquerda="Família Costa" direita="● atenção: 2 contas vencidas" />
          <LinhaExemplo esquerda="Família Prado" direita="● reunião amanhã" />
        </Exemplo>
      ),
    },
  ]
}

function numeroDoTexto(texto: string): number {
  return Number(texto.replace(/\./g, '').replace(',', '.'))
}

function ConfiguracaoGuiada({
  estado,
  sairPara,
}: {
  estado: EstadoApresentacao
  sairPara: (rota: string) => void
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
                    {passo.id === 'familia' || passo.id === 'dados' ? (
                      <Button variant="secondary" onClick={() => sairPara(passo.rota)}>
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
  const telas = useMemo(() => telasApresentacao(), [])
  const ultima = tela === TOTAL_TELAS_APRESENTACAO - 1

  const irPara = useCallback(
    (nova: number) => {
      const limitada = Math.min(TOTAL_TELAS_APRESENTACAO - 1, Math.max(0, nova))
      setTela(limitada)
      void atualizarEstadoApresentacao((atual) => registrarTela(atual, limitada))
    },
    [],
  )

  const fecharPulando = useCallback(async () => {
    await atualizarEstadoApresentacao((atual) => pularApresentacao(atual, tela))
    fechar()
  }, [fechar, tela])

  const concluir = useCallback(async () => {
    await atualizarEstadoApresentacao((atual) => concluirApresentacao(atual, hojeISO()))
    fechar()
  }, [fechar])

  const sairPara = useCallback(
    async (rota: string) => {
      await atualizarEstadoApresentacao((atual) =>
        atual.situacao === 'vista' ? atual : pularApresentacao(atual, tela),
      )
      fechar()
      navegar(rota)
    },
    [fechar, navegar, tela],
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
      else if (e.key === 'ArrowRight' && !ultima) irPara(tela + 1)
      else if (e.key === 'ArrowLeft' && tela > 0) irPara(tela - 1)
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [fecharPulando, irPara, tela, ultima])

  const atual = telas[tela]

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
        if (direcao === 'avancar' && !ultima) irPara(tela + 1)
        if (direcao === 'voltar' && tela > 0) irPara(tela - 1)
      }}
    >
      <div className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-3 px-4 pt-4 sm:px-6">
        <Logo className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display font-bold text-ink">Finanças da Família</p>
          <p className="text-xs text-ink-muted">
            Tela {tela + 1} de {TOTAL_TELAS_APRESENTACAO}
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
        aria-valuenow={tela + 1}
        aria-valuemin={1}
        aria-valuemax={TOTAL_TELAS_APRESENTACAO}
        aria-label="Progresso da apresentação"
      >
        <div className="flex gap-1.5">
          {Array.from({ length: TOTAL_TELAS_APRESENTACAO }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Ir para a tela ${i + 1}`}
              onClick={() => irPara(i)}
              className={clsx(
                'h-2 flex-1 rounded-full transition-all',
                i <= tela
                  ? 'bg-gradient-to-r from-[#6d28d9] to-[#db2777]'
                  : 'bg-surface-2',
              )}
            />
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div key={tela} className="animar-subir mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          {ultima ? (
            <>
              <h2 className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                Vamos deixar a casa pronta?
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-secondary">
                Seis passos curtos, todos opcionais e puláveis. Faça agora o que fizer sentido e
                retome o resto pelo checklist da tela Hoje.
              </p>
              <div className="mt-5">
                <ConfiguracaoGuiada estado={estado} sairPara={sairPara} />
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
            disabled={tela === 0}
            onClick={() => irPara(tela - 1)}
            className="min-h-12 flex-1 sm:flex-none sm:px-6"
          >
            Voltar
          </Button>
          {ultima ? (
            <Button onClick={concluir} className="min-h-12 flex-[2] text-base sm:px-8">
              Começar a usar
            </Button>
          ) : (
            <Button onClick={() => irPara(tela + 1)} className="min-h-12 flex-[2] text-base sm:px-8">
              {tela === 0 ? 'Conhecer o app' : 'Continuar'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
