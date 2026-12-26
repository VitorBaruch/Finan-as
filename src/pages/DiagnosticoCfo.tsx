import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { calcularDiagnosticoCfo, type EntradaDiagnosticoCfo } from '../utils/cfoDiagnostics'
import { Button, Card, Input, Label } from '../components/ui'
import { TituloPergunta } from './nova/comum'
import { useAcademia } from './academia/dados'
import { HeroDiagnostico, SemDadosCasa } from './academia/componentes'

const COR_NIVEL: Record<'vermelho' | 'amarelo' | 'verde', string> = {
  vermelho: 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30',
  amarelo: 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30',
  verde: 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30',
}
const TEXTO_NIVEL: Record<'vermelho' | 'amarelo' | 'verde', string> = {
  vermelho: 'text-red-700 dark:text-red-300',
  amarelo: 'text-amber-700 dark:text-amber-300',
  verde: 'text-emerald-700 dark:text-emerald-300',
}

const vazio: EntradaDiagnosticoCfo = {
  rendaTotal: 0,
  despesasFixas: 0,
  gastoMoradia: 0,
  jurosCartao: 0,
  totalPoupado: 0,
}

/**
 * Diagnóstico CFO ligado aos dados reais: foto da casa com nota, motivos,
 * próximo passo e comparação com o diagnóstico anterior. A estimativa manual
 * antiga continua disponível, rotulada, para quem ainda não lançou nada.
 */
export default function DiagnosticoCfo() {
  const dados = useAcademia()
  const [mostrarManual, setMostrarManual] = useState(false)
  const temDados = !!dados.resumo?.temDados

  return (
    <div>
      <TituloPergunta
        pergunta="Como está a saúde do dinheiro da casa?"
        apoio="Foto de hoje com os seus números reais: nota, motivos, próximo passo e comparação com o diagnóstico anterior."
      />

      {dados.carregandoDados ? (
        <Card>
          <p className="text-sm text-ink-secondary">Carregando os números da casa…</p>
        </Card>
      ) : temDados ? (
        <div className="space-y-4">
          <HeroDiagnostico dados={dados} />
          <Card className="animar-subir animar-subir-2">
            <h3 className="font-display text-lg font-semibold text-ink">E agora, o que fazer com essa nota?</h3>
            <p className="mt-1 text-sm text-ink-secondary">
              A trilha da casa já vem ordenada pelo seu momento: a primeira missão é a que mais ajuda a nota a subir.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                to="/academia?modo=casa"
                className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2.5 text-sm font-semibold text-white"
              >
                Abrir a trilha da casa
              </Link>
              <Link
                to="/simulador-cfo"
                className="rounded-xl bg-surface-2 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-hairline-strong/40"
              >
                Simular cenários
              </Link>
            </div>
          </Card>
        </div>
      ) : (
        <SemDadosCasa />
      )}

      <div className="mt-6">
        <Button variant="secondary" onClick={() => setMostrarManual((v) => !v)} aria-expanded={mostrarManual}>
          {mostrarManual ? 'Esconder estimativa manual' : 'Sem dados no app? Fazer uma estimativa manual'}
        </Button>
        {mostrarManual && <DiagnosticoManual />}
      </div>
    </div>
  )
}

/** Versão antiga, com números digitados — estimativa genérica, sem cadastro. */
function DiagnosticoManual() {
  const [entrada, setEntrada] = useState<EntradaDiagnosticoCfo>(vazio)
  const resultado = useMemo(() => calcularDiagnosticoCfo(entrada), [entrada])

  function campo(chave: keyof EntradaDiagnosticoCfo) {
    return {
      value: entrada[chave] || '',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setEntrada({ ...entrada, [chave]: Number(e.target.value) }),
    }
  }

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-ink-secondary">
        Estimativa genérica com os números que você digitar aqui — não usa nem altera os lançamentos da casa.
      </p>
      <Card>
        <h3 className="mb-3 text-sm font-semibold text-ink">Números do mês</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label>Renda total mensal</Label>
            <Input type="number" min={0} step="0.01" {...campo('rendaTotal')} />
          </div>
          <div>
            <Label>Despesas fixas mensais</Label>
            <Input type="number" min={0} step="0.01" {...campo('despesasFixas')} />
          </div>
          <div>
            <Label>Gasto com moradia (aluguel/financiamento)</Label>
            <Input type="number" min={0} step="0.01" {...campo('gastoMoradia')} />
          </div>
          <div>
            <Label>Juros de cartão no rotativo (mês)</Label>
            <Input type="number" min={0} step="0.01" {...campo('jurosCartao')} />
          </div>
          <div>
            <Label>Total já poupado / reserva</Label>
            <Input type="number" min={0} step="0.01" {...campo('totalPoupado')} />
          </div>
        </div>
      </Card>

      <Card className={clsx('border-2', COR_NIVEL[resultado.corTema])}>
        <p className={clsx('text-xs font-semibold uppercase tracking-wide', TEXTO_NIVEL[resultado.corTema])}>
          Nível {resultado.nivel} de 3
        </p>
        <p className={clsx('mt-1 text-3xl font-bold', TEXTO_NIVEL[resultado.corTema])}>{resultado.rotulo}</p>
        <p className="mt-2 text-sm text-ink-secondary">{resultado.descricao}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium text-ink-secondary">Taxa de poupança</p>
            <p className="text-lg font-semibold text-ink">
              {resultado.taxaPoupanca == null ? '—' : `${(resultado.taxaPoupanca * 100).toFixed(0)}%`}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-ink-secondary">Comprometimento com moradia</p>
            <p className="text-lg font-semibold text-ink">
              {resultado.comprometimentoMoradia == null
                ? '—'
                : `${(resultado.comprometimentoMoradia * 100).toFixed(0)}%`}
            </p>
          </div>
        </div>
        {resultado.alertas.length > 0 && (
          <ul className="mt-4 list-inside list-disc space-y-1 text-sm text-ink-secondary">
            {resultado.alertas.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h3 className="mb-3 text-sm font-semibold text-ink">Recomendações</h3>
        <ul className="list-inside list-disc space-y-1 text-sm text-ink-secondary">
          {resultado.recomendacoes.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
