import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  analisarItemIdsTexto,
  buscarEstadoBanco,
  conectarBanco,
  desconectarBanco,
  resumoBancoHoje,
  rotuloStatusBanco,
  errosFormularioBanco,
  EVENTO_BANCO_SINCRONIZADO,
  sincronizarBancoAgora,
  textoResultadoSyncBanco,
  valorCampoBanco,
  vincularContaBanco,
  type ErrosFormularioBanco,
  type EstadoBancoConectado,
} from '../cloud/bancoConectado'
import { formatBRL } from '../domain/format'
import { listarTitulares } from '../domain/titulares'
import { Button, Card, Input, Label, Select } from './ui'
import { CampoSenha } from './CampoSenha'
import { registrarAceite } from '../cloud/aceites'
import { limparValorPluggy } from '../domain/juridico'
import {
  avaliarColagemBanco,
  CHAVE_PASSO_GUIA_BANCO,
  normalizarPassoGuiaBanco,
} from '../domain/guiaBanco'
import {
  AlternativasSemConectar,
  GuiaBancoConectado,
  SegurancaBancoResumo,
} from './GuiaBancoConectado'
import FilaCategorizacao from './FilaCategorizacao'
import { DetalhesTecnicos } from './DetalhesTecnicos'
import { useModoSimples } from './useModoSimples'
import { AvisoNuvemOffline } from './EstadoOffline'
import { guardarRetratoNuvem, lerRetratoNuvem, useRede } from './estadoOfflineUtil'
import { BancoDemonstracaoCard } from './Demonstracao'

/**
 * Banco conectado (Pluggy Passport): passo a passo, campo seguro para a
 * credencial (vai direto para a Edge Function e para o cofre do
 * servidor; nunca fica neste aparelho), status, última sincronização,
 * sincronizar agora, vincular conta e desconectar.
 *
 * Só leitura e só uso pessoal: até 5 conexões do próprio titular,
 * grátis. Banco de cliente da consultoria NÃO entra aqui — isso exige
 * plano pago da Pluggy e está fora do produto.
 */

function formatarQuando(iso: string | null): string {
  if (!iso) return 'ainda não'
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function useEstadoBanco(usuarioId: string | undefined) {
  const [estado, setEstado] = useState<EstadoBancoConectado | null>(null)
  const [retratoEm, setRetratoEm] = useState<number | null>(null)
  const [carregando, setCarregando] = useState(true)
  const recarregar = useCallback(async () => {
    if (!usuarioId) { setCarregando(false); return }
    const chave = `banco-estado:${usuarioId}`
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const retrato = await lerRetratoNuvem<EstadoBancoConectado>(chave, usuarioId)
      setEstado(retrato?.dados ?? null)
      setRetratoEm(retrato?.atualizadoEm ?? null)
      setCarregando(false)
      return
    }
    try {
      const novo = await buscarEstadoBanco()
      setEstado(novo)
      setRetratoEm(null)
      void guardarRetratoNuvem(chave, usuarioId, novo)
    } catch {
      const retrato = await lerRetratoNuvem<EstadoBancoConectado>(chave, usuarioId)
      setEstado(retrato?.dados ?? null)
      setRetratoEm(retrato?.atualizadoEm ?? null)
    } finally {
      setCarregando(false)
    }
  }, [usuarioId])
  useEffect(() => {
    void recarregar()
  }, [recarregar])
  // Botão da Hoje sincronizou (ou conectou/desconectou aqui): relê o
  // estado para o status discreto e este card não ficarem velhos.
  useEffect(() => {
    function aoSincronizar() {
      void recarregar()
    }
    window.addEventListener(EVENTO_BANCO_SINCRONIZADO, aoSincronizar)
    return () => window.removeEventListener(EVENTO_BANCO_SINCRONIZADO, aoSincronizar)
  }, [recarregar])
  return { estado, carregando, recarregar, retratoEm }
}

