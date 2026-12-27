import { useMemo } from 'react'
import {
  calcularAposentadoriaAvancado,
  compararPgblVgbl,
} from '../../domain/avancadoAposentadoria'
import type { AposentadoriaAvancado } from '../../domain/avancadoEstado'
import { formatBRL } from '../../domain/format'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoNumero, CampoSelect, Grade, HeroRelatorio, Secao, Selo,
} from './comum'
import { useEstadoAvancado } from '../../cloud/avancado'

export default function AposentadoriaAvancadoPage() {
  const { estado, atualizar } = useEstadoAvancado()
  const a = estado.aposentadoria
  const r = useMemo(() => calcularAposentadoriaAvancado(a), [a])
  const prev = useMemo(() => compararPgblVgbl(a), [a])
  const set = (patch: Partial<AposentadoriaAvancado>) =>
    atualizar((e) => ({ ...e, aposentadoria: { ...e.aposentadoria, ...patch } }))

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
        </Grade>
        <p className="text-sm text-ink-secondary">
          Seu patrimônio atual, rendendo nas premissas, viraria {formatBRL(r.patrimonioAtualProjetado)} ao aposentar.
        </p>
      </Secao>

      <Secao titulo="INSS estimado" apoio="Premissas visíveis — ou informe o valor da simulação oficial." aberta>
        <Grade>
          <CampoNumero rotulo="Salário de contribuição médio (R$/mês)" valor={a.salarioContribuicaoMensal} aoMudar={(salarioContribuicaoMensal) => set({ salarioContribuicaoMensal })} />
          <CampoNumero rotulo="Anos de contribuição (total previsto)" valor={a.anosContribuicao} passo="1" aoMudar={(anosContribuicao) => set({ anosContribuicao })} />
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
          <CampoNumero rotulo="IR estimado no resgate (%)" valor={a.aliquotaResgatePct} aoMudar={(aliquotaResgatePct) => set({ aliquotaResgatePct })} />
        </Grade>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-surface-2/70 p-4">
            <p className="flex items-center gap-2 font-semibold text-ink">
              PGBL {prev.melhor === 'pgbl' && <Selo tom="good">melhor aqui</Selo>}
            </p>
            <p className="numero-grande mt-1 text-2xl font-bold text-ink">{formatBRL(prev.liquidoPgbl)}</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Limite dedutível {formatBRL(prev.limiteDedutivelAnual)}/ano · economia fiscal{' '}
              {formatBRL(prev.economiaFiscalAnual)}/ano · IR no resgate {formatBRL(prev.irResgatePgbl)}
            </p>
          </div>
          <div className="rounded-2xl bg-surface-2/70 p-4">
            <p className="flex items-center gap-2 font-semibold text-ink">
              VGBL {prev.melhor === 'vgbl' && <Selo tom="good">melhor aqui</Selo>}
            </p>
            <p className="numero-grande mt-1 text-2xl font-bold text-ink">{formatBRL(prev.liquidoVgbl)}</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Sem dedução · IR no resgate só sobre o ganho: {formatBRL(prev.irResgateVgbl)}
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
