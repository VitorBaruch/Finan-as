import { useMemo } from 'react'
import {
  calcularCarneLeao,
  calcularGanhoCapital,
  simularIrpf,
} from '../../domain/avancadoIrpf'
import type { IrpfAvancado } from '../../domain/avancadoEstado'
import { formatBRL } from '../../domain/format'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoNumero, CampoSelect, Grade, HeroRelatorio, Secao, Selo,
} from './comum'
import { useEstadoAvancado } from '../../cloud/avancado'

export default function IrpfAvancado() {
  const { estado, atualizar } = useEstadoAvancado()
  const ir = estado.irpf
  const r = useMemo(() => simularIrpf(ir), [ir])
  const gc = useMemo(() => calcularGanhoCapital(ir), [ir])
  const cl = useMemo(() => calcularCarneLeao(ir), [ir])
  const set = (patch: Partial<IrpfAvancado>) =>
    atualizar((e) => ({ ...e, irpf: { ...e.irpf, ...patch } }))
  const impostoMelhor = Math.min(r.completa.imposto, r.simplificada.imposto)
  const saldoMelhor = r.melhor === 'completa' ? r.completa.saldo : r.simplificada.saldo

  return (
    <div className="space-y-4">
      <CabecalhoAvancado
        pergunta="Completa ou simplificada?"
        apoio={`Simulador do IRPF com tabelas de referência ${ir.anoReferencia} — premissas editáveis.`}
        ajuda="Compara a declaração completa (deduções reais) com a simplificada (desconto padrão), estima ganho de capital e o carnê-leão de freelance. Ajuda a enxergar a ordem de grandeza; não substitui contador nem o programa da Receita."
        primeiroPasso="Informe sua renda tributável do ano e o INSS pago."
      />
      <HeroRelatorio
        tom={saldoMelhor > 0 ? 'warn' : 'good'}
        rotulo={`Imposto estimado (${r.melhor === 'empate' ? 'empate' : r.melhor}) · tabelas ${ir.anoReferencia}`}
        valor={formatBRL(impostoMelhor)}
        frase={
          ir.rendaTributavelAnual <= 0
            ? 'Informe a renda tributável anual para simular.'
            : saldoMelhor > 0
              ? `Depois do retido na fonte, faltariam ${formatBRL(saldoMelhor)} a pagar.`
              : `Depois do retido na fonte, restituição estimada de ${formatBRL(-saldoMelhor)}.`
        }
        selo={r.economiaDaMelhor > 0 ? `economia de ${formatBRL(r.economiaDaMelhor)}` : undefined}
        contas={[
          { rotulo: 'Completa: imposto', valor: formatBRL(r.completa.imposto) },
          { rotulo: 'Simplificada: imposto', valor: formatBRL(r.simplificada.imposto) },
          {
            rotulo: 'Redutor Lei 15.270/2025 (na melhor)',
            valor: formatBRL(
              r.melhor === 'completa' ? r.completa.redutorLei15270 : r.simplificada.redutorLei15270,
            ),
          },
          { rotulo: 'Alíquota efetiva', valor: `${r.aliquotaEfetivaPct.toLocaleString('pt-BR')}%` },
          { rotulo: 'Retido na fonte', valor: formatBRL(ir.irRetidoFonteAnual) },
        ]}
      />

      <Secao titulo="Sua renda e deduções do ano" apoio="Valores anuais. Saúde sem teto; educação com teto por pessoa; PGBL até 12% da renda." aberta>
        <Grade>
          <CampoNumero rotulo="Renda tributável (R$/ano)" valor={ir.rendaTributavelAnual} aoMudar={(rendaTributavelAnual) => set({ rendaTributavelAnual })} />
          <CampoNumero rotulo="INSS pago (R$/ano)" valor={ir.inssAnual} aoMudar={(inssAnual) => set({ inssAnual })} />
          <CampoNumero rotulo="Dependentes" valor={ir.dependentes} passo="1" aoMudar={(dependentes) => set({ dependentes })} />
          <CampoNumero rotulo="Saúde (R$/ano)" valor={ir.saudeAnual} aoMudar={(saudeAnual) => set({ saudeAnual })} />
          <CampoNumero rotulo="Educação (R$/ano)" valor={ir.educacaoAnual} aoMudar={(educacaoAnual) => set({ educacaoAnual })} />
          <CampoNumero rotulo="PGBL aportado (R$/ano)" valor={ir.pgblAnual} aoMudar={(pgblAnual) => set({ pgblAnual })} />
          <CampoNumero rotulo="Outras deduções (R$/ano)" valor={ir.outrasDeducoes} aoMudar={(outrasDeducoes) => set({ outrasDeducoes })} />
          <CampoNumero rotulo="IR retido na fonte (R$/ano)" valor={ir.irRetidoFonteAnual} aoMudar={(irRetidoFonteAnual) => set({ irRetidoFonteAnual })} />
        </Grade>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-surface-2/70 p-4">
            <p className="flex items-center gap-2 font-semibold text-ink">
              Completa {r.melhor === 'completa' && <Selo tom="good">melhor aqui</Selo>}
            </p>
            <ul className="mt-2 space-y-1 text-sm text-ink-secondary">
              {r.completa.detalhe.filter((d) => d.valor > 0).map((d) => (
                <li key={d.rotulo} className="flex justify-between gap-3">
                  <span>{d.rotulo}</span>
                  <span className="font-medium text-ink">−{formatBRL(d.valor)}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 border-t border-hairline pt-1">
                <span>Base de cálculo</span>
                <span className="font-semibold text-ink">{formatBRL(r.completa.baseCalculo)}</span>
              </li>
              <li className="flex justify-between gap-3">
                <span>Imposto pela tabela</span>
                <span className="font-medium text-ink">{formatBRL(r.completa.impostoAntesRedutor)}</span>
              </li>
              {r.completa.redutorLei15270 > 0 && (
                <li className="flex justify-between gap-3">
                  <span>(–) Redutor da Lei 15.270/2025</span>
                  <span className="font-medium text-ink">−{formatBRL(r.completa.redutorLei15270)}</span>
                </li>
              )}
              <li className="flex justify-between gap-3">
                <span>Imposto final</span>
                <span className="font-semibold text-ink">{formatBRL(r.completa.imposto)}</span>
              </li>
            </ul>
          </div>
          <div className="rounded-2xl bg-surface-2/70 p-4">
            <p className="flex items-center gap-2 font-semibold text-ink">
              Simplificada {r.melhor === 'simplificada' && <Selo tom="good">melhor aqui</Selo>}
            </p>
            <p className="mt-2 text-sm text-ink-secondary">
              Desconto padrão de {formatBRL(r.simplificada.desconto)} ({ir.descontoSimplificadoPct}% da renda,
              teto de {formatBRL(ir.tetoDescontoSimplificado)}), sem comprovar deduções.
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              Base de cálculo: <strong className="text-ink">{formatBRL(r.simplificada.baseCalculo)}</strong>
              {' · '}imposto pela tabela de {formatBRL(r.simplificada.impostoAntesRedutor)}
              {r.simplificada.redutorLei15270 > 0 &&
                `, menos redutor da Lei 15.270/2025 de ${formatBRL(r.simplificada.redutorLei15270)}`}
              {' → '}imposto final de{' '}
              <strong className="text-ink">{formatBRL(r.simplificada.imposto)}</strong>.
            </p>
          </div>
        </div>
      </Secao>

      <Secao titulo="Premissas e tabelas" apoio={`Ano rotulado: ${ir.anoReferencia}. Se a tabela mudar, ajuste aqui — nada fica escondido no código.`}>
        <Grade>
          <CampoNumero rotulo="Ano de referência" valor={ir.anoReferencia} passo="1" aoMudar={(anoReferencia) => set({ anoReferencia })} />
          <CampoNumero rotulo="Dedução por dependente (R$/ano)" valor={ir.deducaoDependenteAnual} aoMudar={(deducaoDependenteAnual) => set({ deducaoDependenteAnual })} />
          <CampoNumero rotulo="Teto educação/pessoa (R$/ano)" valor={ir.limiteEducacaoPorPessoa} aoMudar={(limiteEducacaoPorPessoa) => set({ limiteEducacaoPorPessoa })} />
          <CampoNumero rotulo="Desconto simplificado (%)" valor={ir.descontoSimplificadoPct} aoMudar={(descontoSimplificadoPct) => set({ descontoSimplificadoPct })} />
          <CampoNumero rotulo="Teto do simplificado (R$)" valor={ir.tetoDescontoSimplificado} aoMudar={(tetoDescontoSimplificado) => set({ tetoDescontoSimplificado })} />
          <CampoNumero rotulo="Dedução por dependente (R$/mês, carnê-leão)" valor={ir.deducaoDependenteMensal ?? 189.59} aoMudar={(deducaoDependenteMensal) => set({ deducaoDependenteMensal })} />
        </Grade>
        <p className="text-sm text-ink-secondary">
          Redutor da Lei 15.270/2025 (premissas): mensal — rendimentos até{' '}
          {formatBRL((ir.redutorMensal?.limiteIsencao ?? 0))} com redução de até{' '}
          {formatBRL((ir.redutorMensal?.reducaoMaxima ?? 0))}, parcial até{' '}
          {formatBRL((ir.redutorMensal?.limiteFinal ?? 0))}; anual — até{' '}
          {formatBRL((ir.redutorAnual?.limiteIsencao ?? 0))} com redução de até{' '}
          {formatBRL((ir.redutorAnual?.reducaoMaxima ?? 0))}, parcial até{' '}
          {formatBRL((ir.redutorAnual?.limiteFinal ?? 0))}. A redução nunca passa do imposto apurado.
        </p>
        <p className="text-xs font-semibold text-ink-secondary">Faixas anuais (declaração)</p>
        <ul className="space-y-1 text-sm text-ink-secondary">
          {ir.faixasAnuais.map((f, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span>{f.ateValor == null ? 'Acima disso' : `Até ${formatBRL(f.ateValor)}/ano`}</span>
              <span className="font-medium text-ink">{(f.aliquota * 100).toLocaleString('pt-BR')}%</span>
            </li>
          ))}
        </ul>
        <p className="text-xs font-semibold text-ink-secondary">
          Tabela mensal real (carnê-leão) — não é a anual dividida por 12
        </p>
        <ul className="space-y-1 text-sm text-ink-secondary">
          {(ir.faixasMensais ?? []).map((f, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span>{f.ateValor == null ? 'Acima disso' : `Até ${formatBRL(f.ateValor)}/mês`}</span>
              <span className="font-medium text-ink">{(f.aliquota * 100).toLocaleString('pt-BR')}%</span>
            </li>
          ))}
        </ul>
      </Secao>

      <Secao titulo="Ganho de capital" apoio="Venda de bem com lucro: imposto progressivo por faixa do lucro (15% até R$ 5 milhões, 17,5% de 5 a 10, 20% de 10 a 30, 22,5% acima — Lei 8.981/1995, art. 21), salvo isenções específicas.">
        <Grade>
          <CampoNumero rotulo="Valor da venda (R$)" valor={ir.ganhoCapital.valorVenda} aoMudar={(valorVenda) => set({ ganhoCapital: { ...ir.ganhoCapital, valorVenda } })} />
          <CampoNumero rotulo="Custo de aquisição (R$)" valor={ir.ganhoCapital.custoAquisicao} aoMudar={(custoAquisicao) => set({ ganhoCapital: { ...ir.ganhoCapital, custoAquisicao } })} />
          <CampoSelect
            rotulo="Isento?"
            valor={ir.ganhoCapital.isento ? 'sim' : 'nao'}
            opcoes={[{ valor: 'nao', rotulo: 'Não' }, { valor: 'sim', rotulo: 'Sim (isenção aplicável)' }]}
            aoMudar={(v) => set({ ganhoCapital: { ...ir.ganhoCapital, isento: v === 'sim' } })}
          />
        </Grade>
        <p className="text-sm text-ink-secondary">
          Lucro de <strong className="text-ink">{formatBRL(gc.lucro)}</strong> → imposto estimado de{' '}
          <strong className="text-ink">{formatBRL(gc.imposto)}</strong>
          {gc.isento ? ' (isento marcado por você)' : ` (alíquota efetiva de ${gc.aliquotaEfetivaPct.toLocaleString('pt-BR')}% sobre o lucro)`}.
        </p>
        {gc.detalhePorFaixa.length > 0 && (
          <ul className="space-y-1 text-sm text-ink-secondary">
            {gc.detalhePorFaixa.map((d, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>
                  {formatBRL(d.valorNaFaixa)} a {d.aliquotaPct.toLocaleString('pt-BR')}%
                  {d.ate != null ? ` (faixa até ${formatBRL(d.ate)})` : ' (faixa acima de R$ 30 milhões)'}
                </span>
                <span className="font-medium text-ink">{formatBRL(d.imposto)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="text-sm text-ink-secondary">
          <p className="font-semibold text-ink">Isenções comuns (confirme as condições):</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {gc.isencoesExplicadas.map((texto) => (
              <li key={texto}>{texto}</li>
            ))}
          </ul>
        </div>
      </Secao>

      <Secao titulo="Carnê-leão (freelance)" apoio="Renda de pessoa física sem retenção: tabela mensal real sobre receita menos livro-caixa, INSS e dependentes, com o redutor da Lei 15.270/2025.">
        <Grade>
          <CampoNumero rotulo="Receita freelance (R$/mês)" valor={ir.carneLeao.receitaMensalFreelance} aoMudar={(receitaMensalFreelance) => set({ carneLeao: { ...ir.carneLeao, receitaMensalFreelance } })} />
          <CampoNumero rotulo="Despesas livro-caixa (R$/mês)" valor={ir.carneLeao.despesasLivroCaixaMensal} aoMudar={(despesasLivroCaixaMensal) => set({ carneLeao: { ...ir.carneLeao, despesasLivroCaixaMensal } })} />
          <CampoNumero rotulo="INSS (R$/mês)" valor={ir.carneLeao.inssMensal} aoMudar={(inssMensal) => set({ carneLeao: { ...ir.carneLeao, inssMensal } })} />
          <CampoNumero rotulo="Dependentes" valor={ir.carneLeao.dependentes ?? 0} passo="1" aoMudar={(dependentes) => set({ carneLeao: { ...ir.carneLeao, dependentes } })} />
        </Grade>
        <ul className="space-y-1 text-sm text-ink-secondary">
          {cl.contaAberta.map((linha) => (
            <li key={linha.rotulo} className="flex justify-between gap-3">
              <span>{linha.rotulo}</span>
              <span className="font-medium text-ink">
                {linha.valor < 0 ? `−${formatBRL(-linha.valor)}` : formatBRL(linha.valor)}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink-secondary">
          Carnê-leão estimado de <strong className="text-ink">{formatBRL(cl.impostoMensal)}/mês</strong>{' '}
          ({formatBRL(cl.impostoAnualEstimado)}/ano, alíquota efetiva de{' '}
          {cl.aliquotaEfetivaPct.toLocaleString('pt-BR')}% sobre a receita). Separe esse valor todo mês
          para não virar dívida na declaração.
        </p>
      </Secao>

      <AvisoEstimativa texto={`${r.avisos.join(' ')}`} />
    </div>
  )
}