export default function BancoConectadoCard() {
  const [simples] = useModoSimples()
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const { estado, carregando, recarregar, retratoEm } = useEstadoBanco(usuario?.id)
  const online = useRede()
  const contasApp = useLiveQuery(() => db.contas.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const lancamentosApp = useLiveQuery(() => db.lancamentos.toArray(), [])
  const recorrentesApp = useLiveQuery(() => db.recorrentes.toArray(), [])
  // Titular padrão da conexão: quem está logado (o servidor usa o nome
  // da pessoa na família). O titular principal da família NÃO é padrão
  // aqui: a Nicole conectando o banco dela não pode cair no nome do Vitor.
  const nomesTitulares = listarTitulares(
    titularesCadastrados ?? [],
    contasApp ?? [],
    lancamentosApp ?? [],
    recorrentesApp ?? [],
  ).map((t) => t.nome)
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [itemIdsTexto, setItemIdsTexto] = useState('')
  const [errosCampos, setErrosCampos] = useState<ErrosFormularioBanco>({})
  // Referências aos campos: no clique, o valor NA TELA vence o estado
  // (preenchimento automático/colagem no celular pode não avisar o React).
  const clientIdRef = useRef<HTMLInputElement>(null)
  const clientSecretRef = useRef<HTMLInputElement>(null)
  const itemIdsRef = useRef<HTMLTextAreaElement>(null)
  const [titularNome, setTitularNome] = useState('')
  const [mostrarFormulario, setMostrarFormulario] = useState(false)
  const [acaoEmCurso, setAcaoEmCurso] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [consentiuBanco, setConsentiuBanco] = useState(false)
  const [passo, setPasso] = useState<number>(() => {
    try { return normalizarPassoGuiaBanco(localStorage.getItem(CHAVE_PASSO_GUIA_BANCO)) } catch { return 1 }
  })
  // Passo com que a tela abriu: se já era maior que 1, a pessoa está
  // retomando de onde parou (o aviso some ao avançar nesta visita).
  const [passoInicial] = useState(passo)
  function irPasso(n: number) {
    const destino = normalizarPassoGuiaBanco(n)
    setPasso(destino)
    try { localStorage.setItem(CHAVE_PASSO_GUIA_BANCO, String(destino)) } catch { /* segue */ }
  }
  // Conferência da colagem em tempo real, sem expor código nenhum:
  // formato, CPF no lugar do código, troca entre campos, repetição.
  const avaliacaoColagem = avaliarColagemBanco({ clientId, clientSecret, itemIdsTexto })

  if (demonstracao) return <BancoDemonstracaoCard />
  if (!configurada) return null

  if (!usuario) {
    return (
      <Card>
        <h3 className="mb-2 text-sm font-semibold text-ink">Banco conectado</h3>
        <p className="text-sm text-ink-secondary">
          {simples
            ? 'Entre na sua conta para conectar seu banco e os lançamentos entrarem sozinhos, todo dia. É grátis e só leitura: ninguém movimenta seu dinheiro.'
            : 'Entre na sua conta da nuvem para conectar seu banco pelo Pluggy Passport (grátis para uso pessoal, só leitura) e os lançamentos entrarem sozinhos, todo dia.'}
        </p>
      </Card>
    )
  }

  const conexoesAtivas = (estado?.conexoes ?? []).filter((c) => c.status !== 'desconectado')
  const minhasConexoes = conexoesAtivas.filter((c) => c.ehMinha)
  const conexoesDaFamilia = conexoesAtivas.filter((c) => !c.ehMinha)
  const formularioAberto = mostrarFormulario || !estado?.tenhoCredencial

  async function conectar() {
    if (!consentiuBanco) {
      setMensagem({ tipo: 'erro', texto: 'Confirme o consentimento de leitura do banco para continuar.' })
      return
    }
    // O que está na tela vence o estado: preenchimento automático do
    // celular/gerenciador de senhas escreve no campo sem avisar o React,
    // e a validação acusava "cole o Client ID" com o campo preenchido.
    const clientIdTela = limparValorPluggy(
      'Client ID',
      valorCampoBanco(clientId, clientIdRef.current?.value),
    )
    const clientSecretTela = limparValorPluggy(
      'Client Secret',
      valorCampoBanco(clientSecret, clientSecretRef.current?.value),
    )
    const itemIdsTela = valorCampoBanco(itemIdsTexto, itemIdsRef.current?.value)
    setClientId(clientIdTela)
    setClientSecret(clientSecretTela)
    setItemIdsTexto(itemIdsTela)
    const erros = errosFormularioBanco({
      clientId: clientIdTela,
      clientSecret: clientSecretTela,
      itemIdsTexto: itemIdsTela,
    })
    setErrosCampos(erros)
    const primeiroErro = erros.clientId ?? erros.clientSecret ?? erros.itemIds
    if (primeiroErro) {
      setMensagem({ tipo: 'erro', texto: primeiroErro })
      if (erros.clientId) clientIdRef.current?.focus()
      else if (erros.clientSecret) clientSecretRef.current?.focus()
      else itemIdsRef.current?.focus()
      return
    }
    // Troca provável entre campos (mesmo código em dois lugares) não
    // vai para o servidor: a pessoa confere no Passport antes.
    const trocaProvavel = avaliarColagemBanco({
      clientId: clientIdTela,
      clientSecret: clientSecretTela,
      itemIdsTexto: itemIdsTela,
    }).avisos.find((aviso) => !aviso.includes('repetido'))
    if (trocaProvavel) {
      setMensagem({ tipo: 'erro', texto: trocaProvavel })
      return
    }
    setAcaoEmCurso('conectar')
    setMensagem(null)
    try {
      await registrarAceite('banco-conectado', 'banco-conectado')
      const resultado = await conectarBanco({
        clientId: clientIdTela,
        clientSecret: clientSecretTela,
        itemIds: analisarItemIdsTexto(itemIdsTela),
        titularNome,
      })
      // A credencial sai da tela assim que foi enviada ao cofre.
      setClientId('')
      setClientSecret('')
      setItemIdsTexto('')
      setErrosCampos({})
      setMostrarFormulario(false)
      setMensagem({
        tipo: resultado.erros.length > 0 ? 'erro' : 'ok',
        texto:
          resultado.erros.length > 0
            ? `Credencial guardada, mas a primeira sincronização teve problema: ${resultado.erros.join(' · ')}`
            : `Banco conectado. Primeira sincronização: ${resultado.novas} lançamento(s) novo(s), ` +
              `${resultado.conciliadas} conciliado(s) com o que você já tinha lançado. ` +
              'Daqui em diante sincroniza sozinho todo dia de manhã.',
      })
      await recarregar()
    } catch (e) {
      setMensagem({
        tipo: 'erro',
        texto: e instanceof Error ? e.message : 'Não foi possível conectar. Confira os dados e tente de novo.',
      })
    } finally {
      setAcaoEmCurso(null)
    }
  }

  async function sincronizarAgora() {
    setAcaoEmCurso('sincronizar')
    setMensagem(null)
    try {
      const resultado = await sincronizarBancoAgora()
      setMensagem(textoResultadoSyncBanco(resultado))
      await recarregar()
      window.dispatchEvent(new Event(EVENTO_BANCO_SINCRONIZADO))
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'A sincronização falhou.' })
    } finally {
      setAcaoEmCurso(null)
    }
  }

  async function desconectar() {
    const confirmar = window.confirm(
      'Desconectar apaga a credencial do cofre do servidor e para a sincronização. Continuar?',
    )
    if (!confirmar) return
    const excluirItemPluggy = window.confirm(
      'Saída limpa: excluir também a conexão na Pluggy? Isso revoga o acesso lá. ' +
        'Você ainda pode revogar no app do seu banco (Open Finance → compartilhamentos).',
    )
    const apagarImportados = window.confirm(
      'Apagar também os lançamentos e posições que vieram do banco conectado? ' +
        'Lançamento manual que só conciliou com o extrato fica. Isso não tem desfazer.',
    )
    setAcaoEmCurso('desconectar')
    setMensagem(null)
    try {
      const resultado = await desconectarBanco({ excluirItemPluggy, apagarImportados })
      setMensagem({
        tipo: 'ok',
        texto:
          `Desconectado e credencial apagada do cofre.${resultado.itensExcluidos ? ` ${resultado.itensExcluidos} conexão(ões) excluída(s) na Pluggy.` : ''}` +
          `${resultado.lancamentosApagados.length ? ` ${resultado.lancamentosApagados.length} lançamento(s) importado(s) apagado(s).` : ''} ` +
          (resultado.avisos.join(' ') || 'Para completar, você pode revogar também no app do seu banco (Open Finance → compartilhamentos).'),
      })
      await recarregar()
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível desconectar.' })
    } finally {
      setAcaoEmCurso(null)
    }
  }

  async function vincular(bancoContaId: string, contaLocalIdTexto: string) {
    const contaLocalId = Number(contaLocalIdTexto)
    if (!Number.isFinite(contaLocalId)) return
    setAcaoEmCurso(`vincular-${bancoContaId}`)
    setMensagem(null)
    try {
      const movidos = await vincularContaBanco(bancoContaId, contaLocalId)
      setMensagem({
        tipo: 'ok',
        texto: `Conta vinculada${movidos > 0 ? ` e ${movidos} lançamento(s) movido(s) para ela` : ''}. As próximas sincronizações caem nela.`,
      })
      await recarregar()
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível vincular.' })
    } finally {
      setAcaoEmCurso(null)
    }
  }

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Banco conectado</h3>
      <AvisoNuvemOffline oQue="o banco conectado" retratoEm={retratoEm} />
      {simples ? (
        <p className="mb-3 text-sm text-ink-secondary">
          Conecte seu banco e os lançamentos entram sozinhos, todo dia de manhã, já na categoria
          certa e sem duplicar o que você lançou na mão. É <strong>grátis</strong> e{' '}
          <strong>só leitura</strong> — ninguém movimenta seu dinheiro, e você autoriza no app do
          próprio banco. Cada pessoa conecta o próprio banco, no próprio nome.
        </p>
      ) : (
        <p className="mb-3 text-sm text-ink-secondary">
          Conecte seu banco pelo <strong>Pluggy Passport</strong> e os lançamentos entram sozinhos, todo
          dia de manhã, já categorizados pelas suas regras e conciliados com o que você lançou na mão
          (sem duplicar). É <strong>grátis para uso pessoal</strong> (até 5 conexões, todas do mesmo
          titular), <strong>só leitura</strong> — ninguém movimenta seu dinheiro — e a autorização é
          feita no app do seu banco, pelo Open Finance. <strong>Cliente da consultoria não entra
          aqui</strong>: banco de outra pessoa exige plano pago da Pluggy e está fora deste recurso.
        </p>
      )}
      <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        Aviso honesto: o banco atualiza uma vez por dia, então{' '}
        <strong>uma transação pode levar até 1 dia para aparecer</strong> aqui. O botão de
        sincronizar relê o que já chegou; não força o banco.
      </p>
      {simples && (
        <p className="mb-3 text-sm text-ink-secondary">
          No <strong>app Android</strong>, dá para adiantar: a leitura de notificações do banco
          sugere o lançamento na hora e espera você confirmar.{' '}
          <a href="#notificacoes-banco" className="font-medium text-accent underline">
            Ver aqui embaixo
          </a>
          .
        </p>
      )}
      <div className="mb-3">
        <DetalhesTecnicos titulo="Detalhes técnicos: como a conexão funciona e notificações do banco">
          {simples && (
            <p className="text-sm text-ink-secondary">
              A conexão é pelo <strong>Pluggy Passport</strong> (grátis para uso pessoal, até 5
              conexões do mesmo titular), com autorização no app do seu banco pelo Open Finance. A
              credencial fica guardada criptografada no servidor, nunca neste aparelho. Banco de
              cliente da consultoria não entra aqui: outra pessoa exige plano pago da Pluggy e está
              fora deste recurso.
            </p>
          )}
          <div className="rounded-xl border border-hairline p-3 text-sm text-ink-secondary">
        <p className="font-semibold text-ink">
          Complemento que adianta: leitura de notificações do banco (Android)
        </p>
        <p className="mt-1">
          Como o Pluggy atualiza uma vez por dia, no <strong>app instalado no Android</strong>{' '}
          você pode ligar também a <strong>leitura de notificações do banco</strong>: quando o
          app do seu banco avisa uma compra ou um Pix, este app reconhece o valor e a loja (ou
          quem enviou), sugere a categoria sozinho e espera <strong>você confirmar</strong>.
          Confirmado, entra como lançamento <strong>provisório</strong> já contando no saldo —
          e quando o Pluggy sincronizar a mesma transação, ele concilia com o provisório em vez
          de lançar de novo, sem duplicar saldo nem acerto.
        </p>
        <p className="mt-1">
          É opcional e desligado por padrão, com permissão explícita no Android: só lê os{' '}
          <strong>bancos que você marcar</strong>, nunca WhatsApp, SMS, e-mail ou conversa
          pessoal, e dá para desligar quando quiser. Na web/PWA isso não existe, porque o
          navegador não permite ler notificação de outro aplicativo — lá, vale o Pluggy.
        </p>
        <a href="#notificacoes-banco" className="mt-2 inline-block font-medium text-accent underline">
          Ver a leitura de notificações aqui embaixo
        </a>
          </div>
        </DetalhesTecnicos>
      </div>
      <FilaCategorizacao />

      {carregando && !estado ? (
        <p className="text-sm text-ink-muted">Consultando suas conexões…</p>
      ) : (
        <>
          {conexoesAtivas.length > 0 && (
            <ul className="mb-4 space-y-3">
              {conexoesAtivas.map((conexao) => (
                <li key={conexao.id} className="rounded-xl border border-hairline p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {conexao.instituicao}
                      {conexao.titular ? (
                        <span className="font-normal text-ink-secondary"> · {conexao.titular}</span>
                      ) : null}
                      {!conexao.ehMinha && (
                        <span className="font-normal text-ink-secondary"> (conexão de outro membro)</span>
                      )}
                    </p>
                    <span
                      className={
                        conexao.status === 'conectado'
                          ? 'text-xs font-semibold text-emerald-600 dark:text-emerald-400'
                          : conexao.status === 'erro'
                            ? 'text-xs font-semibold text-[#d03b3b]'
                            : 'text-xs font-semibold text-amber-600 dark:text-amber-400'
                      }
                    >
                      {rotuloStatusBanco(conexao.status)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Última sincronização: {formatarQuando(conexao.ultimaSincronizacao)}
                  </p>
                  {conexao.ultimoErro && (
                    <p className="mt-1 text-xs font-medium text-[#d03b3b]">{conexao.ultimoErro}</p>
                  )}
                  <ul className="mt-2 space-y-2">
                    {(estado?.contas ?? [])
                      .filter((conta) => conta.conexaoId === conexao.id)
                      .map((conta) => (
                        <li key={conta.id} className="text-sm text-ink-secondary">
                          <span className="text-ink">{conta.nome}</span>
                          {conta.numeroMascarado ? ` ${conta.numeroMascarado}` : ''}
                          {conta.saldo != null
                            ? conta.tipoPluggy === 'CREDIT'
                              ? ` · fatura em aberto ${formatBRL(Math.abs(conta.saldo))}`
                              : ` · saldo ${formatBRL(conta.saldo)}`
                            : ''}
                          {conta.ehMinha && (
                            <span className="mt-1 flex items-center gap-2">
                              <Label>Lançamentos caem em</Label>
                              <Select
                                className="max-w-56"
                                value={conta.contaLocalId ?? ''}
                                disabled={acaoEmCurso !== null || !online}
                                onChange={(e) => void vincular(conta.id, e.target.value)}
                                aria-label={`Conta do app para ${conta.nome}`}
                              >
                                <option value="" disabled>
                                  Escolha a conta
                                </option>
                                {(contasApp ?? [])
                                  .filter((c) => !c.arquivada)
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.nome}
                                    </option>
                                  ))}
                              </Select>
                            </span>
                          )}
                        </li>
                      ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}

          {estado?.ultimaSincronizacao && (
            <div className="mb-3">
              <DetalhesTecnicos titulo="Registro da última sincronização">
                <p className="text-xs text-ink-muted">
                  Última execução ({estado.ultimaSincronizacao.origem === 'agendado' ? 'automática' : 'manual'}):{' '}
                  {formatarQuando(estado.ultimaSincronizacao.iniciadaEm)} ·{' '}
                  {estado.ultimaSincronizacao.novas} novo(s), {estado.ultimaSincronizacao.conciliadas}{' '}
                  conciliado(s)
                  {estado.ultimaSincronizacao.erro ? ` · erro: ${estado.ultimaSincronizacao.erro}` : ''}
                </p>
              </DetalhesTecnicos>
            </div>
          )}

          {estado?.tenhoCredencial && (
            <div className="mb-4 flex flex-wrap gap-2">
              <Button onClick={sincronizarAgora} disabled={acaoEmCurso !== null || !online}>
                {acaoEmCurso === 'sincronizar' ? 'Sincronizando…' : 'Sincronizar agora'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setMostrarFormulario(!mostrarFormulario)}
                disabled={acaoEmCurso !== null || !online}
              >
                {simples ? 'Trocar bancos conectados' : 'Trocar credencial / bancos'}
              </Button>
              <Button variant="danger" onClick={desconectar} disabled={acaoEmCurso !== null || !online}>
                {acaoEmCurso === 'desconectar' ? 'Desconectando…' : 'Desconectar'}
              </Button>
            </div>
          )}

          {conexoesDaFamilia.length > 0 && !estado?.tenhoCredencial && (
            <p className="mb-3 text-sm text-ink-secondary">
              Você vê as conexões acima porque faz parte da família. Para conectar o{' '}
              <strong>seu</strong> banco, crie o seu Passport com o seu CPF e cole a sua credencial
              abaixo — a conexão fica no seu nome, como titular.
            </p>
          )}

          {formularioAberto && (
            <div className="space-y-3 border-t border-hairline pt-4">
              {simples && (
                <p className="text-sm text-ink-secondary">
                  Para conectar são <strong>4 passos</strong>, uma vez só. Alguns nomes aparecem em
                  inglês porque é assim que estão no site onde você cria a conta gratuita — é só
                  seguir o passo a passo abaixo, sem pressa. Você pode parar e voltar depois.
                </p>
              )}
              <div aria-label="Progresso da conexão do banco">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Passo {passo} de 4</p>
                <div className="mt-1.5 flex gap-1.5" aria-hidden>
                  {[1,2,3,4].map((n) => (
                    <span key={n} className={n <= passo ? 'h-1.5 flex-1 rounded-full bg-accent' : 'h-1.5 flex-1 rounded-full bg-surface-2'} />
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  O Passport é pessoal e gratuito, um por CPF, só para as suas contas. Não existe conexão
                  direta do banco de outra pessoa aqui: cada pessoa cria o próprio Passport. Você pode sair
                  e voltar depois, o passo fica guardado neste aparelho.
                </p>
              </div>
              {passo < 4 ? (
              <GuiaBancoConectado
                passo={passo}
                simples={simples}
                retomando={passoInicial > 1 && passo === passoInicial && !estado?.tenhoCredencial}
                aoIrPasso={irPasso}
                aoRecomecar={() => irPasso(1)}
              />
              ) : (
              <>
              <SegurancaBancoResumo />
              <p className="text-sm text-ink-secondary">
                Último passo: cole os três códigos do Passport. A conferência abaixo de cada
                campo avisa na hora se a colagem parece certa — sem mostrar código nenhum.
                Pode parar e voltar depois; o passo fica guardado neste aparelho (os códigos,
                não: eles nunca ficam salvos aqui).
              </p>
              <div className="rounded-xl border border-hairline p-3 text-sm text-ink-secondary">
                <p className="font-semibold text-ink">Consentimento de leitura do banco</p>
                <p className="mt-1">
                  Ao conectar, o app lê pelo Pluggy Passport, <strong>somente leitura</strong>: saldos, contas,
                  cartões e transações das suas próprias contas, para lançar e categorizar aqui. Ninguém paga,
                  transfere ou movimenta seu dinheiro, e a senha do banco fica no banco. Quem está na sua
                  família vê os lançamentos importados, conforme o acesso de cada um.
                </p>
                <p className="mt-1">
                  Você pode revogar em três lugares: aqui em Desconectar, no Pluggy Passport e no app do seu
                  banco em Open Finance. Revogar para a leitura nova; lançamentos já importados ficam até você apagar.
                </p>
                <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed">
                  <input type="checkbox" checked={consentiuBanco} onChange={(e) => setConsentiuBanco(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" aria-label="Consinto com a leitura das minhas contas pelo Pluggy Passport" />
                  <span>Consinto com essa leitura das minhas próprias contas e entendo como revogar.</span>
                </label>
              </div>

              <div>
                <Label>Client ID</Label>
                <Input
                  ref={clientIdRef}
                  name="pluggy-client-id"
                  value={clientId}
                  onChange={(e) => { setClientId(e.target.value); setErrosCampos((v) => ({ ...v, clientId: undefined })) }}
                  onInput={(e) => setClientId(e.currentTarget.value)}
                  onBlur={(e) => setClientId(limparValorPluggy('Client ID', e.currentTarget.value))}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={Boolean(errosCampos.clientId)}
                  placeholder="Cole o Client ID do Acesso via API"
                />
                {errosCampos.clientId ? (
                  <p className="mt-1 text-xs font-medium text-[#d03b3b]" role="alert">{errosCampos.clientId}</p>
                ) : avaliacaoColagem.clientId.mensagem ? (
                  <p
                    className={avaliacaoColagem.clientId.situacao === 'ok'
                      ? 'mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400'
                      : 'mt-1 text-xs font-medium text-amber-600 dark:text-amber-400'}
                    role={avaliacaoColagem.clientId.situacao === 'ok' ? 'status' : 'alert'}
                  >
                    {avaliacaoColagem.clientId.mensagem}
                  </p>
                ) : null}
              </div>
              <div>
                <Label>Client Secret</Label>
                <CampoSenha
                  ref={clientSecretRef}
                  name="pluggy-client-secret"
                  rotuloOlho="Client Secret"
                  value={clientSecret}
                  onChange={(e) => { setClientSecret(e.target.value); setErrosCampos((v) => ({ ...v, clientSecret: undefined })) }}
                  onInput={(e) => setClientSecret(e.currentTarget.value)}
                  onBlur={(e) => setClientSecret(limparValorPluggy('Client Secret', e.currentTarget.value))}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={Boolean(errosCampos.clientSecret)}
                  placeholder="Cole o Client Secret (não fica salvo neste aparelho)"
                />
                {errosCampos.clientSecret ? (
                  <p className="mt-1 text-xs font-medium text-[#d03b3b]" role="alert">{errosCampos.clientSecret}</p>
                ) : avaliacaoColagem.clientSecret.mensagem ? (
                  <p
                    className={avaliacaoColagem.clientSecret.situacao === 'ok'
                      ? 'mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400'
                      : 'mt-1 text-xs font-medium text-amber-600 dark:text-amber-400'}
                    role={avaliacaoColagem.clientSecret.situacao === 'ok' ? 'status' : 'alert'}
                  >
                    {avaliacaoColagem.clientSecret.mensagem}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-ink-muted">
                  Campo seguro: o secret é enviado direto para o servidor, guardado criptografado no
                  cofre e nunca volta para esta tela nem fica no aparelho.
                </p>
              </div>
              <div>
                <Label>itemId de cada banco (um por linha, até 5)</Label>
                <textarea
                  ref={itemIdsRef}
                  name="pluggy-item-ids"
                  className="w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
                  rows={3}
                  value={itemIdsTexto}
                  onChange={(e) => { setItemIdsTexto(e.target.value); setErrosCampos((v) => ({ ...v, itemIds: undefined })) }}
                  onInput={(e) => setItemIdsTexto(e.currentTarget.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={Boolean(errosCampos.itemIds)}
                  placeholder={'Um itemId por linha'}
                />
                {errosCampos.itemIds ? (
                  <p className="mt-1 text-xs font-medium text-[#d03b3b]" role="alert">{errosCampos.itemIds}</p>
                ) : avaliacaoColagem.itemIds.mensagem ? (
                  <p
                    className={avaliacaoColagem.itemIds.situacao === 'ok'
                      ? 'mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400'
                      : 'mt-1 text-xs font-medium text-amber-600 dark:text-amber-400'}
                    role={avaliacaoColagem.itemIds.situacao === 'ok' ? 'status' : 'alert'}
                  >
                    {avaliacaoColagem.itemIds.mensagem}
                  </p>
                ) : null}
              </div>
              <div>
                <Label>Titular desta conexão (como aparece nos lançamentos)</Label>
                {nomesTitulares.length > 0 ? (
                  <Select value={titularNome} onChange={(e) => setTitularNome(e.target.value)}>
                    <option value="">Meu nome nesta família (quem está logado)</option>
                    {nomesTitulares.map((nome) => (
                      <option key={nome} value={nome}>
                        {nome}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    value={titularNome}
                    onChange={(e) => setTitularNome(e.target.value)}
                    placeholder="Ex.: Vitor Baruch, Nicole… (vazio usa seu nome da família)"
                  />
                )}
                <p className="mt-1 text-xs text-ink-muted">
                  Os titulares se editam em Configurações → Titulares. Sem escolher, vale o nome
                  de quem está logado nesta família — cada pessoa conecta o próprio banco no
                  próprio nome.
                </p>
              </div>
              {avaliacaoColagem.avisos.map((aviso) => (
                <p key={aviso} className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200" role="alert">
                  {aviso}
                </p>
              ))}
              {avaliacaoColagem.prontoParaConectar && (
                <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400" role="status">
                  ✓ Colagem conferida: os três códigos parecem certos. Falta só o consentimento acima.
                </p>
              )}
              <Button onClick={conectar} disabled={acaoEmCurso !== null || !online}>
                {acaoEmCurso === 'conectar'
                  ? 'Testando e sincronizando…'
                  : minhasConexoes.length > 0
                    ? 'Guardar e sincronizar'
                    : 'Conectar e sincronizar'}
              </Button>
              <p className="text-xs text-ink-muted">
                Na primeira sincronização entram os últimos 90 dias. O que você já lançou na mão é
                conciliado, não duplicado. Se a conta do banco ainda não existe aqui, ela é criada
                com o saldo batendo com o banco — depois você pode vincular a outra conta acima.
              </p>
              <Button variant="secondary" onClick={() => irPasso(3)}>Voltar aos passos</Button>
              <AlternativasSemConectar />
              </>
              )}
            </div>
          )}
        </>
      )}

      {mensagem && (
        <p
          className={
            mensagem.tipo === 'ok'
              ? 'mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300'
          }
        >
          {mensagem.texto}
        </p>
      )}
    </Card>
  )
}

/**
 * Botão fácil da Hoje, colado no movimento do dia: sincronizar o banco
 * sem caçar em Configurações. Só aparece para quem tem banco conectado
 * no próprio nome (só o dono sincroniza a própria conexão); sem banco,
 * a Hoje não ganha botão morto. O resultado aparece aqui mesmo, em
 * português comum, e o status discreto lá embaixo se atualiza junto.
 */
export function BotaoSincronizarBancoHoje() {
  const online = useRede()
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const { estado, recarregar } = useEstadoBanco(usuario?.id)
  const [sincronizando, setSincronizando] = useState(false)
  const [mensagem, setMensagem] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)

  if (demonstracao) {
    return (
      <p className="animar-subir animar-subir-1 mt-3 rounded-2xl bg-violet-50 px-4 py-3 text-sm text-violet-950 dark:bg-violet-500/10 dark:text-violet-100">
        <strong>Banco Exemplo (demonstração)</strong> · retrato fictício somente leitura.
        Nenhuma sincronização real acontece aqui.
      </p>
    )
  }
  if (!configurada || !usuario || !estado?.tenhoCredencial) return null
  const resumo = resumoBancoHoje(estado)

  async function sincronizar() {
    setSincronizando(true)
    setMensagem(null)
    try {
      setMensagem(textoResultadoSyncBanco(await sincronizarBancoAgora()))
      await recarregar()
      window.dispatchEvent(new Event(EVENTO_BANCO_SINCRONIZADO))
    } catch (e) {
      setMensagem({
        tipo: 'erro',
        texto: e instanceof Error ? e.message : 'A sincronização falhou. Tente de novo daqui a pouco.',
      })
    } finally {
      setSincronizando(false)
    }
  }

  return (
    <div className="animar-subir animar-subir-1 mt-3">
      <button
        type="button"
        onClick={() => void sincronizar()}
        disabled={sincronizando || !online}
        aria-label="Sincronizar banco conectado agora"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-accent to-accent-hover px-4 py-3 text-base font-semibold text-accent-ink shadow-md shadow-blue-500/20 transition hover:opacity-90 disabled:opacity-50 sm:w-auto sm:min-w-64"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
          className={sincronizando ? 'animate-spin' : undefined}
        >
          <path d="M16.5 10a6.5 6.5 0 11-1.9-4.6M16.7 2.8v3.4h-3.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {!online
          ? 'Sincronizar banco (precisa de internet)'
          : sincronizando
            ? 'Sincronizando…'
          : resumo.tom === 'bad'
            ? 'Sincronizar banco de novo'
            : 'Sincronizar banco'}
      </button>
      {mensagem ? (
        <p
          role={mensagem.tipo === 'erro' ? 'alert' : 'status'}
          aria-live="polite"
          className={
            mensagem.tipo === 'erro'
              ? 'mt-2 text-sm font-medium text-[var(--c-bad)]'
              : 'mt-2 text-sm font-medium text-[var(--c-good)]'
          }
        >
          {mensagem.texto}
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-ink-muted">
          Busca o que já chegou do banco. Compra nova pode levar até 1 dia para aparecer.
        </p>
      )}
    </div>
  )
}

/**
 * Status discreto da Hoje, para o fim da tela (não o topo): uma linha
 * pequena com a situação do banco e o caminho para os detalhes. Só
 * aparece com banco conectado/pendente/com erro de alguém da família.
 */
export function BancoConectadoHojeCard() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const { estado } = useEstadoBanco(usuario?.id)
  if (demonstracao) {
    return (
      <p className="mt-4 text-xs text-ink-muted">
        <span className="font-semibold text-ink-secondary">Banco Exemplo (demonstração):</span>{' '}
        retrato fictício de hoje, sem conexão real.{' '}
        <Link to="/configuracoes" className="font-semibold text-accent hover:underline">Detalhes</Link>
      </p>
    )
  }
  if (!configurada || !usuario) return null
  const resumo = resumoBancoHoje(estado)
  if (!resumo.mostrar) return null
  return (
    <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5 text-xs text-ink-muted">
      <span
        aria-hidden="true"
        className={
          resumo.tom === 'bad'
            ? 'inline-block h-2 w-2 shrink-0 translate-y-px rounded-full bg-[var(--c-bad)]'
            : resumo.tom === 'warn'
              ? 'inline-block h-2 w-2 shrink-0 translate-y-px rounded-full bg-[var(--c-warn)]'
              : 'inline-block h-2 w-2 shrink-0 translate-y-px rounded-full bg-[var(--c-good)]'
        }
      />
      <span className={resumo.tom === 'bad' ? 'font-semibold text-[var(--c-bad)]' : 'font-semibold text-ink-secondary'}>
        {resumo.titulo}:
      </span>
      <span>{resumo.texto}</span>
      <Link to="/configuracoes" className="font-semibold text-accent hover:underline">
        Detalhes
      </Link>
    </p>
  )
}
