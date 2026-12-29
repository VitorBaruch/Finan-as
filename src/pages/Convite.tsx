import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  codigoValido,
  entrarNaFamilia,
  normalizarCodigo,
  previaConviteFamilia,
  rotuloAcesso,
  type PreviaConviteFamilia,
} from '../cloud/familia'
import {
  aceitarConsultor,
  previaConviteConsultor,
  type AcessoConsultor,
  type PreviaConviteConsultor,
} from '../cloud/consultor'
import {
  erroTerminalConvite,
  guardarConvitePendente,
  lerConvitePendente,
  limparConvitePendente,
  mensagemEstadoConvite,
  type TipoConvite,
} from '../cloud/conviteLink'
import { reiniciarSync } from '../cloud/sync'
import { TelaLogin } from '../components/TelaLogin'
import { Logo } from '../components/Logo'
import { Button, Input, Label, Select } from '../components/ui'

type Fase = 'carregando' | 'boas-vindas' | 'aceitando' | 'aceito' | 'problema'

/**
 * Tela de quem abre o link do convite (/#/convite/CODIGO ou
 * /#/convite-consultor/CODIGO): boas-vindas com quem convidou e o
 * acesso, criar conta ou entrar, e o código é aceito sozinho ao
 * logar — sem digitar nada. Se precisar confirmar o e-mail, o
 * convite fica guardado no aparelho e o aceite acontece na volta.
 */
