import { useCallback, useEffect, useState } from 'react'
import { useAuthNuvem } from '../cloud/AuthContext'
import { Button, Card, Input, Label } from './ui'
import {
  URL_MCP,
  gerarChaveMcp,
  listarChavesMcp,
  listarUsoMcp,
  revogarChaveMcp,
  buscarPrivacidadeMcp,
  salvarPrivacidadeMcp,
  listarPedidosEscritaMcp,
  aprovarPedidoMcp,
  recusarPedidoMcp,
  previaLegivel,
  ROTULO_FERRAMENTA_MCP,
  listarGrantsOAuthAuth,
  listarConcessoesOAuthLocais,
  mesclarConcessoesOAuth,
  definirEscopoOAuth,
  revogarConcessaoOAuth,
  type ChaveMcp,
  type UsoMcp,
  type PedidoEscritaMcp,
  type ConcessaoOAuth,
} from '../cloud/mcpChaves'
import { AvisoNuvemOffline } from './EstadoOffline'
import { ConectarIaDemonstracaoCard } from './Demonstracao'
import { guardarRetratoNuvem, lerRetratoNuvem, useRede } from './estadoOfflineUtil'

/**
 * Configurações → Conectar IA (MCP): chave pessoal revogável e login
 * OAuth (Gemini/Claude) para a IA conversar com o app. Leitura sempre;
 * escrita só com pedido aprovado aqui dentro, um a um. A chave em claro
 * aparece uma única vez; no banco fica só o hash.
 */
