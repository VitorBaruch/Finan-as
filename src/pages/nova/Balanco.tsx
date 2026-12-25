import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../../db/db'
import { Card } from '../../components/ui'
import { calcularBalanco, type Balanco as BalancoDados, type LinhaBalanco } from '../../domain/balanco'
import { formatBRL, formatMesAno } from '../../domain/format'
import { Barra, EstadoVazio, HeroRelatorio, Selo, TituloPergunta, useDados } from './comum'

/** Uma linha do ativo ou do passivo, com barra proporcional ao total do lado. */
function Linha({ linha, total, lado }: { linha: LinhaBalanco; total: number; lado: 'ativo' | 'passivo' }) {
  const vencida = lado === 'passivo' && linha.rotulo === 'Contas vencidas e não pagas'
  const percentual = total > 0 ? (linha.valor / total) * 100 : 0
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className={clsx('flex flex-wrap items-center gap-2 text-sm font-medium', vencida ? 'text-[var(--c-bad)]' : 'text-ink')}>
          {linha.rotulo}
          {vencida && <Selo tom="bad">Vencido</Selo>}
        </p>
        <p
          className={clsx(
            'numero-grande shrink-0 text-base font-bold tabular-nums',
            vencida ? 'text-[var(--c-bad)]' : 'text-ink',
          )}
        >
          {formatBRL(linha.valor)}
        </p>
      </div>
      {linha.detalhe && <p className="mt-0.5 text-xs text-ink-secondary">{linha.detalhe}</p>}
      <div className="mt-2">
        <Barra percentual={percentual} tom={vencida ? 'bad' : lado === 'ativo' ? 'good' : 'warn'} />
      </div>
    </li>
  )
}

