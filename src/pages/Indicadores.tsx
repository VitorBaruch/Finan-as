import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { calcularIndicadores, type FormatoIndicador, type Indicador, type StatusIndicador } from '../domain/indicadores'
import { formatBRL } from '../domain/format'
import { contaTemMoedaEstrangeira } from '../domain/moeda'
import { Card } from '../components/ui'
import { EstadoVazio, HeroRelatorio, Selo, TituloPergunta, type TomHero } from './nova/comum'

function formatarValor(valor: number | null, formato: FormatoIndicador): string {
  if (valor == null || !isFinite(valor)) return '—'
  if (formato === 'percentual') return `${(valor * 100).toFixed(1)}%`
  if (formato === 'dias') return `${valor.toFixed(0)} dias`
  return `${valor.toFixed(2)}x`
}

const ROTULO_STATUS: Record<StatusIndicador, string | null> = {
  good: 'Bom',
  warning: 'Atenção',
  critical: 'Crítico',
  neutro: null,
}

const TOM_STATUS: Record<StatusIndicador, TomHero> = {
  good: 'good',
  warning: 'warn',
  critical: 'bad',
  neutro: 'neutro',
}

const CLASSE_NUMERO: Record<StatusIndicador, string> = {
  good: 'bg-[var(--c-good-soft)] text-[var(--c-good)]',
  warning: 'bg-[var(--c-warn-soft)] text-[var(--c-warn)]',
  critical: 'bg-[var(--c-bad-soft)] text-[var(--c-bad)]',
  neutro: 'bg-surface-2 text-ink',
}

function CardIndicador({ ind }: { ind: Indicador }) {
  const rotulo = ROTULO_STATUS[ind.status]
  return (
    <Card className="animar-subir">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-ink">{ind.nome}</p>
        {rotulo && (
          <span className="shrink-0">
            <Selo tom={TOM_STATUS[ind.status]}>{rotulo}</Selo>
          </span>
        )}
      </div>
      <p className={clsx('numero-grande mt-3 rounded-2xl px-3 py-2 text-4xl font-extrabold', CLASSE_NUMERO[ind.status])}>
        {formatarValor(ind.valor, ind.formato)}
      </p>
      <p className="mt-3 text-sm text-ink-secondary">{ind.descricao}</p>
    </Card>
  )
}

function Secao({ titulo, indicadores }: { titulo: string; indicadores: Indicador[] }) {
  return (
    <section className="mb-8">
      <h3 className="font-display mb-3 text-xl font-bold text-ink">{titulo}</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {indicadores.map((ind) => (
          <CardIndicador key={ind.chave} ind={ind} />
        ))}
      </div>
    </section>
  )
}

export default function Indicadores() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const itens = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const temMoedaEstrangeira = contas ? contaTemMoedaEstrangeira(contas) : false
  const carregando = !contas || !lancamentos || !categorias || !itens
  const semDados = !carregando && contas.length === 0 && lancamentos.length === 0 && itens.length === 0

  const painel =
    contas && lancamentos && categorias && itens ? calcularIndicadores(contas, lancamentos, categorias, itens, cotacoes) : null

  return (
    <div>
      <TituloPergunta
        pergunta="A saúde da casa em números"
        apoio="Os mesmos índices usados pra analisar o balanço de uma empresa, adaptados para a saúde financeira da família (últimos 12 meses)."
      />

      {carregando || !painel ? (
        <p className="text-sm text-ink-secondary">Carregando seus dados…</p>
      ) : semDados ? (
        <EstadoVazio
          titulo="Sem dados para medir a saúde da casa"
          texto="Cadastre contas, lançamentos e itens de patrimônio para os indicadores de liquidez, rotatividade, rentabilidade e risco aparecerem aqui."
        />
      ) : (
        <>
          <HeroRelatorio
            tom={painel.patrimonio.patrimonioLiquido >= 0 ? 'good' : 'bad'}
            rotulo="Patrimônio líquido"
            valor={formatBRL(painel.patrimonio.patrimonioLiquido)}
            selo={painel.patrimonio.patrimonioLiquido >= 0 ? 'Positivo' : 'Negativo'}
            frase={
              painel.patrimonio.patrimonioLiquido >= 0
                ? 'O que a casa tem supera o que ela deve.'
                : 'O que a casa deve supera o que ela tem — patrimônio negativo.'
            }
            contas={[
              { rotulo: 'Ativo total', valor: formatBRL(painel.patrimonio.ativoTotal) },
              { rotulo: 'Passivo total', valor: formatBRL(painel.patrimonio.passivoTotal) },
              { rotulo: 'Patrimônio líquido', valor: formatBRL(painel.patrimonio.patrimonioLiquido) },
            ]}
          />

          <Secao titulo="I — Índices de Liquidez" indicadores={painel.liquidez} />
          <Secao titulo="II — Índices de Rotatividade" indicadores={painel.rotatividade} />
          <Secao titulo="III — Índices de Rentabilidade" indicadores={painel.rentabilidade} />
          <Secao titulo="IV — Índices de Risco" indicadores={painel.risco} />

          <p className="text-xs text-ink-muted">
            Cálculos com base nos lançamentos "realizados" dos últimos 12 meses e no patrimônio cadastrado em "Contas" e
            "Patrimônio". As faixas de "Bom / Atenção / Crítico" são referências gerais, não recomendação financeira.
            {temMoedaEstrangeira &&
              ' O Patrimônio (Ativo/Passivo) já converte contas em moeda estrangeira pra Reais pela cotação cadastrada; os índices de Rentabilidade e Rotatividade, porém, não incluem os lançamentos dessas contas.'}
          </p>
        </>
      )}
    </div>
  )
}