export default function ConectarIaCard() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const [chaves, setChaves] = useState<ChaveMcp[]>([])
  const [uso, setUso] = useState<UsoMcp[]>([])
  const [nome, setNome] = useState('Minha IA')
  const [escrita, setEscrita] = useState(false) // só leitura por padrão; escrita é opt-in
  const [chaveNova, setChaveNova] = useState('')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [modoPriv, setModoPriv] = useState<'completo' | 'agregados'>('completo')
  const [excluirTitulares, setExcluirTitulares] = useState('')
  const [retratoEm, setRetratoEm] = useState<number | null>(null)
  const [pedidos, setPedidos] = useState<PedidoEscritaMcp[]>([])
  const [concessoes, setConcessoes] = useState<ConcessaoOAuth[]>([])
  const [grantsIndisponiveis, setGrantsIndisponiveis] = useState(false)
  const [pedidosIndisponiveis, setPedidosIndisponiveis] = useState(false)
  const online = useRede()

  // Pedidos/concessões são estado vivo (expiram, revogam): nunca vão
  // para o retrato offline e uma falha aqui não derruba o resto do card.
  const carregarPedidosEConcessoes = useCallback(async () => {
    try {
      const [p, grants, locais] = await Promise.all([
        listarPedidosEscritaMcp(), listarGrantsOAuthAuth(), listarConcessoesOAuthLocais(),
      ])
      setPedidos(p)
      setGrantsIndisponiveis(grants === null)
      setConcessoes(mesclarConcessoesOAuth(grants, locais))
      setPedidosIndisponiveis(false)
    } catch {
      setPedidosIndisponiveis(true)
    }
  }, [])

  const recarregar = useCallback(async () => {
    if (!usuario) return
    const chave = `conectar-ia:${usuario.id}`
    type Retrato = { chaves: ChaveMcp[]; uso: UsoMcp[]; modoPriv: 'completo' | 'agregados'; excluirTitulares: string }
    const usarRetrato = async () => {
      const retrato = await lerRetratoNuvem<Retrato>(chave, usuario.id)
      if (!retrato) return false
      setChaves(retrato.dados.chaves); setUso(retrato.dados.uso)
      setModoPriv(retrato.dados.modoPriv); setExcluirTitulares(retrato.dados.excluirTitulares)
      setRetratoEm(retrato.atualizadoEm)
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { await usarRetrato(); return }
    try {
      const [c, u, priv] = await Promise.all([listarChavesMcp(), listarUsoMcp(), buscarPrivacidadeMcp()])
      setModoPriv(priv.modo); setExcluirTitulares(priv.excluirTitulares.join(', '))
      setChaves(c)
      setUso(u)
      setRetratoEm(null)
      void carregarPedidosEConcessoes()
      // Retrato só com metadados: chave em claro nunca é guardada.
      void guardarRetratoNuvem(chave, usuario.id, { chaves: c, uso: u, modoPriv: priv.modo, excluirTitulares: priv.excluirTitulares.join(', ') })
    } catch {
      await usarRetrato()
    }
  }, [usuario, carregarPedidosEConcessoes])

  useEffect(() => {
    if (usuario) void recarregar()
  }, [usuario, recarregar])

  if (demonstracao) return <ConectarIaDemonstracaoCard />
  if (!configurada || !usuario) {
    return (
      <Card>
        <h3 className="mb-2 text-sm font-semibold text-ink">Conectar IA</h3>
        <p className="text-sm text-ink-secondary">
          Entre na sua conta para gerar a chave que conecta o Muse, o Gemini ou o Claude ao seu app.
        </p>
      </Card>
    )
  }

  async function gerar() {
    setOcupado(true)
    setErro('')
    setAviso('')
    try {
      const chave = await gerarChaveMcp(usuario!.id, nome, escrita)
      setChaveNova(chave)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar a chave.')
    } finally {
      setOcupado(false)
    }
  }

  async function revogar(id: string) {
    setOcupado(true)
    setErro('')
    try {
      await revogarChaveMcp(id)
      setAviso('Chave revogada. Aquela IA não acessa mais.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível revogar.')
    } finally {
      setOcupado(false)
    }
  }

  async function decidirPedido(id: string, aprovar: boolean) {
    setOcupado(true)
    setErro('')
    setAviso('')
    try {
      const status = aprovar ? await aprovarPedidoMcp(id) : await recusarPedidoMcp(id)
      setAviso(
        status === 'aprovado'
          ? 'Pedido aprovado. Volte à IA e peça para concluir — ela executa uma única vez, com o que você aprovou.'
          : status === 'recusado'
            ? 'Pedido recusado. Nada foi lançado.'
            : status === 'expirado'
              ? 'Este pedido já tinha expirado. Peça para a IA tentar de novo.'
              : `Pedido ${status}.`,
      )
      await carregarPedidosEConcessoes()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível decidir o pedido.')
    } finally {
      setOcupado(false)
    }
  }

  async function alternarEscopo(c: ConcessaoOAuth) {
    setOcupado(true)
    setErro('')
    setAviso('')
    try {
      await definirEscopoOAuth(c.clientId, !c.escrita)
      setAviso(!c.escrita
        ? 'Agora esta IA pode preparar escritas, sempre com a sua aprovação aqui.'
        : 'Esta IA voltou para só leitura.')
      await carregarPedidosEConcessoes()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível mudar o acesso.')
    } finally {
      setOcupado(false)
    }
  }

  async function revogarConcessao(c: ConcessaoOAuth) {
    setOcupado(true)
    setErro('')
    setAviso('')
    try {
      const r = await revogarConcessaoOAuth(c.clientId)
      setAviso(r.authRevogado ? 'Acesso cortado. Aquela IA não entra mais.' : (r.avisoAuth ?? 'Acesso cortado aqui.'))
      await carregarPedidosEConcessoes()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível revogar.')
    } finally {
      setOcupado(false)
    }
  }

  async function copiar(texto: string, rotulo: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setAviso(`${rotulo} copiado.`)
    } catch {
      setAviso('Não consegui copiar sozinho; selecione e copie na mão.')
    }
  }

  const configJson = JSON.stringify(
    { mcpServers: { 'financas-da-familia': { url: URL_MCP, headers: { Authorization: 'Bearer SUA_CHAVE' } } } },
    null,
    2,
  )

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Conectar IA</h3>
      <AvisoNuvemOffline oQue="as chaves de IA" retratoEm={retratoEm} />
      <p className="mb-3 text-sm text-ink-secondary">
        Conecte o <strong>Muse</strong>, o <strong>Gemini</strong> ou o <strong>Claude</strong> e pergunte
        conversando: “quanto posso gastar hoje?”, “quais contas vencem essa semana?”, “lança Uber vinte reais”.
        A IA só enxerga os seus dados. Lançar, marcar pago, editar e bater ponto só acontece depois que você
        aprovar o pedido aqui nesta tela, um a um. Ela nunca apaga nada, nunca move dinheiro e nunca recomenda investimento.
      </p>

      <div className="space-y-3">
        <div className="rounded-xl border border-hairline p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink">Pedidos da IA esperando você</p>
            <Button variant="secondary" disabled={ocupado || !online} onClick={() => void carregarPedidosEConcessoes()}>
              Atualizar
            </Button>
          </div>
          {pedidosIndisponiveis ? (
            <p className="text-sm text-ink-secondary">
              Não consegui carregar os pedidos agora. Se a IA acabou de pedir uma escrita, toque em Atualizar
              com internet; sem a sua aprovação aqui, nada é executado.
            </p>
          ) : pedidos.length === 0 ? (
            <p className="text-sm text-ink-secondary">
              Nenhum pedido pendente. Quando a IA quiser lançar, marcar pago, editar ou bater ponto, o pedido
              aparece aqui para você aprovar ou recusar — ela não executa nada sozinha.
            </p>
          ) : (
            <ul className="space-y-3">
              {pedidos.map((pedido) => {
                const minutos = Math.max(0, Math.ceil((new Date(pedido.expira_em).getTime() - Date.now()) / 60_000))
                return (
                  <li key={pedido.id} className="border-t border-hairline pt-3">
                    <p className="text-sm font-semibold text-ink">
                      {ROTULO_FERRAMENTA_MCP[pedido.ferramenta] ?? pedido.ferramenta}
                      {pedido.status === 'aprovado' ? ' · aprovado, esperando a IA concluir' : ''}
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-secondary">
                      {previaLegivel(pedido).map((linha, i) => <li key={i}>{linha}</li>)}
                    </ul>
                    <p className="mt-1 text-xs text-ink-muted">
                      Pedido das {new Date(pedido.criado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      {' '}· expira em {minutos} min · via {pedido.origem === 'oauth' ? 'IA conectada por login' : 'chave pessoal'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {pedido.status === 'pendente' && (
                        <Button disabled={ocupado || !online} onClick={() => void decidirPedido(pedido.id, true)}>
                          Aprovar
                        </Button>
                      )}
                      <Button variant="secondary" disabled={ocupado || !online} onClick={() => void decidirPedido(pedido.id, false)}>
                        Recusar
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {(concessoes.length > 0 || grantsIndisponiveis) && (
          <div className="rounded-xl border border-hairline p-3">
            <p className="mb-2 text-sm font-semibold text-ink">IAs conectadas por login (Gemini, Claude)</p>
            {grantsIndisponiveis && (
              <p className="mb-2 text-xs text-ink-muted">
                Este app não consegue listar as concessões direto do servidor de login; abaixo aparece só o que
                foi registrado aqui. Revogar corta o acesso ao MCP na hora.
              </p>
            )}
            {concessoes.length === 0 ? (
              <p className="text-sm text-ink-secondary">Nenhuma IA conectada por login registrada aqui ainda.</p>
            ) : (
              <ul className="space-y-3">
                {concessoes.map((c) => (
                  <li key={c.clientId} className="border-t border-hairline pt-3 text-sm">
                    <p className="text-ink-secondary">
                      <strong className="text-ink">{c.nomeDeclarado ?? 'IA conectada por login'}</strong>
                      {c.hostDeclarado ? ` · volta para ${c.hostDeclarado}` : ''}
                      {' · '}
                      {c.revogada
                        ? 'revogada'
                        : c.escrita
                          ? 'lê e prepara escrita com a sua aprovação'
                          : 'só leitura'}
                      {c.legada && !c.revogada ? ' · conexão antiga: só leitura até reconectar e escolher' : ''}
                      {c.ultimoUsoEm ? ` · último uso ${new Date(c.ultimoUsoEm).toLocaleString('pt-BR')}` : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">Nome declarado pelo próprio aplicativo que pediu acesso.</p>
                    {!c.revogada && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button variant="secondary" disabled={ocupado || !online} onClick={() => void alternarEscopo(c)}>
                          {c.escrita ? 'Voltar para só leitura' : 'Permitir escrita com aprovação'}
                        </Button>
                        <Button variant="secondary" disabled={ocupado || !online} onClick={() => void revogarConcessao(c)}>
                          Revogar acesso
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div>
          <Label>Nome desta conexão</Label>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Muse do celular" />
        </div>
        <label className="flex items-start gap-2 text-sm text-ink-secondary">
          <input type="checkbox" checked={escrita} onChange={(e) => setEscrita(e.target.checked)} className="mt-1" />
          <span>
            Permitir preparar lançamentos para a minha aprovação aqui no app. Desmarcado, a IA só lê e responde.
          </span>
        </label>
        <div className="rounded-xl border border-hairline p-3">
          <p className="mb-2 text-sm font-semibold text-ink">O que a IA pode ver</p>
          <label className="flex items-start gap-2 text-sm text-ink-secondary">
            <input type="checkbox" className="mt-1" checked={modoPriv === 'agregados'} onChange={(e) => setModoPriv(e.target.checked ? 'agregados' : 'completo')} />
            <span>Só totais: a IA vê valores e categorias, sem descrição, nome de pessoa nem nome da conta.</span>
          </label>
          <div className="mt-3">
            <Label>Esconder estes titulares da IA (separados por vírgula)</Label>
            <Input value={excluirTitulares} onChange={(e) => setExcluirTitulares(e.target.value)} placeholder="Ex.: Nicole" />
            <p className="mt-1 text-xs text-ink-muted">Vale para qualquer IA conectada à família, inclusive a de outra pessoa da casa. Conta e lançamento privados de outra pessoa nunca vão para a IA.</p>
          </div>
          <Button variant="secondary" className="mt-3" disabled={ocupado || !online} onClick={async () => { setOcupado(true); try { await salvarPrivacidadeMcp(usuario!.id, { modo: modoPriv, excluirTitulares: excluirTitulares.split(',').map((t) => t.trim()).filter(Boolean) }); setAviso('Privacidade da IA salva.') } catch (e) { setErro(e instanceof Error ? e.message : 'Não consegui salvar.') } finally { setOcupado(false) } }}>Salvar privacidade</Button>
        </div>
        <Button onClick={gerar} disabled={ocupado || !online}>
          {ocupado ? 'Gerando…' : 'Gerar chave de conexão'}
        </Button>
        {erro && <p className="text-xs font-medium text-[#d03b3b]">{erro}</p>}
        {aviso && <p className="text-xs font-medium text-ink-secondary">{aviso}</p>}

        {chaveNova && (
          <div className="rounded-xl border border-hairline p-3">
            <p className="mb-2 text-sm font-semibold text-ink">Sua chave, copie agora</p>
            <p className="mb-2 break-all text-xs text-ink-secondary">{chaveNova}</p>
            <p className="mb-3 text-xs text-ink-muted">
              Ela aparece só desta vez. Quem tiver essa chave lê suas finanças pela IA, então guarde como senha.
              Perdeu ou vazou, revogue abaixo e gere outra.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => copiar(chaveNova, 'Chave')}>
                Copiar chave
              </Button>
              <Button variant="secondary" onClick={() => copiar(URL_MCP, 'Endereço')}>
                Copiar endereço
              </Button>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-hairline p-3 text-sm text-ink-secondary">
          <p className="mb-2 font-semibold text-ink">Gemini ou Claude: só colar o endereço</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              Na IA, adicione um servidor MCP remoto / aplicativo conectado personalizado e cole só este endereço:{' '}
              <span className="break-all font-medium text-ink">{URL_MCP}</span>
            </li>
            <li>Não cole chave nem cabeçalho nessa tela. A IA vai abrir o Finanças da Família para você entrar e aprovar o acesso.</li>
            <li>Depois de aprovar, pergunte: “quanto posso gastar hoje?”</li>
          </ol>
          <Button variant="secondary" className="mt-3" onClick={() => copiar(URL_MCP, 'Endereço')}>
            Copiar endereço
          </Button>
          <p className="mt-4 mb-2 font-semibold text-ink">Outras IAs que pedem chave</p>
          <p>
            A chave gerada acima é alternativa para clientes que aceitam cabeçalho personalizado
            (<span className="font-medium text-ink">Authorization: Bearer SUA_CHAVE</span>). Gemini e Claude
            usam o login acima, sem chave.
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => copiar(configJson, 'Configuração')}>
            Copiar configuração com chave
          </Button>
          <p className="mt-3 text-xs text-ink-muted">
            Privacidade: no login, você escolhe só leitura ou leitura e escrita com aprovação, e pode cortar o
            acesso quando quiser na lista abaixo. A chave fica guardada
            só como código embaralhado no banco, cada uso fica registrado abaixo e revogar corta o acesso na hora.
            A IA recebe apenas o resumo que você pediu, nunca sua senha do banco.
          </p>
        </div>

        {chaves.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-semibold text-ink">Suas chaves</p>
            <ul className="space-y-2">
              {chaves.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2 text-sm">
                  <span className="text-ink-secondary">
                    <strong className="text-ink">{c.nome}</strong> · {c.prefixo}… ·{' '}
                    {c.escopos.includes('escrita_confirmada') ? 'lê e prepara escrita com aprovação no app' : 'só leitura'}
                    {c.revogada_em ? ' · revogada' : c.ultimo_uso_em ? ` · último uso ${new Date(c.ultimo_uso_em).toLocaleString('pt-BR')}` : ' · nunca usada'}
                  </span>
                  {!c.revogada_em && (
                    <Button variant="secondary" disabled={ocupado || !online} onClick={() => revogar(c.id)}>
                      Revogar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {uso.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-semibold text-ink">Últimos usos da IA</p>
            <ul className="space-y-1 text-xs text-ink-secondary">
              {uso.map((u, i) => (
                <li key={i}>
                  {new Date(u.criado_em).toLocaleString('pt-BR')} · {u.ferramenta}
                  {u.sucesso ? '' : ' · recusado'}
                  {u.detalhe ? ` · ${u.detalhe}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  )
}
