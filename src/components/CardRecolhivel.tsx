import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from 'react'
import { Card } from './ui'
import { ITENS_CONFIGURACOES } from '../domain/configuracoesIndice'
import {
  chaveCardRecolhivel,
  interpretarEstadoCard,
  valorEstadoCard,
} from '../domain/cardsRecolhiveis'

/**
 * Card extenso e ocasional recolhível: fechado mostra título, resumo
 * curto e ícone de abrir; um toque (área grande, boa no celular) abre
 * o conteúdo completo. O conteúdo continua montado, só escondido —
 * formulário preenchido não se perde ao fechar e abrir de novo.
 *
 * A escolha fica neste aparelho. Em Configurações, o provedor abaixo
 * guarda o estado de todos os cards para a busca abrir automaticamente
 * o card encontrado; fora dele, cada card se vira sozinho.
 */

interface ControleCardsRecolhiveis {
  abertos: Record<string, boolean>
  alternar: (id: string) => void
  abrir: (id: string) => void
}

const ContextoCardsRecolhiveis = createContext<ControleCardsRecolhiveis | null>(null)

export function ProvedorCardsRecolhiveis({
  valor,
  children,
}: PropsWithChildren<{ valor: ControleCardsRecolhiveis }>) {
  return (
    <ContextoCardsRecolhiveis.Provider value={valor}>{children}</ContextoCardsRecolhiveis.Provider>
  )
}

function lerEstadoSalvo(id: string): boolean {
  try {
    return interpretarEstadoCard(localStorage.getItem(chaveCardRecolhivel(id)))
  } catch {
    return false
  }
}

function salvarEstado(id: string, aberto: boolean) {
  try {
    localStorage.setItem(chaveCardRecolhivel(id), valorEstadoCard(aberto))
  } catch {
    // sem persistência, vale só nesta visita
  }
}

export function CardRecolhivel({
  id,
  titulo,
  resumo,
  sinalAbrir = 0,
  abertoInicial,
  children,
}: {
  /** Id do item em Configurações (configuracoesIndice). */
  id: string
  titulo?: string
  resumo?: string
  /**
   * Quando muda para um valor maior que zero, o card abre sozinho —
   * para pendência que não pode ficar escondida (ex.: notificação do
   * banco esperando confirmação). Fechar na mão continua valendo até
   * o sinal mudar de novo.
   */
  sinalAbrir?: number
  /** Só para teste/uso fora de Configurações; o padrão é o salvo no aparelho. */
  abertoInicial?: boolean
  children: ReactNode
}) {
  const controle = useContext(ContextoCardsRecolhiveis)
  const [abertoLocal, setAbertoLocal] = useState<boolean>(
    () => abertoInicial ?? lerEstadoSalvo(id),
  )
  const aberto = controle ? !!controle.abertos[id] : abertoLocal

  const alternar = useCallback(() => {
    if (controle) {
      controle.alternar(id)
    } else {
      setAbertoLocal((atual) => {
        salvarEstado(id, !atual)
        return !atual
      })
    }
  }, [controle, id])

  const abrir = useCallback(() => {
    if (controle) controle.abrir(id)
    else {
      salvarEstado(id, true)
      setAbertoLocal(true)
    }
  }, [controle, id])

  const sinalAnterior = useRef(0)
  useEffect(() => {
    if (sinalAbrir > 0 && sinalAbrir !== sinalAnterior.current) abrir()
    sinalAnterior.current = sinalAbrir
  }, [sinalAbrir, abrir])

  const item = ITENS_CONFIGURACOES.find((i) => i.id === id)
  const tituloFinal = titulo ?? item?.titulo ?? id
  const resumoFinal = resumo ?? item?.resumo
  const idBotao = `config-${id}-botao`
  const idConteudo = `config-${id}-conteudo`

  return (
    <Card className="card-recolhivel overflow-hidden p-0">
      <h3>
      <button
        type="button"
        id={idBotao}
        data-card-recolhivel-botao=""
        onClick={alternar}
        aria-expanded={aberto}
        aria-controls={idConteudo}
        className="flex min-h-16 w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-surface-2/50 active:bg-surface-2"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{tituloFinal}</span>
          {resumoFinal && (
            <span className="mt-0.5 block text-sm text-ink-secondary">{resumoFinal}</span>
          )}
          <span className="sr-only">{aberto ? 'Toque para fechar.' : 'Toque para abrir.'}</span>
        </span>
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-secondary"
        >
          <svg
            viewBox="0 0 20 20"
            className={`h-5 w-5 transition-transform duration-200 ${aberto ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 7.5 5 5 5-5" />
          </svg>
        </span>
      </button>
      </h3>
      <div
        id={idConteudo}
        role="region"
        aria-labelledby={idBotao}
        hidden={!aberto}
        className={aberto ? 'card-recolhivel-conteudo border-t border-hairline px-5 pt-4 pb-5' : undefined}
      >
        {children}
      </div>
    </Card>
  )
}
