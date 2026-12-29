import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { Logo } from './Logo'
import { Button, Input, Label } from './ui'
import { useModoSimples } from './useModoSimples'
import { atualizarEstadoApresentacao } from '../cloud/preferenciasApresentacao'
import {
  marcarPasso,
  registrarPrimeiraVitoria,
} from '../domain/apresentacao'
import {
  calcularPrimeiraVitoriaComDados,
  calcularPrimeiraVitoriaManual,
  errosEntradaManual,
  OBJETIVOS_PRIMEIRA_VITORIA,
  temDadosParaPrimeiraVitoria,
  type ContaPrincipalEntrada,
  type ObjetivoPrimeiraVitoria,
  type ResultadoPrimeiraVitoria,
} from '../domain/primeiraVitoria'
import { formatBRL, formatDataCurta, hojeISO } from '../domain/format'
import { gerarLancamentosPendentes } from '../domain/recorrencia'
import type { Categoria } from '../domain/types'

/**
 * Primeira vitória em 2 minutos: objetivo → salário/contas principais
 * ou importar extrato (ou usar o que já está no app) → resultado com
 * livre hoje, contas faltantes e vazamento provável quando há dados.
 *
 * - Aparece antes da apresentação só para quem nunca viu/pulou
 *   (`deveOferecerPrimeiraVitoria`); quem já concluiu ou pulou não é
 *   interrompido — pode abrir pelo checklist da tela Hoje.
 * - Pular é sempre possível, em qualquer passo.
 * - Nada financeiro entra sem confirmação: o resultado manual é só
 *   cálculo na tela; salvar salário/contas é um botão explícito depois
 *   de ver o resultado, e importar passa pela prévia da tela Importar.
 * - Na demonstração, o resultado usa a família fictícia isolada e
 *   nenhum botão grava: dado fictício nunca encosta na conta real.
 * - Modo simples: português comum, sem nome técnico. Fora dele, uma
 *   linha a mais explica de onde o número sai. Nenhuma função some:
 *   apresentação, tour e checklist continuam onde estavam.
 */

export const EVENTO_ABRIR_PRIMEIRA_VITORIA = 'financas-familia:abrir-primeira-vitoria'

export function abrirPrimeiraVitoria() {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_PRIMEIRA_VITORIA))
}

type PassoTela = 'objetivo' | 'caminho' | 'manual' | 'resultado'

interface LinhaConta {
  descricao: string
  valorTexto: string
  diaTexto: string
}

const CONTAS_SUGERIDAS: LinhaConta[] = [
  { descricao: 'Aluguel / moradia', valorTexto: '', diaTexto: '' },
  { descricao: 'Luz, água e internet', valorTexto: '', diaTexto: '' },
  { descricao: 'Mercado', valorTexto: '', diaTexto: '' },
  { descricao: 'Cartão / parcelas', valorTexto: '', diaTexto: '' },
]

function numeroDoTexto(texto: string): number {
  const limpo = texto.replace(/[^\d.,]/g, '')
  if (!limpo) return 0
  return Number(limpo.replace(/\./g, '').replace(',', '.')) || 0
}

function categoriaParaConta(descricao: string, categorias: Categoria[]): number | undefined {
  const nome = descricao.toLowerCase()
  const despesas = categorias.filter((c) => c.tipo === 'despesa')
  const porPadrao = (padrao: RegExp) => despesas.find((c) => padrao.test(c.nome.toLowerCase()))?.id
  if (/aluguel|moradia|condom/.test(nome)) return porPadrao(/moradia/) ?? despesas[0]?.id
  if (/luz|água|agua|internet|conta/.test(nome)) return porPadrao(/contas/) ?? despesas[0]?.id
  if (/mercado|aliment/.test(nome)) return porPadrao(/alimenta/) ?? despesas[0]?.id
  if (/cart/.test(nome)) return porPadrao(/fatura/) ?? despesas[0]?.id
  return porPadrao(/outras/) ?? despesas[0]?.id
}

