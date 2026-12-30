import { useMemo, useState } from 'react'
import { AvisoEstimativa } from '../../components/AceiteTermos'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { calcularFolego } from '../../domain/folego'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Card, Input, Label } from '../../components/ui'
import { EntradaRapida } from '../../components/EntradaRapida'
import { CardDadosVelhos } from '../../components/CardDadosVelhos'
import { LembreteBackupExterno } from '../../components/LembreteBackupExterno'
import { DicaSegurancaCard } from '../../components/DicaSegurancaCard'
import { PrimeirosPassosCard } from '../../components/PrimeirosPassosCard'
import { BancoConectadoHojeCard, BotaoSincronizarBancoHoje } from '../../components/BancoConectadoCard'
import { MovimentoDoDiaCard } from '../../components/MovimentoDoDiaCard'
import { LancamentosRecentesCard } from '../../components/LancamentosRecentesCard'
import { ContasEsperadasCard } from '../../components/ContasEsperadasCard'
import { AlertasVencimento } from '../../components/AlertasVencimento'
import { calcularLivrePorDia, limitesCartoes, simularAtraso, simularCompra } from '../../domain/livrePorDia'
import { contasAPagar, projetarSaldoDiario } from '../../domain/projecao'
import { formatBRL, formatDataCurta, hojeISO } from '../../domain/format'
import { EstadoVazio, Selo, TituloPergunta, useDados } from './comum'
import { useReceitasTrabalho } from '../../components/useReceitasTrabalho'

const CHAVE_LIMITES = 'financas-familia:limites-cartao'

function lerLimites(): Record<number, number> {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_LIMITES) ?? '{}') as Record<number, number>
  } catch {
    return {}
  }
}

