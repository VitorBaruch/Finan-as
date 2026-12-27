import { useCallback, useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import { Button, Card, Input, Label, Select } from '../../components/ui'
import { BotoesConvite } from '../../components/BotoesConvite'
import { gerarCodigoConsultor } from '../../cloud/consultor'
import { linkConvite, textoConviteConsultor } from '../../cloud/conviteLink'
import {
  buscarPainelPro,
  converterInteressado,
  excluirPro,
  salvarInteressado,
  type Interessado,
} from '../../cloud/consultorPro'
import {
  ETAPAS_INTERESSADO,
  ORIGENS_INTERESSADO,
  ROTULO_ETAPA,
  resumoFunil,
  type EtapaInteressado,
} from '../../domain/consultorPro'
import { EstadoVazio, Selo } from '../nova/comum'
import type { ContextoConsultor } from './tipos'
import {
  AjudaSecao,
  BotaoTexto,
  CampoArea,
  CampoTexto,
  ErroFormulario,
  Folha,
  FolhaConfirmar,
  TituloSecao,
  formatarData,
  formatarQuando,
  mensagemErro,
} from './comum'

const TOM_ETAPA: Record<EtapaInteressado, 'good' | 'warn' | 'bad' | 'neutro'> = {
  novo: 'warn',
  contatado: 'neutro',
  diagnostico: 'warn',
  proposta: 'warn',
  cliente: 'good',
  perdido: 'bad',
}

function FolhaInteressado({
  editando,
  fechar,
  aoSalvar,
}: {
  editando?: Interessado
  fechar: () => void
  aoSalvar: () => Promise<void>
}) {
  const [nome, setNome] = useState(editando?.nome ?? '')
  const [contato, setContato] = useState(editando?.contato ?? '')
  const [origem, setOrigem] = useState(editando?.origem ?? 'Indicação')
  const [etapa, setEtapa] = useState<EtapaInteressado>(editando?.etapa ?? 'novo')
  const [diagnostico, setDiagnostico] = useState(editando?.diagnosticoEm?.slice(0, 16) ?? '')
  const [observacao, setObservacao] = useState(editando?.observacao ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro(null)
    if (!nome.trim()) return setErro('Informe o nome da pessoa ou família.')
    if (etapa === 'diagnostico' && !diagnostico) {
      return setErro('Informe o dia e a hora do diagnóstico gratuito.')
    }
    setSalvando(true)
    try {
      await salvarInteressado({
        id: editando?.id,
        nome: nome.trim(),
        contato: contato.trim(),
        origem,
        etapa,
        diagnosticoEm: diagnostico ? new Date(diagnostico).toISOString() : null,
        observacao: observacao.trim(),
      })
      await aoSalvar()
      fechar()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo={editando ? 'Editar interessado' : 'Novo interessado'} fechar={fechar}>
      <div className="grid gap-3">
        <CampoTexto rotulo="Nome" valor={nome} aoMudar={setNome} placeholder="Ex.: Família Silva" />
        <CampoTexto
          rotulo="Contato (WhatsApp ou e-mail)"
          valor={contato}
          aoMudar={setContato}
          placeholder="(11) 99999-9999"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>De onde veio</Label>
            <Select value={origem} onChange={(e) => setOrigem(e.target.value)}>
              {ORIGENS_INTERESSADO.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
              {!ORIGENS_INTERESSADO.includes(origem as (typeof ORIGENS_INTERESSADO)[number]) && (
                <option value={origem}>{origem}</option>
              )}
            </Select>
          </div>
          <div>
            <Label>Etapa</Label>
            <Select value={etapa} onChange={(e) => setEtapa(e.target.value as EtapaInteressado)}>
              {ETAPAS_INTERESSADO.map((e) => (
                <option key={e} value={e}>
                  {ROTULO_ETAPA[e]}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label>Diagnóstico gratuito (dia e hora)</Label>
          <input
            type="datetime-local"
            value={diagnostico}
            onChange={(e) => setDiagnostico(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
          />
          <p className="mt-1 text-xs text-ink-muted">
            A primeira conversa, sem custo, para entender a situação antes da proposta.
          </p>
        </div>
        <CampoArea
          rotulo="Anotação (só você vê)"
          valor={observacao}
          aoMudar={setObservacao}
          placeholder="Ex.: Quer sair do cartão; marido recebe dia 5."
          linhas={2}
        />
        <ErroFormulario erro={erro} />
        <Button onClick={salvar} disabled={salvando} className="w-full py-3">
          {salvando ? 'Salvando…' : 'Salvar interessado'}
        </Button>
      </div>
    </Folha>
  )
}

function FolhaConverter({
  interessado,
  nomeConsultor,
  nomeEmpresa,
  fechar,
  aoConverter,
}: {
  interessado: Interessado
  nomeConsultor: string
  nomeEmpresa: string
  fechar: () => void
  aoConverter: () => Promise<void>
}) {
  const [codigo, setCodigo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [gerando, setGerando] = useState(false)

  async function gerar() {
    setErro(null)
    setGerando(true)
    try {
      const novoCodigo = gerarCodigoConsultor()
      await converterInteressado(interessado.id, novoCodigo)
      setCodigo(novoCodigo)
      await aoConverter()
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setGerando(false)
    }
  }

  const link = codigo ? linkConvite('consultor', codigo) : ''
  return (
    <Folha titulo={`Convidar ${interessado.nome}`} fechar={fechar}>
      {!codigo ? (
        <div className="grid gap-3">
          <p className="text-sm text-ink-secondary">
            Gera o mesmo convite da carteira: a família abre o link, cria a conta e aceita
            escolhendo se você <strong className="text-ink">só vê</strong> ou{' '}
            <strong className="text-ink">também lança</strong>. Quando ela aceitar, ela entra na
            sua carteira e você marca a etapa como cliente aqui.
          </p>
          <ErroFormulario erro={erro} />
          <Button onClick={gerar} disabled={gerando} className="w-full py-3">
            {gerando ? 'Gerando…' : 'Gerar link de convite'}
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-sm text-ink-secondary">
            Link para <strong className="text-ink">{interessado.nome}</strong>. Guarde ou envie
            agora: vale por 7 dias e só pode ser usado uma vez.
          </p>
          <BotoesConvite
            link={link}
            texto={textoConviteConsultor({
              nomeConsultor,
              nomeEmpresa,
              nomeFamilia: interessado.nome,
              link,
            })}
          />
          <p className="text-center text-xs text-ink-muted">
            Código do convite: <span className="font-semibold tracking-widest">{codigo}</span>
          </p>
          <Button variant="secondary" onClick={fechar} className="w-full py-3">
            Pronto
          </Button>
        </div>
      )}
    </Folha>
  )
}

export function AbaCaptacao({ dados, recarregar }: ContextoConsultor) {
  const [interessados, setInteressados] = useState<Interessado[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<'todos' | EtapaInteressado>('todos')
  const [busca, setBusca] = useState('')
  const [folha, setFolha] = useState<
    | { tipo: 'novo' }
    | { tipo: 'editar'; interessado: Interessado }
    | { tipo: 'converter'; interessado: Interessado }
    | { tipo: 'excluir'; interessado: Interessado }
    | null
  >(null)

  const recarregarPro = useCallback(async () => {
    const painel = await buscarPainelPro()
    setInteressados(painel.interessados)
  }, [])

  useEffect(() => {
    let vivo = true
    buscarPainelPro()
      .then((painel) => {
        if (vivo) setInteressados(painel.interessados)
      })
      .catch((e) => {
        if (vivo) setErro(mensagemErro(e))
      })
    return () => {
      vivo = false
    }
  }, [])

  const resumo = useMemo(() => resumoFunil(interessados ?? []), [interessados])
  const visiveis = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR')
    return (interessados ?? []).filter((i) => {
      if (filtro !== 'todos' && i.etapa !== filtro) return false
      if (termo && !`${i.nome} ${i.contato} ${i.origem}`.toLocaleLowerCase('pt-BR').includes(termo)) {
        return false
      }
      return true
    })
  }, [interessados, filtro, busca])

  async function mudarEtapa(interessado: Interessado, etapa: EtapaInteressado) {
    setErro(null)
    try {
      await salvarInteressado({ ...interessado, etapa })
      await recarregarPro()
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }

  if (interessados === null && !erro) {
    return (
      <Card>
        <p className="text-sm text-ink-secondary">Carregando interessados…</p>
      </Card>
    )
  }

  return (
    <div className="grid gap-4">
      <Card className="hero-relatorio animar-subir" data-tom="good">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink-secondary">Interessados em andamento</p>
            <p className="numero-grande mt-1 text-5xl font-extrabold text-ink">{resumo.ativos}</p>
            <p className="mt-1 text-sm text-ink-secondary">
              {resumo.porEtapa.cliente} já viraram cliente
              {resumo.conversao != null &&
                ` · ${Math.round(resumo.conversao * 100)}% dos fechados fecharam com você`}
              .
            </p>
          </div>
          <AjudaSecao titulo="Interessados">
            Quem ainda não é família da carteira: você anota de onde veio, agenda o diagnóstico
            gratuito, manda a proposta e, quando fechar, converte em convite — a família aceita
            pelo link e entra na carteira. Nada aqui é visível para a pessoa interessada.
          </AjudaSecao>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFiltro('todos')}
            className={clsx(
              'rounded-full px-3 py-1.5 text-xs font-semibold transition',
              filtro === 'todos' ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink-secondary',
            )}
          >
            Todos ({interessados?.length ?? 0})
          </button>
          {ETAPAS_INTERESSADO.map((etapa) => (
            <button
              key={etapa}
              type="button"
              onClick={() => setFiltro(etapa)}
              className={clsx(
                'rounded-full px-3 py-1.5 text-xs font-semibold transition',
                filtro === etapa ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink-secondary',
              )}
            >
              {ROTULO_ETAPA[etapa]} ({resumo.porEtapa[etapa]})
            </button>
          ))}
        </div>
      </Card>

      <ErroFormulario erro={erro} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-44 flex-1">
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, contato ou origem"
            aria-label="Buscar interessado"
          />
        </div>
        <Button onClick={() => setFolha({ tipo: 'novo' })}>Novo interessado</Button>
      </div>

      {(interessados?.length ?? 0) === 0 ? (
        <EstadoVazio
          titulo="Nenhum interessado ainda"
          texto="Anote quem pediu informações — de indicação, Instagram, evento — e acompanhe cada um até o diagnóstico gratuito e a proposta. Quando fechar, um toque gera o convite para a família entrar na carteira."
          acao={<Button onClick={() => setFolha({ tipo: 'novo' })}>Anotar o primeiro</Button>}
        />
      ) : visiveis.length === 0 ? (
        <EstadoVazio titulo="Ninguém nesta etapa" texto="Troque o filtro ou a busca para ver o resto." />
      ) : (
        <Card>
          <TituloSecao>Quem está no funil</TituloSecao>
          <ul className="divide-y divide-hairline">
            {visiveis.map((interessado) => {
              const vinculo = dados.vinculos.find((v) => v.id === interessado.vinculoId)
              return (
                <li key={interessado.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">{interessado.nome}</p>
                      <p className="text-xs text-ink-secondary">
                        {[
                          interessado.origem,
                          interessado.contato,
                          `desde ${formatarData(interessado.criadoEm)}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {interessado.diagnosticoEm && (
                        <p className="text-xs font-medium text-ink">
                          Diagnóstico gratuito: {formatarQuando(interessado.diagnosticoEm)}
                        </p>
                      )}
                      {interessado.observacao && (
                        <p className="mt-0.5 text-xs text-ink-muted">{interessado.observacao}</p>
                      )}
                      {vinculo && (
                        <p className="mt-0.5 text-xs font-medium text-[var(--c-good)]">
                          {vinculo.status === 'ativo'
                            ? 'Convite aceito: já está na sua carteira.'
                            : 'Convite enviado, esperando a família aceitar.'}
                        </p>
                      )}
                    </div>
                    <Selo tom={TOM_ETAPA[interessado.etapa]}>{ROTULO_ETAPA[interessado.etapa]}</Selo>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="w-52">
                      <Select
                        value={interessado.etapa}
                        onChange={(e) => void mudarEtapa(interessado, e.target.value as EtapaInteressado)}
                        aria-label={`Etapa de ${interessado.nome}`}
                        className="py-1.5 text-xs"
                      >
                        {ETAPAS_INTERESSADO.map((e) => (
                          <option key={e} value={e}>
                            {ROTULO_ETAPA[e]}
                          </option>
                        ))}
                      </Select>
                    </div>
                    {interessado.etapa !== 'cliente' && interessado.etapa !== 'perdido' && (
                      <BotaoTexto onClick={() => setFolha({ tipo: 'converter', interessado })}>
                        Converter em convite
                      </BotaoTexto>
                    )}
                    <BotaoTexto onClick={() => setFolha({ tipo: 'editar', interessado })}>
                      Editar
                    </BotaoTexto>
                    <BotaoTexto perigo onClick={() => setFolha({ tipo: 'excluir', interessado })}>
                      Excluir
                    </BotaoTexto>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {(folha?.tipo === 'novo' || folha?.tipo === 'editar') && (
        <FolhaInteressado
          editando={folha.tipo === 'editar' ? folha.interessado : undefined}
          fechar={() => setFolha(null)}
          aoSalvar={recarregarPro}
        />
      )}
      {folha?.tipo === 'converter' && (
        <FolhaConverter
          interessado={folha.interessado}
          nomeConsultor={dados.perfil.nomeConsultor}
          nomeEmpresa={dados.perfil.nomeEmpresa}
          fechar={() => setFolha(null)}
          aoConverter={async () => {
            await recarregarPro()
            await recarregar()
          }}
        />
      )}
      {folha?.tipo === 'excluir' && (
        <FolhaConfirmar
          titulo={`Excluir ${folha.interessado.nome}?`}
          texto="Sai da sua lista de interessados. Se já houve convite, a família continua na carteira — isso aqui só apaga a anotação do funil."
          rotuloConfirmar="Excluir"
          fechar={() => setFolha(null)}
          aoConfirmar={async () => {
            await excluirPro('interessado', folha.interessado.id)
            await recarregarPro()
          }}
        />
      )}
    </div>
  )
}
