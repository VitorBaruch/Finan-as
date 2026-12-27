import { useEffect, useState } from 'react'
import { Button, Card, Label, Select } from '../../components/ui'
import { buscarPainelPro, salvarPerfilPro } from '../../cloud/consultorPro'
import {
  DESCRICAO_TIPO_ATUACAO,
  PERFIL_PRO_PADRAO,
  ROTULO_TIPO_ATUACAO,
  SEM_CONFLITOS,
  podeRecomendarInvestimento,
  validarPerfilPro,
  type PerfilPro,
  type TipoAtuacao,
} from '../../domain/consultorPro'
import { AjudaSecao, CampoArea, CampoTexto, ErroFormulario, TituloSecao, mensagemErro } from './comum'

/**
 * Perfil/escopo do consultor: como ele atua, registro CVM quando é o
 * caso, escopo, remuneração e conflitos — tudo visível para a família
 * em Configurações > Meu consultor. A trava de recomendação nasce
 * daqui (e é conferida de novo no banco).
 */
export function SecaoPerfilEscopo() {
  const [perfil, setPerfil] = useState<PerfilPro>(PERFIL_PRO_PADRAO)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let vivo = true
    buscarPainelPro()
      .then((painel) => {
        if (vivo) setPerfil(painel.perfil)
      })
      .catch((e) => {
        if (vivo) setErro(mensagemErro(e))
      })
      .finally(() => {
        if (vivo) setCarregando(false)
      })
    return () => {
      vivo = false
    }
  }, [])

  function mudar(campo: keyof PerfilPro, valor: string) {
    setPerfil((atual) => ({ ...atual, [campo]: valor }))
    setSalvo(false)
  }

  async function salvar() {
    const problema = validarPerfilPro(perfil)
    if (problema) return setErro(problema)
    setErro(null)
    setSalvando(true)
    try {
      await salvarPerfilPro({
        ...perfil,
        registroCvm: perfil.tipoAtuacao === 'consultor_cvm' ? perfil.registroCvm : '',
        conflitos: perfil.conflitos.trim() || SEM_CONFLITOS,
      })
      setSalvo(true)
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <TituloSecao
        acao={
          <AjudaSecao titulo="Perfil e escopo">
            A família vê este perfil em Configurações &gt; Meu consultor: como você atua, o que
            está no seu escopo, como você ganha e se há conflito de interesse. Recomendação
            individualizada de investimento só fica liberada para consultor de valores
            mobiliários registrado na CVM, com o número do registro aqui.
          </AjudaSecao>
        }
      >
        Como você atua (a família vê)
      </TituloSecao>

      {carregando ? (
        <p className="text-sm text-ink-secondary">Carregando seu perfil…</p>
      ) : (
        <div className="grid gap-3">
          <div>
            <Label>Tipo de atuação</Label>
            <Select
              value={perfil.tipoAtuacao}
              onChange={(e) => mudar('tipoAtuacao', e.target.value as TipoAtuacao)}
            >
              {(Object.keys(ROTULO_TIPO_ATUACAO) as TipoAtuacao[]).map((tipo) => (
                <option key={tipo} value={tipo}>
                  {ROTULO_TIPO_ATUACAO[tipo]}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-ink-muted">{DESCRICAO_TIPO_ATUACAO[perfil.tipoAtuacao]}</p>
          </div>

          {perfil.tipoAtuacao === 'consultor_cvm' && (
            <CampoTexto
              rotulo="Número do registro na CVM"
              valor={perfil.registroCvm}
              aoMudar={(v) => mudar('registroCvm', v)}
              placeholder="Ex.: CVM 12345"
              ajuda="A família vê esse número junto do seu nome e em cada recomendação registrada."
            />
          )}

          <CampoArea
            rotulo="Escopo: o que você faz (e o que não faz)"
            valor={perfil.escopo}
            aoMudar={(v) => mudar('escopo', v)}
            placeholder="Ex.: Organizo orçamento, dívidas e reserva da família e acompanho todo mês. Não indico investimento específico."
          />
          <CampoArea
            rotulo="Como você é remunerado"
            valor={perfil.remuneracao}
            aoMudar={(v) => mudar('remuneracao', v)}
            placeholder="Ex.: Honorário mensal pago pela família, sem comissão de banco ou corretora."
            linhas={2}
          />
          <CampoArea
            rotulo="Conflitos de interesse"
            valor={perfil.conflitos}
            aoMudar={(v) => mudar('conflitos', v)}
            placeholder={SEM_CONFLITOS}
            linhas={2}
          />

          <p className="rounded-2xl bg-surface-2/70 px-3.5 py-2.5 text-sm text-ink-secondary">
            {podeRecomendarInvestimento(perfil)
              ? 'Com o registro informado, o campo de recomendação de investimento fica liberado na ficha de cada família.'
              : 'No seu perfil atual, o campo de recomendação individualizada de investimento fica bloqueado na ficha da família, com o aviso do porquê.'}
          </p>

          <ErroFormulario erro={erro} />
          {salvo && (
            <p className="rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-xs font-semibold text-[var(--c-good)]">
              Perfil salvo. A família já vê assim.
            </p>
          )}
          <Button onClick={salvar} disabled={salvando} className="w-full py-3">
            {salvando ? 'Salvando…' : 'Salvar perfil e escopo'}
          </Button>
        </div>
      )}
    </Card>
  )
}
