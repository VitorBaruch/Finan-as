import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from './ui'
import { backupExternoDevido, lerAgendamentoBackup } from '../db/backupAgendado'
import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Lembrete da cópia externa na tela Hoje — só aparece para quem ligou
 * o lembrete em Configurações → Backup e já venceu. Sem lembrete
 * ligado, nada aparece (sem poluição) e nada é exportado sozinho:
 * o toque leva para Configurações, onde a pessoa faz a cópia.
 */
export function LembreteBackupExterno() {
  const [agendamento] = useState(() => lerAgendamentoBackup())
  if (demonstracaoAtiva() || !backupExternoDevido(agendamento)) return null
  const ultima = agendamento.ultimoEm
    ? new Date(agendamento.ultimoEm).toLocaleDateString('pt-BR')
    : null
  return (
    <Card className="animar-subir animar-subir-1 mt-4 border-[var(--c-warn)]/40">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-lg font-semibold text-ink">Hora da cópia fora do app</p>
          <p className="mt-1 text-sm text-ink-secondary">
            {ultima
              ? `Sua última cópia externa foi em ${ultima}. Baixe outra e guarde fora do aparelho (ex.: seu Drive).`
              : 'Você ligou o lembrete, mas ainda não fez a primeira cópia externa. Baixe e guarde fora do aparelho (ex.: seu Drive).'}
          </p>
        </div>
        <Link
          to="/configuracoes"
          className="rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium text-ink hover:bg-hairline-strong/40"
        >
          Fazer cópia
        </Link>
      </div>
    </Card>
  )
}
