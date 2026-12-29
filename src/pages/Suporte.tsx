import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, Input, Label, PageHeader, Select } from '../components/ui'
import { useModoSimples } from '../components/useModoSimples'
import { useRede } from '../components/estadoOfflineUtil'
import { demonstracaoAtiva } from '../demonstracao/modo'
import {
  buscarFaq,
  CANAL_SUPORTE,
  CHECKLIST_BETA,
  CHAVE_CHECKLIST_BETA,
  CHAVE_METRICAS_LOCAIS,
  definirConsentimentoMetricas,
  interpretarChecklistBeta,
  interpretarMetricasLocais,
  LIMITE_MENSAGEM_FEEDBACK,
  prepararFeedback,
  progressoChecklistBeta,
  registrarEventoLocal,
  resumoMetricasLocais,
  STATUS_SERVICO,
  textoConviteBeta,
  TIPOS_FEEDBACK,
  type EstadoChecklistBeta,
  type EventoMetricaLocal,
  type MetricasLocais,
  type TipoFeedback,
} from '../domain/suporteBeta'

/**
 * Suporte e beta: canal provisório honesto, FAQ, feedback preparado no
 * aparelho (nada é enviado automaticamente), teste guiado do beta e
 * métricas apenas locais/consentidas.
 *
 * Esta tela não lê nenhum dado financeiro: nem banco local, nem nuvem.
 * Checklist e métricas ficam em localStorage comum — na demonstração o
 * snapshot da demo isola essas chaves do estado real.
 */

function lerLocal(chave: string): string | null {
  try {
    return localStorage.getItem(chave)
  } catch {
    return null
  }
}

function gravarLocal(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor)
  } catch {
    // vale só nesta visita
  }
}

