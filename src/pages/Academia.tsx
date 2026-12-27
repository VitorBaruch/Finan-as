import { useEffect, useState } from 'react'
import { AvisoEstimativa } from '../components/AceiteTermos'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { Card } from '../components/ui'
import { TituloPergunta } from './nova/comum'
import { TOTAL_AULAS_ZERO } from '../domain/academiaConteudo'
import { useAcademia } from './academia/dados'
import ModoCasa from './academia/ModoCasa'
import ModoZero from './academia/ModoZero'

type Modo = 'casa' | 'zero'
const CHAVE_MODO = 'financas-familia:academia-modo'

function modoInicial(parametro: string | null): Modo {
  if (parametro === 'casa' || parametro === 'zero') return parametro
  try {
    return localStorage.getItem(CHAVE_MODO) === 'zero' ? 'zero' : 'casa'
  } catch {
    return 'casa'
  }
}

/**
 * Academia CFO com os dois modos lado a lado, nenhum escondido:
 * "Sua casa, seus números" (personalizado, com missão prática) e
 * "Aprender do zero" (ensinamento, com quiz e certificado).
 */
export default function Academia() {
  const dados = useAcademia()
  const [parametros, setParametros] = useSearchParams()
  const [modo, setModo] = useState<Modo>(() => modoInicial(parametros.get('modo')))

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_MODO, modo)
    } catch {
      // preferência vale só nesta visita
    }
  }, [modo])

  function escolher(novoModo: Modo) {
    setModo(novoModo)
    setParametros({ modo: novoModo }, { replace: true })
  }

  const { progresso, resumo } = dados
  const opcoes: {
    modo: Modo
    titulo: string
    descricao: string
    progressoTexto: string
  }[] = [
    {
      modo: 'casa',
      titulo: '🏠 Sua casa, seus números',
      descricao: 'Aulas e missões com os números reais da sua família, na ordem do que está pegando agora.',
      progressoTexto: resumo?.temDados
        ? `${progresso.concluidasCasa} de ${dados.aulasCasa.length} missão(ões) · ${progresso.xpCasa} XP`
        : 'Precisa de lançamentos para personalizar',
    },
    {
      modo: 'zero',
      titulo: '🌱 Aprender do zero',
      descricao: 'Trilha de ensinamento do básico ao certificado, com exemplos fictícios e quiz. Sem precisar lançar nada.',
      progressoTexto: `${progresso.concluidasZero} de ${TOTAL_AULAS_ZERO} aula(s) · ${progresso.xpZero} XP`,
    },
  ]

  return (
    <div>
      <TituloPergunta
        pergunta="Academia CFO"
        apoio="Dois jeitos de aprender: com os números da sua casa ou do zero, no seu ritmo. Escolha um — o outro continua aqui, sem esconder nada."
      />

      <div className="animar-subir animar-subir-1 grid gap-3 sm:grid-cols-2" role="group" aria-label="Modo da Academia">
        {opcoes.map((opcao) => {
          const ativo = modo === opcao.modo
          return (
            <button
              key={opcao.modo}
              type="button"
              onClick={() => escolher(opcao.modo)}
              aria-pressed={ativo}
              className={clsx(
                'rounded-3xl border-2 p-4 text-left transition',
                ativo
                  ? 'border-accent bg-accent-soft shadow-md'
                  : 'border-hairline bg-surface hover:border-hairline-strong',
              )}
            >
              <span className="font-display block text-lg font-bold text-ink">{opcao.titulo}</span>
              <span className="mt-1 block text-sm text-ink-secondary">{opcao.descricao}</span>
              <span className={clsx('mt-2 block text-sm font-semibold', ativo ? 'text-accent' : 'text-ink-muted')}>
                {ativo ? '● Você está aqui · ' : ''}
                {opcao.progressoTexto}
              </span>
            </button>
          )
        })}
      </div>

      <p className="mt-3 text-sm text-ink-secondary" aria-live="polite">
        XP total da Academia: <strong className="text-ink">{progresso.xpTotal} XP</strong>
        {dados.carregandoProgresso
          ? ' · carregando seu progresso…'
          : dados.fonteProgresso === 'nuvem'
            ? ' · progresso salvo na sua conta'
            : ' · progresso salvo neste aparelho (entre na conta para sincronizar)'}
      </p>

      <div className="mt-4">
        {dados.carregandoDados ? (
          <Card>
            <p className="text-sm text-ink-secondary">Carregando os números da casa…</p>
          </Card>
        ) : modo === 'casa' ? (
          <ModoCasa dados={dados} aoAprenderDoZero={() => escolher('zero')} />
        ) : (
          <ModoZero dados={dados} />
        )}
      </div>

      <nav className="mt-6 flex flex-wrap gap-2 text-sm" aria-label="Ferramentas da Academia">
        <Link
          to="/diagnostico-cfo"
          className="rounded-xl bg-surface-2 px-4 py-2.5 font-semibold text-ink hover:bg-hairline-strong/40"
        >
          Diagnóstico da casa →
        </Link>
        <Link
          to="/simulador-cfo"
          className="rounded-xl bg-surface-2 px-4 py-2.5 font-semibold text-ink hover:bg-hairline-strong/40"
        >
          Simuladores →
        </Link>
      </nav>
      <AvisoEstimativa />
    </div>
  )
}