export default function Convite({ tipo }: { tipo: TipoConvite }) {
  const { codigo: codigoUrl = '' } = useParams()
  const codigo = normalizarCodigo(codigoUrl)
  const { configurada, usuario, carregando: carregandoAuth, demonstracao } = useAuthNuvem()
  const navegar = useNavigate()

  const [fase, setFase] = useState<Fase>('carregando')
  const [previaFamilia, setPreviaFamilia] = useState<PreviaConviteFamilia | null>(null)
  const [previaConsultor, setPreviaConsultor] = useState<PreviaConviteConsultor | null>(null)
  const [problema, setProblema] = useState('')
  // Escolhas de uma visita anterior a este mesmo link (ex.: saiu para
  // confirmar o e-mail) voltam preenchidas.
  const [pendenteAnterior] = useState(() => {
    if (demonstracao) return null
    const anterior = lerConvitePendente()
    return anterior?.tipo === tipo && anterior.codigo === codigo ? anterior : null
  })
  const [nome, setNome] = useState(pendenteAnterior?.nome ?? '')
  const [acessoConsultor, setAcessoConsultor] = useState<AcessoConsultor>(
    pendenteAnterior?.acessoConsultor ?? 'so_ver',
  )
  const [nomeFamilia, setNomeFamilia] = useState(pendenteAnterior?.nomeFamilia ?? '')
  const aceitandoPara = useRef<string | null>(null)

  const estado = tipo === 'familia' ? previaFamilia?.estado : previaConsultor?.estado
  const valido = estado === 'valido'

  // Guarda o convite assim que o link abre: se a pessoa sair para
  // confirmar o e-mail, o aceite continua de onde parou.
  useEffect(() => {
    if (demonstracao || !codigoValido(codigo)) return
    guardarConvitePendente({
      tipo,
      codigo,
      nome: pendenteAnterior?.nome,
      acessoConsultor: pendenteAnterior?.acessoConsultor,
      nomeFamilia: pendenteAnterior?.nomeFamilia,
      guardadoEm: pendenteAnterior?.guardadoEm,
    })
  }, [tipo, codigo, pendenteAnterior, demonstracao])

  // Prévia: quem convidou e o acesso, antes de qualquer conta.
  useEffect(() => {
    let ativo = true
    async function carregar() {
      if (demonstracao) return
      if (!codigoValido(codigo)) {
        setProblema('Esse link de convite está incompleto. Peça o link de novo para quem te convidou.')
        setFase('problema')
        return
      }
      if (!configurada) {
        setProblema('A nuvem não está configurada neste aparelho, então o convite não pode ser aceito aqui.')
        setFase('problema')
        return
      }
      try {
        if (tipo === 'familia') {
          const previa = await previaConviteFamilia(codigo)
          if (!ativo) return
          setPreviaFamilia(previa)
          if (previa.nomeConvidado) setNome((atual) => atual || previa.nomeConvidado)
          if (previa.estado !== 'valido') {
            setProblema(mensagemEstadoConvite(previa.estado, tipo))
            setFase('problema')
            limparConvitePendente()
            return
          }
        } else {
          const previa = await previaConviteConsultor(codigo)
          if (!ativo) return
          setPreviaConsultor(previa)
          if (previa.nomeFamilia) setNomeFamilia((atual) => atual || previa.nomeFamilia)
          if (previa.estado !== 'valido') {
            setProblema(mensagemEstadoConvite(previa.estado, tipo))
            setFase('problema')
            limparConvitePendente()
            return
          }
        }
        setFase((atual) => (atual === 'carregando' ? 'boas-vindas' : atual))
      } catch (e) {
        if (!ativo) return
        setProblema(
          e instanceof Error
            ? e.message
            : 'Não foi possível conferir o convite agora. Confira a internet e abra o link de novo.',
        )
        setFase('problema')
      }
    }
    void carregar()
    return () => {
      ativo = false
    }
  }, [tipo, codigo, configurada, demonstracao])

  const aceitar = useCallback(async () => {
    if (demonstracao || !usuario) return
    setFase('aceitando')
    setProblema('')
    try {
      if (tipo === 'familia') {
        await entrarNaFamilia(codigo, nome.trim())
        await reiniciarSync(usuario.id)
      } else {
        await aceitarConsultor(codigo, acessoConsultor, nomeFamilia.trim())
      }
      limparConvitePendente()
      setFase('aceito')
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : 'Não foi possível aceitar o convite agora.'
      if (erroTerminalConvite(mensagem)) limparConvitePendente()
      setProblema(mensagem)
      setFase('problema')
    }
  }, [usuario, tipo, codigo, nome, acessoConsultor, nomeFamilia, demonstracao])

  // Logou (agora ou voltando da confirmação de e-mail): aceita sozinho.
  useEffect(() => {
    if (demonstracao || !usuario || !valido) return
    if (aceitandoPara.current === usuario.id) return
    aceitandoPara.current = usuario.id
    void aceitar()
  }, [usuario, valido, aceitar, demonstracao])

  function guardarEscolhas(parcial: { nome?: string; acessoConsultor?: AcessoConsultor; nomeFamilia?: string }) {
    if (demonstracao) return
    const anterior = lerConvitePendente()
    guardarConvitePendente({
      tipo,
      codigo,
      nome: parcial.nome ?? nome,
      acessoConsultor: parcial.acessoConsultor ?? acessoConsultor,
      nomeFamilia: parcial.nomeFamilia ?? nomeFamilia,
      guardadoEm: anterior?.guardadoEm,
    })
  }

  const quemConvidou =
    tipo === 'familia'
      ? previaFamilia?.nomeDono
      : [previaConsultor?.nomeConsultor, previaConsultor?.nomeEmpresa].filter(Boolean).join(' · ')

  return (
    <div className="min-h-dvh px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <Logo className="mx-auto mb-3 h-16 w-16 drop-shadow-[0_10px_24px_rgb(76_29_149/0.45)]" />
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Finanças da Família</h1>
        </div>

        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white/70 p-6 shadow-[0_1px_0_0_rgb(255_255_255/0.9)_inset,0_20px_45px_-15px_rgb(37_99_235/0.25)] backdrop-blur-md dark:border-white/10 dark:bg-[#18191a]/78">
          {demonstracao ? (
            <>
              <h2 className="text-lg font-semibold text-ink">Convite na demonstração</h2>
              <p className="text-sm text-ink-secondary">
                Marina e Rafael já aparecem vinculados na família fictícia. Nenhum convite real
                foi aberto, guardado ou aceito aqui. Para usar um convite de verdade, saia da
                demonstração em Configurações e abra o link de novo.
              </p>
              <Button className="w-full py-2.5" onClick={() => navegar('/configuracoes')}>
                Ir para Configurações
              </Button>
            </>
          ) : fase === 'carregando' ? (
            <p className="text-center text-sm text-ink-secondary">Conferindo seu convite…</p>
          ) : null}

          {fase === 'problema' && (
            <>
              <h2 className="text-lg font-semibold text-ink">Esse convite não deu certo</h2>
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-950/50 dark:text-red-300">
                {problema}
              </p>
              <Button className="w-full py-2.5" onClick={() => navegar('/')}>
                Ir para o app
              </Button>
            </>
          )}

          {fase === 'aceitando' && (
            <p className="text-center text-sm text-ink-secondary">
              {tipo === 'familia' ? 'Entrando na família…' : 'Aceitando o consultor…'}
            </p>
          )}

          {fase === 'aceito' && (
            <>
              <h2 className="text-lg font-semibold text-ink">
                {tipo === 'familia' ? 'Você entrou na família! 🎉' : 'Pronto! 🎉'}
              </h2>
              <p className="text-sm text-ink-secondary">
                {tipo === 'familia'
                  ? 'Os gastos, contas e orçamento da família já estão aqui, e o que um lança aparece para todo mundo em tempo real.'
                  : 'Seu consultor já pode acompanhar a família do jeito que você escolheu. Você pode cortar o acesso quando quiser, em Configurações → Meu consultor.'}
              </p>
              <Button
                className="w-full py-2.5"
                onClick={() => navegar(tipo === 'familia' ? '/casal-e-familia' : '/')}
              >
                {tipo === 'familia' ? 'Ver a família' : 'Ir para o app'}
              </Button>
            </>
          )}

          {fase === 'boas-vindas' && valido && (
            <>
              <div>
                <h2 className="text-lg font-semibold text-ink">
                  {tipo === 'familia'
                    ? `${quemConvidou ? `${quemConvidou} te convidou` : 'Você foi convidado(a)'} para a família`
                    : `${quemConvidou ? `${quemConvidou} quer acompanhar` : 'Seu consultor quer acompanhar'} suas finanças`}
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  {tipo === 'familia' ? (
                    <>
                      {previaFamilia?.nomeConvidado ? `${previaFamilia.nomeConvidado}, ` : ''}
                      você vai {previaFamilia?.acesso === 'pode_lancar' ? 'ver e lançar' : 'ver'} os
                      gastos, contas e orçamento da família, junto com todo mundo, em tempo real
                      {previaFamilia?.acesso ? ` (acesso: ${rotuloAcesso(previaFamilia.acesso)})` : ''}.
                      Quem entra na família vê os gastos, contas e orçamento da família.
                    </>
                  ) : (
                    <>
                      Você escolhe se ele só vê os dados ou também pode lançar por você, e pode
                      revogar quando quiser — o corte vale na hora. Sem o seu aceite, ele não vê nada.
                    </>
                  )}
                </p>
                <p className="mt-2 text-xs text-ink-muted">
                  Crie sua conta ou entre: o convite é aceito sozinho, sem digitar código nenhum.
                </p>
              </div>

              {tipo === 'familia' ? (
                <div>
                  <Label>Seu nome (como aparece para a família)</Label>
                  <Input
                    value={nome}
                    onChange={(e) => {
                      setNome(e.target.value)
                      guardarEscolhas({ nome: e.target.value })
                    }}
                    placeholder="Ex.: Nicole"
                    autoComplete="name"
                  />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Nome da família</Label>
                    <Input
                      value={nomeFamilia}
                      onChange={(e) => {
                        setNomeFamilia(e.target.value)
                        guardarEscolhas({ nomeFamilia: e.target.value })
                      }}
                      placeholder="Ex.: Família Baruch"
                    />
                  </div>
                  <div>
                    <Label>Acesso dele</Label>
                    <Select
                      value={acessoConsultor}
                      onChange={(e) => {
                        const acesso = e.target.value as AcessoConsultor
                        setAcessoConsultor(acesso)
                        guardarEscolhas({ acessoConsultor: acesso })
                      }}
                    >
                      <option value="so_ver">Só vê</option>
                      <option value="pode_lancar">Pode ver e lançar</option>
                    </Select>
                  </div>
                </div>
              )}

              {!usuario && !carregandoAuth && (
                <div className="border-t border-hairline pt-4">
                  <TelaLogin
                    onModoLocal={() => undefined}
                    modoInicial="cadastrar"
                    mostrarModoLocal={false}
                    embutida
                    avisoConfirmacao="Seu convite ficou guardado neste aparelho: depois de confirmar e entrar, você entra na família automaticamente, sem abrir o link de novo."
                  />
                </div>
              )}
              {(carregandoAuth || usuario) && (
                <p className="text-center text-sm text-ink-secondary">Um instante…</p>
              )}
            </>
          )}
        </div>

        <p className="mt-3 text-center text-xs text-ink-muted">
          <Link to="/termos" className="hover:text-ink hover:underline">Termos de Uso</Link>
          {' · '}
          <Link to="/privacidade" className="hover:text-ink hover:underline">Privacidade</Link>
        </p>
      </div>
    </div>
  )
}