export default function Suporte() {
  const demonstracao = demonstracaoAtiva()
  const [simples] = useModoSimples()
  const online = useRede()

  const [buscaFaq, setBuscaFaq] = useState('')
  const faq = useMemo(() => buscarFaq(buscaFaq), [buscaFaq])

  const [tipo, setTipo] = useState<TipoFeedback>('erro')
  const [tela, setTela] = useState('')
  const [mensagem, setMensagem] = useState('')
  const [diagnostico, setDiagnostico] = useState(false)
  const [avisoAcao, setAvisoAcao] = useState<string | null>(null)

  const [checklist, setChecklist] = useState<EstadoChecklistBeta>(() =>
    interpretarChecklistBeta(lerLocal(CHAVE_CHECKLIST_BETA)),
  )
  const progresso = progressoChecklistBeta(checklist)

  const [metricas, setMetricas] = useState<MetricasLocais>(() =>
    interpretarMetricasLocais(lerLocal(CHAVE_METRICAS_LOCAIS)),
  )

  function contar(evento: EventoMetricaLocal) {
    setMetricas((atual) => {
      const proximo = registrarEventoLocal(atual, evento)
      if (proximo !== atual) gravarLocal(CHAVE_METRICAS_LOCAIS, JSON.stringify(proximo))
      return proximo
    })
  }

  // Contagem local só existe se a pessoa já ligou o opt-in antes.
  useEffect(() => {
    contar('abriu-suporte')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const feedback = useMemo(
    () =>
      prepararFeedback({
        tipo,
        tela,
        mensagem,
        incluirDiagnostico: diagnostico,
        demonstracao,
        modoSimples: simples,
        online,
      }),
    [tipo, tela, mensagem, diagnostico, demonstracao, simples, online],
  )

  async function copiar(texto: string, aviso: string, evento?: EventoMetricaLocal) {
    try {
      await navigator.clipboard.writeText(texto)
      setAvisoAcao(aviso)
      if (evento) contar(evento)
    } catch {
      setAvisoAcao('Não deu para copiar automaticamente — selecione o texto da prévia e copie na mão.')
    }
  }

  async function compartilhar(texto: string, titulo: string, evento: EventoMetricaLocal) {
    if (navigator.share) {
      try {
        await navigator.share({ title: titulo, text: texto })
        contar(evento)
        setAvisoAcao('Compartilhamento aberto: você escolhe para onde vai. Nada foi enviado pelo app.')
      } catch {
        // pessoa cancelou: nada acontece
      }
    } else {
      await copiar(texto, 'Texto copiado — cole onde quiser enviar.', evento)
    }
  }

  function alternarItemBeta(id: string, feito: boolean) {
    setChecklist((atual) => {
      const proximo = { ...atual, [id]: feito }
      gravarLocal(CHAVE_CHECKLIST_BETA, JSON.stringify(proximo))
      return proximo
    })
    if (feito) contar('concluiu-item-beta')
  }

  function alternarConsentimento(consentido: boolean) {
    const hoje = new Date().toISOString().slice(0, 10)
    setMetricas((atual) => {
      const proximo = definirConsentimentoMetricas(atual, consentido, hoje)
      gravarLocal(CHAVE_METRICAS_LOCAIS, JSON.stringify(proximo))
      return proximo
    })
    setAvisoAcao(
      consentido
        ? 'Contadores locais ligados neste aparelho. Nada sai daqui sozinho.'
        : 'Contadores locais desligados e apagados deste aparelho.',
    )
  }

  const linkApp = `${window.location.origin}${window.location.pathname}`
  const convite = textoConviteBeta(linkApp)

  return (
    <>
      <PageHeader
        title="Suporte e beta"
        subtitle="Canal provisório, perguntas frequentes, feedback e teste guiado — sem letra miúda."
      />

      {demonstracao && (
        <Card className="mb-4">
          <p className="text-sm text-ink-secondary">
            Você está na <strong className="text-ink">demonstração</strong> (família fictícia, isolada dos dados
            reais). O checklist e os contadores desta tela valem só dentro da demonstração e não misturam com a
            sua conta.
          </p>
        </Card>
      )}

      <div className="space-y-4">
        <Card>
          <h3 className="mb-2 text-base font-semibold text-ink">Status de hoje, sem maquiagem</h3>
          <div className="space-y-3">
            {STATUS_SERVICO.map((item) => (
              <div key={item.id}>
                <p className="text-sm font-medium text-ink">{item.titulo}</p>
                <p className="text-sm leading-relaxed text-ink-secondary">{item.texto}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-ink-secondary">
            Canal provisório de suporte e privacidade:{' '}
            <a className="font-medium text-ink underline" href={`mailto:${CANAL_SUPORTE}`}>
              {CANAL_SUPORTE}
            </a>{' '}
            · <Link className="font-medium text-ink underline" to="/privacidade">Privacidade</Link> ·{' '}
            <Link className="font-medium text-ink underline" to="/termos">Termos de Uso</Link>
          </p>
        </Card>

        <Card>
          <h3 className="mb-2 text-base font-semibold text-ink">Perguntas frequentes</h3>
          <Label>Buscar nas perguntas</Label>
          <Input
            value={buscaFaq}
            onChange={(e) => {
              setBuscaFaq(e.target.value)
              if (e.target.value.trim().length === 3) contar('buscou-faq')
            }}
            placeholder="Ex.: banco, exportar, conta, beta…"
            aria-label="Buscar nas perguntas frequentes"
          />
          <div className="mt-3 space-y-2">
            {faq.length === 0 && (
              <p className="text-sm text-ink-secondary">
                Nada encontrado para essa busca. Tente outra palavra ou escreva pelo formulário de feedback abaixo.
              </p>
            )}
            {faq.map((item) => (
              <details key={item.id} className="rounded-xl border border-hairline px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium text-ink">{item.pergunta}</summary>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{item.resposta}</p>
                {item.rota && (
                  <p className="mt-2">
                    <Link className="text-sm font-medium text-ink underline" to={item.rota}>
                      {item.rotuloLink ?? 'Abrir'}
                    </Link>
                  </p>
                )}
              </details>
            ))}
          </div>
        </Card>

        <Card>
          <h3 className="mb-2 text-base font-semibold text-ink">Enviar feedback (você revisa e envia)</h3>
          <p className="mb-3 text-sm leading-relaxed text-ink-secondary">
            Este formulário <strong className="text-ink">não envia nada automaticamente</strong> e não lê os seus
            dados financeiros. Ele só prepara um texto neste aparelho, sem valores, contas, nome ou e-mail por
            padrão. Você revisa a prévia e decide: copiar, compartilhar ou abrir o seu e-mail. Não cole senha,
            CPF, número de cartão/conta nem extrato.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Tipo</Label>
              <Select value={tipo} onChange={(e) => setTipo(e.target.value as TipoFeedback)} aria-label="Tipo de feedback">
                {TIPOS_FEEDBACK.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.rotulo}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Tela onde aconteceu (opcional)</Label>
              <Input
                value={tela}
                onChange={(e) => setTela(e.target.value)}
                maxLength={80}
                placeholder="Ex.: Hoje, Lançamentos, Configurações…"
              />
            </div>
          </div>
          <div className="mt-3">
            <Label>O que aconteceu?</Label>
            <textarea
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
              maxLength={LIMITE_MENSAGEM_FEEDBACK}
              rows={5}
              placeholder="Conte o passo a passo: o que você fez, o que esperava e o que aconteceu."
              className="w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 text-sm text-ink placeholder:text-ink-muted backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5"
            />
            <p className="mt-1 text-xs text-ink-muted">
              {mensagem.length}/{LIMITE_MENSAGEM_FEEDBACK} caracteres
            </p>
          </div>
          <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={diagnostico}
              onChange={(e) => setDiagnostico(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Incluir diagnóstico opcional (versão do app e contexto genérico: demonstração/conta real, modo
              simples, online/offline). Nunca inclui valores, contas ou identificadores.
            </span>
          </label>

          {feedback.avisos.length > 0 && (
            <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-200" role="alert">
              {feedback.avisos.map((aviso) => (
                <p key={aviso}>{aviso}</p>
              ))}
            </div>
          )}

          <details className="mt-3 rounded-xl border border-hairline px-3 py-2" open={!simples}>
            <summary className="cursor-pointer text-sm font-medium text-ink">Prévia do texto (revise antes de enviar)</summary>
            <pre className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-secondary">{feedback.textoCompleto}</pre>
          </details>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => void copiar(feedback.textoCompleto, 'Feedback copiado. Cole onde quiser enviar.', 'copiou-feedback')}
            >
              Copiar feedback
            </Button>
            <Button
              variant="secondary"
              onClick={() => void compartilhar(feedback.textoCompleto, 'Feedback — Finanças da Família', 'compartilhou-feedback')}
            >
              Compartilhar
            </Button>
            <a
              href={feedback.linkEmail}
              onClick={() => {
                contar('preparou-feedback')
                contar('abriu-email-feedback')
              }}
              className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-3 py-2 text-sm font-medium text-accent-ink shadow-md shadow-blue-500/20 transition hover:opacity-90"
            >
              Abrir meu e-mail para enviar
            </a>
          </div>
          <p className="mt-2 text-xs text-ink-muted">
            Abrir o e-mail só preenche destinatário, assunto e texto no seu aplicativo de e-mail — o envio é você
            quem confirma lá.
          </p>
        </Card>

        <Card>
          <h3 className="mb-2 text-base font-semibold text-ink">Teste guiado do beta</h3>
          <p className="mb-3 text-sm text-ink-secondary">
            Um roteiro curto para conhecer o app com segurança, começando pela demonstração isolada. Marque o que
            já fez: fica guardado só neste aparelho ({progresso.feitos} de {progresso.total}).
          </p>
          <div className="space-y-2">
            {CHECKLIST_BETA.map((item) => (
              <div key={item.id} className="rounded-xl border border-hairline px-3 py-2">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={!!checklist[item.id]}
                    onChange={(e) => alternarItemBeta(item.id, e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>{item.titulo}</span>
                </label>
                <p className="mt-1 pl-6 text-sm leading-relaxed text-ink-secondary">{item.como}</p>
                {item.rota && (
                  <p className="mt-1 pl-6">
                    <Link className="text-sm font-medium text-ink underline" to={item.rota}>
                      {item.rotuloLink ?? 'Abrir'}
                    </Link>
                  </p>
                )}
              </div>
            ))}
          </div>

          <h4 className="mt-5 mb-2 text-sm font-semibold text-ink">Convidar alguém para testar</h4>
          <p className="mb-3 text-sm leading-relaxed text-ink-secondary">
            O convite não leva nenhum dado seu: é só um texto com o link do app, avisando que é beta, gratuito
            hoje e que dá para começar pela demonstração.
          </p>
          <details className="rounded-xl border border-hairline px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-ink">Prévia do convite</summary>
            <pre className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-secondary">{convite}</pre>
          </details>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => void copiar(convite, 'Convite copiado. Cole onde quiser enviar.', 'copiou-convite-beta')}
            >
              Copiar convite
            </Button>
            <Button
              variant="secondary"
              onClick={() => void compartilhar(convite, 'Convite — Finanças da Família (beta)', 'copiou-convite-beta')}
            >
              Compartilhar convite
            </Button>
          </div>
        </Card>

        <Card>
          <h3 className="mb-2 text-base font-semibold text-ink">Métricas locais (só se você ligar)</h3>
          <p className="mb-3 text-sm leading-relaxed text-ink-secondary">
            Desligado por padrão. Se ligar, o app conta apenas ações desta tela (abrir o suporte, buscar no FAQ,
            preparar feedback, concluir itens do teste) <strong className="text-ink">neste aparelho</strong>: sem
            nome, e-mail, valores, contas ou qualquer dado financeiro, e sem enviar nada para servidor. Serve
            para você mostrar, se quiser, como usou o beta — copiando o resumo por vontade própria. Desligar
            apaga os contadores.
          </p>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={metricas.consentido}
              onChange={(e) => alternarConsentimento(e.target.checked)}
              className="mt-0.5"
            />
            <span>Contar ações desta tela neste aparelho (métricas locais consentidas)</span>
          </label>
          {metricas.consentido && (
            <>
              <pre className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-hairline px-3 py-2 text-sm text-ink-secondary">
                {resumoMetricasLocais(metricas)}
              </pre>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => void copiar(resumoMetricasLocais(metricas), 'Resumo das métricas locais copiado.')}
                >
                  Copiar resumo
                </Button>
                <Button variant="danger" onClick={() => alternarConsentimento(false)}>
                  Apagar contadores
                </Button>
              </div>
            </>
          )}
        </Card>

        {avisoAcao && (
          <p className="text-sm font-medium text-ink" role="status">
            {avisoAcao}
          </p>
        )}
      </div>
    </>
  )
}
