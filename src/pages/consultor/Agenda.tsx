import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Card, Label, Select } from '../../components/ui'
import type { ReuniaoConsultor } from '../../cloud/consultor'
import {
  buscarPainelPro,
  salvarReuniaoPro,
  type Interessado,
  type ReuniaoPro,
} from '../../cloud/consultorPro'
import { avisosAgenda, linkVideoValido } from '../../domain/consultorPro'
import { EstadoVazio, Selo } from '../nova/comum'
import type { ContextoConsultor } from './tipos'
import {
  AjudaSecao,
  BotaoTexto,
  CampoArea,
  CampoData,
  CampoTexto,
  ErroFormulario,
  Folha,
  TituloSecao,
  formatarQuando,
  mensagemErro,
} from './comum'

const ROTULO_CONFIRMACAO = {
  pendente: 'Esperando a família confirmar',
  confirmada: 'Família confirmou',
  recusada: 'Família disse que não pode',
} as const

export function SeloConfirmacao({ confirmacao }: { confirmacao: ReuniaoPro['confirmacao'] }) {
  return (
    <Selo tom={confirmacao === 'confirmada' ? 'good' : confirmacao === 'recusada' ? 'bad' : 'warn'}>
      {ROTULO_CONFIRMACAO[confirmacao]}
    </Selo>
  )
}

