import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  montarResumoSemanal,
  prepararEmailResumoSemanalBrevo,
  textoResumoSemanal,
} from '../domain/resumoSemanal'
import { formatBRL, formatDataCurta, hojeISO } from '../domain/format'
import { Button, Card } from './ui'

/**
 * Resumo da semana no app: entrou, saiu, contas, assinaturas,
 * orçamento e uma ação sugerida. A versão mostrada inclui o privado
 * da própria pessoa; copiar/compartilhar e o e-mail preparado para o
 * Brevo NÃO carregam nenhum lançamento privado. E-mail não é enviado
 * daqui — só o texto/payload fica pronto (docs/resumo-semanal-brevo.md).
 */
export function ResumoSemanalCard() {
  const { usuario } = useAuthNuvem()
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])
  const [aviso, setAviso] = useState<string | null>(null)
  const [mostrarEmail, setMostrarEmail] = useState(false)

  const entrada = {
    lancamentos: lancamentos ?? [],
    contas: contas ?? [],
    categorias: categorias ?? [],
    orcamentos: orcamentos ?? [],
    recorrentes: recorrentes ?? [],
    hoje: hojeISO(),
    usuarioId: usuario?.id ?? null,
  }
  const resumo = useMemo(
    () => montarResumoSemanal({ ...entrada, incluirPrivadoProprio: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lancamentos, contas, categorias, orcamentos, recorrentes, usuario?.id],
  )
  const resumoSemPrivado = useMemo(
    () => montarResumoSemanal({ ...entrada, incluirPrivadoProprio: false }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lancamentos, contas, categorias, orcamentos, recorrentes, usuario?.id],
  )
  const email = useMemo(
    () => prepararEmailResumoSemanalBrevo(resumoSemPrivado),
    [resumoSemPrivado],
  )

  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoResumoSemanal(resumoSemPrivado))
      setAviso('Resumo copiado (sem lançamentos privados).')
    } catch {
      setAviso('Não consegui copiar neste aparelho.')
    }
  }

  async function compartilhar() {
    const texto = textoResumoSemanal(resumoSemPrivado)
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Resumo da semana', text: texto })
      } catch {
        // pessoa cancelou
      }
    } else {
      await copiar()
    }
  }

  return (
    <Card>
      <h3 className="text-sm font-semibold text-ink">
        Resumo da semana ({formatDataCurta(resumo.de)} a {formatDataCurta(resumo.ate)})
      </h3>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-surface-2 px-2 py-3">
          <p className="text-xs text-ink-secondary">Entrou</p>
          <p className="text-base font-semibold tabular-nums text-[var(--c-good)]">{formatBRL(resumo.entrou)}</p>
        </div>
        <div className="rounded-2xl bg-surface-2 px-2 py-3">
          <p className="text-xs text-ink-secondary">Saiu</p>
          <p className="text-base font-semibold tabular-nums text-[var(--c-bad)]">{formatBRL(resumo.saiu)}</p>
        </div>
        <div className="rounded-2xl bg-surface-2 px-2 py-3">
          <p className="text-xs text-ink-secondary">Saldo da semana</p>
          <p className="text-base font-semibold tabular-nums text-ink">{formatBRL(resumo.saldoSemana)}</p>
        </div>
      </div>

      <ul className="mt-3 space-y-1 text-sm text-ink-secondary">
        {resumo.vencidas.length > 0 && (
          <li className="font-medium text-[var(--c-bad)]">
            Contas vencidas: {resumo.vencidas.length} ({formatBRL(resumo.totalVencidas)}) —{' '}
            {resumo.vencidas.slice(0, 3).map((c) => c.descricao).join(', ')}
          </li>
        )}
        <li>
          {resumo.aVencer.length > 0
            ? `A vencer em 7 dias: ${resumo.aVencer.map((c) => `${c.descricao} ${formatBRL(c.valor)} (${formatDataCurta(c.data)})`).join('; ')}`
            : 'Nenhuma conta a vencer nos próximos 7 dias.'}
        </li>
        {resumo.assinaturas.quantidade > 0 && (
          <li>
            Assinaturas ativas: {resumo.assinaturas.quantidade} ({formatBRL(resumo.assinaturas.custoMensal)}/mês)
            {resumo.assinaturas.proximas.length > 0 &&
              ` · próximas: ${resumo.assinaturas.proximas.map((c) => c.descricao).join(', ')}`}
          </li>
        )}
        {resumo.orcamento.temOrcamento ? (
          <li>
            Orçamento do mês: gasto {formatBRL(resumo.orcamento.gastoTotal)} de{' '}
            {formatBRL(resumo.orcamento.limiteTotal)}
            {resumo.orcamento.categoriasEstouradas.length > 0 &&
              ` · estourado: ${resumo.orcamento.categoriasEstouradas.join(', ')}`}
            {resumo.orcamento.categoriasEmAtencao.length > 0 &&
              ` · atenção: ${resumo.orcamento.categoriasEmAtencao.join(', ')}`}
          </li>
        ) : (
          <li>Sem orçamento definido ainda: definir teto por categoria ajuda o resumo a avisar antes de estourar.</li>
        )}
      </ul>

      <p className="mt-3 rounded-2xl bg-[var(--c-accent-soft)] px-3 py-2 text-sm text-ink">
        <strong>Ação sugerida:</strong> {resumo.acaoSugerida}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={compartilhar}>Compartilhar resumo</Button>
        <Button variant="secondary" onClick={copiar}>Copiar</Button>
        <Button variant="secondary" onClick={() => setMostrarEmail((v) => !v)} aria-expanded={mostrarEmail}>
          {mostrarEmail ? 'Esconder e-mail preparado' : 'Ver e-mail preparado (Brevo)'}
        </Button>
      </div>
      {aviso && <p className="mt-2 text-xs font-medium text-[var(--c-good)]" aria-live="polite">{aviso}</p>}

      {mostrarEmail && (
        <div className="mt-3 rounded-2xl border border-hairline p-3">
          <p className="text-xs text-ink-muted">
            Este e-mail está só preparado para o Brevo — nada foi enviado. O envio de verdade será
            pelo servidor, com remetente verificado e sua autorização. A versão de e-mail não
            carrega lançamentos privados.
          </p>
          <p className="mt-2 text-sm font-semibold text-ink">{email.payload.subject}</p>
          <pre className="mt-1 whitespace-pre-wrap text-sm text-ink-secondary">{email.payload.textContent}</pre>
        </div>
      )}
    </Card>
  )
}
