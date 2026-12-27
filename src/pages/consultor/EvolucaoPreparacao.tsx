import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Button, Card } from '../../components/ui'
import type {
  DadosFamiliaRemota,
  PainelConsultorDados,
  VinculoConsultor,
} from '../../cloud/consultor'
import {
  salvarPreparacao,
  salvarRecomendacao,
  type PainelProDados,
} from '../../cloud/consultorPro'
import {
  avisoBloqueioRecomendacao,
  evolucaoComparavel,
  podeRecomendarInvestimento,
  prepararReuniao,
  resumoEvolucao,
} from '../../domain/consultorPro'
import { Selo } from '../nova/comum'
import type { AnaliseFamilia } from './tipos'
import { estaAtrasado } from './Comercial'
import {
  AjudaSecao,
  CampoArea,
  ErroFormulario,
  TituloSecao,
  formatarCompetencia,
  formatarQuando,
  formatBRL,
  hojeISO,
  mensagemErro,
} from './comum'

/**
 * Na ficha da família: evolução comparável (3/6/12 meses, realizado ×
 * planejado, com os dados remotos que ela autorizou), preparação da
 * próxima reunião gerada e revisável, e o campo de recomendação de
 * investimento com a trava CVM.
 */
export function SecaoEvolucaoPreparacao({
  vinculo,
  dadosRemotos,
  analise,
  dados,
  pro,
  recarregarPro,
}: {
  vinculo: VinculoConsultor
  dadosRemotos: DadosFamiliaRemota | null
  analise: AnaliseFamilia | null
  dados: PainelConsultorDados
  pro: PainelProDados | null
  recarregarPro: () => Promise<void>
}) {
  const [meses, setMeses] = useState<3 | 6 | 12>(6)
  const [pauta, setPauta] = useState<string | null>(null)
  const [preparacaoTexto, setPreparacaoTexto] = useState<string | null>(null)
  const [recomendacao, setRecomendacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const evolucao = useMemo(
    () =>
      dadosRemotos
        ? evolucaoComparavel(dadosRemotos.lancamentos, dadosRemotos.orcamentos, meses, hojeISO())
        : [],
    [dadosRemotos, meses],
  )
  const resumo = useMemo(() => resumoEvolucao(evolucao), [evolucao])

  const reunioesFamilia = dados.reunioes
    .filter((r) => r.vinculoId === vinculo.id)
    .sort((a, b) => a.quando.localeCompare(b.quando))
  const proximaReuniao =
    reunioesFamilia.find((r) => r.status === 'agendada' && r.quando >= new Date().toISOString()) ??
    reunioesFamilia.at(-1)
  const proReuniao = pro?.reunioes.find((r) => r.id === proximaReuniao?.id)
  const recomendacoes = (pro?.recomendacoes ?? []).filter((r) => r.vinculoId === vinculo.id)
  const perfil = pro?.perfil
  const podeRecomendar = perfil ? podeRecomendarInvestimento(perfil) : false

  function gerarPreparacao() {
    if (!analise) return
    const evolucao6 = dadosRemotos
      ? evolucaoComparavel(dadosRemotos.lancamentos, dadosRemotos.orcamentos, 6, hojeISO())
      : evolucao
    const prep = prepararReuniao({
      nomeFamilia: vinculo.nomeFamilia,
      evolucao: evolucao6,
      alertas: analise.alertas,
      plano: dados.plano.filter((p) => p.vinculoId === vinculo.id),
      vencidasQtd: analise.indicadores.vencidasQtd,
      vencidasValor: analise.indicadores.vencidasValor,
      diasSemLancar: analise.indicadores.diasSemLancar,
      honorariosAtrasados: dados.honorarios
        .filter((h) => h.vinculoId === vinculo.id && estaAtrasado(h))
        .reduce((s, h) => s + h.valor, 0),
    })
    setPreparacaoTexto(
      [
        'O que mudou:',
        ...prep.mudancas.map((m) => `• ${m}`),
        '',
        'Alertas:',
        ...(prep.alertas.length ? prep.alertas.map((a) => `• ${a}`) : ['• Sem alertas novos.']),
      ].join('\n'),
    )
    setPauta(prep.pauta)
    setAviso('Preparação gerada. Revise a pauta, ajuste o que quiser e salve.')
    setErro(null)
  }

  async function salvarPrep() {
    if (!proximaReuniao || pauta == null) return
    setErro(null)
    setSalvando(true)
    try {
      await salvarPreparacao(proximaReuniao.id, preparacaoTexto ?? '', pauta)
      await recarregarPro()
      setAviso('Preparação salva na reunião. A pauta editada é a que a família vê.')
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setSalvando(false)
    }
  }

  async function salvarRec() {
    setErro(null)
    if (!recomendacao.trim()) return setErro('Escreva a recomendação.')
    setSalvando(true)
    try {
      await salvarRecomendacao(vinculo.id, recomendacao.trim())
      await recarregarPro()
      setRecomendacao('')
      setAviso('Recomendação registrada. A família vê com o seu número de registro CVM.')
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setSalvando(false)
    }
  }

  if (!dadosRemotos) return null

  return (
    <>
      <Card>
        <TituloSecao
          acao={
            <div className="flex items-center gap-2">
              <AjudaSecao titulo="Evolução comparável">
                Mesma régua em qualquer janela: realizado é o que já aconteceu; planejado é
                realizado + previsto lançado no app; teto é a soma dos orçamentos por categoria.
                Serve para comparar 3, 6 ou 12 meses sem mudar a conta no meio.
              </AjudaSecao>
              <div className="flex gap-1 rounded-full bg-surface-2/80 p-1" role="group" aria-label="Janela da evolução">
                {([3, 6, 12] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setMeses(n)}
                    aria-pressed={meses === n}
                    className={clsx(
                      'rounded-full px-3 py-1 text-xs font-semibold transition',
                      meses === n ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary',
                    )}
                  >
                    {n} meses
                  </button>
                ))}
              </div>
            </div>
          }
        >
          Evolução: realizado × planejado
        </TituloSecao>

        <p className="mb-3 text-sm text-ink-secondary">
          Nos últimos {meses} meses: resultado somado de{' '}
          <strong className={resumo.resultadoTotal >= 0 ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]'}>
            {formatBRL(resumo.resultadoTotal)}
          </strong>{' '}
          ({resumo.mesesNoAzul} mês(es) no azul, média de {formatBRL(resumo.mediaResultado)}/mês)
          {resumo.melhorMes && resumo.piorMes && resumo.melhorMes.mes !== resumo.piorMes.mes
            ? ` · melhor mês ${formatarCompetencia(resumo.melhorMes.mes)}, pior ${formatarCompetencia(resumo.piorMes.mes)}`
            : ''}
          .
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-muted">
                <th className="py-1.5 pr-2 font-semibold">Mês</th>
                <th className="py-1.5 pr-2 text-right font-semibold">Entrou</th>
                <th className="py-1.5 pr-2 text-right font-semibold">Saiu</th>
                <th className="py-1.5 pr-2 text-right font-semibold">Resultado</th>
                <th className="py-1.5 pr-2 text-right font-semibold">Resultado planejado</th>
                <th className="py-1.5 text-right font-semibold">Gasto × teto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {evolucao.map((linha) => (
                <tr key={linha.mes}>
                  <td className="py-2 pr-2 font-medium text-ink">{formatarCompetencia(linha.mes)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums text-ink-secondary">
                    {formatBRL(linha.receitaReal)}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums text-ink-secondary">
                    {formatBRL(linha.despesaReal)}
                  </td>
                  <td
                    className={clsx(
                      'py-2 pr-2 text-right font-semibold tabular-nums',
                      linha.resultadoReal >= 0 ? 'text-[var(--c-good)]' : 'text-[var(--c-bad)]',
                    )}
                  >
                    {formatBRL(linha.resultadoReal)}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums text-ink-muted">
                    {formatBRL(linha.resultadoPlan)}
                  </td>
                  <td className="py-2 text-right tabular-nums text-ink-secondary">
                    {linha.usoDoTeto == null ? 'sem teto' : `${Math.round(linha.usoDoTeto * 100)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          Planejado = realizado + previsto lançado. Mês atual ainda está aberto: o realizado cresce
          conforme a família lança.
        </p>
      </Card>

      <Card>
        <TituloSecao
          acao={
            <AjudaSecao titulo="Preparação da reunião">
              Gera, a partir dos dados que a família autorizou, o que mudou desde o mês passado,
              os alertas de hoje e uma pauta. Você revisa e edita antes de salvar — nada é
              enviado sozinho para a família; só a pauta salva aparece para ela.
            </AjudaSecao>
          }
        >
          Preparação da reunião
        </TituloSecao>

        <ErroFormulario erro={erro} />
        {aviso && (
          <p className="mb-3 rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-xs font-semibold text-[var(--c-good)]">
            {aviso}
          </p>
        )}

        {proximaReuniao ? (
          <p className="mb-3 text-sm text-ink-secondary">
            Reunião de referência: <strong className="text-ink">{formatarQuando(proximaReuniao.quando)}</strong>
            {proReuniao?.preparacaoEm
              ? ` · preparação salva em ${formatarQuando(proReuniao.preparacaoEm)}`
              : ' · ainda sem preparação salva'}
            .
          </p>
        ) : (
          <p className="mb-3 text-sm text-ink-secondary">
            Nenhuma reunião marcada com esta família. Agende na seção Reuniões abaixo (ou na aba
            Agenda) e volte aqui para preparar.
          </p>
        )}

        {preparacaoTexto == null && proReuniao?.preparacao && (
          <pre className="mb-3 whitespace-pre-wrap rounded-2xl bg-surface-2/70 px-3.5 py-3 font-sans text-sm text-ink-secondary">
            {proReuniao.preparacao}
          </pre>
        )}
        {preparacaoTexto != null && (
          <pre className="mb-3 whitespace-pre-wrap rounded-2xl bg-surface-2/70 px-3.5 py-3 font-sans text-sm text-ink-secondary">
            {preparacaoTexto}
          </pre>
        )}

        {pauta != null && (
          <div className="mb-3">
            <CampoArea
              rotulo="Pauta editável (é esta que a família vê ao salvar)"
              valor={pauta}
              aoMudar={setPauta}
              linhas={7}
            />
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={gerarPreparacao} disabled={!analise}>
            {pauta == null ? 'Gerar preparação automática' : 'Gerar de novo'}
          </Button>
          {pauta != null && proximaReuniao && (
            <Button onClick={salvarPrep} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar preparação e pauta'}
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <TituloSecao
          acao={
            <AjudaSecao titulo="Recomendação de investimento">
              Indicar um investimento específico para esta família é atividade de consultor de
              valores mobiliários registrado na CVM. Quem atua como educador, planejador ou
              assessor orienta orçamento, dívidas, reserva e metas — sem esse campo. A trava vale
              na tela e no banco.
            </AjudaSecao>
          }
        >
          Recomendação de investimento
        </TituloSecao>

        {perfil && !podeRecomendar ? (
          <div className="grid gap-3">
            <p className="rounded-2xl border border-[var(--c-warn)]/40 bg-[var(--c-warn-soft)] px-3.5 py-3 text-sm text-ink">
              {avisoBloqueioRecomendacao(perfil)}
            </p>
            <div aria-disabled="true" className="pointer-events-none opacity-50">
              <CampoArea
                rotulo="Recomendação (bloqueada no seu perfil)"
                valor=""
                aoMudar={() => undefined}
                placeholder="Campo bloqueado — veja o aviso acima."
                linhas={2}
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            <p className="text-sm text-ink-secondary">
              Registre a recomendação para esta família. Ela vê o texto com o seu registro CVM
              {perfil?.registroCvm ? ` (${perfil.registroCvm})` : ''} em Configurações &gt; Meu
              consultor.
            </p>
            <CampoArea
              rotulo="Recomendação"
              valor={recomendacao}
              aoMudar={setRecomendacao}
              placeholder="Ex.: Manter a reserva em CDB de liquidez diária e direcionar o aporte mensal para…"
              linhas={3}
            />
            <Button onClick={salvarRec} disabled={salvando || !perfil} className="w-full py-3 sm:w-auto">
              {salvando ? 'Salvando…' : 'Registrar recomendação'}
            </Button>
          </div>
        )}

        {recomendacoes.length > 0 && (
          <ul className="mt-4 divide-y divide-hairline">
            {recomendacoes.map((r) => (
              <li key={r.id} className="py-2.5">
                <p className="text-sm text-ink">{r.texto}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  {formatarQuando(r.criadoEm)}
                  <Selo tom="neutro">Registro CVM {r.registroCvm}</Selo>
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
