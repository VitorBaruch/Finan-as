import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db } from '../db/db'
import type { FaixaImposto } from '../domain/types'
import {
  CONFIGURACAO_IMPOSTOS_PADRAO,
  calcularSalarioLiquido,
  migrarConfiguracaoImpostosPadrao2025,
  type ConfiguracaoImpostosCompleta,
} from '../domain/clt'
import { formatBRL } from '../domain/format'
import { Button, Card, FormError, Input, Label, PageHeader } from '../components/ui'

function formatarPercentual(v: number): string {
  return `${(v * 100).toFixed(2).replace(/\.00$/, '')}%`
}

function EditorFaixas({
  titulo,
  faixas,
  onChange,
}: {
  titulo: string
  faixas: FaixaImposto[]
  onChange: (faixas: FaixaImposto[]) => void
}) {
  function atualizar(i: number, campo: 'ateValor' | 'aliquota', valor: number | null) {
    const novas = faixas.map((f, idx) => (idx === i ? { ...f, [campo]: valor } : f))
    onChange(novas)
  }
  function remover(i: number) {
    onChange(faixas.filter((_, idx) => idx !== i))
  }
  function adicionar() {
    const ultima = faixas[faixas.length - 1]
    onChange([
      ...faixas.slice(0, -1),
      { ...ultima, ateValor: ultima?.ateValor ?? 0 },
      { ateValor: null, aliquota: 0 },
    ])
  }

  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-ink-secondary">{titulo}</p>
      <div className="space-y-1">
        {faixas.map((f, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-10 shrink-0 text-xs text-ink-muted">Até</span>
            {f.ateValor == null ? (
              <span className="flex-1 rounded-md border border-dashed border-hairline px-2 py-1 text-xs text-ink-muted">
                sem limite
              </span>
            ) : (
              <input
                type="number"
                step="0.01"
                value={f.ateValor}
                onChange={(e) => atualizar(i, 'ateValor', Number(e.target.value))}
                className="flex-1 rounded-md border border-hairline-strong px-2 py-1 text-xs"
              />
            )}
            <input
              type="number"
              step="0.01"
              value={(f.aliquota * 100).toString()}
              onChange={(e) => atualizar(i, 'aliquota', Number(e.target.value) / 100)}
              className="w-16 rounded-md border border-hairline-strong px-2 py-1 text-xs"
            />
            <span className="w-3 shrink-0 text-xs text-ink-muted">%</span>
            {faixas.length > 1 && (
              <button
                onClick={() => remover(i)}
                className="shrink-0 text-xs font-medium text-ink-muted hover:text-red-600"
                title="Remover faixa"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      <button onClick={adicionar} className="mt-2 text-xs font-medium text-accent hover:underline">
        + Adicionar faixa
      </button>
    </div>
  )
}

export default function CalculadoraSalario() {
  const navigate = useNavigate()
  const configDb = useLiveQuery(() => db.configuracoesImpostos.toCollection().first(), [])

  const [draft, setDraft] = useState<ConfiguracaoImpostosCompleta | null>(null)
  const [mostrarConfig, setMostrarConfig] = useState(false)
  const [bruto, setBruto] = useState(0)
  const [dependentes, setDependentes] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)

  useEffect(() => {
    if (configDb && !draft) {
      // Migração: padrão 2025 nunca editado vira padrão 2026 (e persiste);
      // tabela editada à mão é preservada.
      const migrada = migrarConfiguracaoImpostosPadrao2025(configDb)
      setDraft(migrada)
      if (migrada !== configDb && migrada.id) {
        void db.configuracoesImpostos.put(migrada)
      }
    }
  }, [configDb, draft])

  const resultado = draft && bruto > 0 ? calcularSalarioLiquido(bruto, dependentes, draft) : null

  async function salvarConfig() {
    setErro(null)
    if (!draft?.id) return
    await db.configuracoesImpostos.put(draft)
    setSalvo(true)
    setTimeout(() => setSalvo(false), 2500)
  }

  function restaurarPadrao() {
    if (!draft) return
    setDraft({ ...draft, ...CONFIGURACAO_IMPOSTOS_PADRAO })
  }

  function usarComoLancamento() {
    if (!resultado) return
    navigate('/lancamentos', {
      state: {
        prefill: {
          tipo: 'receita',
          descricao: 'Salário',
          valor: Number(resultado.liquido.toFixed(2)),
        },
      },
    })
  }

  return (
    <div>
      <PageHeader
        title="Calculadora de Salário CLT"
        subtitle="Descubra quanto sobra do salário bruto depois do INSS e do Imposto de Renda."
      />

      <div className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        <strong>As tabelas abaixo são um ponto de partida (referência {draft?.anoReferencia ?? '—'}), não uma fonte oficial.</strong>{' '}
        Os padrões de 2026 já incluem o desconto simplificado mensal de R$ 607,20 (vale o mais vantajoso entre
        ele e INSS + dependentes) e o redutor da Lei 15.270/2025, que zera o IRRF de rendimentos tributáveis
        até R$ 5.000,00 e reduz parcialmente até R$ 7.350,00. O governo revisa os valores todo ano — confira
        sempre os valores atuais na Receita Federal e no INSS antes de tomar decisões importantes. Você pode
        editar as tabelas e premissas abaixo quando tiver os valores certos.
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-sm font-semibold text-ink">Salário</h3>
          <div className="space-y-3">
            <div>
              <Label>Salário bruto</Label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={bruto || ''}
                onChange={(e) => setBruto(Number(e.target.value))}
                placeholder="Ex: 6000"
              />
            </div>
            <div>
              <Label>Número de dependentes (para o IRRF)</Label>
              <Input
                type="number"
                step="1"
                min={0}
                value={dependentes || ''}
                onChange={(e) => setDependentes(Math.max(0, Math.round(Number(e.target.value))))}
                placeholder="0"
              />
            </div>
          </div>

          {resultado && (
            <div className="mt-5 space-y-2 border-t border-hairline pt-4 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-secondary">Salário bruto</span>
                <span className="font-medium tabular-nums text-ink">{formatBRL(resultado.bruto)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">(–) INSS</span>
                <span className="font-medium tabular-nums text-[#d03b3b]">{formatBRL(resultado.inss)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">
                  {resultado.metodoDeducao === 'simplificado'
                    ? '(–) Desconto simplificado mensal (mais vantajoso)'
                    : '(–) Deduções legais: INSS + dependentes (mais vantajoso)'}
                </span>
                <span className="font-medium tabular-nums text-ink-secondary">
                  {formatBRL(resultado.deducaoAplicada)}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                Comparação da base do IR: deduções legais {formatBRL(resultado.deducoesLegais)}
                {resultado.deducaoDependentes > 0 &&
                  ` (inclui ${formatBRL(resultado.deducaoDependentes)} de dependentes)`}{' '}
                × desconto simplificado {formatBRL(resultado.descontoSimplificadoMensal)} — vale o
                maior.
              </p>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Base de cálculo do IRRF</span>
                <span className="tabular-nums text-ink-secondary">{formatBRL(resultado.baseIRRF)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">IRRF pela tabela, antes do redutor</span>
                <span className="tabular-nums text-ink-secondary">
                  {formatBRL(resultado.irrfAntesRedutor)}
                </span>
              </div>
              {resultado.redutorLei15270 > 0 && (
                <div className="flex justify-between">
                  <span className="text-ink-secondary">(–) Redutor da Lei 15.270/2025</span>
                  <span className="font-medium tabular-nums text-[#0ca30c]">
                    {formatBRL(resultado.redutorLei15270)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-ink-secondary">(–) IRRF final</span>
                <span className="font-medium tabular-nums text-[#d03b3b]">{formatBRL(resultado.irrf)}</span>
              </div>
              <div className="flex justify-between border-t border-hairline pt-2 text-base">
                <span className="font-semibold text-ink">Salário líquido</span>
                <span className="font-semibold tabular-nums text-[#0ca30c]">{formatBRL(resultado.liquido)}</span>
              </div>
              <p className="text-right text-xs text-ink-muted">
                Alíquota efetiva total: {formatarPercentual(resultado.aliquotaEfetivaTotal)}
              </p>

              <Button onClick={usarComoLancamento} className="mt-2 w-full">
                Usar como lançamento de Salário
              </Button>
            </div>
          )}
        </Card>

        <Card className="h-fit">
          <button
            onClick={() => setMostrarConfig((v) => !v)}
            className="flex w-full items-center justify-between text-sm font-semibold text-ink"
          >
            Configurar tabelas de INSS e IRRF
            <span className="text-xs font-normal text-accent">{mostrarConfig ? 'Ocultar' : 'Mostrar'}</span>
          </button>

          {mostrarConfig && draft && (
            <div className="mt-4 space-y-5">
              <div>
                <Label>Ano de referência</Label>
                <Input
                  type="number"
                  value={draft.anoReferencia}
                  onChange={(e) => setDraft({ ...draft, anoReferencia: Number(e.target.value) })}
                  className="w-28"
                />
              </div>

              <EditorFaixas titulo="Faixas de INSS" faixas={draft.inss} onChange={(inss) => setDraft({ ...draft, inss })} />
              <EditorFaixas titulo="Faixas de IRRF" faixas={draft.irrf} onChange={(irrf) => setDraft({ ...draft, irrf })} />

              <div>
                <Label>Dedução por dependente (IRRF)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={draft.deducaoPorDependenteIRRF}
                  onChange={(e) => setDraft({ ...draft, deducaoPorDependenteIRRF: Number(e.target.value) })}
                  className="w-32"
                />
              </div>

              <div>
                <Label>Desconto simplificado mensal (IRRF)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={draft.descontoSimplificadoMensalIRRF ?? ''}
                  placeholder="Ex: 607,20"
                  onChange={(e) =>
                    setDraft({ ...draft, descontoSimplificadoMensalIRRF: Number(e.target.value) })
                  }
                  className="w-32"
                />
                <p className="mt-1 text-xs text-ink-muted">
                  Substitui INSS + dependentes na base do IR quando for maior.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-secondary">
                  Redutor da Lei 15.270/2025 (mensal)
                </p>
                {(
                  [
                    ['limiteIsencao', 'Rendimento até (isenção)'],
                    ['reducaoMaxima', 'Redução máxima'],
                    ['limiteFinal', 'Rendimento até (redução parcial)'],
                    ['constante', 'Constante da fórmula'],
                    ['coeficiente', 'Coeficiente da fórmula'],
                  ] as const
                ).map(([campo, rotulo]) => (
                  <div key={campo} className="flex items-center gap-2">
                    <Label>{rotulo}</Label>
                    <Input
                      type="number"
                      step="any"
                      value={draft.redutorMensal?.[campo] ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          redutorMensal: {
                            limiteIsencao: 5000,
                            reducaoMaxima: 312.89,
                            limiteFinal: 7350,
                            constante: 978.62,
                            coeficiente: 0.133145,
                            ...draft.redutorMensal,
                            [campo]: Number(e.target.value),
                          },
                        })
                      }
                      className="w-32"
                    />
                  </div>
                ))}
                <p className="text-xs text-ink-muted">
                  Entre os dois limites: redução = constante − coeficiente × rendimento,
                  limitada ao imposto apurado.
                </p>
              </div>

              <FormError>{erro}</FormError>
              {salvo && <p className="text-xs font-medium text-[#0ca30c]">Tabela salva.</p>}

              <div className="flex gap-2">
                <Button onClick={salvarConfig}>Salvar tabela</Button>
                <Button variant="secondary" onClick={restaurarPadrao}>
                  Restaurar padrão
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
