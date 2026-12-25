import { useMemo, useState } from 'react'
import clsx from 'clsx'
import {
  excluirRegistroConsultor,
  salvarTarefaConsultor,
  type TarefaConsultor,
  type VinculoConsultor,
} from '../../cloud/consultor'
import { Button, Card, Label, Select } from '../../components/ui'
import { EstadoVazio, Selo } from '../nova/comum'
import type { ContextoConsultor, Urgencia } from './tipos'
import {
  BotaoTexto,
  CampoArea,
  CampoData,
  CampoTexto,
  ErroFormulario,
  Folha,
  FolhaConfirmar,
  PESO_URGENCIA,
  SeloUrgencia,
  TituloSecao,
  formatarData,
  hojeISO,
  mensagemErro,
  somarDias,
} from './comum'

interface AlertaNaFila {
  vinculo: VinculoConsultor
  chave: string
  titulo: string
  descricao: string
  urgencia: Urgencia
}

const PRAZO_POR_URGENCIA: Record<Urgencia, number> = { alta: 2, media: 7, baixa: 14 }

function FolhaTarefa({
  vinculos,
  editando,
  fechar,
  aoSalvar,
}: {
  vinculos: VinculoConsultor[]
  editando?: TarefaConsultor
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [titulo, setTitulo] = useState(editando?.titulo ?? '')
  const [descricao, setDescricao] = useState(editando?.descricao ?? '')
  const [vinculoId, setVinculoId] = useState(editando?.vinculoId ?? '')
  const [prazo, setPrazo] = useState(editando?.prazo?.slice(0, 10) ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro(null)
    if (!titulo.trim()) return setErro('Escreva o que precisa ser feito.')
    setSalvando(true)
    try {
      await salvarTarefaConsultor({
        id: editando?.id,
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        vinculoId: vinculoId || null,
        prazo: prazo || null,
        status: editando?.status ?? 'aberta',
        origem: editando?.origem ?? 'manual',
        alertaChave: editando?.alertaChave ?? null,
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar tarefa' : 'Nova tarefa'} fechar={fechar}>
      <div className="grid gap-3">
        <CampoTexto
          rotulo="O que fazer"
          valor={titulo}
          aoMudar={setTitulo}
          placeholder="Ex.: Ligar para a Família Silva sobre o cartão"
        />
        <CampoArea
          rotulo="Detalhes (opcional)"
          valor={descricao}
          aoMudar={setDescricao}
          placeholder="O que você quer lembrar quando for fazer"
        />
        <div>
          <Label>Família (opcional)</Label>
          <Select value={vinculoId} onChange={(e) => setVinculoId(e.target.value)}>
            <option value="">Geral, sem família</option>
            {vinculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nomeFamilia}
              </option>
            ))}
          </Select>
        </div>
        <CampoData rotulo="Prazo (opcional)" valor={prazo} aoMudar={setPrazo} />
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Salvando…' : 'Salvar tarefa'}
        </Button>
      </div>
    </Folha>
  )
}

export function AbaFila({ dados, analises, recarregar, abrirFicha }: ContextoConsultor) {
  const [criando, setCriando] = useState(false)
  const [editando, setEditando] = useState<TarefaConsultor | null>(null)
  const [excluindo, setExcluindo] = useState<TarefaConsultor | null>(null)
  const [virandoChave, setVirandoChave] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const ativas = dados.vinculos.filter((v) => v.status === 'ativo')
  const nomeFamilia = (vinculoId: string | null) =>
    vinculoId ? (dados.vinculos.find((v) => v.id === vinculoId)?.nomeFamilia ?? 'Família') : null

  const alertas = useMemo<AlertaNaFila[]>(() => {
    const lista: AlertaNaFila[] = []
    for (const vinculo of ativas) {
      const estado = analises[vinculo.id]
      if (estado?.estado !== 'ok') continue
      for (const alerta of estado.analise.alertas) {
        lista.push({ vinculo, ...alerta })
      }
    }
    return lista.sort((a, b) => PESO_URGENCIA[a.urgencia] - PESO_URGENCIA[b.urgencia])
    // ativas deriva de dados; analises muda quando cada família termina de ler
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados.vinculos, analises])

  const algumaCarregando = ativas.some((v) => analises[v.id]?.estado === 'carregando')
  const tarefasAbertas = dados.tarefas
    .filter((t) => t.status !== 'concluida')
    .sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999'))
  const tarefasConcluidas = dados.tarefas.filter((t) => t.status === 'concluida')

  function jaVirouTarefa(alerta: AlertaNaFila): boolean {
    return dados.tarefas.some(
      (t) =>
        t.status !== 'concluida' &&
        t.alertaChave === alerta.chave &&
        t.vinculoId === alerta.vinculo.id,
    )
  }

  async function virarTarefa(alerta: AlertaNaFila) {
    if (jaVirouTarefa(alerta)) return
    setErro(null)
    setVirandoChave(`${alerta.vinculo.id}:${alerta.chave}`)
    try {
      await salvarTarefaConsultor({
        vinculoId: alerta.vinculo.id,
        titulo: `${alerta.vinculo.nomeFamilia}: ${alerta.titulo}`,
        descricao: alerta.descricao,
        prazo: somarDias(hojeISO(), PRAZO_POR_URGENCIA[alerta.urgencia]),
        status: 'aberta',
        origem: 'alerta',
        alertaChave: alerta.chave,
      })
      await recarregar()
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setVirandoChave(null)
    }
  }

  async function mudarTarefa(tarefa: TarefaConsultor, mudanca: Partial<TarefaConsultor>) {
    setErro(null)
    try {
      await salvarTarefaConsultor({ ...tarefa, ...mudanca })
      await recarregar()
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }

  return (
    <div className="grid gap-4">
      <ErroFormulario erro={erro} />

      <Card>
        <TituloSecao>Alertas das famílias</TituloSecao>
        <p className="-mt-2 mb-3 text-sm text-ink-secondary">
          O que pede atenção agora, do mais urgente para o menos. Transforme em tarefa para não
          perder de vista.
        </p>
        {alertas.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            {algumaCarregando
              ? 'Lendo os dados das famílias…'
              : ativas.length === 0
                ? 'Nenhuma família ativa ainda. Os alertas aparecem aqui quando uma família aceitar seu convite.'
                : 'Nenhum alerta no momento. Carteira tranquila.'}
          </p>
        ) : (
          <ul className="grid gap-2">
            {alertas.map((alerta) => {
              const chave = `${alerta.vinculo.id}:${alerta.chave}`
              const jaVirou = jaVirouTarefa(alerta)
              return (
                <li
                  key={chave}
                  className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-2xl bg-surface-2/70 px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">
                      {alerta.titulo}{' '}
                      <BotaoTexto onClick={() => abrirFicha(alerta.vinculo.id)}>
                        {alerta.vinculo.nomeFamilia}
                      </BotaoTexto>
                    </p>
                    {alerta.descricao && (
                      <p className="mt-0.5 text-sm text-ink-secondary">{alerta.descricao}</p>
                    )}
                  </div>
                  <SeloUrgencia urgencia={alerta.urgencia} />
                  <Button
                    variant="secondary"
                    disabled={jaVirou || virandoChave === chave}
                    onClick={() => virarTarefa(alerta)}
                    className="px-3 py-1.5 text-xs"
                  >
                    {jaVirou ? 'Já virou tarefa' : virandoChave === chave ? 'Criando…' : 'Virar tarefa'}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card>
        <TituloSecao
          acao={
            <Button variant="secondary" onClick={() => setCriando(true)} className="px-3 py-1.5 text-xs">
              Nova tarefa
            </Button>
          }
        >
          Suas tarefas ({tarefasAbertas.length})
        </TituloSecao>
        {tarefasAbertas.length === 0 ? (
          <EstadoVazio
            titulo="Nada pendente"
            texto="Crie uma tarefa manual ou transforme um alerta acima em tarefa."
          />
        ) : (
          <ul className="divide-y divide-hairline">
            {tarefasAbertas.map((tarefa) => {
              const atrasada = tarefa.prazo != null && tarefa.prazo.slice(0, 10) < hojeISO()
              const familia = nomeFamilia(tarefa.vinculoId)
              return (
                <li key={tarefa.id} className="py-3">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{tarefa.titulo}</p>
                      {tarefa.descricao && (
                        <p className="mt-0.5 text-sm text-ink-secondary">{tarefa.descricao}</p>
                      )}
                      <p className={clsx('mt-0.5 text-xs', atrasada ? 'font-semibold text-[var(--c-bad)]' : 'text-ink-muted')}>
                        {familia ? `${familia} · ` : ''}
                        {tarefa.prazo
                          ? atrasada
                            ? `Prazo passou: ${formatarData(tarefa.prazo)}`
                            : `Prazo: ${formatarData(tarefa.prazo)}`
                          : 'Sem prazo'}
                      </p>
                    </div>
                    {tarefa.status === 'adiada' && <Selo tom="warn">Adiada</Selo>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    <BotaoTexto onClick={() => mudarTarefa(tarefa, { status: 'concluida' })}>
                      Concluir
                    </BotaoTexto>
                    {tarefa.status === 'adiada' ? (
                      <BotaoTexto onClick={() => mudarTarefa(tarefa, { status: 'aberta' })}>
                        Retomar
                      </BotaoTexto>
                    ) : (
                      <BotaoTexto
                        onClick={() =>
                          mudarTarefa(tarefa, {
                            status: 'adiada',
                            prazo: somarDias(
                              tarefa.prazo && tarefa.prazo.slice(0, 10) > hojeISO()
                                ? tarefa.prazo
                                : hojeISO(),
                              7,
                            ),
                          })
                        }
                      >
                        Adiar 7 dias
                      </BotaoTexto>
                    )}
                    <BotaoTexto onClick={() => setEditando(tarefa)}>Editar</BotaoTexto>
                    <BotaoTexto perigo onClick={() => setExcluindo(tarefa)}>
                      Excluir
                    </BotaoTexto>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {tarefasConcluidas.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-ink-secondary">
              Concluídas ({tarefasConcluidas.length})
            </summary>
            <ul className="mt-2 divide-y divide-hairline">
              {tarefasConcluidas.map((tarefa) => (
                <li key={tarefa.id} className="flex flex-wrap items-center gap-x-3 py-2">
                  <p className="min-w-0 flex-1 text-sm text-ink-muted line-through">{tarefa.titulo}</p>
                  <BotaoTexto onClick={() => mudarTarefa(tarefa, { status: 'aberta' })}>
                    Reabrir
                  </BotaoTexto>
                  <BotaoTexto perigo onClick={() => setExcluindo(tarefa)}>
                    Excluir
                  </BotaoTexto>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      {criando && (
        <FolhaTarefa vinculos={ativas} fechar={() => setCriando(false)} aoSalvar={recarregar} />
      )}
      {editando && (
        <FolhaTarefa
          vinculos={ativas}
          editando={editando}
          fechar={() => setEditando(null)}
          aoSalvar={recarregar}
        />
      )}
      {excluindo && (
        <FolhaConfirmar
          titulo="Excluir tarefa?"
          texto={`"${excluindo.titulo}" sai da sua fila.`}
          rotuloConfirmar="Excluir"
          fechar={() => setExcluindo(null)}
          aoConfirmar={async () => {
            await excluirRegistroConsultor('tarefa', excluindo.id)
            await recarregar()
          }}
        />
      )}
    </div>
  )
}
