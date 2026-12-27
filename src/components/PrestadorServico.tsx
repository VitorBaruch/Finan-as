import { useMemo, useState } from 'react'
import { db } from '../db/db'
import { Button, Card, Input, Label, Select } from './ui'
import { HeroRelatorio, Selo } from '../pages/nova/comum'
import { formatBRL, formatDataCurta } from '../domain/format'
import type { Freelance } from '../domain/ponto'
import {
  compararServicos,
  datasRecorrentes,
  encaixesLivres,
  mesFraco,
  metaEmServicos,
  precoCerto,
  resumoClientes,
  textoOrcamento,
  PERFIL_PRESTADOR_PADRAO,
  type ExtraServico,
  type PerfilPrestador,
  type RegimePrestador,
} from '../domain/prestadorServico'

const CHAVE_PERFIL = 'financas-familiares:prestador-perfil'
const CHAVE_EXTRAS = 'financas-familiares:prestador-extras'
export const CHAVE_PRESTADOR_ATIVO = 'financas-familiares:prestador-ativo'

function ler<T>(chave: string, padrao: T): T {
  try {
    const bruto = localStorage.getItem(chave)
    return bruto ? { ...padrao, ...JSON.parse(bruto) } : padrao
  } catch {
    return padrao
  }
}

const num = (v: string) => Number(v.replace(',', '.')) || 0

