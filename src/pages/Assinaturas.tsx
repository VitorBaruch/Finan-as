import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { db } from '../db/db'
import { Button, Card } from '../components/ui'
import { EstadoVazio, HeroRelatorio, Selo, TituloPergunta } from './nova/comum'
import { useAnaliseFinanceira } from '../components/useAnaliseFinanceira'
import { formatBRL, formatDataCurta, hojeISO } from '../domain/format'
import {
  reaisDe,
  resumirAssinaturas,
  rotuloTipoCobranca,
  tagsParaDecisao,
  type AssinaturaDetectada,
  type DecisaoAssinatura,
} from '../domain/assinaturas'

const ROTULO_CADENCIA = {
  semanal: 'toda semana',
  quinzenal: 'a cada 15 dias',
  mensal: 'todo mês',
  anual: 'uma vez por ano',
  irregular: 'sem ritmo certo',
} as const

function tagsSemDecisao(tags: string[] | undefined) {
  return (tags ?? []).filter(
    (t) =>
      !['assinatura-continuar', 'assinatura-revisar', 'assinatura-cancelar', 'assinatura-cancelada'].includes(t) &&
      !t.startsWith('assinatura-decisao-em:'),
  )
}

export default function Assinaturas() {
  const { assinaturas, frescor, carregando } = useAnaliseFinanceira()
  const [filtro, setFiltro] = useState<'atencao' | 'todas' | 'decididas'>('atencao')
  const [aviso, setAviso] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const resumo = useMemo(() => resumirAssinaturas(assinaturas), [assinaturas])
  const visiveis = assinaturas.filter((a) => {
    if (filtro === 'todas') return true
    if (filtro === 'decididas') return Boolean(a.decisao)
    return a.sinais.some((s) => s.severidade !== 'info') || a.decisaoSugerida === 'revisar'
  })

  async function decidir(assinatura: AssinaturaDetectada, decisao: DecisaoAssinatura) {
    const ids = assinatura.ocorrencias.map((o) => o.lancamentoId).filter((id): id is number => id != null)
    if (ids.length === 0) return
    setOcupado(assinatura.chave)
    try {
      const lancamentos = await db.lancamentos.where('id').anyOf(ids).toArray()
      await db.transaction('rw', [db.lancamentos, db.auditoria], async () => {
        for (const lancamento of lancamentos) {
          await db.lancamentos.update(lancamento.id!, {
            tags: [...tagsSemDecisao(lancamento.tags), ...tagsParaDecisao(decisao, hojeISO())],
          })
        }
      })
      setAviso(
        decisao === 'cancelar'
          ? `Marcado para cancelar: ${assinatura.nome}. O app não cancela por você; siga o checklist e ele confere se cobrar de novo.`
          : decisao === 'revisar'
            ? `${assinatura.nome} ficou para revisar.`
            : `${assinatura.nome} marcado como continuar.`,
      )
    } finally {
      setOcupado(null)
    }
  }

  if (carregando) return <p className="text-sm text-ink-secondary">Procurando cobranças repetidas…</p>

  return (
    <div>
      <TituloPergunta
        pergunta="O que está cobrando sem eu perceber?"
        apoio="Assinaturas, academia, seguro, tag e serviços detectados do extrato — mesmo sem cadastro manual. Eu não sei se você usa: quem decide é você."
      />
      <HeroRelatorio
        tom={resumo.comSinais > 0 ? 'warn' : 'good'}
        rotulo="Cobranças recorrentes prováveis"
        valor={`${formatBRL(reaisDe(resumo.totalMensalCentavos))}/mês`}
        frase={<>{resumo.ativasProvaveis} ativa(s) provável(is), {formatBRL(reaisDe(resumo.totalAnualCentavos))} por ano. {resumo.comSinais} pede(m) atenção.</>}
        selo={resumo.proximaCobranca ? `próxima ${formatDataCurta(resumo.proximaCobranca.dataISO)}` : 'sem próxima certa'}
        contas={[
          { rotulo: 'Por ano', valor: formatBRL(reaisDe(resumo.totalAnualCentavos)) },
          { rotulo: 'Para revisar', valor: formatBRL(reaisDe(resumo.potencialRevisaoMensalCentavos)) + '/mês' },
          { rotulo: 'Detectadas', valor: String(resumo.quantidade) },
          { rotulo: 'Com sinal', valor: String(resumo.comSinais) },
        ]}
      />
      <p className="mb-4 rounded-2xl bg-surface-2/70 px-4 py-3 text-xs text-ink-secondary">
        {frescor.mensagem} {frescor.provisorios.quantidade > 0 && `${frescor.provisorios.quantidade} lançamento(s) provisório(s) de notificação aguardando o banco confirmar.`}
      </p>
      {aviso && <p className="mb-4 rounded-2xl bg-[var(--c-good-soft)] px-4 py-3 text-sm font-medium text-[var(--c-good)]" aria-live="polite">{aviso}</p>}

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtro de assinaturas">
        {([
          ['atencao', 'Pede atenção'],
          ['todas', 'Todas'],
          ['decididas', 'Já decidi'],
        ] as const).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filtro === id}
            onClick={() => setFiltro(id)}
            className={clsx(
              'rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
              filtro === id ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow' : 'bg-surface-2 text-ink-secondary hover:text-ink',
            )}
          >
            {rotulo}
          </button>
        ))}
        <Link to="/caca-vazamentos" className="ml-auto rounded-full bg-surface-2 px-3.5 py-1.5 text-sm font-semibold text-accent">
          Revisão caça-vazamentos →
        </Link>
      </div>

      {visiveis.length === 0 ? (
        <EstadoVazio
          titulo={assinaturas.length === 0 ? 'Nenhuma cobrança repetida detectada ainda' : 'Nada neste filtro'}
          texto={assinaturas.length === 0 ? 'Quando o extrato tiver cobranças repetidas, elas aparecem aqui com custo mensal, anual e próxima cobrança provável.' : 'Troque o filtro para ver as outras cobranças.'}
        />
      ) : (
        <div className="space-y-4">
          {visiveis.map((a) => (
            <Card key={a.chave} className="animar-subir">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-semibold text-ink">{a.nome}</h3>
                    <Selo tom={a.ativaProvavel ? 'good' : 'neutro'}>{a.ativaProvavel ? 'ativa provável' : 'sem cobrança recente'}</Selo>
                    <Selo tom="neutro">{rotuloTipoCobranca(a.tipo)}</Selo>
                    {a.decisao && <Selo tom={a.decisao.decisao === 'cancelar' ? 'bad' : a.decisao.decisao === 'revisar' ? 'warn' : 'good'}>{a.decisao.decisao}</Selo>}
                  </div>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {ROTULO_CADENCIA[a.cadencia]} · {a.contaNome ?? 'conta'} · última {formatDataCurta(a.ultimaCobrancaISO)} · {a.quantidadeCobrancas} cobrança(s)
                    {a.proximaCobrancaProvavelISO ? ` · próxima provável ${formatDataCurta(a.proximaCobrancaProvavelISO)}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-bold tabular-nums text-ink">{formatBRL(a.custoMensal)}/mês</p>
                  <p className="text-xs text-ink-muted">{formatBRL(a.custoAnual)}/ano · já cobrou {formatBRL(reaisDe(a.totalJaCobradoCentavos))}</p>
                </div>
              </div>

              {a.sinais.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {a.sinais.map((sinal, i) => (
                    <li key={`${sinal.tipo}-${i}`} className={clsx(
                      'rounded-xl px-3 py-2 text-sm',
                      sinal.severidade === 'alta' ? 'bg-[var(--c-bad-soft)] text-[var(--c-bad)]' : sinal.severidade === 'atencao' ? 'bg-[var(--c-warn-soft)] text-[var(--c-warn)]' : 'bg-surface-2 text-ink-secondary',
                    )}>
                      {sinal.descricao}
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div className="rounded-2xl bg-surface-2/60 p-3">
                  <p className="text-sm font-semibold text-ink">Antes de decidir</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
                    {a.perguntas.map((pergunta) => <li key={pergunta}>{pergunta}</li>)}
                  </ul>
                </div>
                <details className="rounded-2xl bg-surface-2/60 p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-accent">Checklist para cancelar com segurança</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-secondary">
                    {a.checklistCancelamento.passos.map((passo) => <li key={passo}>{passo}</li>)}
                  </ol>
                  <p className="mt-2 text-xs text-ink-muted">{a.checklistCancelamento.observacao}</p>
                </details>
              </div>

              <div className="mt-4 flex flex-wrap gap-2" aria-label={`Decisão sobre ${a.nome}`}>
                <Button variant="secondary" disabled={ocupado === a.chave} onClick={() => void decidir(a, 'continuar')}>Continuar</Button>
                <Button variant="secondary" disabled={ocupado === a.chave} onClick={() => void decidir(a, 'revisar')}>Revisar depois</Button>
                <Button variant="danger" disabled={ocupado === a.chave} onClick={() => void decidir(a, 'cancelar')}>Quero cancelar</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