export function FolhaReuniaoPro({
  vinculos,
  vinculoFixo,
  editando,
  linkAtual,
  fechar,
  aoSalvar,
}: {
  vinculos: { id: string; nomeFamilia: string }[]
  vinculoFixo?: string
  editando?: ReuniaoConsultor
  linkAtual?: string
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [vinculoId, setVinculoId] = useState(editando?.vinculoId ?? vinculoFixo ?? '')
  const [quando, setQuando] = useState(editando?.quando.slice(0, 16) ?? '')
  const [pauta, setPauta] = useState(editando?.pauta ?? '')
  const [decisoes, setDecisoes] = useState(editando?.decisoes ?? '')
  const [proximaData, setProximaData] = useState(editando?.proximaData?.slice(0, 10) ?? '')
  const [status, setStatus] = useState<ReuniaoConsultor['status']>(editando?.status ?? 'agendada')
  const [linkVideo, setLinkVideo] = useState(linkAtual ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro(null)
    if (!vinculoId) return setErro('Escolha a família.')
    if (!quando) return setErro('Informe o dia e a hora da reunião.')
    if (!linkVideoValido(linkVideo)) {
      return setErro('O link de vídeo precisa começar com https:// (cole o link da chamada).')
    }
    setSalvando(true)
    try {
      await salvarReuniaoPro({
        id: editando?.id,
        vinculoId,
        quando: new Date(quando).toISOString(),
        pauta: pauta.trim(),
        decisoes: decisoes.trim(),
        proximaData: proximaData || null,
        status,
        linkVideo: linkVideo.trim(),
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar reunião' : 'Agendar reunião'} fechar={fechar}>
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
          <Label>Dia e hora</Label>
          <input
            type="datetime-local"
            value={quando}
            onChange={(e) => setQuando(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
          />
          <p className="mt-1 text-xs text-ink-muted">
            A família vê a reunião no app dela e confirma (ou diz que não pode). Se você mudar o
            horário, a confirmação volta a ficar pendente.
          </p>
        </div>
        <CampoTexto
          rotulo="Link da chamada de vídeo (opcional)"
          valor={linkVideo}
          aoMudar={setLinkVideo}
          placeholder="https://meet.google.com/…"
          ajuda="Cole o link do Meet, Zoom ou Teams. A família entra por ele no dia."
        />
        <CampoArea
          rotulo="Pauta"
          valor={pauta}
          aoMudar={setPauta}
          placeholder="O que vocês vão conversar"
        />
        <CampoArea
          rotulo="Decisões (preencha depois da reunião)"
          valor={decisoes}
          aoMudar={setDecisoes}
          placeholder="O que ficou combinado"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoData rotulo="Próxima reunião (opcional)" valor={proximaData} aoMudar={setProximaData} />
          <div>
            <Label>Situação</Label>
            <Select value={status} onChange={(e) => setStatus(e.target.value as ReuniaoConsultor['status'])}>
              <option value="agendada">Agendada</option>
              <option value="realizada">Realizada</option>
              <option value="cancelada">Cancelada</option>
            </Select>
          </div>
        </div>
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Salvando…' : 'Salvar reunião'}
        </Button>
      </div>
    </Folha>
  )
}

/**
 * Agenda do consultor: próxima reunião em destaque, confirmação da
 * família, link de vídeo e diagnósticos gratuitos dos interessados.
 * Lembrete: aviso dentro do app ao abrir o painel — o push atual só
 * cobre vencimentos (Edge Function avisos-vencimento); dito na tela.
 */
export function AbaAgenda({ dados, recarregar, abrirFicha }: ContextoConsultor) {
  const [reunioesPro, setReunioesPro] = useState<ReuniaoPro[]>([])
  const [interessados, setInteressados] = useState<Interessado[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [agendando, setAgendando] = useState(false)
  const [editando, setEditando] = useState<ReuniaoConsultor | null>(null)

  const recarregarPro = useCallback(async () => {
    const painel = await buscarPainelPro()
    setReunioesPro(painel.reunioes)
    setInteressados(painel.interessados)
  }, [])

  useEffect(() => {
    let vivo = true
    buscarPainelPro()
      .then((painel) => {
        if (!vivo) return
        setReunioesPro(painel.reunioes)
        setInteressados(painel.interessados)
      })
      .catch((e) => {
        if (vivo) setErro(mensagemErro(e))
      })
    return () => {
      vivo = false
    }
  }, [])

  const proPorId = useMemo(() => new Map(reunioesPro.map((r) => [r.id, r])), [reunioesPro])
  const nomeFamilia = (vinculoId: string) =>
    dados.vinculos.find((v) => v.id === vinculoId)?.nomeFamilia ?? 'Família'
  const ativas = dados.vinculos.filter((v) => v.status === 'ativo')

  const comConfirmacao = dados.reunioes.map((r) => ({
    ...r,
    confirmacao: proPorId.get(r.id)?.confirmacao ?? ('pendente' as const),
    linkVideo: proPorId.get(r.id)?.linkVideo ?? '',
  }))
  const avisos = avisosAgenda(comConfirmacao, new Date().toISOString())
  const futuras = comConfirmacao
    .filter((r) => r.status === 'agendada' && r.quando >= new Date().toISOString())
    .sort((a, b) => a.quando.localeCompare(b.quando))
  const passadas = comConfirmacao
    .filter((r) => r.status !== 'agendada' || r.quando < new Date().toISOString())
    .sort((a, b) => b.quando.localeCompare(a.quando))
    .slice(0, 10)
  const diagnosticos = interessados
    .filter((i) => i.diagnosticoEm && i.etapa !== 'perdido' && i.etapa !== 'cliente')
    .sort((a, b) => (a.diagnosticoEm ?? '').localeCompare(b.diagnosticoEm ?? ''))

  async function aoSalvar() {
    await recarregar()
    await recarregarPro()
  }

  return (
    <div className="grid gap-4">
      <Card className="hero-relatorio animar-subir" data-tom={avisos.emBreve.length ? 'warn' : 'good'}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink-secondary">Próxima reunião</p>
            {avisos.proxima ? (
              <>
                <p className="numero-grande mt-1 text-3xl font-extrabold text-ink sm:text-4xl">
                  {formatarQuando(avisos.proxima.quando)}
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  {nomeFamilia(avisos.proxima.vinculoId)}
                  {avisos.emBreve.length > 0 ? ' · é nas próximas 24 horas' : ''}
                  {avisos.esperandoConfirmacao.length > 0
                    ? ` · ${avisos.esperandoConfirmacao.length} reunião(ões) esperando a família confirmar`
                    : ''}
                  .
                </p>
              </>
            ) : (
              <>
                <p className="numero-grande mt-1 text-3xl font-extrabold text-ink">Nenhuma marcada</p>
                <p className="mt-1 text-sm text-ink-secondary">
                  Agende com uma família: ela confirma no app dela e entra pelo link de vídeo.
                </p>
              </>
            )}
          </div>
          <AjudaSecao titulo="Agenda">
            A família confirma a reunião em Configurações &gt; Meu consultor. O lembrete, por
            enquanto, é este aviso ao abrir o painel: a notificação no celular (push) hoje só
            cobre vencimentos de contas, ainda não reuniões. Se a reunião é importante, vale
            confirmar também pelo WhatsApp.
          </AjudaSecao>
        </div>
        <div className="mt-4">
          <Button onClick={() => setAgendando(true)} disabled={ativas.length === 0}>
            Agendar reunião
          </Button>
        </div>
      </Card>

      <ErroFormulario erro={erro} />

      {diagnosticos.length > 0 && (
        <Card>
          <TituloSecao>Diagnósticos gratuitos marcados</TituloSecao>
          <ul className="divide-y divide-hairline">
            {diagnosticos.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{i.nome}</p>
                  <p className="text-xs text-ink-secondary">
                    {formatarQuando(i.diagnosticoEm)} · veio de {i.origem.toLocaleLowerCase('pt-BR')}
                    {i.contato ? ` · ${i.contato}` : ''}
                  </p>
                </div>
                <Selo tom="warn">Diagnóstico</Selo>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {futuras.length === 0 && passadas.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma reunião ainda"
          texto="Agende a primeira com uma família da carteira. Ela vê o dia, a pauta e o link de vídeo no app dela, e confirma com um toque."
          acao={
            ativas.length > 0 ? (
              <Button onClick={() => setAgendando(true)}>Agendar reunião</Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {futuras.length > 0 && (
            <Card>
              <TituloSecao>Próximas reuniões</TituloSecao>
              <ul className="divide-y divide-hairline">
                {futuras.map((r) => (
                  <li key={r.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-ink">
                          {formatarQuando(r.quando)} · {nomeFamilia(r.vinculoId)}
                        </p>
                        {r.pauta && <p className="text-sm text-ink-secondary">{r.pauta}</p>}
                      </div>
                      <SeloConfirmacao confirmacao={r.confirmacao} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                      {r.linkVideo && (
                        <a
                          href={r.linkVideo}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-accent hover:underline"
                        >
                          Entrar na chamada
                        </a>
                      )}
                      <BotaoTexto onClick={() => abrirFicha(r.vinculoId)}>Abrir ficha</BotaoTexto>
                      <BotaoTexto onClick={() => setEditando(r)}>Editar</BotaoTexto>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {passadas.length > 0 && (
            <Card>
              <TituloSecao>Histórico recente</TituloSecao>
              <ul className="divide-y divide-hairline">
                {passadas.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {formatarQuando(r.quando)} · {nomeFamilia(r.vinculoId)}
                      </p>
                      {r.decisoes && <p className="text-xs text-ink-secondary">Decidido: {r.decisoes}</p>}
                    </div>
                    <Selo tom={r.status === 'realizada' ? 'good' : 'neutro'}>
                      {r.status === 'realizada' ? 'Realizada' : r.status === 'cancelada' ? 'Cancelada' : 'Passou'}
                    </Selo>
                    <BotaoTexto onClick={() => setEditando(r)}>Editar</BotaoTexto>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {agendando && (
        <FolhaReuniaoPro
          vinculos={ativas}
          fechar={() => setAgendando(false)}
          aoSalvar={aoSalvar}
        />
      )}
      {editando && (
        <FolhaReuniaoPro
          vinculos={ativas}
          vinculoFixo={editando.vinculoId}
          editando={editando}
          linkAtual={proPorId.get(editando.id)?.linkVideo ?? ''}
          fechar={() => setEditando(null)}
          aoSalvar={aoSalvar}
        />
      )}
    </div>
  )
}
