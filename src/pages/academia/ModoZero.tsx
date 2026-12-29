import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Button, Card, Input, Label } from '../../components/ui'
import { Selo } from '../nova/comum'
import { TOTAL_AULAS_ZERO, TRILHA_ZERO, type Aula } from '../../domain/academiaConteudo'
import { calcularSelosCfo } from '../../domain/academiaSelos'
import { obterOperadorAtual } from '../../domain/operador'
import { exportarCertificadoAcademiaPdf } from '../../domain/exportarPdf'
import {
  XP_CONCLUIR_ZERO,
  XP_POR_ACERTO_QUIZ,
  registroConcluido,
  type AcademiaDados,
  type SeloProgresso,
} from './dados'
import { BarraProgresso, Folha, Quiz, SeloStatus } from './componentes'
import { demonstracaoAtiva } from '../../demonstracao/modo'

/**
 * Modo "Aprender do zero": trilha de ensinamento com módulos, exemplo fictício
 * rotulado, quiz de fixação, XP, selos e certificado ao completar tudo.
 * Não depende de nenhum lançamento — funciona para quem chegou agora.
 */
export default function ModoZero({ dados }: { dados: AcademiaDados }) {
  const { porAula, progresso } = dados
  const [aulaAbertaSlug, setAulaAbertaSlug] = useState<string | null>(null)
  const todasAulas = useMemo(() => TRILHA_ZERO.flatMap((modulo) => modulo.aulas), [])
  const aulaAberta = todasAulas.find((a) => a.slug === aulaAbertaSlug) ?? null
  const trilhaCompleta = progresso.certificadoZero

  const selos = useMemo<SeloProgresso[]>(() => {
    if (progresso.selos.length > 0) return progresso.selos
    const slugsConcluidos = new Set(
      todasAulas.filter((a) => registroConcluido(porAula.get(`zero:${a.slug}`))).map((a) => a.slug),
    )
    const marcos: SeloProgresso[] = [
      {
        id: 'primeira-aula-zero',
        titulo: 'Primeiro passo',
        descricao: 'Concluiu a primeira aula da trilha do zero.',
        conquistado: progresso.concluidasZero >= 1,
      },
      {
        id: 'metade-zero',
        titulo: 'Metade do caminho',
        descricao: 'Concluiu metade das aulas da trilha do zero.',
        conquistado: TOTAL_AULAS_ZERO > 0 && progresso.concluidasZero >= Math.ceil(TOTAL_AULAS_ZERO / 2),
      },
      {
        id: 'trilha-zero-completa',
        titulo: 'Trilha do zero completa',
        descricao: `Concluiu as ${TOTAL_AULAS_ZERO} aulas e liberou o certificado.`,
        conquistado: trilhaCompleta,
      },
    ]
    // 'mestre-do-orcamento' era o selo da trilha antiga (só as aulas de
    // AULAS); aqui quem marca a trilha completa é o marco acima.
    const antigos = calcularSelosCfo(slugsConcluidos).filter(
      (selo) => selo.id !== 'mestre-do-orcamento' && !marcos.some((m) => m.titulo === selo.titulo),
    )
    return [...marcos, ...antigos]
  }, [progresso.selos, progresso.concluidasZero, todasAulas, porAula, trilhaCompleta])

  function abrirAula(aula: Aula) {
    setAulaAbertaSlug(aula.slug)
    if (!porAula.get(`zero:${aula.slug}`)) {
      void dados.salvarRegistro({ modo: 'zero', aulaSlug: aula.slug, status: 'em-andamento', xp: 0 })
    }
  }

  return (
    <div className="space-y-4">
      <Card className="animar-subir animar-subir-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink">Trilha do zero, no seu ritmo</h3>
          <span className="text-sm font-medium text-ink-secondary">
            {progresso.concluidasZero} de {TOTAL_AULAS_ZERO} aula(s) · {progresso.percentualZero}% ·{' '}
            {progresso.xpZero} XP
          </span>
        </div>
        <div className="mt-3">
          <BarraProgresso percentual={progresso.percentualZero} rotulo="Progresso da trilha do zero" />
        </div>
        <p className="mt-2 text-sm text-ink-secondary">
          Cada aula concluída vale {XP_CONCLUIR_ZERO} XP, e cada acerto no quiz vale mais {XP_POR_ACERTO_QUIZ} XP. Os
          exemplos daqui são fictícios e rotulados — os números da sua casa ficam no outro modo.
        </p>
      </Card>

      <Certificado dados={dados} trilhaCompleta={trilhaCompleta} />

      <Card className="animar-subir animar-subir-2">
        <h3 className="font-display text-lg font-semibold text-ink">Selos de conquista</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {selos.map((selo) => (
            <div
              key={selo.id}
              className={clsx(
                'rounded-2xl border p-3',
                selo.conquistado ? 'border-accent bg-accent-soft' : 'border-hairline opacity-60',
              )}
            >
              <p className="text-sm font-semibold text-ink">
                {selo.conquistado ? '🏅' : '🔒'} {selo.titulo}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">{selo.descricao}</p>
            </div>
          ))}
        </div>
      </Card>

      {TRILHA_ZERO.map((modulo, indiceModulo) => {
        const concluidasModulo = modulo.aulas.filter((a) =>
          registroConcluido(porAula.get(`zero:${a.slug}`)),
        ).length
        return (
          <section key={modulo.slug} className="animar-subir animar-subir-2" aria-label={modulo.titulo}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Módulo {indiceModulo + 1}
                </p>
                <h3 className="font-display text-xl font-bold text-ink">{modulo.titulo}</h3>
                {modulo.descricao && <p className="mt-0.5 max-w-xl text-sm text-ink-secondary">{modulo.descricao}</p>}
              </div>
              <span className="text-sm font-medium text-ink-secondary">
                {concluidasModulo} de {modulo.aulas.length} aula(s)
              </span>
            </div>
            <ol className="grid gap-4 sm:grid-cols-2">
              {modulo.aulas.map((aula) => {
                const registro = porAula.get(`zero:${aula.slug}`)
                const concluida = registroConcluido(registro)
                return (
                  <li key={aula.slug}>
                    <Card className={clsx('flex h-full flex-col', concluida && 'opacity-80')}>
                      <div className="flex flex-wrap items-center gap-2">
                        {aula.duracaoMin != null && <Selo tom="neutro">{aula.duracaoMin} min</Selo>}
                        {aula.quiz && aula.quiz.length > 0 && <Selo tom="neutro">Com quiz</Selo>}
                        <span className="ml-auto">
                          <SeloStatus concluida={concluida} emAndamento={registro?.status === 'em-andamento'} />
                        </span>
                      </div>
                      <h4 className="font-display mt-3 text-lg font-semibold leading-snug text-ink">{aula.titulo}</h4>
                      <p className="mt-1 flex-1 text-sm text-ink-secondary">{aula.resumo}</p>
                      <Button
                        variant={concluida ? 'secondary' : 'primary'}
                        onClick={() => abrirAula(aula)}
                        className="mt-4 w-full"
                      >
                        {concluida ? 'Rever aula' : registro ? 'Continuar aula' : 'Começar aula'}
                      </Button>
                    </Card>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}

      {aulaAberta && (
        <FolhaAulaZero
          key={aulaAberta.slug}
          dados={dados}
          aula={aulaAberta}
          fechar={() => setAulaAbertaSlug(null)}
        />
      )}
    </div>
  )
}

function Certificado({ dados, trilhaCompleta }: { dados: AcademiaDados; trilhaCompleta: boolean }) {
  const operador = obterOperadorAtual()
  const [nome, setNome] = useState(operador === 'Não identificado' ? '' : operador)
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const faltam = Math.max(0, TOTAL_AULAS_ZERO - dados.progresso.concluidasZero)

  async function baixar() {
    if (demonstracaoAtiva()) {
      setErro('Na demonstração, o certificado é fictício e nenhum arquivo real é baixado.')
      return
    }
    setGerando(true)
    setErro(null)
    try {
      await exportarCertificadoAcademiaPdf(nome.trim() || undefined, {
        totalAulas: TOTAL_AULAS_ZERO,
        xp: dados.progresso.xpZero,
      })
    } catch {
      setErro('Não consegui gerar o PDF agora. Tente de novo em instantes.')
    } finally {
      setGerando(false)
    }
  }

  return (
    <Card className="animar-subir animar-subir-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold text-ink">
            {trilhaCompleta ? '🎓 Certificado liberado!' : 'Certificado da trilha do zero'}
          </h3>
          <p className="mt-1 max-w-xl text-sm text-ink-secondary">
            {trilhaCompleta
              ? 'Você concluiu todas as aulas. Baixe o certificado em PDF com seu nome e a data de hoje.'
              : `Complete todas as ${TOTAL_AULAS_ZERO} aulas para liberar o certificado em PDF. Faltam ${faltam} aula(s).`}
          </p>
        </div>
        <Selo tom={trilhaCompleta ? 'good' : 'neutro'}>{trilhaCompleta ? 'Liberado' : 'Bloqueado'}</Selo>
      </div>
      {trilhaCompleta && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label>Nome que vai no certificado</Label>
            <Input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Seu nome completo"
              aria-label="Nome que vai no certificado"
            />
          </div>
          <Button onClick={baixar} disabled={gerando} className="py-2.5">
            {gerando ? 'Gerando PDF…' : 'Baixar certificado em PDF'}
          </Button>
        </div>
      )}
      {erro && (
        <p className="mt-2 text-sm font-medium text-[var(--c-bad)]" role="alert">
          {erro}
        </p>
      )}
    </Card>
  )
}

/** Exemplo da aula: texto simples ou objeto com título/texto — sempre rotulado. */
function ExemploFicticio({ exemplo }: { exemplo: unknown }) {
  let titulo: string | null = null
  let texto: string | null = null
  if (typeof exemplo === 'string') {
    texto = exemplo
  } else if (exemplo && typeof exemplo === 'object') {
    const obj = exemplo as Record<string, unknown>
    titulo = typeof obj.titulo === 'string' ? obj.titulo : null
    texto =
      typeof obj.texto === 'string'
        ? obj.texto
        : typeof obj.descricao === 'string'
          ? obj.descricao
          : typeof obj.conteudo === 'string'
            ? obj.conteudo
            : null
  }
  if (!texto) return null
  texto = texto.replace(/^exemplo fictício:\s*/i, '')
  return (
    <section className="rounded-2xl border border-dashed border-hairline-strong bg-surface-2/50 p-4" aria-label="Exemplo fictício">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
        Exemplo fictício — números inventados só para aprender
      </p>
      {titulo && <p className="mt-1 text-sm font-semibold text-ink">{titulo}</p>}
      <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{texto}</p>
    </section>
  )
}

function FolhaAulaZero({
  dados,
  aula,
  fechar,
}: {
  dados: AcademiaDados
  aula: Aula
  fechar: () => void
}) {
  const registro = dados.porAula.get(`zero:${aula.slug}`)
  const concluida = registroConcluido(registro)
  const temQuiz = !!aula.quiz && aula.quiz.length > 0
  const [acertosQuiz, setAcertosQuiz] = useState<number | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [acabouDeConcluir, setAcabouDeConcluir] = useState(false)

  const xpSeConcluirAgora = XP_CONCLUIR_ZERO + (acertosQuiz ?? 0) * XP_POR_ACERTO_QUIZ
  const podeConcluir = !temQuiz || acertosQuiz != null || concluida

  async function concluir() {
    setSalvando(true)
    try {
      await dados.salvarRegistro({
        modo: 'zero',
        aulaSlug: aula.slug,
        status: 'concluida',
        xp: Math.max(registro?.xp ?? 0, xpSeConcluirAgora),
        quizPontos:
          acertosQuiz != null
            ? Math.max(registro?.quizPontos ?? 0, acertosQuiz * XP_POR_ACERTO_QUIZ)
            : (registro?.quizPontos ?? null),
        membroNome: registro?.membroNome ?? null,
        concluidaEm: registro?.concluidaEm ?? new Date().toISOString(),
      })
      setAcabouDeConcluir(true)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={aula.titulo} fechar={fechar}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          {aula.duracaoMin != null && <Selo tom="neutro">{aula.duracaoMin} min de leitura</Selo>}
          {temQuiz && <Selo tom="neutro">Quiz no final</Selo>}
          <SeloStatus concluida={concluida} emAndamento={registro?.status === 'em-andamento'} />
        </div>

        <p className="text-sm text-ink-secondary">{aula.resumo}</p>

        <div className="space-y-3">
          {(aula.conteudo ?? []).map((paragrafo, i) => (
            <p key={i} className="text-sm leading-relaxed text-ink-secondary">
              {paragrafo}
            </p>
          ))}
        </div>

        {aula.exemplo != null && <ExemploFicticio exemplo={aula.exemplo} />}

        {temQuiz && <Quiz perguntas={aula.quiz!} aoVerificar={(acertos) => setAcertosQuiz(acertos)} />}

        <section className="rounded-2xl border border-hairline bg-surface-2/60 p-4" aria-label="Concluir aula">
          {concluida && !acabouDeConcluir ? (
            <p className="text-sm text-ink-secondary">
              <strong className="text-ink">✓ Aula já concluída</strong> — {registro?.xp ?? 0} XP guardados.
              {temQuiz ? ' Refaça o quiz se quiser melhorar a pontuação; o XP nunca diminui.' : ''}
            </p>
          ) : acabouDeConcluir ? (
            <p className="text-sm font-semibold text-ink" aria-live="polite">
              🎉 Aula concluída! Você ganhou {Math.max(registro?.xp ?? 0, xpSeConcluirAgora)} XP nesta aula.
            </p>
          ) : (
            <p className="text-sm text-ink-secondary">
              {temQuiz && acertosQuiz == null
                ? `Responda o quiz acima para concluir: são ${XP_CONCLUIR_ZERO} XP da aula + ${XP_POR_ACERTO_QUIZ} XP por acerto.`
                : `Concluir vale ${xpSeConcluirAgora} XP${temQuiz ? ` (${XP_CONCLUIR_ZERO} da aula + ${(acertosQuiz ?? 0) * XP_POR_ACERTO_QUIZ} do quiz)` : ''}.`}
            </p>
          )}
          {(!concluida || (temQuiz && acertosQuiz != null)) && !acabouDeConcluir && (
            <Button onClick={concluir} disabled={!podeConcluir || salvando} className="mt-3 w-full py-3">
              {salvando
                ? 'Salvando…'
                : concluida
                  ? 'Atualizar XP com este quiz'
                  : temQuiz && acertosQuiz == null
                    ? 'Faça o quiz para concluir'
                    : 'Concluir aula'}
            </Button>
          )}
        </section>
      </div>
    </Folha>
  )
}
