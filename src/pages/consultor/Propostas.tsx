import { useCallback, useEffect, useState } from 'react'
import { Button, Card, Label, Select } from '../../components/ui'
import {
  buscarPainelPro,
  excluirPro,
  gerarCobrancas,
  salvarProposta,
  type PropostaConsultor,
} from '../../cloud/consultorPro'
import {
  ROTULO_PERIODICIDADE,
  ROTULO_STATUS_PROPOSTA,
  proximasCobrancas,
  type Periodicidade,
} from '../../domain/consultorPro'
import { Selo } from '../nova/comum'
import type { ContextoConsultor } from './tipos'
import {
  AjudaSecao,
  BotaoTexto,
  CampoArea,
  CampoTexto,
  CampoValor,
  ErroFormulario,
  Folha,
  FolhaConfirmar,
  TituloSecao,
  formatarCompetencia,
  formatarData,
  formatBRL,
  hojeISO,
  mensagemErro,
  parseValor,
  valorParaTexto,
} from './comum'

const TOM_STATUS: Record<PropostaConsultor['status'], 'good' | 'warn' | 'bad' | 'neutro'> = {
  rascunho: 'neutro',
  enviada: 'warn',
  aceita: 'good',
  recusada: 'bad',
  cancelada: 'neutro',
}