export function PrimeiraVitoria({
  modo,
  demonstracao,
  aoConhecerApp,
  aoPularTudo,
  aoComecarAUsar,
  sairPara,
}: {
  /** 'automatica' = antes da apresentação; 'manual' = pelo checklist. */
  modo: 'automatica' | 'manual'
  demonstracao: boolean
  /** Só no modo automático: adia a vitória e abre a apresentação. */
  aoConhecerApp?: () => void
  /** Só no modo automático: pula onboarding inteiro (fica o checklist). */
  aoPularTudo?: () => void
  /** Fecha e vai usar o app (no automático, conclui o onboarding). */
  aoComecarAUsar: () => void
  /** Sai para uma rota do app (importar, próximo passo do objetivo). */
  sairPara: (rota: string) => void
}) {
  const [simples] = useModoSimples()
  const [passo, setPasso] = useState<PassoTela>('objetivo')
  const [objetivo, setObjetivo] = useState<ObjetivoPrimeiraVitoria | null>(null)
  const [salarioTexto, setSalarioTexto] = useState('')
  const [salarioDiaTexto, setSalarioDiaTexto] = useState('')
  const [linhas, setLinhas] = useState<LinhaConta[]>(CONTAS_SUGERIDAS)
  const [erros, setErros] = useState<string[]>([])
  const [resultado, setResultado] = useState<ResultadoPrimeiraVitoria | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState<string | null>(null)
  const [erroSalvar, setErroSalvar] = useState<string | null>(null)
  const resultadoRegistrado = useRef(false)

  const dadosApp = useLiveQuery(async () => {
    const [contas, lancamentos, categorias, recorrentes] = await Promise.all([
      db.contas.toArray(),
      db.lancamentos.toArray(),
      db.categorias.toArray(),
      db.recorrentes.toArray(),
    ])
    return { contas, lancamentos, categorias, recorrentes }
  }, [])
  const temDados = dadosApp ? temDadosParaPrimeiraVitoria(dadosApp.lancamentos) : false

  const contasEntrada = useMemo<ContaPrincipalEntrada[]>(
    () =>
      linhas.map((linha) => ({
        descricao: linha.descricao,
        valor: numeroDoTexto(linha.valorTexto),
        dia: linha.diaTexto.trim() ? Number(linha.diaTexto) : null,
      })),
    [linhas],
  )

  // Escape pula/fecha, igual à apresentação. Atalhos globais não disparam.
  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      e.stopPropagation()
      if (e.key === 'Escape') {
        if (modo === 'automatica') aoPularTudo?.()
        else aoComecarAUsar()
      }
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [modo, aoPularTudo, aoComecarAUsar])

  function registrar(situacao: 'feita' | 'adiada') {
    // Na demonstração nada é gravado, nem o estado do onboarding:
    // a família fictícia vive isolada e a conta real nem percebe.
    if (demonstracao) return
    void atualizarEstadoApresentacao((atual) =>
      registrarPrimeiraVitoria(atual, situacao, objetivo, hojeISO()),
    )
  }

  function mostrarResultado(novo: ResultadoPrimeiraVitoria) {
    setResultado(novo)
    setPasso('resultado')
    setSalvo(null)
    setErroSalvar(null)
    if (!resultadoRegistrado.current) {
      resultadoRegistrado.current = true
      registrar('feita')
    }
  }

  function verResultadoManual() {
    const entrada = {
      objetivo,
      salarioValor: numeroDoTexto(salarioTexto),
      salarioDia: Number(salarioDiaTexto),
      contas: contasEntrada,
    }
    const problemas = errosEntradaManual(entrada)
    setErros(problemas)
    if (problemas.length > 0) return
    mostrarResultado(calcularPrimeiraVitoriaManual(entrada))
  }

  function verResultadoComDados() {
    if (!dadosApp) return
    mostrarResultado(calcularPrimeiraVitoriaComDados(objetivo, dadosApp))
  }

  function irImportar() {
    registrar('adiada')
    sairPara('/importar')
  }

  function conhecerApp() {
    registrar('adiada')
    aoConhecerApp?.()
  }

  /**
   * Salvar é a única escrita financeira daqui, e só com o botão
   * explícito depois do resultado: salário e contas viram recorrências
   * mensais (a tela Recorrências ajusta depois), sem duplicar o que já
   * existe igual. Conta sem dia entra no dia do salário, avisado na tela.
   */
  async function salvarSalarioEContas() {
    if (demonstracao || !resultado || resultado.fonte !== 'manual') return
    setSalvando(true)
    setErroSalvar(null)
    try {
      const salarioValor = numeroDoTexto(salarioTexto)
      const salarioDia = Number(salarioDiaTexto)
      const [contas, categorias, recorrentes] = await Promise.all([
        db.contas.toArray(),
        db.categorias.toArray(),
        db.recorrentes.toArray(),
      ])
      const conta = contas.find((c) => !c.arquivada && c.tipo !== 'cartao') ?? contas[0]
      if (!conta?.id) throw new Error('Cadastre uma conta primeiro, em Contas.')
      const categoriaSalario =
        categorias.find((c) => c.tipo === 'receita' && /sal[aá]rio/i.test(c.nome)) ??
        categorias.find((c) => c.tipo === 'receita')
      if (!categoriaSalario?.id) throw new Error('Não achei a categoria de salário.')

      const jaExiste = (tipo: 'receita' | 'despesa', descricao: string, valor: number, dia: number) =>
        recorrentes.some(
          (r) =>
            r.ativo &&
            r.tipo === tipo &&
            r.descricao.trim().toLowerCase() === descricao.trim().toLowerCase() &&
            Math.abs(r.valor - valor) < 0.005 &&
            r.diaDoMes === dia,
        )

      let criadas = 0
      let jaExistiam = 0
      const hoje = hojeISO()
      if (jaExiste('receita', 'Salário', salarioValor, salarioDia)) {
        jaExistiam++
      } else {
        await db.recorrentes.add({
          descricao: 'Salário',
          valor: salarioValor,
          tipo: 'receita',
          categoriaId: categoriaSalario.id,
          contaId: conta.id,
          diaDoMes: salarioDia,
          dataInicio: hoje,
          ativo: true,
        })
        criadas++
      }
      for (const contaPrincipal of contasEntrada) {
        if (!contaPrincipal.descricao.trim() || !(contaPrincipal.valor > 0)) continue
        const dia = contaPrincipal.dia ?? salarioDia
        if (jaExiste('despesa', contaPrincipal.descricao, contaPrincipal.valor, dia)) {
          jaExistiam++
          continue
        }
        const categoriaId = categoriaParaConta(contaPrincipal.descricao, categorias)
        if (!categoriaId) continue
        await db.recorrentes.add({
          descricao: contaPrincipal.descricao.trim(),
          valor: contaPrincipal.valor,
          tipo: 'despesa',
          categoriaId,
          contaId: conta.id,
          diaDoMes: dia,
          dataInicio: hoje,
          ativo: true,
        })
        criadas++
      }
      await gerarLancamentosPendentes()
      await atualizarEstadoApresentacao((atual) =>
        marcarPasso(marcarPasso(atual, 'conta-pagar', 'feito'), 'dados', 'feito'),
      )
      setSalvo(
        criadas > 0
          ? `Salvo: ${criadas} recorrência(s) mensal(is) criada(s) (salário e contas)` +
              `${jaExistiam > 0 ? `, ${jaExistiam} já existia(m) e não duplicou` : ''}. ` +
              'Elas já entram no livre por dia e nos vencimentos. Ajuste quando quiser em Recorrências.'
          : 'Isso já estava salvo do mesmo jeito, então nada duplicou.',
      )
    } catch (e) {
      setErroSalvar(e instanceof Error ? e.message : 'Não foi possível salvar agora.')
    } finally {
      setSalvando(false)
    }
  }

  const numeroPasso = passo === 'objetivo' ? 1 : passo === 'resultado' ? 3 : 2

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-page/95 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label="Primeira vitória em 2 minutos"
    >
      <div className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-3 px-4 pt-4 sm:px-6">
        <Logo className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display font-bold text-ink">Finanças da Família</p>
          <p className="text-xs text-ink-muted">
            Primeira vitória · passo {numeroPasso} de 3 · uns 2 minutos
          </p>
        </div>
        <button
          type="button"
          onClick={() => (modo === 'automatica' ? aoPularTudo?.() : aoComecarAUsar())}
          className="rounded-xl bg-surface-2 px-3 py-2 text-sm font-semibold text-ink-secondary hover:text-ink"
        >
          {modo === 'automatica' ? 'Pular tudo' : 'Fechar'}
        </button>
      </div>

      <div
        className="mx-auto mt-3 w-full max-w-3xl shrink-0 px-4 sm:px-6"
        role="progressbar"
        aria-valuenow={numeroPasso}
        aria-valuemin={1}
        aria-valuemax={3}
        aria-label="Progresso da primeira vitória"
      >
        <div className="flex gap-1.5" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={clsx(
                'h-2 flex-1 rounded-full transition-all',
                n <= numeroPasso
                  ? 'bg-gradient-to-r from-[#6d28d9] to-[#db2777]'
                  : 'bg-surface-2',
              )}
            />
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="animar-subir mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          {demonstracao && (
            <p className="mb-4 rounded-2xl bg-violet-50 px-4 py-3 text-sm text-violet-950 dark:bg-violet-500/10 dark:text-violet-100">
              <strong>Demonstração:</strong> família fictícia e isolada. Você pode testar o
              caminho inteiro — nada é salvo e nada encosta na sua conta real.
            </p>
          )}

          {passo === 'objetivo' && (
            <>
              <h2 className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                Em 2 minutos, seu primeiro número de verdade
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-secondary">
                Sem maratona e sem cadastrar tudo: escolha o que você quer primeiro, informe o
                salário e as contas principais — ou importe o extrato — e veja quanto sobra,
                o que vence antes do salário e onde pode estar vazando.
              </p>
              <div className="mt-6 grid gap-3" role="radiogroup" aria-label="Seu objetivo">
                {OBJETIVOS_PRIMEIRA_VITORIA.map((opcao) => {
                  const escolhido = objetivo === opcao.id
                  return (
                    <button
                      key={opcao.id}
                      type="button"
                      role="radio"
                      aria-checked={escolhido}
                      onClick={() => setObjetivo(opcao.id)}
                      className={clsx(
                        'rounded-3xl border p-4 text-left transition',
                        escolhido
                          ? 'border-accent bg-accent-soft shadow-sm'
                          : 'border-hairline bg-surface/80 hover:border-accent/50',
                      )}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="font-display text-lg font-semibold text-ink">
                          {opcao.titulo}
                        </span>
                        <span
                          aria-hidden="true"
                          className={clsx(
                            'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                            escolhido ? 'bg-accent text-white' : 'bg-surface-2 text-ink-muted',
                          )}
                        >
                          {escolhido ? '✓' : ''}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">
                        {opcao.texto}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="mt-4 text-sm text-ink-muted">
                Isso só muda o próximo passo sugerido no resultado. Nada fica escondido e dá
                para mudar depois.
              </p>
            </>
          )}

          {passo === 'caminho' && (
            <>
              <h2 className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                Como você quer chegar no número?
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-secondary">
                Do jeito mais fácil para você. Nos dois caminhos, nada entra sem você confirmar.
              </p>
              <div className="mt-6 grid gap-3">
                {temDados && (
                  <button
                    type="button"
                    onClick={verResultadoComDados}
                    className="rounded-3xl border border-accent bg-accent-soft p-4 text-left shadow-sm transition hover:border-accent"
                  >
                    <span className="font-display text-lg font-semibold text-ink">
                      Usar o que já está no app
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">
                      Já há movimentos aqui{demonstracao ? ' (da família fictícia)' : ''}. O
                      resultado sai na hora, com livre de hoje, contas faltantes e vazamento
                      provável se houver sinal.
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPasso('manual')}
                  className="rounded-3xl border border-hairline bg-surface/80 p-4 text-left transition hover:border-accent/50"
                >
                  <span className="font-display text-lg font-semibold text-ink">
                    Informar salário e contas principais
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">
                    Quatro ou cinco números que você sabe de cabeça. O resultado é uma
                    estimativa honesta do mês — salvar é opcional e só depois de ver.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={irImportar}
                  className="rounded-3xl border border-hairline bg-surface/80 p-4 text-left transition hover:border-accent/50"
                >
                  <span className="font-display text-lg font-semibold text-ink">
                    Importar o extrato do banco
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">
                    Arquivo OFX ou CSV do app do banco, com prévia para você confirmar o que
                    entra. Depois de importar, volte pelo checklist “Primeiros passos” na tela
                    Hoje para ver o resultado com os dados reais.
                  </span>
                </button>
              </div>
              {!simples && (
                <p className="mt-4 text-sm text-ink-muted">
                  Conectar o banco também existe (Configurações → Banco conectado, só leitura),
                  mas não precisa para a primeira vitória.
                </p>
              )}
            </>
          )}

          {passo === 'manual' && (
            <>
              <h2 className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                Salário e contas principais
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-secondary">
                Só o principal, sem perfeccionismo. Você vê o resultado antes de qualquer
                salvamento — e pode não salvar nada.
              </p>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Quanto entra por mês (R$)</Label>
                  <Input
                    value={salarioTexto}
                    onChange={(e) => setSalarioTexto(e.target.value)}
                    placeholder="Ex.: 3.260,00"
                    inputMode="decimal"
                    autoComplete="off"
                  />
                </div>
                <div>
                  <Label>Dia em que cai</Label>
                  <Input
                    value={salarioDiaTexto}
                    onChange={(e) => setSalarioDiaTexto(e.target.value)}
                    placeholder="Ex.: 5"
                    inputMode="numeric"
                    autoComplete="off"
                  />
                </div>
              </div>

              <p className="mt-6 font-display font-semibold text-ink">
                Contas principais do mês
              </p>
              <p className="mt-1 text-sm text-ink-secondary">
                Apague o que não for seu e ajuste os nomes. O dia é opcional, mas ajuda a
                mostrar o que vence antes do salário.
              </p>
              <ul className="mt-3 grid gap-2.5">
                {linhas.map((linha, indice) => (
                  <li
                    key={indice}
                    className="grid grid-cols-[1fr_auto] items-end gap-2 rounded-3xl border border-hairline bg-surface/80 p-3 sm:grid-cols-[1fr_9rem_6rem_auto]"
                  >
                    <div className="min-w-0">
                      <Label>O que é</Label>
                      <Input
                        value={linha.descricao}
                        onChange={(e) =>
                          setLinhas((atuais) =>
                            atuais.map((l, i) =>
                              i === indice ? { ...l, descricao: e.target.value } : l,
                            ),
                          )
                        }
                        placeholder="Ex.: Aluguel"
                        autoComplete="off"
                      />
                    </div>
                    <div>
                      <Label>Valor (R$)</Label>
                      <Input
                        value={linha.valorTexto}
                        onChange={(e) =>
                          setLinhas((atuais) =>
                            atuais.map((l, i) =>
                              i === indice ? { ...l, valorTexto: e.target.value } : l,
                            ),
                          )
                        }
                        placeholder="1.200,00"
                        inputMode="decimal"
                        autoComplete="off"
                      />
                    </div>
                    <div className="hidden sm:block">
                      <Label>Vence dia</Label>
                      <Input
                        value={linha.diaTexto}
                        onChange={(e) =>
                          setLinhas((atuais) =>
                            atuais.map((l, i) =>
                              i === indice ? { ...l, diaTexto: e.target.value } : l,
                            ),
                          )
                        }
                        placeholder="10"
                        inputMode="numeric"
                        autoComplete="off"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Remover ${linha.descricao || 'conta'}`}
                      onClick={() =>
                        setLinhas((atuais) => atuais.filter((_, i) => i !== indice))
                      }
                      className="min-h-11 rounded-xl px-2 text-sm font-medium text-ink-muted hover:text-ink"
                    >
                      Remover
                    </button>
                    <div className="sm:hidden">
                      <Label>Vence dia (opcional)</Label>
                      <Input
                        value={linha.diaTexto}
                        onChange={(e) =>
                          setLinhas((atuais) =>
                            atuais.map((l, i) =>
                              i === indice ? { ...l, diaTexto: e.target.value } : l,
                            ),
                          )
                        }
                        placeholder="10"
                        inputMode="numeric"
                        autoComplete="off"
                      />
                    </div>
                  </li>
                ))}
              </ul>
              {linhas.length < 8 && (
                <button
                  type="button"
                  onClick={() =>
                    setLinhas((atuais) => [
                      ...atuais,
                      { descricao: '', valorTexto: '', diaTexto: '' },
                    ])
                  }
                  className="mt-3 rounded-xl px-3 py-2 text-sm font-semibold text-accent underline-offset-2 hover:underline"
                >
                  + Adicionar outra conta
                </button>
              )}

              {erros.length > 0 && (
                <ul className="mt-4 grid gap-1" role="alert">
                  {erros.map((erro) => (
                    <li
                      key={erro}
                      className="rounded-2xl bg-[var(--c-bad-soft)] px-3 py-2 text-sm font-medium text-[var(--c-bad)]"
                    >
                      {erro}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {passo === 'resultado' && resultado && (
            <>
              <h2 className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">
                {resultado.deficit > 0
                  ? 'O mês aperta — e agora você sabe quanto'
                  : 'Sua primeira vitória está aqui'}
              </h2>

              <div className="relative mt-6 rounded-3xl border border-hairline bg-surface/80 p-5 shadow-sm">
                <span className="absolute -top-2.5 right-4 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
                  {resultado.fonte === 'manual' ? 'Estimativa sua' : 'Com seus dados'}
                </span>
                {resultado.fonte === 'dados-do-app' ? (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Livre por dia até a próxima receita
                    </p>
                    <p
                      className={clsx(
                        'numero-grande mt-1 text-5xl font-extrabold',
                        resultado.deficit > 0 ? 'text-[var(--c-bad)]' : 'text-[var(--c-good)]',
                      )}
                    >
                      {formatBRL(resultado.livrePorDia ?? 0)}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                      Livre de hoje: <strong>{formatBRL(resultado.livreHoje ?? 0)}</strong>
                      {resultado.proximaReceita
                        ? ` até ${resultado.proximaReceita.descricao} (${formatBRL(resultado.proximaReceita.valor)}) cair em ${formatDataCurta(resultado.proximaReceita.dataISO)}.`
                        : ' até o fim do mês.'}
                      {resultado.deficit > 0 &&
                        ` Faltam ${formatBRL(resultado.deficit)} para fechar esse período.`}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Sobra do salário depois das contas principais
                    </p>
                    <p
                      className={clsx(
                        'numero-grande mt-1 text-5xl font-extrabold',
                        resultado.sobraAposContas < 0
                          ? 'text-[var(--c-bad)]'
                          : 'text-[var(--c-good)]',
                      )}
                    >
                      {formatBRL(resultado.sobraAposContas)}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                      Contas principais: {formatBRL(resultado.totalContasPrincipais)} por mês.
                      {resultado.sobraAposContas >= 0
                        ? ` Isso sustenta cerca de ${formatBRL(resultado.sobraPorDia)} por dia para o resto da vida — mercado, transporte e lazer saem daí.`
                        : ` Faltam ${formatBRL(resultado.deficit)} só para as contas principais caberem no salário.`}
                      {resultado.proximaReceita &&
                        ` Próximo salário: ${formatDataCurta(resultado.proximaReceita.dataISO)}.`}
                    </p>
                  </>
                )}
                {!simples && (
                  <p className="mt-2 text-xs text-ink-muted">
                    {resultado.fonte === 'manual'
                      ? 'Conta aberta: salário informado menos contas principais informadas; sobra por dia é a sobra dividida por 30. Sem saldo de hoje, não afirmamos livre de hoje.'
                      : 'Conta aberta: saldo de hoje menos contas previstas e faturas até a véspera da próxima receita, dividido pelos dias — o mesmo livre da tela Hoje.'}
                  </p>
                )}
              </div>

              <div className="mt-4 rounded-3xl border border-hairline bg-surface/80 p-4">
                <p className="font-display font-semibold text-ink">
                  {resultado.fonte === 'manual'
                    ? 'Contas que vencem antes do salário'
                    : 'Contas faltantes ou vencidas'}
                </p>
                {resultado.contasFaltantes.length > 0 ? (
                  <>
                    <ul className="mt-2 grid gap-1.5">
                      {resultado.contasFaltantes.map((conta, indice) => (
                        <li
                          key={`${conta.descricao}-${indice}`}
                          className="flex items-baseline justify-between gap-3 text-sm"
                        >
                          <span className="text-ink-secondary">
                            {conta.descricao}
                            {conta.dataISO ? ` · ${formatDataCurta(conta.dataISO)}` : ''}
                            {conta.estado === 'vencida' && ' · vencida'}
                            {conta.estado === 'faltante' && ' · ainda não apareceu'}
                          </span>
                          <span className="font-semibold tabular-nums text-ink">
                            {formatBRL(conta.valor)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-sm text-ink-secondary">
                      Total pedindo atenção: {formatBRL(resultado.totalContasFaltantes)}.
                      {resultado.fonte === 'manual' &&
                        ' Esse dinheiro precisa já estar guardado quando elas vencerem.'}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                    {resultado.fonte === 'manual'
                      ? 'Nenhuma das contas informadas vence antes do próximo salário. Se alguma ficou sem dia, informe o dia para conferir.'
                      : 'Nenhuma conta esperada vencida ou faltante neste mês. Bom sinal.'}
                  </p>
                )}
              </div>

              <div className="mt-4 rounded-3xl border border-hairline bg-surface/80 p-4">
                <p className="font-display font-semibold text-ink">Vazamento provável</p>
                {resultado.vazamentoProvavel ? (
                  <>
                    <p className="mt-1 text-sm font-medium text-ink">
                      {resultado.vazamentoProvavel.titulo}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                      {resultado.vazamentoProvavel.descricao}
                      {resultado.vazamentoProvavel.economiaMensal != null &&
                        ` Economia potencial de até ${formatBRL(resultado.vazamentoProvavel.economiaMensal)} por mês — teto para revisar, não promessa.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => sairPara(resultado.vazamentoProvavel!.rota)}
                      className="mt-2 text-sm font-semibold text-accent underline-offset-2 hover:underline"
                    >
                      Abrir a caça-vazamentos
                    </button>
                  </>
                ) : (
                  <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                    {resultado.fonte === 'manual'
                      ? 'Ainda não dá para apontar: sem extrato ou histórico, qualquer palpite seria invenção. Importe o extrato ou conecte o banco e o app procura assinatura esquecida, duplicidade e gasto fora do padrão.'
                      : 'Nenhum sinal forte nos dados de agora. Com mais meses, a caça-vazamentos enxerga melhor.'}
                  </p>
                )}
              </div>

              <ul className="mt-4 grid gap-1.5">
                {resultado.avisos.map((aviso) => (
                  <li key={aviso} className="text-sm leading-relaxed text-ink-muted">
                    {aviso}
                  </li>
                ))}
              </ul>

              {resultado.fonte === 'manual' && !demonstracao && !salvo && (
                <div className="mt-5 rounded-3xl border border-accent/40 bg-accent-soft/60 p-4">
                  <p className="font-display font-semibold text-ink">
                    Quer deixar isso salvo no app?
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                    Salário e contas viram recorrências mensais e já entram no livre por dia e
                    nos vencimentos. Conta sem dia entra no dia do salário — você ajusta em
                    Recorrências quando quiser. Sem salvar, nada do que você digitou fica
                    guardado.
                  </p>
                  <div className="mt-3">
                    <Button disabled={salvando} onClick={() => void salvarSalarioEContas()}>
                      {salvando ? 'Salvando…' : 'Salvar salário e contas no app'}
                    </Button>
                  </div>
                  {erroSalvar && (
                    <p className="mt-2 text-sm font-medium text-[var(--c-bad)]" role="alert">
                      {erroSalvar}
                    </p>
                  )}
                </div>
              )}
              {salvo && (
                <p className="mt-5 rounded-2xl bg-[var(--c-good-soft)] px-3 py-2 text-sm font-medium text-[var(--c-good)]">
                  {salvo}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-hairline bg-surface/90 backdrop-blur-xl">
        <div
          className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          {passo === 'objetivo' && (
            <>
              {modo === 'automatica' && (
                <Button variant="secondary" onClick={conhecerApp} className="min-h-12">
                  Conhecer o app primeiro
                </Button>
              )}
              <Button
                disabled={!objetivo}
                onClick={() => setPasso('caminho')}
                className="min-h-12 flex-[2] text-base sm:px-8"
              >
                Continuar
              </Button>
            </>
          )}
          {passo === 'caminho' && (
            <Button
              variant="secondary"
              onClick={() => setPasso('objetivo')}
              className="min-h-12 flex-1 sm:flex-none sm:px-6"
            >
              Voltar
            </Button>
          )}
          {passo === 'manual' && (
            <>
              <Button
                variant="secondary"
                onClick={() => setPasso('caminho')}
                className="min-h-12 flex-1 sm:flex-none sm:px-6"
              >
                Voltar
              </Button>
              <Button onClick={verResultadoManual} className="min-h-12 flex-[2] text-base sm:px-8">
                Ver meu resultado
              </Button>
            </>
          )}
          {passo === 'resultado' && resultado && (
            <>
              {modo === 'automatica' && (
                <Button variant="secondary" onClick={conhecerApp} className="min-h-12">
                  Conhecer o app
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => sairPara(resultado.proximoPasso.rota)}
                className="min-h-12"
              >
                {resultado.proximoPasso.rotulo}
              </Button>
              <Button onClick={aoComecarAUsar} className="min-h-12 flex-[2] text-base sm:px-8">
                Começar a usar
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