function GraficoSaldo({ pontos }: { pontos: { data: string; saldoProjetado: number }[] }) {
  if (pontos.length < 2) return null
  const valores = pontos.map((p) => p.saldoProjetado)
  const min = Math.min(0, ...valores)
  const max = Math.max(0, ...valores)
  const amplitude = max - min || 1
  const largura = 560
  const altura = 140
  const x = (i: number) => (i / (pontos.length - 1)) * largura
  const y = (v: number) => altura - ((v - min) / amplitude) * (altura - 16) - 8
  const linha = pontos.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.saldoProjetado).toFixed(1)}`).join(' ')
  const area = `${linha} L${largura},${altura} L0,${altura} Z`
  const negativo = valores.some((v) => v < 0)
  return (
    <figure>
      <svg
        viewBox={`0 0 ${largura} ${altura}`}
        className="h-36 w-full"
        role="img"
        aria-label={`Saldo projetado dia a dia: começa em ${formatBRL(valores[0])} e termina em ${formatBRL(valores[valores.length - 1])} em ${formatDataCurta(pontos[pontos.length - 1].data)}.`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="hojeSaldo" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={negativo ? '#dc2626' : '#2563eb'} stopOpacity="0.35" />
            <stop offset="100%" stopColor={negativo ? '#dc2626' : '#2563eb'} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {min < 0 && (
          <line x1="0" x2={largura} y1={y(0)} y2={y(0)} stroke="currentColor" strokeDasharray="4 4" className="text-ink-muted" />
        )}
        <path d={area} fill="url(#hojeSaldo)" />
        <path d={linha} fill="none" stroke={negativo ? '#dc2626' : '#2563eb'} strokeWidth="2.5" strokeLinejoin="round" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-xs text-ink-muted">
        <span>amanhã · {formatBRL(valores[0])}</span>
        <span>
          {formatDataCurta(pontos[pontos.length - 1].data)} · {formatBRL(valores[valores.length - 1])}
        </span>
      </figcaption>
    </figure>
  )
}

export default function Hoje() {
  const { contas, categorias, lancamentos, orcamentos, carregando } = useDados()
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const trabalho = useReceitasTrabalho()
  const [valorCompra, setValorCompra] = useState('')
  const [diasAtraso, setDiasAtraso] = useState(5)
  const [reducao, setReducao] = useState(0)
  const [limites, setLimites] = useState<Record<number, number>>(lerLimites)

  const lancamentosComTrabalho = useMemo(
    () => [...lancamentos, ...trabalho.lancamentosVirtuais],
    [lancamentos, trabalho.lancamentosVirtuais],
  )
  const resumo = useMemo(
    () => calcularLivrePorDia(contas, lancamentosComTrabalho),
    [contas, lancamentosComTrabalho],
  )
  const folego = useMemo(
    () => calcularFolego(contas, categorias, lancamentosComTrabalho, recorrentes ?? [], orcamentos),
    [contas, categorias, lancamentosComTrabalho, recorrentes, orcamentos],
  )
  const projecao = useMemo(
    () => projetarSaldoDiario(contas, lancamentosComTrabalho, 30),
    [contas, lancamentosComTrabalho],
  )
  const pagar = useMemo(() => contasAPagar(lancamentos, 7), [lancamentos])
  const cartoes = useMemo(() => limitesCartoes(contas, lancamentos, limites), [contas, lancamentos, limites])
  const compra = useMemo(() => {
    const valor = Number(valorCompra.replace(/\./g, '').replace(',', '.'))
    return valor > 0 ? simularCompra(resumo, valor) : null
  }, [valorCompra, resumo])
  const atraso = useMemo(
    () => simularAtraso(contas, lancamentosComTrabalho, { diasAtraso, reducaoReceitaPercentual: reducao }),
    [contas, lancamentosComTrabalho, diasAtraso, reducao],
  )

  if (carregando) return <p className="text-sm text-ink-secondary">Carregando seus dados…</p>

  const semContas = contas.filter((c) => !c.arquivada).length === 0
  const tomLivre = resumo.livrePorDia < 0 ? 'bad' : resumo.livrePorDia < 30 ? 'warn' : 'good'
  const corLivre =
    tomLivre === 'bad' ? 'text-[var(--c-bad)]' : tomLivre === 'warn' ? 'text-[var(--c-warn)]' : 'text-[var(--c-good)]'

  function salvarLimite(contaId: number, texto: string) {
    const valor = Number(texto.replace(/\./g, '').replace(',', '.'))
    const novos = { ...limites }
    if (valor > 0) novos[contaId] = valor
    else delete novos[contaId]
    setLimites(novos)
    try {
      localStorage.setItem(CHAVE_LIMITES, JSON.stringify(novos))
    } catch {
      // limite vale só nesta visita
    }
  }

  return (
    <div>
      <TituloPergunta
        pergunta="Quanto posso gastar hoje?"
        apoio={
          resumo.proximaReceita
            ? `Sem quebrar o mês até ${resumo.proximaReceita.descricao} cair, em ${formatDataCurta(resumo.proximaReceita.data)}.`
            : `Sem quebrar o mês até ${formatDataCurta(resumo.horizonte)}. Cadastre a próxima receita como prevista para o cálculo mirar no salário.`
        }
      />

      {semContas ? (
        <>
        <EstadoVazio
          titulo="Ainda não há contas aqui"
          texto="Cadastre sua conta principal e lance o saldo de hoje. A partir daí esta tela passa a responder quanto dá para gastar por dia, com seus números de verdade."
          acao={
            <Link to="/contas" className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-white">
              Cadastrar conta
            </Link>
          }
        />
        <PrimeirosPassosCard />
        </>
      ) : (
        <>
          <div data-tour="livre-por-dia"><Card className="hero-relatorio animar-subir animar-subir-1" data-tom={tomLivre}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-ink-secondary">Livre por dia, pelos próximos {resumo.dias} dia(s)</p>
                <p className={clsx('numero-grande mt-1 text-6xl font-extrabold sm:text-7xl', corLivre)}>
                  {formatBRL(resumo.livrePorDiaSeguro)}
                </p>
                <p className="mt-2 text-sm text-ink-secondary">
                  {resumo.livre >= 0 ? (
                    <>
                      Sobram <strong className="text-ink">{formatBRL(resumo.livre)}</strong> de verdade até{' '}
                      {formatDataCurta(resumo.horizonte)}.
                    </>
                  ) : (
                    <>
                      Faltam <strong className="text-[var(--c-bad)]">{formatBRL(resumo.deficitAteReceita)}</strong> para
                      fechar até {formatDataCurta(resumo.horizonte)} sem apertar. Segura os gastos variáveis.
                    </>
                  )}
                </p>
              </div>
              <Selo tom={tomLivre}>
                {tomLivre === 'good' ? 'Folga saudável' : tomLivre === 'warn' ? 'Folga apertada' : 'No vermelho'}
              </Selo>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
              {[
                ['Saldo de hoje', resumo.saldoHoje],
                ['Receitas previstas', resumo.receitasPrevistas],
                ['Contas previstas', -resumo.despesasPrevistas],
                ['Fatura de cartão no caminho', -resumo.comprometidoCartao],
              ].map(([rotulo, valor]) => (
                <div key={rotulo as string} className="rounded-2xl bg-surface-2/70 px-3 py-2.5">
                  <dt className="text-xs text-ink-secondary">{rotulo}</dt>
                  <dd className={clsx('mt-0.5 font-semibold tabular-nums', (valor as number) < 0 && 'text-[var(--c-bad)]')}>
                    {formatBRL(valor as number)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-ink-muted">
              Conta aberta: saldo de hoje + receitas previstas − contas previstas − fatura que vence no caminho =
              livre. Cartão não é dinheiro grátis: a fatura já desconta daqui.
            </p>
          </Card></div>


          {/* Caminhos curtos: as duas telas de uso diário a um toque do hero,
              sem caçar no menu "Mais". */}
          <nav className="animar-subir animar-subir-1 mt-4 grid grid-cols-2 gap-3" aria-label="Atalhos da tela Hoje">
            <Link to="/lancamentos" className="block">
              <Card className="h-full transition hover:shadow-lg">
                <p className="flex items-center justify-between gap-2 text-base font-semibold text-ink">
                  Lançamentos <span aria-hidden="true" className="text-accent">→</span>
                </p>
                <p className="mt-0.5 text-sm text-ink-secondary">Ver, buscar e editar tudo que entrou e saiu.</p>
              </Card>
            </Link>
            <Link to="/contas" className="block">
              <Card className="h-full transition hover:shadow-lg">
                <p className="flex items-center justify-between gap-2 text-base font-semibold text-ink">
                  Contas <span aria-hidden="true" className="text-accent">→</span>
                </p>
                <p className="mt-0.5 text-sm text-ink-secondary">Bancos, carteira e cartões: saldos e cadastro.</p>
              </Card>
            </Link>
          </nav>

          <ContasEsperadasCard />

          <MovimentoDoDiaCard contas={contas} categorias={categorias} lancamentos={lancamentos} />

          {/* Ação fácil colada no movimento do dia; o status do banco é
              discreto e fica no fim da tela, não aqui no topo. */}
          <BotaoSincronizarBancoHoje />

          <LancamentosRecentesCard contas={contas} categorias={categorias} lancamentos={lancamentos} />

          <CardDadosVelhos lancamentos={lancamentos} />

          <LembreteBackupExterno />


          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card className="animar-subir animar-subir-2">
              <h3 className="font-display text-lg font-semibold text-ink">Posso comprar isso?</h3>
              <div className="mt-3">
                <Label>Valor da compra (R$)</Label>
                <Input
                  inputMode="decimal"
                  placeholder="Ex: 249,90"
                  value={valorCompra}
                  onChange={(e) => setValorCompra(e.target.value)}
                  aria-label="Valor da compra para simular"
                />
              </div>
              {compra ? (
                <p className="mt-3 text-sm" aria-live="polite">
                  {compra.pode ? (
                    <>
                      <strong className="text-[var(--c-good)]">Pode.</strong> Depois dela, o livre cai para{' '}
                      {formatBRL(compra.livrePorDiaApos)} por dia até {formatDataCurta(resumo.horizonte)}.
                    </>
                  ) : (
                    <>
                      <strong className="text-[var(--c-bad)]">Agora não.</strong> Essa compra deixaria o livre em{' '}
                      {formatBRL(compra.livrePorDiaApos)} por dia. Espera a próxima receita ou parcela com consciência
                      de que a fatura entra na conta.
                    </>
                  )}
                </p>
              ) : (
                <p className="mt-3 text-sm text-ink-secondary">Digite um valor e eu digo, sem rodeio, se cabe.</p>
              )}

              <div className="mt-5 border-t border-hairline pt-4">
                <h4 className="font-display text-base font-semibold text-ink">E se o salário atrasar?</h4>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <Label>Dias de atraso</Label>
                    <Input
                      type="number"
                      min={0}
                      max={30}
                      value={diasAtraso}
                      onChange={(e) => setDiasAtraso(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </div>
                  <div>
                    <Label>Receita menor (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={90}
                      value={reducao}
                      onChange={(e) => setReducao(Math.min(90, Math.max(0, Number(e.target.value) || 0)))}
                    />
                  </div>
                </div>
                <p className="mt-3 text-sm" aria-live="polite">
                  {resumo.proximaReceita ? (
                    <>
                      Nesse cenário o livre vai de {formatBRL(atraso.atual.livrePorDia)} para{' '}
                      <strong className={atraso.cenario.livrePorDia < 0 ? 'text-[var(--c-bad)]' : 'text-ink'}>
                        {formatBRL(atraso.cenario.livrePorDia)} por dia
                      </strong>{' '}
                      ({atraso.diferencaPorDia <= 0 ? '' : '+'}
                      {formatBRL(atraso.diferencaPorDia)}/dia).
                    </>
                  ) : (
                    'Cadastre a próxima receita como prevista para simular atraso de verdade.'
                  )}
                </p>
              </div>
            </Card>

            <Card className="animar-subir animar-subir-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-ink">O que vence e ainda não paguei?</h3>
                <Link to="/vencimentos" className="text-sm font-semibold text-accent hover:underline">
                  Ver vencimentos
                </Link>
              </div>
              {pagar.total === 0 ? (
                <p className="mt-3 text-sm text-ink-secondary">
                  Nada vencido nem vencendo nos próximos 7 dias. Respira.
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {[...pagar.vencidas, ...pagar.proximas].slice(0, 5).map((v) => (
                    <li key={v.lancamento.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{v.lancamento.descricao}</span>
                        <span className={v.diasRestantes < 0 ? 'text-xs font-semibold text-[var(--c-bad)]' : 'text-xs text-ink-muted'}>
                          {v.diasRestantes < 0
                            ? `venceu há ${Math.abs(v.diasRestantes)} dia(s)`
                            : v.diasRestantes === 0
                              ? 'vence hoje'
                              : `vence em ${v.diasRestantes} dia(s)`}
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">{formatBRL(v.lancamento.valor)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <AlertasVencimento />
              </div>
            </Card>
          </div>

{folego.custoMes > 0 && (
            <Link to="/folego" className="animar-subir animar-subir-2 mt-4 block">
              <Card className="flex flex-wrap items-center justify-between gap-3 transition hover:shadow-lg">
                <div>
                  <p className="text-sm font-medium text-ink-secondary">Fôlego do mês</p>
                  <p className="mt-0.5 text-base font-semibold text-ink">
                    Seu fôlego: {folego.diasFolego} dia(s) de custo essencial
                    {folego.faltaHoje > 0
                      ? ` — faltam ${formatBRL(folego.faltaHoje)} guardados para passar o mês sem faltar.`
                      : ' — você passa o mês sem faltar.'}
                  </p>
                </div>
                <span className="text-sm font-semibold text-accent">Ver quanto guardar →</span>
              </Card>
            </Link>
          )}

          <Link to="/meu-trabalho?aba=hoje" className="animar-subir animar-subir-2 mt-4 block">
            <Card className="flex flex-wrap items-center justify-between gap-3 transition hover:shadow-lg">
              <div>
                <p className="text-sm font-medium text-ink-secondary">Meu trabalho</p>
                <p className="mt-0.5 text-base font-semibold text-ink">
                  {trabalho.ajustes
                    ? `Você já ganhou ${formatBRL(trabalho.ganhoMes)} este mês${
                        trabalho.proximoPagamento
                          ? ` · próximo pagamento ${formatDataCurta(trabalho.proximoPagamento.data)}: ${formatBRL(trabalho.proximoPagamento.valor)} (estimativa)`
                          : ''
                      }.`
                    : 'Bata o ponto, veja as horas extras e saiba quanto vai cair e quando.'}
                </p>
              </div>
              <span className="text-sm font-semibold text-accent">
                {trabalho.ajustes ? 'Bater ponto →' : 'Começar →'}
              </span>
            </Card>
          </Link>

          <Card className="animar-subir animar-subir-3 mt-4">
            <h3 className="font-display text-lg font-semibold text-ink">Novo lançamento rápido</h3>
            <p className="mb-3 text-sm text-ink-secondary">
              Sem sair da Hoje (o botão + faz o mesmo, de qualquer tela). Fala ou escreve do seu jeito: "Uber vinte reais", "Mercado 180 Nicole", "+Salário 3260".
            </p>
            <EntradaRapida />
          </Card>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card className="animar-subir animar-subir-3">
              <h3 className="font-display text-lg font-semibold text-ink">Saldo dia a dia, próximos 30 dias</h3>
              <p className="mb-2 text-sm text-ink-secondary">Com tudo que já está previsto entrando e saindo.</p>
              <GraficoSaldo pontos={projecao} />
            </Card>

            <Card className="animar-subir animar-subir-3">
              <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-semibold text-ink">Cartões: quanto já está comprometido</h3>
              <Link to="/contas" className="shrink-0 text-sm font-semibold text-accent hover:underline">
                Contas
              </Link>
            </div>
              {cartoes.length === 0 ? (
                <p className="mt-3 text-sm text-ink-secondary">
                  Nenhum cartão cadastrado. Se você usa cartão, cadastre em{' '}
                  <Link to="/contas" className="font-semibold text-accent hover:underline">
                    Contas
                  </Link>{' '}
                  para a fatura entrar no livre por dia.
                </p>
              ) : (
                <ul className="mt-3 space-y-4">
                  {cartoes.map((c) => (
                    <li key={c.contaId}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                        <span className="font-semibold text-ink">{c.nome}</span>
                        <span className="tabular-nums text-ink-secondary">
                          usado <strong className="text-ink">{formatBRL(c.usado)}</strong>
                          {c.limite != null && <> de {formatBRL(c.limite)} · livre {formatBRL(c.disponivel ?? 0)}</>}
                        </span>
                      </div>
                      {c.percentual != null && (
                        <div
                          className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2"
                          role="progressbar"
                          aria-valuenow={Math.round(c.percentual)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`Limite usado do ${c.nome}`}
                        >
                          <div
                            className={clsx(
                              'h-full rounded-full transition-all',
                              c.percentual >= 90 ? 'bg-[var(--c-bad)]' : c.percentual >= 70 ? 'bg-[var(--c-warn)]' : 'bg-[var(--c-good)]',
                            )}
                            style={{ width: `${Math.min(100, c.percentual)}%` }}
                          />
                        </div>
                      )}
                      <label className="mt-1.5 flex items-center gap-2 text-xs text-ink-muted">
                        Limite do cartão (R$)
                        <input
                          inputMode="decimal"
                          defaultValue={c.limite != null ? String(c.limite).replace('.', ',') : ''}
                          placeholder="informar"
                          onBlur={(e) => salvarLimite(c.contaId, e.target.value)}
                          className="w-28 rounded-lg border border-hairline-strong bg-white/60 px-2 py-1 text-xs text-ink dark:bg-white/5"
                          aria-label={`Limite do cartão ${c.nome}`}
                        />
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {resumo.compromissosCartao.length > 0 && (
                <div className="mt-4 border-t border-hairline pt-3 text-sm">
                  <p className="mb-2 font-medium text-ink">Faturas a caminho</p>
                  <ul className="space-y-1.5">
                    {resumo.compromissosCartao.slice(0, 4).map((f) => (
                      <li key={`${f.contaId}-${f.competencia}`} className="flex justify-between gap-3 text-ink-secondary">
                        <span>
                          {f.nome} · vence {formatDataCurta(f.vencimento)}
                          {f.vencimento <= resumo.horizonte && (
                            <span className="ml-2 text-xs font-semibold text-[var(--c-warn)]">já desconta do livre</span>
                          )}
                        </span>
                        <span className="font-semibold tabular-nums text-ink">{formatBRL(f.total)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>

          <PrimeirosPassosCard />

          <DicaSegurancaCard />

          {/* Status do banco conectado: discreto, no fim da tela. A ação
              (sincronizar) fica lá em cima, perto do movimento do dia. */}
          <BancoConectadoHojeCard />
          <p className="mt-4 text-xs text-ink-muted">
            Hoje é {formatDataCurta(hojeISO())}. Números dos seus lançamentos reais, neste aparelho e sincronizados
            quando você está logado.
          </p>
        </>
      )}
      <AvisoEstimativa />
    </div>
  )
}