function Coluna({
  titulo,
  linhas,
  total,
  circulante,
  naoCirculante,
  lado,
  vazio,
  atraso,
}: {
  titulo: string
  linhas: LinhaBalanco[]
  total: number
  circulante: number
  naoCirculante: number
  lado: 'ativo' | 'passivo'
  vazio: string
  atraso: string
}) {
  return (
    <Card className={clsx('animar-subir flex flex-col', atraso)}>
      <h3 className="font-display text-xl font-bold tracking-tight text-ink">{titulo}</h3>
      {linhas.length > 0 ? (
        <ul className="mt-4 divide-y divide-[var(--c-hairline)]">
          {linhas.map((linha) => (
            <Linha key={linha.rotulo} linha={linha} total={total} lado={lado} />
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-ink-secondary">{vazio}</p>
      )}
      <div className="mt-auto">
        <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-[var(--c-hairline-strong)] pt-3">
          <p className="text-sm font-semibold text-ink">{lado === 'ativo' ? 'Ativo total' : 'Passivo total'}</p>
          <p className="numero-grande text-2xl font-extrabold tabular-nums text-ink">{formatBRL(total)}</p>
        </div>
        <p className="mt-1 text-right text-xs text-ink-secondary">
          Curto prazo {formatBRL(circulante)} · longo prazo {formatBRL(naoCirculante)}
        </p>
      </div>
    </Card>
  )
}

/** Linha/área simples da evolução de 6 meses, só com variáveis do tema. */
function GraficoEvolucao({ evolucao }: { evolucao: BalancoDados['evolucao'] }) {
  const largura = 600
  const altura = 190
  const margemX = 28
  const topo = 18
  const base = altura - 34

  const valores = evolucao.map((e) => e.patrimonioLiquido)
  let min = Math.min(0, ...valores)
  let max = Math.max(0, ...valores)
  if (min === max) {
    min -= 1
    max += 1
  }
  const x = (i: number) => margemX + (i * (largura - margemX * 2)) / Math.max(1, evolucao.length - 1)
  const y = (v: number) => topo + ((max - v) / (max - min)) * (base - topo)
  const yZero = y(0)

  const pontos = evolucao.map((e, i) => ({ ...e, px: x(i), py: y(e.patrimonioLiquido) }))
  const linha = pontos.map((p) => `${p.px},${p.py}`).join(' ')
  const area = `M ${pontos[0].px},${yZero} L ${pontos.map((p) => `${p.px},${p.py}`).join(' L ')} L ${pontos[pontos.length - 1].px},${yZero} Z`
  const ultimo = valores[valores.length - 1] ?? 0
  const cor = ultimo >= 0 ? 'var(--c-good)' : 'var(--c-bad)'

  const descricao = `Evolução aproximada do patrimônio líquido nos últimos ${evolucao.length} meses, só com o saldo das contas: ${evolucao
    .map((e) => `${formatMesAno(e.mes)}, ${formatBRL(e.patrimonioLiquido)}`)
    .join('; ')}.`

  return (
    <svg viewBox={`0 0 ${largura} ${altura}`} className="mx-auto mt-4 w-full max-w-2xl" role="img" aria-label={descricao}>
      <path d={area} fill={cor} opacity={0.14} />
      {min < 0 && max > 0 && (
        <line x1={margemX} x2={largura - margemX} y1={yZero} y2={yZero} stroke="var(--c-hairline-strong)" strokeDasharray="4 4" />
      )}
      <polyline points={linha} fill="none" stroke={cor} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {pontos.map((p, i) => (
        <g key={p.mes}>
          <circle cx={p.px} cy={p.py} r={4.5} fill={cor}>
            <title>{`${formatMesAno(p.mes)}: ${formatBRL(p.patrimonioLiquido)}`}</title>
          </circle>
          {(i === 0 || i === pontos.length - 1) && (
            <text
              x={p.px}
              y={Math.max(14, p.py - 12)}
              textAnchor={i === 0 ? 'start' : 'end'}
              fontSize={13}
              fontWeight={700}
              fill="var(--c-ink)"
            >
              {formatBRL(p.patrimonioLiquido)}
            </text>
          )}
          <text x={p.px} y={altura - 12} textAnchor="middle" fontSize={13} fill="var(--c-ink-secondary)">
            {formatMesAno(p.mes).slice(0, 3).toLowerCase()}
          </text>
        </g>
      ))}
    </svg>
  )
}

export default function Balanco() {
  const { contas, lancamentos, metas, carregando } = useDados()
  const itens = useLiveQuery(() => db.itensPatrimoniais.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])

  const b = useMemo(
    () => calcularBalanco(contas, lancamentos, itens ?? [], metas, cotacoes ?? []),
    [contas, lancamentos, itens, metas, cotacoes],
  )

  if (carregando || itens === undefined || cotacoes === undefined) {
    return <p className="text-sm text-ink-secondary">Carregando seus dados…</p>
  }

  const titulo = (
    <TituloPergunta
      pergunta="O que a gente tem e o que a gente deve?"
      apoio="Balanço patrimonial da família, hoje: tudo o que vocês têm de um lado, tudo o que devem do outro."
    />
  )

  if (b.ativoTotal === 0 && b.passivoTotal === 0) {
    return (
      <div>
        {titulo}
        <EstadoVazio
          titulo="Ainda não dá para montar o balanço"
          texto="Não há saldo nas contas nem bens ou dívidas cadastrados, então não existe número honesto para mostrar aqui. Cadastre uma conta com o saldo de hoje ou um bem/dívida no Patrimônio e esta tela se monta sozinha."
          acao={
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/contas"
                className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-white"
              >
                Cadastrar conta
              </Link>
              <Link
                to="/patrimonio"
                className="rounded-xl border border-hairline-strong px-4 py-2 text-sm font-semibold text-ink"
              >
                Cadastrar bem ou dívida
              </Link>
            </div>
          }
        />
      </div>
    )
  }

  const positivo = b.patrimonioLiquido >= 0
  const frase =
    b.patrimonioLiquido === 0
      ? `Vocês têm ${formatBRL(b.ativoTotal)} e devem ${formatBRL(b.passivoTotal)} — empata: nada sobra, nada falta.`
      : positivo
        ? `Vocês têm ${formatBRL(b.ativoTotal)} e devem ${formatBRL(b.passivoTotal)} — sobra ${formatBRL(b.patrimonioLiquido)}.`
        : `Vocês têm ${formatBRL(b.ativoTotal)} e devem ${formatBRL(b.passivoTotal)} — falta ${formatBRL(Math.abs(b.patrimonioLiquido))} para empatar.`

  const contaAberta = [
    { rotulo: 'Ativo total (o que têm)', valor: formatBRL(b.ativoTotal) },
    { rotulo: 'Passivo total (o que devem)', valor: formatBRL(b.passivoTotal) },
    ...(b.guardadoMetas > 0
      ? [{ rotulo: 'Guardado para metas · já dentro do ativo', valor: formatBRL(b.guardadoMetas) }]
      : []),
    ...(b.aReceberPrevisto > 0
      ? [{ rotulo: 'A receber previsto · não entra na conta', valor: formatBRL(b.aReceberPrevisto) }]
      : []),
  ]

  return (
    <div>
      {titulo}

      <HeroRelatorio
        tom={positivo ? 'good' : 'bad'}
        rotulo="Patrimônio líquido"
        valor={formatBRL(b.patrimonioLiquido)}
        frase={frase}
        selo={b.patrimonioLiquido === 0 ? 'Patrimônio zerado' : positivo ? 'Patrimônio positivo' : 'Patrimônio negativo'}
        contas={contaAberta}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Coluna
          titulo="O que a gente tem"
          linhas={b.linhasAtivo}
          total={b.ativoTotal}
          circulante={b.ativoCirculante}
          naoCirculante={b.ativoNaoCirculante}
          lado="ativo"
          vazio="Nada do lado do ativo por enquanto: nenhum saldo positivo nas contas e nenhum bem cadastrado."
          atraso="animar-subir-2"
        />
        <Coluna
          titulo="O que a gente deve"
          linhas={b.linhasPassivo}
          total={b.passivoTotal}
          circulante={b.passivoCirculante}
          naoCirculante={b.passivoNaoCirculante}
          lado="passivo"
          vazio="Nada devido por aqui: sem fatura em aberto, sem conta prevista a pagar e nenhuma dívida cadastrada."
          atraso="animar-subir-3"
        />
      </div>

      <Card className="animar-subir animar-subir-3 mt-6">
        <h3 className="font-display text-xl font-bold tracking-tight text-ink">Como o patrimônio vem andando</h3>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
          Aproximação dos últimos 6 meses, só com o saldo realizado das contas no fim de cada mês. Bens, dívidas
          cadastradas e contas previstas de hoje não têm histórico, então ficam fora desta linha — por isso ela pode
          não bater com o patrimônio líquido lá de cima.
        </p>
        <GraficoEvolucao evolucao={b.evolucao} />
      </Card>

      <nav aria-label="Atalhos do balanço" className="mt-6 flex flex-wrap gap-x-5 gap-y-2">
        <Link to="/patrimonio" className="text-sm font-semibold text-accent hover:underline">
          Cadastrar bens e dívidas
        </Link>
        <Link to="/contas" className="text-sm font-semibold text-accent hover:underline">
          Ver contas
        </Link>
        <Link to="/indicadores" className="text-sm font-semibold text-accent hover:underline">
          Indicadores
        </Link>
      </nav>

      <p className="mt-6 text-xs leading-relaxed text-ink-muted">
        Conta aberta: entra o saldo já realizado das contas (positivo vira ativo; negativo, como fatura de cartão em
        aberto, vira dívida), os bens e dívidas cadastrados no Patrimônio e as despesas previstas a pagar — vencidas e
        a vencer — como obrigação no passivo. Não entra a receita prevista: dinheiro que ainda não caiu não é ativo, e
        por isso o “a receber previsto” aparece só como informação. O guardado para metas já está dentro do saldo da
        conta vinculada, ou seja, já faz parte do ativo e não é somado de novo. Contas em moeda estrangeira são
        convertidas para reais pela cotação cadastrada.
      </p>
    </div>
  )
}
