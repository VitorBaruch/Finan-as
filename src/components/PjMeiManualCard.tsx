import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Card, Input, Label, Select } from './ui'
import { Selo } from '../pages/nova/comum'
import { salvarEstadoPjMei, useEstadoPjMei } from '../cloud/creditoOficial'
import { formatBRL, formatMesAno } from '../domain/format'
import type { Freelance } from '../domain/ponto'
import {
  acumuladoAnoPj,
  fecharMesPj,
  mesPj,
  removerLinhaPj,
  upsertLinhaPj,
  ROTULO_REGIME_PJ,
  ROTULO_TIPO_LINHA_PJ,
  type EstadoPjMei,
  type LinhaPj,
  type PerfilPj,
  type RegimePj,
  type TipoLinhaPj,
} from '../domain/pjMeiManual'

const num = (v: string) =>
  Number(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v) || 0

/**
 * Fechamento mensal PJ/MEI manual, dentro do Meu trabalho.
 *
 * Separa empresa e casa sem Open Finance comercial e sem dupla contagem:
 * receita que já está como freelance/lançamento é marcada "já contada na
 * casa" — entra no resultado da empresa, mas não soma de novo no orçamento.
 * Nada aqui cria lançamento.
 */
export default function PjMeiManualCard({
  freelances,
  competencia,
}: {
  freelances: Freelance[]
  competencia: string
}) {
  const estado = useEstadoPjMei()
  const [aviso, setAviso] = useState('')
  const [perfilRascunho, setPerfilRascunho] = useState<PerfilPj | null>(null)
  const perfilCarregado = useRef(false)
  useEffect(() => {
    if (estado && !perfilCarregado.current) {
      perfilCarregado.current = true
      setPerfilRascunho(estado.perfil)
    }
  }, [estado])
  const [nova, setNova] = useState({
    tipo: 'receita' as TipoLinhaPj,
    descricao: '',
    valor: '',
    jaContadaNaCasa: false,
  })

  const fechamento = useMemo(
    () => (estado ? fecharMesPj(estado, competencia) : null),
    [estado, competencia],
  )
  const ano = useMemo(
    () => (estado ? acumuladoAnoPj(estado, competencia.slice(0, 4)) : null),
    [estado, competencia],
  )
  const mes = estado ? mesPj(estado, competencia) : { competencia, linhas: [] }
  const recebidoFreelanceMes = freelances
    .filter((f) => f.pago && f.data.slice(0, 7) === competencia)
    .reduce((s, f) => s + (f.recebido || f.valor), 0)

  if (!estado || !fechamento || !ano) {
    return (
      <Card>
        <h3 className="font-display text-lg font-semibold text-ink">Fechamento da empresa (PJ/MEI)</h3>
        <p className="mt-1 text-sm text-ink-secondary">Carregando…</p>
      </Card>
    )
  }

  async function salvar(novoEstado: EstadoPjMei, mensagem?: string) {
    await salvarEstadoPjMei(novoEstado)
    if (mensagem) setAviso(mensagem)
  }

  const perfil = perfilRascunho ?? estado.perfil
  function editarPerfil(campo: keyof PerfilPj, valor: string | number) {
    setPerfilRascunho({ ...perfil, [campo]: valor })
  }
  async function salvarPerfil() {
    await salvar(
      { ...estado!, perfil, atualizadoEm: new Date().toISOString() },
      'Perfil da empresa salvo.',
    )
  }

  async function adicionarLinha() {
    if (!nova.descricao.trim() || num(nova.valor) <= 0) {
      setAviso('Preencha descrição e valor da linha da empresa.')
      return
    }
    const linha: LinhaPj = {
      id: `pj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tipo: nova.tipo,
      descricao: nova.descricao.trim(),
      valor: num(nova.valor),
      jaContadaNaCasa: nova.jaContadaNaCasa,
    }
    await salvar(
      upsertLinhaPj(estado!, competencia, linha),
      'Linha da empresa salva. Nenhum lançamento da casa foi criado.',
    )
    setNova({ ...nova, descricao: '', valor: '', jaContadaNaCasa: false })
  }

  async function trazerFreelanceDoMes() {
    if (recebidoFreelanceMes <= 0) return
    const id = `pj-freelance-${competencia}`
    await salvar(
      upsertLinhaPj(estado!, competencia, {
        id,
        tipo: 'receita',
        descricao: 'Serviços já registrados no app (freelance recebido)',
        valor: recebidoFreelanceMes,
        jaContadaNaCasa: true,
      }),
      'Receita do freelance trazida como já contada na casa: entra no resultado da empresa sem somar de novo no orçamento.',
    )
  }

  async function lancarDasPadrao() {
    const valor = estado!.perfil.dasMensalPadrao
    if (valor <= 0) {
      setAviso('Informe primeiro o DAS mensal padrão no perfil da empresa.')
      return
    }
    await salvar(
      upsertLinhaPj(estado!, competencia, {
        id: `pj-das-${competencia}`,
        tipo: 'das',
        descricao: `DAS de ${formatMesAno(competencia)}`,
        valor,
        jaContadaNaCasa: false,
      }),
      'DAS do mês lançado no fechamento da empresa (uma vez só).',
    )
  }

  return (
    <Card>
      <h3 className="font-display text-lg font-semibold text-ink">
        Fechamento da empresa (PJ/MEI) — {formatMesAno(competencia)}
      </h3>
      <p className="mt-1 text-sm text-ink-secondary">
        Quanto a empresa faturou, custou, pagou de imposto/DAS, quanto você retirou e quanto sobrou nela — separado do dinheiro da casa, sem conectar conta comercial. Linha marcada “já contada na casa” não soma de novo no orçamento.
      </p>
      {aviso && (
        <p className="mt-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm font-medium text-ink" role="status">
          {aviso}
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
        {(
          [
            ['Receita da empresa', fechamento.receitaBruta],
            ['Custos + impostos + DAS', fechamento.custos + fechamento.impostos + fechamento.das],
            ['Resultado antes da retirada', fechamento.resultadoAntesRetirada],
            ['Sobra na empresa', fechamento.sobraNaEmpresa],
          ] as const
        ).map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-2xl bg-surface-2 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{rotulo}</p>
            <p className="numero-grande text-xl font-extrabold tabular-nums text-ink">{formatBRL(valor)}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-secondary">
        Retirada/pró-labore: <strong className="text-ink">{formatBRL(fechamento.proLabore)}</strong>
        {' · '}extra real para a casa (retirada ainda não lançada lá):{' '}
        <strong className="text-ink">{formatBRL(fechamento.extraParaCasa)}</strong>
        {fechamento.margemPct != null && <> · margem de {fechamento.margemPct}% sobre a receita</>}
        {' · '}ano: receita {formatBRL(ano.receitaBruta)} em {ano.mesesComReceita} mês(es)
        {ano.pctDoLimiteInformado != null && <> ({ano.pctDoLimiteInformado}% do limite que você informou)</>}
        .
      </p>
      {[...fechamento.alertas, ...ano.alertas].map((alerta) => (
        <p key={alerta} className="mt-2 rounded-2xl bg-[var(--c-warn-soft)] px-3 py-2 text-sm font-medium text-[var(--c-warn)]">
          {alerta}
        </p>
      ))}

      <details className="mt-4 rounded-2xl bg-surface-2 p-3" open={!estado.perfil.nomeEmpresa}>
        <summary className="cursor-pointer text-sm font-semibold text-ink">
          Perfil da empresa{estado.perfil.nomeEmpresa ? ` — ${estado.perfil.nomeEmpresa}` : ''}
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <Label>Nome da empresa</Label>
            <Input
              value={perfil.nomeEmpresa}
              onChange={(e) => editarPerfil('nomeEmpresa', e.target.value)}
              placeholder="Ex.: Minha empresa MEI"
            />
          </div>
          <div>
            <Label>Regime</Label>
            <Select
              value={perfil.regime}
              onChange={(e) => editarPerfil('regime', e.target.value as RegimePj)}
            >
              {Object.entries(ROTULO_REGIME_PJ).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Atividade</Label>
            <Input
              value={perfil.atividade}
              onChange={(e) => editarPerfil('atividade', e.target.value)}
              placeholder="Ex.: serviços, comércio…"
            />
          </div>
          <div>
            <Label>DAS mensal padrão (R$)</Label>
            <Input
              inputMode="decimal"
              value={String(perfil.dasMensalPadrao || '')}
              onChange={(e) => editarPerfil('dasMensalPadrao', num(e.target.value))}
              placeholder="Valor do seu boleto"
            />
          </div>
          <div>
            <Label>Dia de vencimento do DAS</Label>
            <Input
              inputMode="numeric"
              value={String(perfil.diaVencimentoDas)}
              onChange={(e) =>
                editarPerfil('diaVencimentoDas', Math.max(1, Math.min(31, num(e.target.value) || 20)))
              }
            />
          </div>
          <div>
            <Label>Limite anual que você quer acompanhar (R$)</Label>
            <Input
              inputMode="decimal"
              value={String(perfil.limiteAnualInformado || '')}
              onChange={(e) => editarPerfil('limiteAnualInformado', num(e.target.value))}
              placeholder="0 = não acompanhar"
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          O app não afirma valor oficial de DAS nem de limite: use o do seu boleto/portal do empreendedor e confira com um contador se estiver perto do limite. Não informe CNPJ aqui — não precisa.
        </p>
        <Button variant="secondary" className="mt-3" onClick={salvarPerfil}>
          Salvar perfil da empresa
        </Button>
      </details>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={trazerFreelanceDoMes} disabled={recebidoFreelanceMes <= 0}>
          Trazer freelance recebido do mês ({formatBRL(recebidoFreelanceMes)}) sem duplicar
        </Button>
        {estado.perfil.regime === 'mei' && (
          <Button variant="secondary" onClick={lancarDasPadrao}>
            Lançar DAS padrão do mês
          </Button>
        )}
      </div>

      {mes.linhas.length === 0 ? (
        <p className="mt-3 text-sm text-ink-secondary">
          Nenhuma linha da empresa neste mês. Traga o freelance recebido, lance o DAS e adicione custos/receitas que só existem na empresa.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-hairline">
          {mes.linhas.map((linha) => (
            <li key={linha.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                  {linha.descricao}
                  <Selo tom="neutro">{ROTULO_TIPO_LINHA_PJ[linha.tipo]}</Selo>
                  {linha.jaContadaNaCasa && <Selo tom="good">já contada na casa</Selo>}
                </p>
              </div>
              <strong className="tabular-nums text-ink">{formatBRL(linha.valor)}</strong>
              <Button
                variant="secondary"
                onClick={() =>
                  void salvar(
                    removerLinhaPj(estado, competencia, linha.id),
                    'Linha removida do fechamento da empresa.',
                  )
                }
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <Label>Tipo</Label>
          <Select
            value={nova.tipo}
            onChange={(e) => setNova({ ...nova, tipo: e.target.value as TipoLinhaPj })}
          >
            {Object.entries(ROTULO_TIPO_LINHA_PJ).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Descrição</Label>
          <Input
            value={nova.descricao}
            onChange={(e) => setNova({ ...nova, descricao: e.target.value })}
            placeholder="Ex.: material, DAS, retirada…"
          />
        </div>
        <div>
          <Label>Valor (R$)</Label>
          <Input
            inputMode="decimal"
            value={nova.valor}
            onChange={(e) => setNova({ ...nova, valor: e.target.value })}
          />
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={nova.jaContadaNaCasa}
            onChange={(e) => setNova({ ...nova, jaContadaNaCasa: e.target.checked })}
          />
          Já contada na casa (não somar de novo)
        </label>
      </div>
      <Button className="mt-3" onClick={adicionarLinha}>
        Adicionar linha da empresa
      </Button>
    </Card>
  )
}
