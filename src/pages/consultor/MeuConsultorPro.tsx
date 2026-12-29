import { useCallback, useEffect, useState } from 'react'
import { Button, Card } from '../../components/ui'
import { useAuthNuvem } from '../../cloud/AuthContext'
import {
  buscarMeuConsultorPro,
  confirmarReuniao,
  responderProposta,
  type MeuConsultorPro,
} from '../../cloud/consultorPro'
import {
  ROTULO_PERIODICIDADE,
  ROTULO_STATUS_PROPOSTA,
  ROTULO_TIPO_ATUACAO,
  SEM_CONFLITOS,
} from '../../domain/consultorPro'
import { Selo } from '../nova/comum'
import { SeloConfirmacao } from './Agenda'
import { formatarData, formatarQuando, formatBRL, mensagemErro } from './comum'
import { PainelConsultorDemonstracaoCard } from '../../components/Demonstracao'

/**
 * "Meu consultor" (parte profissional), lado da família: quem é o
 * consultor (tipo de atuação, registro CVM, escopo, remuneração e
 * conflitos), proposta esperando aceite, próximas reuniões com link
 * de vídeo e confirmação, e recomendações registradas.
 *
 * Integração (coordenador): importar em src/pages/Configuracoes.tsx e
 * renderizar logo abaixo de <ConsultorCard />:
 *   import { MeuConsultorProCard } from './consultor/MeuConsultorPro'
 *   <ConsultorCard />
 *   <MeuConsultorProCard />
 * Sem consultor vinculado, o card não aparece.
 */
