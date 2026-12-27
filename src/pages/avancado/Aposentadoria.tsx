import { useMemo } from 'react'
import {
  calcularAposentadoriaAvancado,
  compararPgblVgbl,
  type AposentadoriaAvancadoEstendido,
  type RegimeTributacaoPrevidencia,
  type SexoInss,
} from '../../domain/avancadoAposentadoria'
import type { AposentadoriaAvancado } from '../../domain/avancadoEstado'
import { formatBRL } from '../../domain/format'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoNumero, CampoSelect, Grade, HeroRelatorio, Secao, Selo,
} from './comum'
import { useEstadoAvancado } from '../../cloud/avancado'

export default function AposentadoriaAvancadoPage() {
  const { estado, atualizar } = useEstadoAvancado()
  const a = estado.aposentadoria as AposentadoriaAvancadoEstendido
  const r = useMemo(() => calcularAposentadoriaAvancado(a), [a])
  const prev = useMemo(() => compararPgblVgbl(a), [a])
  // Premissas extras são opcionais e viajam no mesmo objeto salvo.
  const set = (patch: Partial<AposentadoriaAvancadoEstendido>) =>
    atualizar((e) => ({
      ...e,
      aposentadoria: { ...e.aposentadoria, ...patch } as AposentadoriaAvancado,
    }))

  return (
    <div className="space-y-4">
      <CabecalhoAvancado
        pergunta="Dá para aposentar do seu jeito?"
        apoio="INSS estimado, renda que você quer e o aporte que fecha a conta."
        ajuda="Aprofunda a aposentadoria do Casal que prospera: aqui o INSS é estimado com as premissas à mostra (ou você cola o valor do Meu INSS), e PGBL × VGBL entra com o benefício fiscal de 12% só na declaração completa."
        primeiroPasso="Informe idade, idade alvo e a renda mensal que você quer ter."
      />
      <HeroRelatorio
        tom={r.gapAporteMensal > 0 ? 'warn' : 'good'}
        rotulo={`Aporte mensal necessário até os ${a.idadeAlvo}`}
        valor={formatBRL(r.aporteMensalNecessario)}
        frase={
          a.rendaDesejadaMensal <= 0
            ? 'Informe a renda desejada para a conta aparecer.'
            : r.gapAporteMensal > 0
              ? `Faltam ${formatBRL(r.gapAporteMensal)}/mês além do aporte atual.`
              : 'Seu aporte atual já cobre a meta nestas premissas.'
        }
        selo={`${r.anosAteAposentar} ano(s) até lá`}
        contas={[
          { rotulo: 'Renda desejada/mês', valor: formatBRL(a.rendaDesejadaMensal) },
          { rotulo: r.inss.manual ? 'INSS (informado por você)' : 'INSS estimado/mês', valor: formatBRL(r.inss.beneficioMensal) },
          { rotulo: 'Lacuna a bancar/mês', valor: formatBRL(r.lacunaMensal) },
          { rotulo: 'Patrimônio alvo ao aposentar', valor: formatBRL(r.patrimonioAlvo) },
        ]}
      />

      <Secao titulo="Seu plano" apoio="Idade alvo, renda desejada e o que já existe." aberta>
        <Grade>
          <CampoNumero rotulo="Idade atual" valor={a.idadeAtual} passo="1" aoMudar={(idadeAtual) => set({ idadeAtual })} />
          <CampoNumero rotulo="Idade alvo para aposentar" valor={a.idadeAlvo} passo="1" aoMudar={(idadeAlvo) => set({ idadeAlvo })} />
          <CampoNumero rotulo="Anos de renda depois" valor={a.anosRenda} passo="1" aoMudar={(anosRenda) => set({ anosRenda })} />
          <CampoNumero rotulo="Renda desejada (R$/mês)" valor={a.rendaDesejadaMensal} aoMudar={(rendaDesejadaMensal) => set({ rendaDesejadaMensal })} />
          <CampoNumero rotulo="Patrimônio já guardado (R$)" valor={a.patrimonioAtual} aoMudar={(patrimonioAtual) => set({ patrimonioAtual })} />
          <CampoNumero rotulo="Aporte atual (R$/mês)" valor={a.aporteAtualMensal} aoMudar={(aporteAtualMensal) => set({ aporteAtualMensal })} />
          <CampoNumero rotulo="Retorno real (% ao ano, acima da inflação)" valor={a.retornoRealAnualPct} aoMudar={(retornoRealAnualPct) => set({ retornoRealAnualPct })} />
          <CampoNumero rotulo="Inflação premissa (% ao ano, 0 = não traduzir)" valor={a.inflacaoAnualPct ?? 0} aoMudar={(inflacaoAnualPct) => set({ inflacaoAnualPct })} />
          <CampoNumero rotulo="Ou retorno nominal (% ao ano, 0 = usar o real)" valor={a.retornoNominalAnualPct ?? 0} aoMudar={(retornoNominalAnualPct) => set({ retornoNominalAnualPct })} />
        </Grade>
        <p className="text-sm text-ink-secondary">
          Seu patrimônio atual, rendendo nas premissas, viraria {formatBRL(r.patrimonioAtualProjetado)} ao aposentar
          (moeda de hoje; retorno real usado: {r.retornoRealAnualPctUsado.toLocaleString('pt-BR')}% ao ano).
          {r.patrimonioAlvoNominal != null && (
            <> Em valores nominais da data, o alvo seria {formatBRL(r.patrimonioAlvoNominal)} e o aporte
            necessário chegaria a {formatBRL(r.aporteNominalUltimoAnoMensal ?? 0)}/mês no último ano — mesma conta, só traduzida pela inflação.</>
          )}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-ink-secondary">
                <th className="py-1 pr-3 font-medium">Se o retorno real for</th>
                <th className="py-1 pr-3 font-medium">Patrimônio alvo</th>
                <th className="py-1 font-medium">Aporte necessário/mês</th>
              </tr>
            </thead>
            <tbody>
              {r.sensibilidadeRetorno.map((s) => (
                <tr key={s.retornoRealAnualPct} className="border-t border-hairline">
                  <td className="py-1 pr-3">{s.retornoRealAnualPct.toLocaleString('pt-BR')}% ao ano</td>
                  <td className="py-1 pr-3">{formatBRL(s.patrimonioAlvo)}</td>
                  <td className="py-1">{formatBRL(s.aporteMensalNecessario)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">
          {r.premissas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Secao>

      <Secao titulo="INSS estimado" apoio="Premissas visíveis — ou informe o valor da simulação oficial." aberta>
        <Grade>
          <CampoNumero rotulo="Salário de contribuição médio (R$/mês)" valor={a.salarioContribuicaoMensal} aoMudar={(salarioContribuicaoMensal) => set({ salarioContribuicaoMensal })} />
          <CampoNumero rotulo="Anos de contribuição (total previsto)" valor={a.anosContribuicao} passo="1" aoMudar={(anosContribuicao) => set({ anosContribuicao })} />
          <CampoSelect<SexoInss>
            rotulo="Sexo (limiar do coeficiente)"
            valor={a.sexoInss === 'feminino' ? 'feminino' : 'masculino'}
            opcoes={[
              { valor: 'feminino', rotulo: 'Feminino (2%/ano acima de 15)' },
              { valor: 'masculino', rotulo: 'Masculino (2%/ano acima de 20)' },
            ]}
            aoMudar={(sexoInss) => set({ sexoInss })}
          />
          <CampoNumero rotulo="Limiar editável (anos, 0 = pelo sexo)" valor={a.anosLimiarCoeficienteInss ?? 0} passo="1" aoMudar={(anosLimiarCoeficienteInss) => set({ anosLimiarCoeficienteInss })} />
          <CampoNumero rotulo="Teto do INSS (R$/mês)" valor={a.tetoInssMensal} aoMudar={(tetoInssMensal) => set({ tetoInssMensal })} />
          <CampoNumero rotulo="Piso do INSS (R$/mês)" valor={a.pisoInssMensal} aoMudar={(pisoInssMensal) => set({ pisoInssMensal })} />
          <CampoNumero rotulo="Ou: benefício do Meu INSS (R$/mês, 0 = estimar)" valor={a.inssManualMensal} aoMudar={(inssManualMensal) => set({ inssManualMensal })} />
        </Grade>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">
          {r.inss.premissas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Secao>

      <Secao titulo="PGBL ou VGBL?" apoio="Mesmo aporte, mesmo retorno: muda o imposto. PGBL deduz até 12% só na declaração completa; no resgate, IR sobre tudo. VGBL não deduz; IR só sobre o ganho.">
        <Grade>
          <CampoNumero rotulo="Renda bruta tributável (R$/ano)" valor={a.rendaBrutaTributavelAnual} aoMudar={(rendaBrutaTributavelAnual) => set({ rendaBrutaTributavelAnual })} />
          <CampoNumero rotulo="Aporte na previdência (R$/ano)" valor={a.aportePrevidenciaAnual} aoMudar={(aportePrevidenciaAnual) => set({ aportePrevidenciaAnual })} />
          <CampoSelect
            rotulo="Sua declaração"
            valor={a.declaracaoCompleta ? 'completa' : 'simplificada'}
            opcoes={[
              { valor: 'completa', rotulo: 'Completa (deduções)' },
              { valor: 'simplificada', rotulo: 'Simplificada (desconto padrão)' },
            ]}
            aoMudar={(v) => set({ declaracaoCompleta: v === 'completa' })}
          />
          <CampoNumero rotulo="Sua alíquota marginal de IR (%)" valor={a.aliquotaMarginalPct} aoMudar={(aliquotaMarginalPct) => set({ aliquotaMarginalPct })} />
          <CampoNumero rotulo="Anos aportando" valor={a.anosAportePrevidencia} passo="1" aoMudar={(anosAportePrevidencia) => set({ anosAportePrevidencia })} />
          <CampoSelect<RegimeTributacaoPrevidencia>
            rotulo="Regime de IR no resgate"
            valor={prev.regimeTributacao}
            opcoes={[
              { valor: 'regressiva', rotulo: 'Regressiva por prazo (35% → 10%)' },
              { valor: 'progressiva', rotulo: 'Progressiva (alíquota estimada)' },
              { valor: 'manual', rotulo: 'Manual (alíquota única minha)' },
            ]}
            aoMudar={(regimeTributacaoPrevidencia) => set({ regimeTributacaoPrevidencia })}
          />
          <CampoNumero rotulo="Alíquota progressiva/manual no resgate (%)" valor={prev.regimeTributacao === 'progressiva' ? (a.aliquotaProgressivaResgatePct ?? a.aliquotaMarginalPct) : a.aliquotaResgatePct} aoMudar={(v) => set(prev.regimeTributacao === 'progressiva' ? { aliquotaProgressivaResgatePct: v } : { aliquotaResgatePct: v })} />
          <CampoNumero rotulo="Carregamento por aporte (%)" valor={a.carregamentoPrevidenciaPct ?? 0} aoMudar={(carregamentoPrevidenciaPct) => set({ carregamentoPrevidenciaPct })} />
          <CampoNumero rotulo="Taxa de administração (% ao ano)" valor={a.taxaAdminPrevidenciaAnualPct ?? 0} aoMudar={(taxaAdminPrevidenciaAnualPct) => set({ taxaAdminPrevidenciaAnualPct })} />
          <CampoSelect
            rotulo="Economia fiscal do PGBL"
            valor={a.reinvestirEconomiaFiscal ? 'reinvestir' : 'somar'}
            opcoes={[
              { valor: 'somar', rotulo: 'Somar sem rendimento' },
              { valor: 'reinvestir', rotulo: 'Reinvestir ao mesmo retorno' },
            ]}
            aoMudar={(v) => set({ reinvestirEconomiaFiscal: v === 'reinvestir' })}
          />
        </Grade>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-surface-2/70 p-4">
            <p className="flex items-center gap-2 font-semibold text-ink">
              PGBL {prev.melhor === 'pgbl' && <Selo tom="good">melhor aqui</Selo>}
            </p>
            <p className="numero-grande mt-1 text-2xl font-bold text-ink">{formatBRL(a.reinvestirEconomiaFiscal ? prev.liquidoPgblComReinvestimento : prev.liquidoPgbl)}</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Limite dedutível {formatBRL(prev.limiteDedutivelAnual)}/ano · economia fiscal{' '}
              {formatBRL(prev.economiaFiscalAnual)}/ano ({formatBRL(prev.economiaFiscalTotal)} no total;
              reinvestida, {formatBRL(prev.economiaFiscalReinvestida)}) · IR no resgate{' '}
              {formatBRL(prev.irResgatePgbl)} (alíquota efetiva {prev.aliquotaEfetivaPgblPct.toLocaleString('pt-BR')}%)
            </p>
          </div>
          <div className="rounded-2xl bg-surface-2/70 p-4">
            <p className="flex items-center gap-2 font-semibold text-ink">
              VGBL {prev.melhor === 'vgbl' && <Selo tom="good">melhor aqui</Selo>}
            </p>
            <p className="numero-grande mt-1 text-2xl font-bold text-ink">{formatBRL(prev.liquidoVgbl)}</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Sem dedução · IR no resgate só sobre o ganho de {formatBRL(prev.ganho)}:{' '}
              {formatBRL(prev.irResgateVgbl)} (alíquota efetiva {prev.aliquotaEfetivaVgblPct.toLocaleString('pt-BR')}%).
              Saldo bruto dos dois: {formatBRL(prev.valorFinalBruto)}.
            </p>
          </div>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">
          {prev.alertas.map((alerta) => (
            <li key={alerta}>{alerta}</li>
          ))}
        </ul>
      </Secao>
      <AvisoEstimativa />
    </div>
  )
}
