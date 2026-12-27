import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../../db/db'
import { Card } from '../../components/ui'
import { calcularFolego } from '../../domain/folego'
import { formatBRL } from '../../domain/format'
import { Barra, EstadoVazio, HeroRelatorio, Selo, TituloPergunta, useDados } from './comum'
import { useReceitasTrabalho } from '../../components/useReceitasTrabalho'

export default function Folego() {
  const { contas, categorias, lancamentos, orcamentos, carregando } = useDados()
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const trabalho = useReceitasTrabalho()
  const [percentual, setPercentual] = useState(25)

  const lancamentosComTrabalho = useMemo(
    () => [...lancamentos, ...trabalho.lancamentosVirtuais],
    [lancamentos, trabalho.lancamentosVirtuais],
  )
  const f = useMemo(
    () => calcularFolego(contas, categorias, lancamentosComTrabalho, recorrentes ?? [], orcamentos),
    [contas, categorias, lancamentosComTrabalho, recorrentes, orcamentos],
  )

  if (carregando || recorrentes === undefined) {
    return <p className="text-sm text-ink-secondary">Carregando seus dados…</p>
  }

  const titulo = (
    <TituloPergunta
      pergunta="Quanto preciso ter guardado para passar o mês sem faltar?"
      apoio="O fôlego do mês: o custo de vida da casa, quanto guardar para atravessar 30 dias e o que acontece se as contas subirem."
    />
  )

  if (f.custoMes === 0) {
    return (
      <div>
        {titulo}
        <EstadoVazio
          titulo="Ainda não dá para medir o fôlego"
          texto="Não encontrei contas fixas cadastradas, nem gasto em categoria marcada como essencial, nem limite de orçamento — sem isso, qualquer número aqui seria chute. Cadastre as contas que se repetem todo mês (aluguel, luz, internet) ou marque as categorias essenciais em Categorias (plano de contas)."
          acao={
            <div className="flex flex-wrap justify-center gap-3">
              <Link to="/recorrencias" className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-white">
                Cadastrar contas fixas
              </Link>
              <Link to="/plano-de-contas" className="rounded-xl border border-hairline-strong px-4 py-2 text-sm font-semibold text-ink">
                Marcar categorias essenciais
              </Link>
            </div>
          }
        />
      </div>
    )
  }

  const cenario =
    percentual === 0
      ? { necessidadeSemReceita: f.necessidadeSemReceita, necessidadeComReceita: f.necessidadeComReceita, falta: f.faltaHoje }
      : f.cenarios.find((c) => c.percentual === percentual) ??
        // slider em valor intermediário: interpola a partir do cenário de 50%
        (() => {
          const c50 = f.cenarios[f.cenarios.length - 1]
          const fator = percentual / 50
          const sem = f.necessidadeSemReceita + (c50.necessidadeSemReceita - f.necessidadeSemReceita) * fator
          const com = f.necessidadeComReceita + (c50.necessidadeComReceita - f.necessidadeComReceita) * fator
          return { necessidadeSemReceita: sem, necessidadeComReceita: com, falta: com - f.saldoDisponivel }
        })()

  const frase =
    f.faltaHoje > 0
      ? `Hoje faltam ${formatBRL(f.faltaHoje)} guardados para atravessar os próximos 30 dias sem apertar, contando com o que está previsto entrar. Seu saldo cobre ${f.diasFolego} dia(s) do custo essencial.`
      : f.diasFolego >= 30
        ? `Você tem fôlego para ${f.diasFolego} dias de custo essencial — mais de um mês inteiro sem entrar nada. É assim que se dorme tranquilo.`
        : `Para os próximos 30 dias você está coberto, contando com o que está previsto entrar. Sem entrar nada, o saldo cobre ${f.diasFolego} dia(s).`

  return (
    <div>
      {titulo}

      <HeroRelatorio
        tom={f.tom}
        rotulo="Para passar o mês sem faltar, guarde"
        valor={formatBRL(f.necessidadeComReceita)}
        frase={frase}
        selo={f.faltaHoje > 0 ? 'Fôlego curto' : f.diasFolego >= 30 ? 'Fôlego de sobra' : 'Fôlego justo'}
        contas={[
          { rotulo: 'Se nada entrar no mês', valor: formatBRL(f.necessidadeSemReceita) },
          { rotulo: 'Custo de vida do mês', valor: formatBRL(f.custoMes) },
          { rotulo: 'Saldo disponível hoje', valor: formatBRL(f.saldoDisponivel) },
          { rotulo: 'Seu fôlego hoje', valor: `${f.diasFolego} dia(s)` },
        ]}
      />

      {trabalho.lancamentosVirtuais.length > 0 && (
        <p className="animar-subir mb-6 -mt-2 text-sm text-ink-secondary">
          A conta inclui {trabalho.lancamentosVirtuais.length} receita(s) estimada(s) do controle de ponto
          (salário/freelance a caminho).{' '}
          <Link to="/meu-trabalho" className="font-semibold text-accent hover:underline">
            Ver em Meu trabalho
          </Link>
          .
        </p>
      )}

      <Card className="animar-subir animar-subir-2">
        <h3 className="font-display text-xl font-bold tracking-tight text-ink">E se as contas subirem?</h3>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
          Arraste e veja quanto precisaria ter guardado se tudo que sai ficasse mais caro. A receita continua a
          mesma — é o teste de estresse da casa.
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Aumento das contas">
          {[0, 10, 25, 50].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPercentual(p)}
              aria-pressed={percentual === p}
              className={clsx(
                'rounded-full px-4 py-2 text-sm font-semibold transition',
                percentual === p
                  ? 'bg-gradient-to-b from-accent to-accent-hover text-white'
                  : 'bg-surface-2 text-ink-secondary hover:text-ink',
              )}
            >
              {p === 0 ? 'Como está hoje' : `Contas +${p}%`}
            </button>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={50}
          step={5}
          value={percentual}
          onChange={(e) => setPercentual(Number(e.target.value))}
          aria-label="Percentual de aumento das contas"
          className="mt-4 w-full accent-[var(--c-accent)]"
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-surface-2/70 px-4 py-3">
            <p className="text-xs text-ink-secondary">Precisaria guardar{percentual > 0 ? ` com contas +${percentual}%` : ''}</p>
            <p className="numero-grande mt-1 text-2xl font-extrabold tabular-nums text-ink">
              {formatBRL(cenario.necessidadeComReceita)}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">Se nada entrasse: {formatBRL(cenario.necessidadeSemReceita)}</p>
          </div>
          <div className="rounded-2xl bg-surface-2/70 px-4 py-3">
            <p className="text-xs text-ink-secondary">Você tem hoje</p>
            <p className="numero-grande mt-1 text-2xl font-extrabold tabular-nums text-ink">{formatBRL(f.saldoDisponivel)}</p>
          </div>
          <div className="rounded-2xl bg-surface-2/70 px-4 py-3">
            <p className="text-xs text-ink-secondary">{cenario.falta > 0 ? 'Faltaria' : 'Sobaria'}</p>
            <p
              className={clsx(
                'numero-grande mt-1 text-2xl font-extrabold tabular-nums',
                cenario.falta > 0 ? 'text-[var(--c-bad)]' : 'text-[var(--c-good)]',
              )}
            >
              {formatBRL(Math.abs(cenario.falta))}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {cenario.falta > 0 ? 'É esse o tamanho do aperto nesse cenário.' : 'Nesse cenário, você atravessa o mês.'}
            </p>
          </div>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="animar-subir animar-subir-3">
          <h3 className="font-display text-xl font-bold tracking-tight text-ink">De onde sai esse número</h3>
          <ul className="mt-4 divide-y divide-[var(--c-hairline)]">
            {f.linhas.map((linha) => (
              <li key={linha.rotulo} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium text-ink">{linha.rotulo}</p>
                  <p className="numero-grande shrink-0 text-base font-bold tabular-nums text-ink">{formatBRL(linha.valor)}</p>
                </div>
                {linha.detalhe && <p className="mt-0.5 text-xs text-ink-secondary">{linha.detalhe}</p>}
                {f.custoMes > 0 && linha.valor > 0 && (
                  <div className="mt-2">
                    <Barra percentual={(linha.valor / Math.max(f.custoMes, f.saldoDisponivel, 1)) * 100} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {f.fonteVariavel === 'orcamento' && (
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              O gasto do dia a dia foi estimado pelos limites de orçamento. Marque as categorias essenciais no{' '}
              <Link to="/plano-de-contas" className="font-semibold text-accent hover:underline">Categorias (plano de contas)</Link>{' '}
              para o cálculo usar seu gasto real.
            </p>
          )}
        </Card>

        <Card className="animar-subir animar-subir-3">
          <h3 className="font-display text-xl font-bold tracking-tight text-ink">Meta de reserva</h3>
          <p className="mt-1 text-sm text-ink-secondary">
            Guardar 1 mês de custo de vida já muda o jogo; 3 meses é a tranquilidade de verdade.
            {f.sobraMediaMes != null && f.sobraMediaMes > 0
              ? ` Sua sobra média recente é ${formatBRL(f.sobraMediaMes)} por mês.`
              : ' Sem sobra média recente, o prazo não dá para estimar — primeiro o mês precisa fechar no azul.'}
          </p>
          <ul className="mt-4 space-y-4">
            {f.metas.map((meta) => (
              <li key={meta.meses}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                    {meta.meses} {meta.meses === 1 ? 'mês' : 'meses'} de fôlego
                    {meta.falta === 0 && <Selo tom="good">Atingida</Selo>}
                  </p>
                  <p className="numero-grande text-lg font-bold tabular-nums text-ink">{formatBRL(meta.valor)}</p>
                </div>
                <div className="mt-2">
                  <Barra percentual={meta.valor > 0 ? (f.saldoDisponivel / meta.valor) * 100 : 0} tom={meta.falta === 0 ? 'good' : 'warn'} />
                </div>
                <p className="mt-1.5 text-xs text-ink-secondary">
                  {meta.falta === 0
                    ? 'Seu saldo de hoje já cobre essa meta.'
                    : `Faltam ${formatBRL(meta.falta)}${meta.mesesParaChegar != null ? ` — no ritmo da sobra atual, cerca de ${meta.mesesParaChegar} mês(es).` : '.'}`}
                </p>
              </li>
            ))}
          </ul>
          <nav aria-label="Atalhos do fôlego" className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
            <Link to="/balanco" className="text-sm font-semibold text-accent hover:underline">Balanço</Link>
            <Link to="/vencimentos" className="text-sm font-semibold text-accent hover:underline">Vencimentos</Link>
            <Link to="/metas" className="text-sm font-semibold text-accent hover:underline">Metas</Link>
          </nav>
        </Card>
      </div>

      <p className="mt-6 text-xs leading-relaxed text-ink-muted">
        Como a conta é feita, sem nome técnico: somamos as contas fixas que se repetem todo mês com a média do gasto
        essencial do dia a dia dos últimos meses fechados — isso é o custo de vida do mês. Depois olhamos os
        próximos 30 dias dia a dia: cada conta fixa cai no dia dela, o gasto do dia a dia é espalhado, as contas já
        lançadas caem na data delas (vencida conta como hoje) e o dinheiro previsto entra na data dele. O número
        grande é o maior buraco desse caminho: o mínimo guardado para nunca faltar. Se nada entrar, precisa do total
        que sai. Saldo de cartão não conta como guardado, e conta em moeda estrangeira fica fora. É uma estimativa
        para planejar, não uma promessa: gasto fora do padrão muda o mês.
      </p>
    </div>
  )
}