export function MeuConsultorProCard() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const [dados, setDados] = useState<MeuConsultorPro | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [agindo, setAgindo] = useState(false)

  const recarregar = useCallback(async () => {
    setDados(await buscarMeuConsultorPro())
  }, [])

  useEffect(() => {
    if (!usuario) return
    let vivo = true
    buscarMeuConsultorPro()
      .then((d) => {
        if (vivo) setDados(d)
      })
      .catch(() => {
        /* sem a parte pro liberada, o card simplesmente não aparece */
      })
    return () => {
      vivo = false
    }
  }, [usuario])

  if (demonstracao) return <PainelConsultorDemonstracaoCard />
  if (!configurada || !usuario || !dados || dados.vinculos.length === 0) return null

  async function agir(acao: () => Promise<void>, mensagem: string) {
    setErro(null)
    setAviso(null)
    setAgindo(true)
    try {
      await acao()
      await recarregar()
      setAviso(mensagem)
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setAgindo(false)
    }
  }

  const propostasPendentes = dados.propostas.filter((p) => p.status === 'enviada')
  const propostasAceitas = dados.propostas.filter((p) => p.status === 'aceita')
  const reunioesFuturas = dados.reunioes
    .filter((r) => r.status === 'agendada' && r.quando >= new Date().toISOString())
    .sort((a, b) => a.quando.localeCompare(b.quando))

  return (
    <Card>
      <h3 className="mb-1 text-sm font-semibold text-ink">Seu consultor, sem letra miúda</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        Como ele atua, o que está combinado, quanto custa e como ele ganha. Você aceita a proposta
        aqui e confirma as reuniões com um toque.
      </p>

      {erro && <p className="mb-3 text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}
      {aviso && (
        <p className="mb-3 text-sm font-medium text-emerald-600 dark:text-emerald-400">{aviso}</p>
      )}

      {dados.vinculos.map((vinculo) => {
        const c = vinculo.consultor
        return (
          <div key={vinculo.id} className="mb-3 rounded-2xl border border-hairline p-3">
            <p className="font-semibold text-ink">
              {c.nomeEmpresa || c.nomeConsultor || 'Seu consultor'}
            </p>
            <p className="text-xs text-ink-secondary">
              {ROTULO_TIPO_ATUACAO[c.tipoAtuacao]}
              {c.tipoAtuacao === 'consultor_cvm' && c.registroCvm
                ? ` · registro CVM ${c.registroCvm}`
                : ''}
              {c.nomeConsultor && c.nomeEmpresa ? ` · ${c.nomeConsultor}` : ''}
              {c.telefone ? ` · ${c.telefone}` : ''}
            </p>
            {c.escopo && (
              <p className="mt-2 text-sm text-ink-secondary">
                <strong className="text-ink">Escopo:</strong> {c.escopo}
              </p>
            )}
            {c.remuneracao && (
              <p className="mt-1 text-sm text-ink-secondary">
                <strong className="text-ink">Como ele ganha:</strong> {c.remuneracao}
              </p>
            )}
            <p className="mt-1 text-sm text-ink-secondary">
              <strong className="text-ink">Conflitos de interesse:</strong>{' '}
              {c.conflitos || SEM_CONFLITOS}
            </p>
          </div>
        )
      })}

      {propostasPendentes.map((proposta) => (
        <div
          key={proposta.id}
          className="mb-3 rounded-2xl border border-[var(--c-warn)]/40 bg-[var(--c-warn-soft)] p-3"
        >
          <p className="font-semibold text-ink">
            Proposta para você aceitar: {formatBRL(proposta.valor)}{' '}
            {ROTULO_PERIODICIDADE[proposta.periodicidade]}
          </p>
          <p className="mt-1 text-sm text-ink-secondary">{proposta.escopo}</p>
          <p className="mt-1 text-xs text-ink-muted">
            Versão {proposta.versao} · vencimento dia {proposta.diaVencimento}. Ao aceitar, fica
            registrado com data e versão.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              disabled={agindo}
              onClick={() =>
                void agir(
                  () => responderProposta(proposta.id, proposta.versao, 'aceita'),
                  'Proposta aceita. Obrigado pela confiança!',
                )
              }
            >
              Aceitar proposta
            </Button>
            <Button
              variant="secondary"
              disabled={agindo}
              onClick={() =>
                void agir(
                  () => responderProposta(proposta.id, proposta.versao, 'recusada'),
                  'Proposta recusada. Converse com seu consultor se quiser ajustar.',
                )
              }
            >
              Recusar
            </Button>
          </div>
        </div>
      ))}

      {propostasAceitas.map((proposta) => (
        <p key={proposta.id} className="mb-3 text-sm text-ink-secondary">
          <Selo tom="good">{ROTULO_STATUS_PROPOSTA[proposta.status]}</Selo>{' '}
          {formatBRL(proposta.valor)} {ROTULO_PERIODICIDADE[proposta.periodicidade]} · versão{' '}
          {proposta.versao}
          {proposta.aceitoEm ? ` · aceita em ${formatarData(proposta.aceitoEm)}` : ''}
        </p>
      ))}

      {reunioesFuturas.length > 0 && (
        <div className="mb-3">
          <p className="mb-1 text-sm font-semibold text-ink">Próximas reuniões</p>
          <ul className="grid gap-2">
            {reunioesFuturas.slice(0, 3).map((reuniao) => (
              <li key={reuniao.id} className="rounded-2xl border border-hairline p-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="flex-1 font-medium text-ink">{formatarQuando(reuniao.quando)}</p>
                  <SeloConfirmacao confirmacao={reuniao.confirmacao} />
                </div>
                {reuniao.pauta && (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-ink-secondary">{reuniao.pauta}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {reuniao.linkVideo && (
                    <a
                      href={reuniao.linkVideo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium text-ink transition hover:bg-hairline-strong/40"
                    >
                      Entrar na chamada de vídeo
                    </a>
                  )}
                  {reuniao.confirmacao !== 'confirmada' && (
                    <Button
                      disabled={agindo}
                      onClick={() =>
                        void agir(() => confirmarReuniao(reuniao.id, 'confirmada'), 'Reunião confirmada.')
                      }
                    >
                      Confirmar presença
                    </Button>
                  )}
                  {reuniao.confirmacao !== 'recusada' && (
                    <Button
                      variant="secondary"
                      disabled={agindo}
                      onClick={() =>
                        void agir(
                          () => confirmarReuniao(reuniao.id, 'recusada'),
                          'Avisamos seu consultor que esse horário não serve.',
                        )
                      }
                    >
                      Não posso nesse horário
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {dados.recomendacoes.length > 0 && (
        <div>
          <p className="mb-1 text-sm font-semibold text-ink">Recomendações de investimento</p>
          <ul className="space-y-2 text-sm text-ink-secondary">
            {dados.recomendacoes.slice(0, 3).map((r) => (
              <li key={r.id}>
                {r.texto}
                <span className="block text-xs text-ink-muted">
                  {formatarQuando(r.criadoEm)} · consultor registrado na CVM {r.registroCvm}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