export default function PrestadorServico({
  freelances,
  competencia,
  hoje,
}: {
  freelances: Freelance[]
  competencia: string
  hoje: string
}) {
  const [perfil, setPerfil] = useState<PerfilPrestador>(() => ler(CHAVE_PERFIL, PERFIL_PRESTADOR_PADRAO))
  const [extras] = useState<Record<number, ExtraServico>>(() => {
    try {
      return JSON.parse(localStorage.getItem(CHAVE_EXTRAS) ?? '{}')
    } catch {
      return {}
    }
  })
  const [aviso, setAviso] = useState('')
  const [calc, setCalc] = useState({ preco: '200', material: '0', transporte: '20', alimentacao: '0', horas: '8', deslocamento: '60' })
  const [calcB, setCalcB] = useState({ preco: '170', material: '0', transporte: '10', alimentacao: '0', horas: '8', deslocamento: '30' })
  const [novo, setNovo] = useState({ cliente: '', descricao: '', data: hoje, valor: '', transporte: '0', diaSemana: '2', recorrente: false })
  const [orc, setOrc] = useState({ cliente: '', descricao: '', preco: '', materialIncluso: false, validade: '7', pagamento: 'Pix no dia do serviço' })

  const salvarPerfil = (novoPerfil: PerfilPrestador) => {
    setPerfil(novoPerfil)
    localStorage.setItem(CHAVE_PERFIL, JSON.stringify(novoPerfil))
  }

  const meta = useMemo(
    () => metaEmServicos(freelances, extras, perfil, competencia, hoje),
    [freelances, extras, perfil, competencia, hoje],
  )
  const clientes = useMemo(() => resumoClientes(freelances, extras, hoje), [freelances, extras, hoje])
  const fraco = useMemo(() => mesFraco(freelances, extras), [freelances, extras])
  const encaixes = useMemo(() => encaixesLivres(freelances, hoje, 14), [freelances, hoje])
  const agenda = freelances.filter((f) => !f.pago && f.data >= hoje).sort((a, b) => (a.data < b.data ? -1 : 1))

  const precoA = precoCerto(
    { preco: num(calc.preco), material: num(calc.material), transporte: num(calc.transporte), alimentacao: num(calc.alimentacao), horasServico: num(calc.horas), deslocamentoMin: num(calc.deslocamento) },
    perfil,
  )
  const precoB = precoCerto(
    { preco: num(calcB.preco), material: num(calcB.material), transporte: num(calcB.transporte), alimentacao: num(calcB.alimentacao), horasServico: num(calcB.horas), deslocamentoMin: num(calcB.deslocamento) },
    perfil,
  )
  const melhor = compararServicos(precoA, precoB)

  async function agendar() {
    if (!novo.cliente.trim() || num(novo.valor) <= 0) {
      setAviso('Preencha cliente e valor do serviço.')
      return
    }
    const base = {
      cliente: novo.cliente.trim(),
      descricao: novo.descricao || undefined,
      valor: num(novo.valor),
      recebido: 0,
      transporte: num(novo.transporte),
      alimentacao: 0,
      pago: false,
    }
    if (novo.recorrente) {
      const datas = datasRecorrentes(freelances, base.cliente, Number(novo.diaSemana), hoje, 4)
      for (const data of datas) await db.freelances.add({ ...base, data })
      setAviso(`${datas.length} serviços semanais agendados para ${base.cliente}, sem duplicar os que já existiam.`)
    } else {
      await db.freelances.add({ ...base, data: novo.data })
      setAviso(`Serviço de ${base.cliente} agendado. Ele já entra como a receber, uma vez só.`)
    }
    setNovo({ ...novo, cliente: '', descricao: '', valor: '' })
  }

  const texto = textoOrcamento({
    cliente: orc.cliente,
    descricao: orc.descricao,
    preco: num(orc.preco),
    materialIncluso: orc.materialIncluso,
    validadeDias: num(orc.validade) || 7,
    formaPagamento: orc.pagamento,
  })

  return (
    <div className="space-y-4">
      <HeroRelatorio
        rotulo="Quantos serviços para fechar o mês?"
        valor={meta.servicosNecessarios > 0 ? `${meta.servicosNecessarios} serviço(s)` : 'Meta no caminho'}
        frase={
          meta.diariaMediaLiquida > 0
            ? `Meta líquida de ${formatBRL(meta.meta)} · já líquido ${formatBRL(meta.jaLiquidoMes)} · a receber ${formatBRL(meta.aReceberMes)} · faltam ${formatBRL(meta.faltam)}. Sua diária média líquida real é ${formatBRL(meta.diariaMediaLiquida)}: são ${meta.servicosPorSemana} por semana, com ${meta.diasUteisRestantes} dias úteis restantes${meta.cabeNaAgenda ? '' : ' — não cabe só nos dias úteis, reveja meta ou preço'}.`
            : 'Registre serviços pagos para o app aprender sua diária média líquida real e transformar a meta em serviços.'
        }
        tom={meta.faltam <= 0 ? 'good' : meta.cabeNaAgenda ? 'warn' : 'bad'}
      />
      {aviso && <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm font-medium text-ink" role="status">{aviso}</p>}

      <Card>
        <h3 className="font-display text-lg font-semibold text-ink">Sua meta e seu imposto</h3>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div><Label>Meta líquida do mês (R$)</Label><Input inputMode="decimal" value={String(perfil.metaMes)} onChange={(e) => salvarPerfil({ ...perfil, metaMes: num(e.target.value) })} /></div>
          <div><Label>Como você paga imposto</Label>
            <Select value={perfil.regime} onChange={(e) => salvarPerfil({ ...perfil, regime: e.target.value as RegimePrestador })}>
              <option value="mei">MEI (DAS mensal)</option>
              <option value="carne-leao">Carnê-leão</option>
              <option value="nenhum">Ainda não formalizei</option>
            </Select>
          </div>
          {perfil.regime === 'mei' && (
            <div><Label>DAS mensal (R$)</Label><Input inputMode="decimal" value={String(perfil.dasMensal)} onChange={(e) => salvarPerfil({ ...perfil, dasMensal: num(e.target.value) })} /></div>
          )}
          {perfil.regime === 'carne-leao' && (
            <div><Label>Alíquota estimada (%)</Label><Input inputMode="decimal" value={String(perfil.aliquotaCarneLeaoPct)} onChange={(e) => salvarPerfil({ ...perfil, aliquotaCarneLeaoPct: num(e.target.value) })} /></div>
          )}
          <div><Label>Serviços por dia</Label><Input inputMode="numeric" value={String(perfil.servicosPorDia)} onChange={(e) => salvarPerfil({ ...perfil, servicosPorDia: Math.max(1, num(e.target.value)) })} /></div>
        </div>
        <p className="mt-2 text-xs text-ink-muted">Imposto estimado do mês: {formatBRL(meta.impostoMesEstimado)}. A meta já considera esse valor.</p>
      </Card>

      <Card>
        <h3 className="font-display text-lg font-semibold text-ink">Preço certo: quanto sobra de verdade?</h3>
        <p className="mt-1 text-sm text-ink-secondary">Compare dois serviços pelo líquido por hora, contando material, deslocamento e imposto.</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {([
            ['Serviço A', calc, setCalc, precoA, melhor === 'a'],
            ['Serviço B', calcB, setCalcB, precoB, melhor === 'b'],
          ] as const).map(([titulo, valores, setValores, resultado, venceu]) => (
            <div key={titulo} className="rounded-2xl bg-surface-2 p-3">
              <p className="flex items-center gap-2 font-semibold text-ink">{titulo} {venceu && <Selo tom="good">rende mais por hora</Selo>}</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {([['preco', 'Preço'], ['material', 'Material'], ['transporte', 'Transporte'], ['alimentacao', 'Comida'], ['horas', 'Horas'], ['deslocamento', 'Desloc. min']] as const).map(([campo, rotulo]) => (
                  <div key={campo}><Label>{rotulo}</Label><Input inputMode="decimal" value={valores[campo]} onChange={(e) => setValores({ ...valores, [campo]: e.target.value })} /></div>
                ))}
              </div>
              <p className="mt-2 text-sm text-ink-secondary">
                Líquido <strong className="text-ink">{formatBRL(resultado.liquido)}</strong> · {formatBRL(resultado.liquidoPorHora)}/hora
                em {resultado.horasTotais.toFixed(1)}h · imposto {formatBRL(resultado.imposto)}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="font-display text-lg font-semibold text-ink">Agenda de serviços</h3>
        {agenda.length === 0 ? (
          <p className="mt-1 text-sm text-ink-secondary">Nenhum serviço agendado. Agende abaixo: ele entra como a receber no mesmo registro do freelance, sem duplicar.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {agenda.map((f) => (
              <li key={f.id ?? `${f.data}-${f.cliente}`} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{f.cliente}</p>
                  <p className="text-xs text-ink-muted">{formatDataCurta(f.data)}{f.descricao ? ` · ${f.descricao}` : ''}</p>
                </div>
                <strong className="text-ink">{formatBRL(f.valor)}</strong>
                {f.id != null && (
                  <Button variant="secondary" onClick={async () => {
                    await db.freelances.update(f.id!, { pago: true, recebido: f.recebido > 0 ? f.recebido : f.valor })
                    setAviso(`Serviço de ${f.cliente} marcado como feito e recebido.`)
                  }}>Feito e recebido</Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-ink-secondary">
          Encaixes livres nos próximos 14 dias: {encaixes.length ? encaixes.map(formatDataCurta).join(', ') : 'nenhum dia útil livre'}.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div><Label>Cliente</Label><Input value={novo.cliente} onChange={(e) => setNovo({ ...novo, cliente: e.target.value })} /></div>
          <div><Label>Serviço</Label><Input value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} /></div>
          <div><Label>Valor (R$)</Label><Input inputMode="decimal" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} /></div>
          <div><Label>Transporte (R$)</Label><Input inputMode="decimal" value={novo.transporte} onChange={(e) => setNovo({ ...novo, transporte: e.target.value })} /></div>
          {!novo.recorrente && <div><Label>Data</Label><Input type="date" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} /></div>}
          {novo.recorrente && (
            <div><Label>Dia da semana</Label>
              <Select value={novo.diaSemana} onChange={(e) => setNovo({ ...novo, diaSemana: e.target.value })}>
                {['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map((d, i) => <option key={d} value={i}>{d}</option>)}
              </Select>
            </div>
          )}
          <label className="flex items-end gap-2 pb-2 text-sm text-ink">
            <input type="checkbox" checked={novo.recorrente} onChange={(e) => setNovo({ ...novo, recorrente: e.target.checked })} />
            Toda semana (4 semanas)
          </label>
        </div>
        <Button className="mt-3" onClick={agendar}>Agendar serviço</Button>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <h3 className="font-display text-lg font-semibold text-ink">Seus clientes</h3>
          {clientes.length === 0 ? <p className="mt-1 text-sm text-ink-secondary">Sem clientes ainda.</p> : (
            <ul className="mt-2 divide-y divide-hairline">
              {clientes.map((c) => (
                <li key={c.cliente} className="py-2.5">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {c.cliente}
                    {c.atrasados > 0 && <Selo tom="bad">{c.atrasados} atrasado(s)</Selo>}
                    {c.atrasados === 0 && c.aReceber === 0 && <Selo tom="good">paga em dia</Selo>}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {c.servicos} serviço(s) · líquido {formatBRL(c.liquidoTotal)}
                    {c.materialTotal > 0 ? ` · material ${formatBRL(c.materialTotal)}` : ''}
                    {c.aReceber > 0 ? ` · a receber ${formatBRL(c.aReceber)}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h3 className="font-display text-lg font-semibold text-ink">Mês fraco</h3>
          {fraco.mesesComHistorico === 0 ? (
            <p className="mt-1 text-sm text-ink-secondary">Com alguns meses de serviços pagos, o app mostra sua média, seu pior mês e a reserva para atravessar o mês fraco.</p>
          ) : (
            <p className="mt-1 text-sm text-ink-secondary">
              Média líquida de <strong className="text-ink">{formatBRL(fraco.mediaMensalLiquida)}</strong> em {fraco.mesesComHistorico} mês(es).
              Pior mês: {formatBRL(fraco.piorMes)} · melhor: {formatBRL(fraco.melhorMes)}.
              Reserva sugerida para mês fraco: <strong className="text-ink">{formatBRL(fraco.reservaSugerida)}</strong>.
            </p>
          )}
        </Card>
      </div>

      <Card>
        <h3 className="font-display text-lg font-semibold text-ink">Orçamento para o cliente</h3>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div><Label>Cliente</Label><Input value={orc.cliente} onChange={(e) => setOrc({ ...orc, cliente: e.target.value })} /></div>
          <div><Label>Serviço</Label><Input value={orc.descricao} onChange={(e) => setOrc({ ...orc, descricao: e.target.value })} /></div>
          <div><Label>Valor (R$)</Label><Input inputMode="decimal" value={orc.preco} onChange={(e) => setOrc({ ...orc, preco: e.target.value })} /></div>
          <div><Label>Pagamento</Label><Input value={orc.pagamento} onChange={(e) => setOrc({ ...orc, pagamento: e.target.value })} /></div>
          <div><Label>Validade (dias)</Label><Input inputMode="numeric" value={orc.validade} onChange={(e) => setOrc({ ...orc, validade: e.target.value })} /></div>
          <label className="flex items-end gap-2 pb-2 text-sm text-ink">
            <input type="checkbox" checked={orc.materialIncluso} onChange={(e) => setOrc({ ...orc, materialIncluso: e.target.checked })} />
            Material incluso
          </label>
        </div>
        <pre className="mt-3 whitespace-pre-wrap rounded-2xl bg-surface-2 p-3 text-sm text-ink">{texto}</pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={async () => { await navigator.clipboard.writeText(texto); setAviso('Orçamento copiado.') }}>Copiar</Button>
          <a className="inline-flex items-center rounded-xl bg-surface-2 px-4 py-2 text-sm font-semibold text-ink" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">Enviar no WhatsApp</a>
        </div>
      </Card>
    </div>
  )
}
