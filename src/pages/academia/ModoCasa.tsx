import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Button, Card } from '../../components/ui'
import { Selo } from '../nova/comum'
import { simularAulaCasa } from '../../domain/academiaPersonalizada'
import {
  XP_MISSAO_CASA,
  fmtValorAula,
  registroConcluido,
  type AcademiaDados,
  type AulaCasa,
} from './dados'
import { BarraProgresso, Folha, HeroDiagnostico, SemDadosCasa, SeloStatus, SimuladorSlider } from './componentes'

/** Tema do domínio (slug) virando palavra de gente para o selo do card. */
const ROTULO_TEMA: Record<string, string> = {
  comecar: 'Começar',
  folego: 'Fôlego',
  'livre-por-dia': 'Livre por dia',
  dre: 'Para onde foi',
  orcamento: 'Orçamento',
  dividas: 'Dívidas e cartão',
  reserva: 'Reserva',
  casal: 'Casal',
  salario: 'Salário',
}

function rotuloTema(tema: string): string {
  return ROTULO_TEMA[tema] ?? tema.replace(/-/g, ' ')
}

/**
 * Modo "Sua casa, seus números": diagnóstico com nota, trilha ordenada pelo
 * momento da família e missões práticas que só dão XP quando feitas de verdade.
 */
export default function ModoCasa({
  dados,
  aoAprenderDoZero,
}: {
  dados: AcademiaDados
  aoAprenderDoZero: () => void
}) {
  const { resumo, aulasCasa, porAula, progresso, registrosTodos } = dados
  const [aulaAbertaSlug, setAulaAbertaSlug] = useState<string | null>(null)
  const aulaAberta = aulasCasa.find((a) => a.slug === aulaAbertaSlug) ?? null

  const indiceComeceAqui = aulasCasa.findIndex((a) => !registroConcluido(porAula.get(`casa:${a.slug}`)))

  const porMembro = useMemo(() => {
    const mapa = new Map<string, { nome: string; concluidas: number; xp: number }>()
    for (const r of registrosTodos) {
      const nome = r.membroNome?.trim()
      if (!nome) continue
      const atual = mapa.get(nome) ?? { nome, concluidas: 0, xp: 0 }
      if (registroConcluido(r)) atual.concluidas += 1
      atual.xp += r.xp ?? 0
      mapa.set(nome, atual)
    }
    return [...mapa.values()].sort((a, b) => b.xp - a.xp)
  }, [registrosTodos])

  function abrirAula(aula: AulaCasa) {
    setAulaAbertaSlug(aula.slug)
    const registro = porAula.get(`casa:${aula.slug}`)
    if (!registro) {
      void dados.salvarRegistro({ modo: 'casa', aulaSlug: aula.slug, status: 'em-andamento', xp: 0 })
    }
  }

  if (!resumo || !resumo.temDados) {
    return (
      <div className="space-y-4">
        <SemDadosCasa aoAprenderDoZero={aoAprenderDoZero} />
        {porMembro.length > 0 && <ProgressoCasal porMembro={porMembro} />}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <HeroDiagnostico dados={dados} />

      <Card className="animar-subir animar-subir-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink">Sua trilha, na ordem do seu momento</h3>
          <span className="text-sm font-medium text-ink-secondary">
            {progresso.concluidasCasa} de {aulasCasa.length} missão(ões) feita(s) · {progresso.xpCasa} XP
          </span>
        </div>
        <div className="mt-3">
          <BarraProgresso percentual={progresso.percentualCasa} rotulo="Progresso da trilha da casa" />
        </div>
        <p className="mt-2 text-sm text-ink-secondary">
          A ordem muda conforme os números da casa: o que está pegando agora vem primeiro. Abrir a aula não dá XP — só
          fazer a missão prática, na tela de verdade, é que conta ({XP_MISSAO_CASA} XP por missão).
        </p>
      </Card>

      {aulasCasa.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-secondary">
            Com os dados de hoje nenhuma aula personalizada foi gerada. Continue lançando o mês e volte aqui — ou
            aproveite a trilha{' '}
            <button type="button" onClick={aoAprenderDoZero} className="font-semibold text-accent hover:underline">
              Aprender do zero
            </button>
            .
          </p>
        </Card>
      ) : (
        <ol className="grid gap-4 sm:grid-cols-2">
          {aulasCasa.map((aula, i) => {
            const registro = porAula.get(`casa:${aula.slug}`)
            const concluida = registroConcluido(registro)
            return (
              <li key={aula.slug}>
                <Card className={clsx('flex h-full flex-col', concluida && 'opacity-80')}>
                  <div className="flex flex-wrap items-center gap-2">
                    {aula.tema && <Selo tom="neutro">{rotuloTema(aula.tema)}</Selo>}
                    {i === indiceComeceAqui && <Selo tom="warn">★ Comece por aqui</Selo>}
                    {aula.missao?.compartilhada && <Selo tom="neutro">Missão do casal</Selo>}
                    <span className="ml-auto">
                      <SeloStatus concluida={concluida} emAndamento={registro?.status === 'em-andamento'} />
                    </span>
                  </div>
                  <h4 className="font-display mt-3 text-lg font-semibold leading-snug text-ink">{aula.titulo}</h4>
                  <p className="mt-1 flex-1 text-sm text-ink-secondary">{aula.resumo}</p>
                  {aula.numeros?.[0] && (
                    <p className="mt-3 text-sm text-ink-secondary">
                      {aula.numeros[0].rotulo}:{' '}
                      <strong className="numero-grande text-base text-ink">{fmtValorAula(aula.numeros[0].valor)}</strong>
                    </p>
                  )}
                  <Button
                    variant={concluida ? 'secondary' : 'primary'}
                    onClick={() => abrirAula(aula)}
                    className="mt-4 w-full"
                  >
                    {concluida ? 'Rever aula e missão' : registro ? 'Continuar aula' : 'Abrir aula'}
                  </Button>
                </Card>
              </li>
            )
          })}
        </ol>
      )}

      <ProgressoCasal porMembro={porMembro} />

      {aulaAberta && (
        <FolhaAulaCasa
          key={aulaAberta.slug}
          dados={dados}
          aula={aulaAberta}
          fechar={() => setAulaAbertaSlug(null)}
        />
      )}
    </div>
  )
}

