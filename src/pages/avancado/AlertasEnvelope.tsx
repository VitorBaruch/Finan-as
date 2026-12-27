import { useMemo, useState } from 'react'
import {
  detectarGastoForaPadrao,
  progressoEnvelopes,
} from '../../domain/avancadoAlertas'
import type { EnvelopeAvancado } from '../../domain/avancadoEstado'
import { formatBRL, hojeISO } from '../../domain/format'
import { useDados } from '../nova/comum'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoNumero, CampoSelect, CampoTexto, Grade, HeroRelatorio, Secao, Selo,
} from './comum'
import { btn, btn2, btnPerigo, uid } from './estilos'
import { exportarTudoPlanilha, useEstadoAvancado } from '../../cloud/avancado'

export default function AlertasEnvelopeAvancado() {
  const { estado, atualizar } = useEstadoAvancado()
  const { categorias, lancamentos, carregando } = useDados()
  const [novo, setNovo] = useState({ nome: '', limiteMensal: 0, categoriaId: '' })
  const [exportando, setExportando] = useState(false)
  const [erroExportar, setErroExportar] = useState('')
  const hoje = hojeISO()
  const mes = hoje.slice(0, 7)

  const alertas = useMemo(
    () => detectarGastoForaPadrao(lancamentos, categorias, hoje, estado.alertas),
    [lancamentos, categorias, hoje, estado.alertas],
  )
  const envelopes = useMemo(
    () => progressoEnvelopes(estado.envelopes, lancamentos, mes),
    [estado.envelopes, lancamentos, mes],
  )
  const categoriasDespesa = categorias.filter((c) => c.tipo === 'despesa')
  const estourados = envelopes.filter((e) => e.status === 'estourado').length

  return (
    <div className="space-y-4">
      <CabecalhoAvancado
        pergunta="Algo saiu do padrão?"
        apoio="Alertas de gasto fora da curva, envelopes por categoria e exportação completa."
        ajuda="Os alertas leem seus lançamentos já existentes (nada novo é gravado) e comparam o mês atual com a média dos meses anteriores. Envelope é um limite mensal por categoria com o gasto do mês à vista."
        primeiroPasso="Veja os alertas do mês e crie um envelope para a categoria que mais escapa."
      />
      <HeroRelatorio
        tom={alertas.length > 0 || estourados > 0 ? 'warn' : 'good'}
        rotulo="Alertas de gasto fora do padrão neste mês"
        valor={String(alertas.length)}
        frase={
          carregando
            ? 'Lendo seus lançamentos…'
            : alertas.length === 0
              ? 'Nenhuma categoria muito acima da média recente.'
              : 'Categorias bem acima da média dos meses anteriores — confira abaixo.'
        }
        contas={[
          { rotulo: 'Envelopes ativos', valor: String(envelopes.length) },
          { rotulo: 'Envelopes estourados', valor: String(estourados) },
          { rotulo: 'Sensibilidade do alerta', valor: `+${estado.alertas.sensibilidadePct}% sobre a média` },
          { rotulo: 'Base da média', valor: `${estado.alertas.mesesBase} mês(es)` },
        ]}
      />

      <Secao titulo="Alertas do mês" apoio="Só aparece com base de verdade: pelo menos 2 meses anteriores com gasto na categoria." aberta>
        {alertas.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            Nada fora do padrão com a sensibilidade atual. Se quiser alertas mais cedo, diminua o percentual abaixo.
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {alertas.map((a) => (
              <li key={a.categoriaId} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5">
                <span className="text-ink">
                  <strong>{a.categoria}</strong>{' '}
                  <Selo tom="warn">+{a.percentualAcima}%</Selo>
                  <span className="block text-ink-secondary">
                    Média de {formatBRL(a.mediaMesesBase)} ({a.mesesComGastoNaBase} mês(es) de base)
                  </span>
                </span>
                <span className="text-right">
                  <span className="font-semibold text-ink">{formatBRL(a.gastoMesAtual)}</span>
                  <span className="block text-ink-secondary">+{formatBRL(a.diferenca)} acima</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <Grade>
          <CampoNumero
            rotulo="Alertar a partir de (% acima da média)"
            valor={estado.alertas.sensibilidadePct}
            passo="5"
            aoMudar={(sensibilidadePct) => atualizar((e) => ({ ...e, alertas: { ...e.alertas, sensibilidadePct } }))}
          />
          <CampoNumero
            rotulo="Diferença mínima (R$)"
            valor={estado.alertas.minimoReais}
            aoMudar={(minimoReais) => atualizar((e) => ({ ...e, alertas: { ...e.alertas, minimoReais } }))}
          />
          <CampoNumero
            rotulo="Meses de base da média"
            valor={estado.alertas.mesesBase}
            passo="1"
            aoMudar={(mesesBase) => atualizar((e) => ({ ...e, alertas: { ...e.alertas, mesesBase } }))}
          />
        </Grade>
      </Secao>

      <Secao titulo="Envelopes" apoio="Um limite por categoria: o gasto realizado do mês enche o envelope." aberta>
        {envelopes.length > 0 && (
          <ul className="space-y-3">
            {envelopes.map(({ envelope, gastoMes, restante, percentual, status }) => (
              <li key={envelope.id} className="rounded-2xl border border-hairline p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <p className="font-semibold text-ink">
                    {envelope.nome}{' '}
                    <Selo tom={status === 'estourado' ? 'bad' : status === 'atencao' ? 'warn' : 'good'}>
                      {percentual}%
                    </Selo>
                  </p>
                  <p className="text-ink-secondary">
                    {formatBRL(gastoMes)} de {formatBRL(envelope.limiteMensal)}
                    {restante >= 0 ? ` · restam ${formatBRL(restante)}` : ` · estourou ${formatBRL(-restante)}`}
                  </p>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(0, percentual))}%`,
                      background:
                        status === 'estourado'
                          ? 'var(--c-bad)'
                          : status === 'atencao'
                            ? 'var(--c-warn)'
                            : 'var(--c-good)',
                    }}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="w-40">
                    <CampoNumero
                      rotulo="Limite mensal (R$)"
                      valor={envelope.limiteMensal}
                      aoMudar={(limiteMensal) =>
                        atualizar((e) => ({
                          ...e,
                          envelopes: e.envelopes.map((x) =>
                            x.id === envelope.id ? { ...x, limiteMensal } : x,
                          ),
                        }))
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className={btnPerigo}
                    onClick={() =>
                      atualizar((e) => ({
                        ...e,
                        envelopes: e.envelopes.filter((x) => x.id !== envelope.id),
                      }))
                    }
                  >
                    Remover envelope
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Grade>
          <CampoTexto rotulo="Nome do envelope" valor={novo.nome} aoMudar={(nome) => setNovo({ ...novo, nome })} placeholder="Mercado, lazer…" />
          <CampoNumero rotulo="Limite mensal (R$)" valor={novo.limiteMensal} aoMudar={(limiteMensal) => setNovo({ ...novo, limiteMensal })} />
          <CampoSelect
            rotulo="Categoria que alimenta"
            valor={novo.categoriaId}
            opcoes={[
              { valor: '', rotulo: 'Escolha a categoria' },
              ...categoriasDespesa.map((c) => ({ valor: String(c.id), rotulo: c.nome })),
            ]}
            aoMudar={(categoriaId) => setNovo({ ...novo, categoriaId })}
          />
        </Grade>
        <button
          type="button"
          className={btn}
          disabled={!novo.nome.trim() || !novo.categoriaId}
          onClick={() => {
            const envelope: EnvelopeAvancado = {
              id: uid(),
              nome: novo.nome.trim(),
              limiteMensal: novo.limiteMensal,
              categoriaId: Number(novo.categoriaId),
            }
            atualizar((e) => ({ ...e, envelopes: [...e.envelopes, envelope] }))
            setNovo({ nome: '', limiteMensal: 0, categoriaId: '' })
          }}
        >
          Criar envelope
        </button>
      </Secao>

      <Secao titulo="Exportar tudo" apoio="Uma planilha .xlsx com o dia a dia e a frente avançada (investimentos, seguros, bens, documentos, envelopes e premissas).">
        <button
          type="button"
          className={btn2}
          disabled={exportando}
          onClick={() => {
            setExportando(true)
            setErroExportar('')
            exportarTudoPlanilha(estado)
              .catch(() => setErroExportar('Não consegui gerar a planilha agora. Tente de novo.'))
              .finally(() => setExportando(false))
          }}
        >
          {exportando ? 'Gerando planilha…' : 'Baixar planilha completa (.xlsx)'}
        </button>
        {erroExportar && <p className="text-sm text-[var(--c-bad)]">{erroExportar}</p>}
        <p className="text-sm text-ink-secondary">
          A planilha sai do seu aparelho com os dados atuais — guarde num lugar seguro, ela tem sua vida financeira inteira.
        </p>
      </Secao>
      <AvisoEstimativa texto="Alerta não é erro: mês de viagem, conserto ou festa sai do padrão mesmo. A ideia é você ver cedo e decidir, não se culpar." />
    </div>
  )
}