function FolhaProposta({
  vinculos,
  editando,
  escopoPadrao,
  fechar,
  aoSalvar,
}: {
  vinculos: { id: string; nomeFamilia: string; honorarioMensal: number | null }[]
  editando?: PropostaConsultor
  escopoPadrao: string
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [vinculoId, setVinculoId] = useState(editando?.vinculoId ?? '')
  const [escopo, setEscopo] = useState(editando?.escopo ?? escopoPadrao)
  const [valor, setValor] = useState(valorParaTexto(editando?.valor))
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>(editando?.periodicidade ?? 'mensal')
  const [dia, setDia] = useState(String(editando?.diaVencimento ?? 10))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar(status: 'rascunho' | 'enviada') {
    setErro(null)
    if (!vinculoId) return setErro('Escolha a família.')
    if (!escopo.trim()) return setErro('Escreva o escopo: o que está incluído no serviço.')
    const numero = parseValor(valor)
    if (numero == null || numero <= 0) return setErro('Informe um valor maior que zero.')
    const diaNumero = Number(dia)
    if (!Number.isInteger(diaNumero) || diaNumero < 1 || diaNumero > 28) {
      return setErro('O dia do vencimento vai de 1 a 28.')
    }
    setSalvando(true)
    try {
      await salvarProposta({
        id: editando?.id,
        vinculoId,
        escopo: escopo.trim(),
        valor: numero,
        periodicidade,
        diaVencimento: diaNumero,
        status,
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar proposta' : 'Nova proposta'} fechar={fechar} larga>
      <div className="grid gap-3">
        <p className="text-sm text-ink-secondary">
          A família lê a proposta no app dela e aceita (ou recusa) com um toque. O aceite fica
          registrado com data e versão. Se você mudar escopo ou valor depois do aceite, nasce uma
          versão nova e ela precisa aceitar de novo.
        </p>
        {!editando && (
          <div>
            <Label>Família</Label>
            <Select
              value={vinculoId}
              onChange={(e) => {
                setVinculoId(e.target.value)
                const vinculo = vinculos.find((v) => v.id === e.target.value)
                if (vinculo?.honorarioMensal && !valor) setValor(valorParaTexto(vinculo.honorarioMensal))
              }}
            >
              <option value="">Escolha a família</option>
              {vinculos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nomeFamilia}
                </option>
              ))}
            </Select>
          </div>
        )}
        <CampoArea
          rotulo="Escopo do serviço"
          valor={escopo}
          aoMudar={setEscopo}
          placeholder="Ex.: Acompanhamento mensal: orçamento, dívidas, reserva e uma reunião por mês."
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <CampoValor rotulo="Valor" valor={valor} aoMudar={setValor} />
          <div>
            <Label>Periodicidade</Label>
            <Select value={periodicidade} onChange={(e) => setPeriodicidade(e.target.value as Periodicidade)}>
              {(Object.keys(ROTULO_PERIODICIDADE) as Periodicidade[]).map((p) => (
                <option key={p} value={p}>
                  {p === 'unica' ? 'Pagamento único' : ROTULO_PERIODICIDADE[p]}
                </option>
              ))}
            </Select>
          </div>
          <CampoTexto rotulo="Dia do vencimento" valor={dia} aoMudar={setDia} placeholder="10" />
        </div>
        <ErroFormulario erro={erro} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={() => salvar('enviada')} disabled={salvando} className="flex-1 py-3">
            {salvando ? 'Salvando…' : 'Enviar para a família aceitar'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => salvar('rascunho')}
            disabled={salvando}
            className="flex-1 py-3"
          >
            Salvar rascunho
          </Button>
        </div>
      </div>
    </Folha>
  )
}

/**
 * Propostas/contratos no Comercial: escopo, valor, periodicidade,
 * aceite registrado da família e cobrança recorrente manual (um toque
 * gera as próximas competências nos honorários, sem duplicar).
 */
export function SecaoPropostas({ dados, recarregar }: ContextoConsultor) {
  const [propostas, setPropostas] = useState<PropostaConsultor[] | null>(null)
  const [escopoPadrao, setEscopoPadrao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [folha, setFolha] = useState<
    | { tipo: 'nova' }
    | { tipo: 'editar'; proposta: PropostaConsultor }
    | { tipo: 'excluir'; proposta: PropostaConsultor }
    | null
  >(null)
  const [gerando, setGerando] = useState<string | null>(null)

  const recarregarPro = useCallback(async () => {
    const painel = await buscarPainelPro()
    setPropostas(painel.propostas)
    setEscopoPadrao(painel.perfil.escopo)
  }, [])

  useEffect(() => {
    let vivo = true
    buscarPainelPro()
      .then((painel) => {
        if (!vivo) return
        setPropostas(painel.propostas)
        setEscopoPadrao(painel.perfil.escopo)
      })
      .catch((e) => {
        if (vivo) setErro(mensagemErro(e))
      })
    return () => {
      vivo = false
    }
  }, [])

  const ativas = dados.vinculos.filter((v) => v.status === 'ativo')
  const nomeFamilia = (vinculoId: string) =>
    dados.vinculos.find((v) => v.id === vinculoId)?.nomeFamilia ?? 'Família'

  async function gerar(proposta: PropostaConsultor) {
    setErro(null)
    setAviso(null)
    setGerando(proposta.id)
    try {
      const criadas = await gerarCobrancas(proposta.id, 3)
      await recarregar()
      setAviso(
        criadas > 0
          ? `${criadas} cobrança(s) gerada(s) para ${nomeFamilia(proposta.vinculoId)} nos honorários abaixo. Confira vencimento e valor antes de cobrar.`
          : 'Nada novo para gerar: as próximas competências já têm honorário lançado.',
      )
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setGerando(null)
    }
  }

  return (
    <Card>
      <TituloSecao
        acao={
          <div className="flex items-center gap-2">
            <AjudaSecao titulo="Propostas">
              A proposta é o contrato simples com a família: escopo, valor e periodicidade. Ela
              aceita no app dela e o aceite fica registrado com data e versão. Depois do aceite,
              &ldquo;Gerar cobranças&rdquo; lança as próximas competências nos honorários — manual,
              com um toque, sem duplicar mês já lançado. Nada cobra sozinho.
            </AjudaSecao>
            <Button
              variant="secondary"
              className="px-3 py-1.5 text-xs"
              disabled={ativas.length === 0}
              onClick={() => setFolha({ tipo: 'nova' })}
            >
              Nova proposta
            </Button>
          </div>
        }
      >
        Propostas e contratos
      </TituloSecao>

      <ErroFormulario erro={erro} />
      {aviso && (
        <p className="mb-3 rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-xs font-semibold text-[var(--c-good)]">
          {aviso}
        </p>
      )}

      {propostas === null ? (
        <p className="text-sm text-ink-secondary">Carregando propostas…</p>
      ) : propostas.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          Nenhuma proposta ainda. Crie a primeira para uma família da carteira: ela aceita no app
          dela e as cobranças saem daí, sem você relançar todo mês.
        </p>
      ) : (
        <ul className="divide-y divide-hairline">
          {propostas.map((proposta) => {
            const proximas =
              proposta.status === 'aceita'
                ? proximasCobrancas({
                    periodicidade: proposta.periodicidade,
                    valor: proposta.valor,
                    diaVencimento: proposta.diaVencimento,
                    aPartirDe: hojeISO(),
                    quantidade: 3,
                    competenciasExistentes: dados.honorarios
                      .filter((h) => h.vinculoId === proposta.vinculoId)
                      .map((h) => h.competencia),
                  })
                : []
            return (
              <li key={proposta.id} className="py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">
                      {nomeFamilia(proposta.vinculoId)} · {formatBRL(proposta.valor)}{' '}
                      {ROTULO_PERIODICIDADE[proposta.periodicidade]}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Versão {proposta.versao} · vence dia {proposta.diaVencimento}
                      {proposta.aceitoEm
                        ? ` · aceita em ${formatarData(proposta.aceitoEm)}`
                        : ''}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-secondary">{proposta.escopo}</p>
                    {proposta.status === 'aceita' && (
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {proximas.length > 0
                          ? `Próximas a gerar: ${proximas.map((c) => formatarCompetencia(c.competencia)).join(', ')}.`
                          : 'Próximas competências já lançadas nos honorários.'}
                      </p>
                    )}
                  </div>
                  <Selo tom={TOM_STATUS[proposta.status]}>
                    {ROTULO_STATUS_PROPOSTA[proposta.status]}
                  </Selo>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {proposta.status === 'aceita' && (
                    <BotaoTexto onClick={() => void gerar(proposta)} disabled={gerando === proposta.id}>
                      {gerando === proposta.id ? 'Gerando…' : 'Gerar cobranças (3 próximas)'}
                    </BotaoTexto>
                  )}
                  <BotaoTexto onClick={() => setFolha({ tipo: 'editar', proposta })}>
                    Editar
                  </BotaoTexto>
                  {proposta.status !== 'aceita' && (
                    <BotaoTexto perigo onClick={() => setFolha({ tipo: 'excluir', proposta })}>
                      Excluir
                    </BotaoTexto>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {(folha?.tipo === 'nova' || folha?.tipo === 'editar') && (
        <FolhaProposta
          vinculos={ativas}
          editando={folha.tipo === 'editar' ? folha.proposta : undefined}
          escopoPadrao={escopoPadrao}
          fechar={() => setFolha(null)}
          aoSalvar={recarregarPro}
        />
      )}
      {folha?.tipo === 'excluir' && (
        <FolhaConfirmar
          titulo="Excluir proposta?"
          texto={`A proposta de ${nomeFamilia(folha.proposta.vinculoId)} (${formatBRL(folha.proposta.valor)} ${ROTULO_PERIODICIDADE[folha.proposta.periodicidade]}) sai da lista. Honorários já lançados continuam.`}
          rotuloConfirmar="Excluir"
          fechar={() => setFolha(null)}
          aoConfirmar={async () => {
            await excluirPro('proposta', folha.proposta.id)
            await recarregarPro()
          }}
        />
      )}
    </Card>
  )
}