function ProgressoCasal({
  porMembro,
}: {
  porMembro: { nome: string; concluidas: number; xp: number }[]
}) {
  return (
    <Card className="animar-subir animar-subir-3">
      <h3 className="font-display text-lg font-semibold text-ink">Progresso do casal</h3>
      {porMembro.length === 0 ? (
        <p className="mt-2 text-sm text-ink-secondary">
          Quando cada um entrar com a própria conta na família e concluir aulas ou missões, o progresso de cada pessoa
          aparece aqui. Missões marcadas como <strong className="text-ink">“Missão do casal”</strong> são para fazer
          juntos — valem para a casa inteira.
        </p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {porMembro.map((membro, i) => (
            <li key={membro.nome} className="flex items-center gap-3 rounded-2xl bg-surface-2/70 px-3 py-2.5">
              <span className="avatar-titular" data-cor={String(i % 3)} aria-hidden="true">
                {membro.nome.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink">{membro.nome}</span>
                <span className="text-sm text-ink-secondary">
                  {membro.concluidas} conclusão(ões) · {membro.xp} XP
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function FolhaAulaCasa({
  dados,
  aula,
  fechar,
}: {
  dados: AcademiaDados
  aula: AulaCasa
  fechar: () => void
}) {
  const registro = dados.porAula.get(`casa:${aula.slug}`)
  const concluida = registroConcluido(registro)
  const [salvando, setSalvando] = useState(false)
  const [acabouDeFazer, setAcabouDeFazer] = useState(false)

  async function fizAMissao() {
    setSalvando(true)
    try {
      await dados.salvarRegistro({
        modo: 'casa',
        aulaSlug: aula.slug,
        status: 'missao-concluida',
        xp: Math.max(XP_MISSAO_CASA, registro?.xp ?? 0),
        missaoStatus: 'concluida',
        membroNome: registro?.membroNome ?? null,
        concluidaEm: new Date().toISOString(),
      })
      setAcabouDeFazer(true)
    } finally {
      setSalvando(false)
    }
  }

  async function desmarcar() {
    setSalvando(true)
    try {
      await dados.salvarRegistro({
        modo: 'casa',
        aulaSlug: aula.slug,
        status: 'em-andamento',
        xp: 0,
        missaoStatus: null,
        membroNome: registro?.membroNome ?? null,
        concluidaEm: null,
      })
      setAcabouDeFazer(false)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={aula.titulo} fechar={fechar}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          {aula.tema && <Selo tom="neutro">{rotuloTema(aula.tema)}</Selo>}
          {aula.missao?.compartilhada && <Selo tom="warn">Missão do casal — façam juntos</Selo>}
          <SeloStatus concluida={concluida} emAndamento={registro?.status === 'em-andamento'} />
        </div>

        <p className="text-sm text-ink-secondary">{aula.resumo}</p>

        {aula.numeros && aula.numeros.length > 0 && (
          <section aria-label="Números da sua família nesta aula">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Os números da sua família
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-3">
              {aula.numeros.map((numero) => (
                <div key={numero.rotulo} className="rounded-2xl bg-accent-soft px-3 py-3">
                  <dt className="text-xs text-ink-secondary">{numero.rotulo}</dt>
                  <dd className="numero-grande mt-0.5 text-2xl font-extrabold text-ink">
                    {fmtValorAula(numero.valor)}
                  </dd>
                  {numero.detalhe && <dd className="mt-0.5 text-xs text-ink-muted">{numero.detalhe}</dd>}
                </div>
              ))}
            </dl>
          </section>
        )}

        <div className="space-y-3">
          {(aula.conteudo ?? []).map((paragrafo, i) => (
            <p key={i} className="text-sm leading-relaxed text-ink-secondary">
              {paragrafo}
            </p>
          ))}
        </div>

        {aula.simulador && dados.resumo && (
          <SimuladorSlider
            titulo={aula.simulador.titulo}
            rotuloValor={aula.simulador.rotuloValor}
            valorInicial={aula.simulador.valorInicial}
            min={aula.simulador.min}
            max={aula.simulador.max}
            passo={aula.simulador.passo}
            calcular={(valor) => simularAulaCasa(aula.simulador!.tipo, dados.resumo!, valor)}
          />
        )}

        {aula.missao && (
          <section
            className={clsx(
              'rounded-2xl border p-4',
              concluida
                ? 'border-[var(--c-good)] bg-[var(--c-good-soft)]'
                : 'border-[var(--c-warn)] bg-[var(--c-warn-soft)]',
            )}
            aria-label="Missão prática"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Missão prática{aula.missao.compartilhada ? ' do casal' : ''} · vale {XP_MISSAO_CASA} XP
            </p>
            <p className="mt-2 text-sm text-ink">{aula.missao.texto}</p>
            {concluida ? (
              <div className="mt-3 space-y-2">
                <p className="text-sm font-semibold text-ink" aria-live="polite">
                  ✓ Missão feita — {registro?.xp ?? XP_MISSAO_CASA} XP conquistados.
                  {acabouDeFazer ? ' Boa! A próxima aula da trilha já está esperando.' : ''}
                </p>
                <button
                  type="button"
                  onClick={desmarcar}
                  disabled={salvando}
                  className="text-xs font-medium text-ink-secondary underline hover:text-ink"
                >
                  Marquei sem querer, desmarcar
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Link
                  to={aula.missao.ctaTo}
                  className="flex-1 rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-3 text-center text-sm font-semibold text-white"
                >
                  {aula.missao.ctaLabel} →
                </Link>
                <Button variant="secondary" onClick={fizAMissao} disabled={salvando} className="flex-1 py-3">
                  {salvando ? 'Salvando…' : 'Fiz a missão'}
                </Button>
              </div>
            )}
            {!concluida && (
              <p className="mt-2 text-xs text-ink-secondary">
                Faça na tela de verdade e volte aqui para marcar. É aí que o XP entra — ler a aula, sozinho, não
                conta.
              </p>
            )}
          </section>
        )}
      </div>
    </Folha>
  )
}
