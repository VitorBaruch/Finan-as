import { Link } from 'react-router-dom'
import { Card } from '../components/ui'
import { PareamentoContasCard } from '../components/PareamentoContasCard'
import { useAnaliseFinanceira } from '../components/useAnaliseFinanceira'
import { Barra, EstadoVazio, HeroRelatorio, Selo, TituloPergunta } from './nova/comum'
import { formatBRL, formatDataCurta } from '../domain/format'
import { reaisDe } from '../domain/assinaturas'

const ROTA_POR_TIPO: Record<string, string> = {
  cobranca_apos_cancelamento: '/assinaturas',
  duplicidade_parecida: '/assinaturas',
  trial_virou_cobranca: '/assinaturas',
  assinatura_para_revisar: '/assinaturas',
  aumento_assinatura: '/assinaturas',
  renovacao_anual: '/assinaturas',
  categoria_fora_padrao: '/orcamento',
  conta_faltante_ou_vencida: '/vencimentos',
  valor_anormal: '/vencimentos',
  parcelamento_acabando: '/cartoes',
  cartao_muito_comprometido: '/cartoes',
}

export default function CacaVazamentos() {
  const { analise, contasEsperadas, frescor, carregando } = useAnaliseFinanceira()
  if (carregando) return <p className="text-sm text-ink-secondary">Caçando vazamentos nos seus números…</p>
  const economiaMensal = reaisDe(analise.economiaPotencialMensalCentavos)
  const economiaAnual = reaisDe(analise.economiaPotencialAnualCentavos)

  return (
    <div>
      <TituloPergunta
        pergunta="Onde o dinheiro está vazando?"
        apoio="Revisão mensal guiada: assinaturas esquecidas, aumentos, duplicidades, contas que não chegaram e categorias fora do padrão. Economia é teto potencial, não promessa."
      />
      <HeroRelatorio
        tom={economiaMensal > 0 ? 'warn' : 'good'}
        rotulo="Economia potencial sem contar duas vezes"
        valor={`${formatBRL(economiaMensal)}/mês`}
        frase={<>{formatBRL(economiaAnual)} por ano se tudo que está aqui for resolvido. {analise.resumoTexto}</>}
        selo={`${analise.progressoRevisao.percentual}% da revisão`}
        contas={[
          { rotulo: 'Itens para olhar', valor: String(analise.itens.length) },
          { rotulo: 'Contas do mês', valor: `${contasEsperadas.resolvidas}/${contasEsperadas.total}` },
          { rotulo: 'Faltantes/vencidas', valor: String(contasEsperadas.faltantes + contasEsperadas.vencidas) },
          { rotulo: 'Alívio de parcelas', valor: `${formatBRL(reaisDe(analise.alivioParcelamentosMensalCentavos))}/mês` },
        ]}
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-ink">Contas esperadas deste mês</h3>
            <p className="text-sm text-ink-secondary">
              {contasEsperadas.resolvidas} de {contasEsperadas.total} resolvidas
              {contasEsperadas.faltantes > 0 ? ` · ${contasEsperadas.faltantes} ainda não chegou(aram)` : ''}
              {contasEsperadas.vencidas > 0 ? ` · ${contasEsperadas.vencidas} vencida(s)` : ''}.
              Comprometido até a próxima receita: <strong className="text-ink">{formatBRL(contasEsperadas.comprometidoAteProximaReceita.total)}</strong>.
            </p>
          </div>
          <Link to="/vencimentos" className="text-sm font-semibold text-accent hover:underline">Abrir vencimentos →</Link>
        </div>
        <div className="mt-3"><Barra percentual={contasEsperadas.percentualResolvido} tom={contasEsperadas.vencidas || contasEsperadas.faltantes ? 'warn' : 'good'} /></div>
        {contasEsperadas.itens.filter((i) => !i.resolvida).slice(0, 6).length > 0 && (
          <ul className="mt-3 divide-y divide-hairline text-sm">
            {contasEsperadas.itens.filter((i) => !i.resolvida).slice(0, 6).map((item) => (
              <li key={item.chave} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong className="text-ink">{item.descricao}</strong>
                  <span className="block text-xs text-ink-muted">
                    esperada {formatDataCurta(item.dataEsperadaISO)} · {item.estado}
                    {item.debitoAutomatico ? ' · débito automático com evidência' : ''}
                    {item.valorAnormal ? ' · valor fora do normal' : ''}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{formatBRL(reaisDe(item.valorEsperadoCentavos))}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-ink-muted">{frescor.mensagem}</p>
      </Card>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {analise.passosRevisao.map((passo, indice) => (
          <Card key={passo.id} className="animar-subir">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">Passo {indice + 1}</span>
              <Selo tom={passo.estado === 'concluido' ? 'good' : passo.estado === 'sem_dado' ? 'neutro' : 'warn'}>
                {passo.estado === 'concluido' ? 'concluído' : passo.estado === 'sem_dado' ? 'sem dado' : `${passo.quantidade} pendente(s)`}
              </Selo>
            </div>
            <h3 className="mt-2 font-semibold text-ink">{passo.titulo}</h3>
            <p className="mt-1 text-sm text-ink-secondary">{passo.descricao}</p>
          </Card>
        ))}
      </div>

      {analise.itens.length === 0 ? (
        <EstadoVazio titulo="Nenhum vazamento provável agora" texto="Assinaturas, contas esperadas, duplicidades e categorias estão sem sinal relevante neste mês." />
      ) : (
        <div className="space-y-3">
          {analise.itens.map((item) => (
            <Card key={item.id} className="animar-subir">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-ink">{item.titulo}</h3>
                    <Selo tom={item.severidade === 'alta' ? 'bad' : item.severidade === 'atencao' ? 'warn' : 'neutro'}>{item.severidade}</Selo>
                    {!item.contadaNaEconomia && item.economiaMensalCentavos > 0 && <Selo tom="neutro">já contado em outro item</Selo>}
                  </div>
                  <p className="mt-1 text-sm text-ink-secondary">{item.descricao}</p>
                  <p className="mt-2 text-sm"><strong className="text-ink">Próximo passo:</strong> {item.acaoSugerida}</p>
                </div>
                <div className="text-right">
                  {item.economiaMensalCentavos > 0 && (
                    <>
                      <p className="font-bold tabular-nums text-ink">{formatBRL(reaisDe(item.economiaMensalCentavos))}/mês</p>
                      <p className="text-xs text-ink-muted">{formatBRL(reaisDe(item.economiaAnualCentavos))}/ano</p>
                    </>
                  )}
                  <Link to={ROTA_POR_TIPO[item.tipo] ?? '/assinaturas'} className="mt-2 inline-block text-sm font-semibold text-accent hover:underline">
                    Resolver →
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-4">
        <PareamentoContasCard />
      </div>
      <p className="mt-4 text-xs text-ink-muted">
        Quer aprender o porquê? A <Link to="/academia" className="font-semibold text-accent hover:underline">Academia CFO</Link> tem aulas de gasto fixo, assinaturas e revisão do mês; o consultor pode acompanhar esta revisão com você.
      </p>
    </div>
  )
}
