import { useMemo, useState } from 'react'
import clsx from 'clsx'
import {
  excluirRegistroConsultor,
  salvarHonorario,
  type Honorario,
  type PerfilConsultor,
  type VinculoConsultor,
} from '../../cloud/consultor'
import { Button, Card, Input, Label, Select } from '../../components/ui'
import { EstadoVazio, Selo } from '../nova/comum'
import type { ContextoConsultor } from './tipos'
import { SecaoPropostas } from './Propostas'
import { gerarReciboHonorarioPdf } from './reciboPdf'
import {
  BotaoTexto,
  CampoData,
  CampoValor,
  ErroFormulario,
  Folha,
  FolhaConfirmar,
  TituloSecao,
  competenciaAtual,
  formatarCompetencia,
  formatarData,
  formatBRL,
  hojeISO,
  mensagemErro,
  parseValor,
  valorParaTexto,
} from './comum'

export function estaAtrasado(h: Honorario): boolean {
  return !h.pagoEm && h.vencimento.slice(0, 10) < hojeISO()
}

/* ---------- formulário de honorário (usado no Comercial e na ficha) ---------- */

export function FolhaHonorario({
  vinculos,
  vinculoFixo,
  editando,
  fechar,
  aoSalvar,
}: {
  vinculos: VinculoConsultor[]
  vinculoFixo?: string
  editando?: Honorario
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [vinculoId, setVinculoId] = useState(editando?.vinculoId ?? vinculoFixo ?? '')
  const [competencia, setCompetencia] = useState(editando?.competencia ?? competenciaAtual())
  const [valor, setValor] = useState(
    editando
      ? valorParaTexto(editando.valor)
      : valorParaTexto(vinculos.find((v) => v.id === vinculoFixo)?.honorarioMensal),
  )
  const [vencimento, setVencimento] = useState(editando?.vencimento.slice(0, 10) ?? hojeISO())
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro(null)
    if (!vinculoId) return setErro('Escolha a família.')
    if (!/^\d{4}-\d{2}$/.test(competencia)) return setErro('Informe o mês do honorário.')
    const numero = parseValor(valor)
    if (numero == null || numero <= 0) return setErro('Informe um valor maior que zero.')
    if (!vencimento) return setErro('Informe o vencimento.')
    setSalvando(true)
    try {
      await salvarHonorario({
        id: editando?.id,
        vinculoId,
        competencia,
        valor: numero,
        vencimento,
        pagoEm: editando?.pagoEm ?? null,
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar honorário' : 'Lançar honorário'} fechar={fechar}>
      <div className="grid gap-3">
        {!vinculoFixo && (
          <div>
            <Label>Família</Label>
            <Select value={vinculoId} onChange={(e) => setVinculoId(e.target.value)}>
              <option value="">Escolha a família</option>
              {vinculos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nomeFamilia}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div>
          <Label>Mês do honorário</Label>
          <Input type="month" value={competencia} onChange={(e) => setCompetencia(e.target.value)} />
        </div>
        <CampoValor rotulo="Valor" valor={valor} aoMudar={setValor} />
        <CampoData rotulo="Vencimento" valor={vencimento} aoMudar={setVencimento} />
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Salvando…' : 'Salvar honorário'}
        </Button>
      </div>
    </Folha>
  )
}

/* ---------- lista de honorários de uma família ---------- */

export function ListaHonorarios({
  honorarios,
  aoMudar,
  perfil,
  nomeFamilia,
}: {
  honorarios: Honorario[]
  aoMudar: () => Promise<void>
  perfil?: PerfilConsultor
  nomeFamilia?: string
}) {
  const [excluindo, setExcluindo] = useState<Honorario | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const ordenados = [...honorarios].sort((a, b) => b.competencia.localeCompare(a.competencia))

  async function alternarPago(h: Honorario) {
    setErro(null)
    try {
      await salvarHonorario({
        id: h.id,
        vinculoId: h.vinculoId,
        competencia: h.competencia,
        valor: h.valor,
        vencimento: h.vencimento,
        pagoEm: h.pagoEm ? null : hojeISO(),
      })
      await aoMudar()
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }

  if (ordenados.length === 0) {
    return <p className="text-sm text-ink-secondary">Nenhum honorário lançado ainda.</p>
  }
  return (
    <div>
      <ErroFormulario erro={erro} />
      <ul className="divide-y divide-hairline">
        {ordenados.map((h) => {
          const atrasado = estaAtrasado(h)
          return (
            <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">
                  {formatarCompetencia(h.competencia)} · {formatBRL(h.valor)}
                </p>
                <p className={clsx('text-xs', atrasado ? 'font-semibold text-[var(--c-bad)]' : 'text-ink-secondary')}>
                  {h.pagoEm
                    ? `Pago em ${formatarData(h.pagoEm)}`
                    : atrasado
                      ? `Atrasado — venceu em ${formatarData(h.vencimento)}`
                      : `Vence em ${formatarData(h.vencimento)}`}
                </p>
              </div>
              {h.pagoEm ? (
                <Selo tom="good">Pago</Selo>
              ) : atrasado ? (
                <Selo tom="bad">Atrasado</Selo>
              ) : (
                <Selo tom="warn">A receber</Selo>
              )}
              <BotaoTexto onClick={() => alternarPago(h)}>
                {h.pagoEm ? 'Desfazer pago' : 'Marcar pago'}
              </BotaoTexto>
              {perfil && nomeFamilia && (
                <BotaoTexto
                  onClick={() => {
                    void gerarReciboHonorarioPdf({ perfil, nomeFamilia, honorario: h }).catch(
                      (e) => setErro(mensagemErro(e)),
                    )
                  }}
                >
                  Recibo PDF
                </BotaoTexto>
              )}
              <BotaoTexto perigo onClick={() => setExcluindo(h)}>
                Excluir
              </BotaoTexto>
            </li>
          )
        })}
      </ul>
      {excluindo && (
        <FolhaConfirmar
          titulo="Excluir honorário?"
          texto={`O honorário de ${formatarCompetencia(excluindo.competencia)} (${formatBRL(excluindo.valor)}) sai da lista. Isso não mexe em nenhum pagamento já feito.`}
          rotuloConfirmar="Excluir"
          fechar={() => setExcluindo(null)}
          aoConfirmar={async () => {
            await excluirRegistroConsultor('honorario', excluindo.id)
            await aoMudar()
          }}
        />
      )}
    </div>
  )
}

/* ---------- aba Comercial ---------- */

export function AbaComercial(contexto: ContextoConsultor) {
  const { dados, recarregar } = contexto
  const [lancando, setLancando] = useState(false)
  const ativas = dados.vinculos.filter((v) => v.status === 'ativo')
  const mes = competenciaAtual()

  const resumo = useMemo(() => {
    const doMes = dados.honorarios.filter((h) => h.competencia === mes)
    return {
      aReceberMes: doMes.filter((h) => !h.pagoEm).reduce((s, h) => s + h.valor, 0),
      recebidoMes: dados.honorarios
        .filter((h) => h.pagoEm?.slice(0, 7) === mes)
        .reduce((s, h) => s + h.valor, 0),
      totalRecebido: dados.honorarios
        .filter((h) => h.pagoEm)
        .reduce((s, h) => s + h.valor, 0),
      atrasados: dados.honorarios.filter(estaAtrasado),
    }
  }, [dados.honorarios, mes])

  const nomeFamilia = (vinculoId: string) =>
    dados.vinculos.find((v) => v.id === vinculoId)?.nomeFamilia ?? 'Família'

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { rotulo: 'Famílias ativas', valor: String(ativas.length) },
          { rotulo: `A receber em ${formatarCompetencia(mes)}`, valor: formatBRL(resumo.aReceberMes) },
          { rotulo: 'Recebido neste mês', valor: formatBRL(resumo.recebidoMes) },
          { rotulo: 'Total já recebido', valor: formatBRL(resumo.totalRecebido) },
        ].map((item) => (
          <Card key={item.rotulo} className="animar-subir p-4">
            <p className="text-xs text-ink-secondary">{item.rotulo}</p>
            <p className="numero-grande mt-1 text-2xl font-extrabold text-ink">{item.valor}</p>
          </Card>
        ))}
      </div>

      {resumo.atrasados.length > 0 && (
        <Card className="border-[var(--c-bad)]/40">
          <TituloSecao>
            Atrasados ({resumo.atrasados.length} ·{' '}
            {formatBRL(resumo.atrasados.reduce((s, h) => s + h.valor, 0))})
          </TituloSecao>
          <ul className="grid gap-1.5 text-sm">
            {resumo.atrasados.map((h) => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2">
                <span className="font-medium text-ink">{nomeFamilia(h.vinculoId)}</span>
                <span className="text-[var(--c-bad)]">
                  {formatBRL(h.valor)} · venceu em {formatarData(h.vencimento)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SecaoPropostas {...contexto} />

      <div className="flex justify-end">
        <Button onClick={() => setLancando(true)} disabled={ativas.length === 0}>
          Lançar honorário
        </Button>
      </div>

      {ativas.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma família ativa ainda"
          texto="Quando uma família aceitar seu convite, você lança os honorários dela aqui e acompanha o que já caiu e o que está atrasado."
        />
      ) : (
        ativas.map((vinculo) => (
          <Card key={vinculo.id}>
            <TituloSecao>{vinculo.nomeFamilia}</TituloSecao>
            {vinculo.honorarioMensal != null && (
              <p className="-mt-2 mb-2 text-xs text-ink-secondary">
                Honorário combinado: {formatBRL(vinculo.honorarioMensal)} por mês.
              </p>
            )}
            <ListaHonorarios
              honorarios={dados.honorarios.filter((h) => h.vinculoId === vinculo.id)}
              aoMudar={recarregar}
              perfil={dados.perfil}
              nomeFamilia={vinculo.nomeFamilia}
            />
          </Card>
        ))
      )}

      {lancando && (
        <FolhaHonorario
          vinculos={ativas}
          fechar={() => setLancando(false)}
          aoSalvar={recarregar}
        />
      )}
    </div>
  )
}
