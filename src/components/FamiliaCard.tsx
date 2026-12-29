import { useCallback, useEffect, useState } from 'react'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  RELACOES_SUGERIDAS,
  atualizarMembro,
  buscarMinhaFamilia,
  cancelarConvite,
  codigoValido,
  confirmacaoTransferenciaValida,
  criarConvite,
  entrarNaFamilia,
  gerarCodigoConvite,
  membrosElegiveisTransferencia,
  previaTransferenciaFamilia,
  removerMembro,
  rotuloAcesso,
  tempoRelativo,
  transferirPropriedadeFamilia,
  type AcessoFamilia,
  type MinhaFamilia,
  type PreviaTransferenciaFamilia,
} from '../cloud/familia'
import {
  assinarEstadoSync,
  atualizarFamiliaAtual,
  contarPendenciasOutbox,
  lerUltimaAtualizacao,
  reiniciarSync,
} from '../cloud/sync'
import { linkConvite, textoConviteFamilia } from '../cloud/conviteLink'
import { BotoesConvite } from './BotoesConvite'
import { Button, Input, Label, Select } from './ui'
import { CardRecolhivel } from './CardRecolhivel'
import { FamiliaDemonstracaoCard } from './Demonstracao'
import { AvisoNuvemOffline } from './EstadoOffline'
import { guardarRetratoNuvem, lerRetratoNuvem, useRede } from './estadoOfflineUtil'

/**
 * "Minha família": convidar por link (o código vai dentro dele e é
 * aceito sozinho), ver quem está dentro, mudar o acesso e remover.
 * Quem entra vê os mesmos gastos, contas e orçamento, ao mesmo tempo.
 * Desenho em docs/familia.md.
 */
export default function FamiliaCard() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const [familia, setFamilia] = useState<MinhaFamilia | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [codigoGerado, setCodigoGerado] = useState('')
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<number | null>(lerUltimaAtualizacao())
  const [retratoEm, setRetratoEm] = useState<number | null>(null)
  const online = useRede()

  // Formulário de convite (dono) e de entrada (convidado).
  const [nomeConvidado, setNomeConvidado] = useState('')
  const [relacao, setRelacao] = useState('')
  const [acessoConvite, setAcessoConvite] = useState<Exclude<AcessoFamilia, 'dono'>>('pode_lancar')
  const [meuNome, setMeuNome] = useState('')
  const [codigoDigitado, setCodigoDigitado] = useState('')

  // Transferência de propriedade (só dono, destino que pode lançar).
  const [destinoTransferencia, setDestinoTransferencia] = useState('')
  const [previaTransferencia, setPreviaTransferencia] = useState<PreviaTransferenciaFamilia | null>(null)
  const [confirmacaoTransferencia, setConfirmacaoTransferencia] = useState('')

  const recarregar = useCallback(async () => {
    if (!usuario) return
    const chave = `familia:${usuario.id}`
    const usarRetrato = async () => {
      const retrato = await lerRetratoNuvem<MinhaFamilia | null>(chave, usuario.id)
      if (!retrato) return false
      setFamilia(retrato.dados); setRetratoEm(retrato.atualizadoEm); setErro('')
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { await usarRetrato(); return }
    setCarregando(true)
    try {
      const nova = await buscarMinhaFamilia()
      setFamilia(nova); setRetratoEm(null); setErro('')
      void guardarRetratoNuvem(chave, usuario.id, nova)
    } catch (e) {
      if (!(await usarRetrato())) setErro(e instanceof Error ? e.message : 'Não foi possível carregar a família.')
    } finally {
      setCarregando(false)
    }
  }, [usuario])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  useEffect(() => assinarEstadoSync(() => setUltimaAtualizacao(lerUltimaAtualizacao())), [])

  async function agir(acao: () => Promise<void>) {
    setErro('')
    setAviso('')
    setCarregando(true)
    try {
      await acao()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.')
    } finally {
      setCarregando(false)
    }
  }

  const convidar = () =>
    agir(async () => {
      const codigo = gerarCodigoConvite()
      await criarConvite({
        codigo,
        acesso: acessoConvite,
        nomeConvidado: nomeConvidado.trim(),
        relacao: relacao.trim(),
        nomeDono: meuNome.trim(),
      })
      setCodigoGerado(codigo)
      await atualizarFamiliaAtual()
      await recarregar()
      setAviso('Convite criado. Mande o link para a pessoa: ela abre, cria a conta e entra sozinha. Vale por 7 dias e só pode ser usado uma vez.')
    })

  const entrar = () =>
    agir(async () => {
      if (!codigoValido(codigoDigitado)) {
        throw new Error('Confira o código: são 8 letras e números, tipo K7QX-4MNP.')
      }
      const nova = await entrarNaFamilia(codigoDigitado, meuNome.trim())
      setFamilia(nova)
      setCodigoDigitado('')
      if (usuario) await reiniciarSync(usuario.id)
      setAviso('Você entrou na família. Os gastos, contas e orçamento da família já estão aqui.')
    })

  const mudarAcesso = (userId: string, acesso: Exclude<AcessoFamilia, 'dono'>) =>
    agir(async () => {
      setFamilia(await atualizarMembro(userId, { acesso }))
      setAviso('Acesso atualizado.')
    })

  const remover = (userId: string, nome: string, ehVoce: boolean) => {
    const texto = ehVoce
      ? 'Sair da família? Você perde o acesso aos dados comuns na nuvem; os dados continuam com quem criou. A cópia já baixada neste aparelho é apagada na próxima sincronização completa.'
      : `Remover ${nome || 'essa pessoa'} da família? Ela perde o acesso à nuvem na hora; a cópia já baixada no aparelho dela é apagada na próxima sincronização completa dela.`
    if (!window.confirm(texto)) return
    void agir(async () => {
      const nova = await removerMembro(userId)
      setFamilia(nova)
      if (ehVoce && usuario) await reiniciarSync(usuario.id)
      setAviso(ehVoce ? 'Você saiu da família.' : 'Pessoa removida da família.')
    })
  }

  const cancelar = () =>
    agir(async () => {
      setFamilia(await cancelarConvite())
      setCodigoGerado('')
      setAviso('Convite cancelado. Aquele código não vale mais.')
    })

  const conferirTransferencia = () =>
    agir(async () => {
      if (!destinoTransferencia) throw new Error('Escolha quem vai receber a propriedade.')
      setPreviaTransferencia(await previaTransferenciaFamilia(destinoTransferencia))
      setConfirmacaoTransferencia('')
    })

  const transferir = () => {
    const destino = familia?.membros.find((m) => m.userId === destinoTransferencia)
    const nome = destino?.nome || 'essa pessoa'
    if (
      !window.confirm(
        `Transferir a família e todos os dados dela para ${nome}? Você continua na família podendo lançar, ` +
          'mas quem administra convites e membros passa a ser ela, e o convite ativo é cancelado. ' +
          'Faça isso com o app fechado nos outros aparelhos; depois, todo mundo reabre o app para baixar os dados do novo dono.',
      )
    ) {
      return
    }
    void agir(async () => {
      const pendencias = await contarPendenciasOutbox().catch(() => 0)
      if (pendencias > 0) {
        throw new Error(
          'Há alterações neste aparelho aguardando para subir. Espere sincronizar e tente de novo.',
        )
      }
      const nova = await transferirPropriedadeFamilia(destinoTransferencia, confirmacaoTransferencia)
      setFamilia(nova)
      setPreviaTransferencia(null)
      setConfirmacaoTransferencia('')
      setDestinoTransferencia('')
      if (usuario) await reiniciarSync(usuario.id)
      setAviso(
        `Propriedade transferida para ${nome}. Peça para ela fechar e reabrir o app; os dados da família já são dela.`,
      )
    })
  }

  if (demonstracao) return <FamiliaDemonstracaoCard />

  return (
    <CardRecolhivel id="familia">
      <AvisoNuvemOffline oQue="a família e os convites" retratoEm={retratoEm} />
      <p className="mb-3 text-sm text-ink-secondary">
        Convide sua esposa, sua mãe, seu filho ou quem você quiser: cada pessoa entra com o login dela e todo
        mundo vê e lança nos mesmos dados da família, ao mesmo tempo. A exceção é a conta marcada como privada:
        ela e os lançamentos dela só aparecem para quem a marcou.
      </p>

      {!configurada || !usuario ? (
        <p className="text-sm text-ink-secondary">
          Para usar a família, entre na sua conta (botão de entrar no menu). Sem login, os dados ficam só neste
          aparelho.
        </p>
      ) : (
        <div className="space-y-4">
          {familia && (
            <div>
              <p className="mb-2 text-sm text-ink-secondary">
                {familia.souDono
                  ? 'Você criou esta família e administra quem entra.'
                  : `Você está na família como ${rotuloAcesso(familia.meuAcesso)}.`}{' '}
                <span className="text-ink-muted">{tempoRelativo(ultimaAtualizacao)}.</span>
              </p>
              {familia.meuAcesso === 'so_ver' && (
                <p className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                  Seu acesso é só para ver: lançamentos feitos neste aparelho não vão para a família.
                </p>
              )}
              <ul className="divide-y divide-hairline">
                {familia.membros.map((membro) => (
                  <li key={membro.userId} className="flex flex-wrap items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {membro.nome || 'Sem nome'}
                        {membro.ehVoce ? ' (você)' : ''}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {[membro.relacao, rotuloAcesso(membro.acesso)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {familia.souDono && membro.acesso !== 'dono' && (
                      <>
                        <Select
                          aria-label={`Acesso de ${membro.nome || 'membro'}`}
                          className="w-auto"
                          value={membro.acesso}
                          disabled={carregando || !online}
                          onChange={(e) =>
                            void mudarAcesso(membro.userId, e.target.value as Exclude<AcessoFamilia, 'dono'>)
                          }
                        >
                          <option value="pode_lancar">Pode lançar</option>
                          <option value="so_ver">Só vê</option>
                        </Select>
                        <Button
                          variant="danger"
                          disabled={carregando || !online}
                          onClick={() => remover(membro.userId, membro.nome, false)}
                        >
                          Remover
                        </Button>
                      </>
                    )}
                    {membro.ehVoce && membro.acesso !== 'dono' && (
                      <Button
                        variant="secondary"
                        disabled={carregando || !online}
                        onClick={() => remover(membro.userId, membro.nome, true)}
                      >
                        Sair da família
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {familia?.souDono && membrosElegiveisTransferencia(familia).length > 0 && (
            <div className="space-y-3 rounded-2xl bg-surface-2/60 p-3">
              <p className="text-sm font-medium text-ink">Transferir a propriedade da família</p>
              <p className="text-xs text-ink-muted">
                Passa a família e todos os dados dela para outra pessoa que já pode lançar. Você
                continua na família podendo lançar, mas deixa de administrar convites e membros.
                Conta privada continua só de quem a marcou. Faça com o app fechado nos outros
                aparelhos e reabra depois.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Quem recebe</Label>
                  <Select
                    aria-label="Quem recebe a propriedade da família"
                    value={destinoTransferencia}
                    disabled={carregando || !online}
                    onChange={(e) => {
                      setDestinoTransferencia(e.target.value)
                      setPreviaTransferencia(null)
                      setConfirmacaoTransferencia('')
                    }}
                  >
                    <option value="">Escolha…</option>
                    {membrosElegiveisTransferencia(familia).map((membro) => (
                      <option key={membro.userId} value={membro.userId}>
                        {membro.nome || 'Sem nome'}
                        {membro.relacao ? ` (${membro.relacao})` : ''}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button
                    variant="secondary"
                    disabled={carregando || !online || !destinoTransferencia}
                    onClick={() => void conferirTransferencia()}
                  >
                    Conferir antes de transferir
                  </Button>
                </div>
              </div>
              {previaTransferencia && !previaTransferencia.podeTransferir && (
                <div className="space-y-1" role="alert">
                  {previaTransferencia.motivos.map((motivo) => (
                    <p
                      key={motivo}
                      className="rounded-md bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                    >
                      {motivo}
                    </p>
                  ))}
                </div>
              )}
              {previaTransferencia?.podeTransferir && (
                <div className="space-y-3">
                  <p className="text-xs text-ink-muted">
                    Pronto para transferir: {previaTransferencia.totalLinhasFamilia} registro(s) da
                    família passam para {previaTransferencia.destinoNome || 'quem você escolheu'}.
                    Para confirmar, digite <strong>TRANSFERIR</strong> abaixo.
                  </p>
                  <div>
                    <Label>Confirmação</Label>
                    <Input
                      value={confirmacaoTransferencia}
                      onChange={(e) => setConfirmacaoTransferencia(e.target.value)}
                      placeholder="TRANSFERIR"
                      autoComplete="off"
                      autoCapitalize="characters"
                    />
                  </div>
                  <Button
                    variant="danger"
                    disabled={
                      carregando ||
                      !online ||
                      !confirmacaoTransferenciaValida(confirmacaoTransferencia)
                    }
                    onClick={transferir}
                  >
                    Transferir a propriedade
                  </Button>
                </div>
              )}
            </div>
          )}

          {(!familia || familia.souDono) && (
            <div className="space-y-3 rounded-2xl bg-surface-2/60 p-3">
              <p className="text-sm font-medium text-ink">Convidar alguém</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Nome da pessoa</Label>
                  <Input
                    value={nomeConvidado}
                    onChange={(e) => setNomeConvidado(e.target.value)}
                    placeholder="Ex: Nicole"
                  />
                </div>
                <div>
                  <Label>Quem é (esposa, mãe, filho…)</Label>
                  <Input
                    value={relacao}
                    onChange={(e) => setRelacao(e.target.value)}
                    placeholder="Ex: esposa"
                    list="relacoes-familia"
                  />
                  <datalist id="relacoes-familia">
                    {RELACOES_SUGERIDAS.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <Label>O que a pessoa pode fazer</Label>
                  <Select
                    value={acessoConvite}
                    onChange={(e) => setAcessoConvite(e.target.value as Exclude<AcessoFamilia, 'dono'>)}
                  >
                    <option value="pode_lancar">Ver e lançar</option>
                    <option value="so_ver">Só ver</option>
                  </Select>
                </div>
                <div>
                  <Label>Seu nome (como aparece para a família)</Label>
                  <Input value={meuNome} onChange={(e) => setMeuNome(e.target.value)} placeholder="Ex: Vitor" />
                </div>
              </div>
              <Button disabled={carregando || !online} onClick={() => void convidar()}>
                Enviar convite
              </Button>
              {codigoGerado && (
                <div className="space-y-2">
                  <p className="text-xs text-ink-muted">
                    Mande este link para a pessoa — ela abre, cria a conta e entra sozinha, sem
                    digitar código:
                  </p>
                  <BotoesConvite
                    link={linkConvite('familia', codigoGerado)}
                    texto={textoConviteFamilia({
                      nomeConvidado,
                      nomeDono: meuNome,
                      acesso: acessoConvite,
                      link: linkConvite('familia', codigoGerado),
                    })}
                  />
                  <p className="text-center text-xs text-ink-muted">
                    Código do convite: <span className="font-semibold tracking-widest">{codigoGerado}</span>
                  </p>
                </div>
              )}
              {!codigoGerado && familia?.conviteAtivo && (
                <p className="text-xs text-ink-muted">
                  Há um convite ativo
                  {familia.conviteAtivo.nomeConvidado ? ` para ${familia.conviteAtivo.nomeConvidado}` : ''} (
                  {rotuloAcesso(familia.conviteAtivo.acesso)}), válido até{' '}
                  {new Date(familia.conviteAtivo.expiraEm).toLocaleDateString('pt-BR')}. O link dele só
                  aparece quando é criado; enviar um convite novo cancela esse e mostra o link novo.
                </p>
              )}
              {familia?.conviteAtivo && (
                <Button variant="secondary" disabled={carregando || !online} onClick={() => void cancelar()}>
                  Cancelar convite ativo
                </Button>
              )}
            </div>
          )}

          {!familia && (
            <div className="space-y-3 rounded-2xl bg-surface-2/60 p-3">
              <p className="text-sm font-medium text-ink">Recebeu um convite?</p>
              <p className="text-xs text-ink-muted">
                Se recebeu o link, é só abrir: você entra sozinho, sem digitar nada. Se recebeu só o
                código, digite aqui. Entre na família antes de lançar: os gastos da família passam a
                aparecer aqui, e o que você já tiver neste aparelho é juntado.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Código do convite</Label>
                  <Input
                    value={codigoDigitado}
                    onChange={(e) => setCodigoDigitado(e.target.value.toUpperCase())}
                    placeholder="Ex: K7QX-4MNP"
                    autoCapitalize="characters"
                    autoComplete="off"
                  />
                </div>
                <div>
                  <Label>Seu nome</Label>
                  <Input value={meuNome} onChange={(e) => setMeuNome(e.target.value)} placeholder="Ex: Nicole" />
                </div>
              </div>
              <Button disabled={carregando || !online || !codigoDigitado.trim()} onClick={() => void entrar()}>
                Entrar na família
              </Button>
            </div>
          )}

          {erro && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-[#d03b3b] dark:bg-red-950/50 dark:text-red-300" role="alert">
              {erro}
            </p>
          )}
          {aviso && (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              {aviso}
            </p>
          )}
        </div>
      )}
    </CardRecolhivel>
  )
}
