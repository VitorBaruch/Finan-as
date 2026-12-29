import { useState } from 'react'
import { Button, Label, Select } from './ui'
import { montarBackup } from '../db/backup'
import {
  backupExternoDevido,
  compartilharBackup,
  lerAgendamentoBackup,
  proximoBackupDevido,
  registrarBackupExternoFeito,
  salvarAgendamentoBackup,
  salvarBackupEmPasta,
  suportaCompartilharArquivo,
  suportaSalvarEmPasta,
  type AgendamentoBackup,
  type FrequenciaBackup,
} from '../db/backupAgendado'
import { registrarBackupBaixado } from '../cloud/preferenciasSeguranca'
import { demonstracaoAtiva } from '../demonstracao/modo'
import {
  limparErrosRegistrados,
  listarErrosRegistrados,
  montarDiagnostico,
} from '../infra/monitoramento'

/**
 * Cópia externa agendada neste aparelho + diagnóstico de erros.
 * Fica dentro do card Backup (Configurações): frequência do lembrete,
 * salvar em pasta (computador) ou compartilhar (celular), e o
 * diagnóstico sanitizado para mandar a quem for ajudar.
 * Limite honesto na tela: com o app fechado nada é exportado sozinho.
 */

function formatarData(iso: string | null): string {
  if (!iso) return 'nunca por aqui'
  return new Date(iso).toLocaleDateString('pt-BR')
}

export function BackupAgendadoCard() {
  const [agendamento, setAgendamento] = useState<AgendamentoBackup>(() => lerAgendamentoBackup())
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [trabalhando, setTrabalhando] = useState(false)
  const [totalErros, setTotalErros] = useState(() => listarErrosRegistrados().length)
  const demonstracao = demonstracaoAtiva()

  const devido = backupExternoDevido(agendamento)
  const proximo = proximoBackupDevido(agendamento)

  function trocarFrequencia(frequencia: FrequenciaBackup) {
    const novo = { ...agendamento, frequencia }
    setAgendamento(novo)
    salvarAgendamentoBackup(novo)
  }

  async function exportar(modo: 'pasta' | 'compartilhar') {
    if (demonstracao) {
      setMensagem('Na demonstração, nenhum arquivo real é exportado.')
      return
    }
    setTrabalhando(true)
    setMensagem(null)
    try {
      const backup = await montarBackup()
      const nome = `financas-familiares-backup-${backup.exportadoEm.slice(0, 10)}.json`
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      const feito =
        modo === 'pasta' ? await salvarBackupEmPasta(blob, nome) : await compartilharBackup(blob, nome)
      if (feito) {
        setAgendamento(registrarBackupExternoFeito())
        void registrarBackupBaixado()
        setMensagem('Cópia externa feita. Guarde esse arquivo em lugar seguro (ex.: seu Drive).')
      }
    } catch {
      setMensagem('Não foi possível exportar agora. Use o botão “Baixar backup” acima.')
    } finally {
      setTrabalhando(false)
    }
  }

  function baixarDiagnostico() {
    const blob = new Blob([montarDiagnostico()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `financas-familia-diagnostico-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mt-4 border-t border-hairline pt-4">
      <h4 className="mb-1 text-sm font-semibold text-ink">Cópia fora do app, com lembrete</h4>
      <p className="mb-3 text-sm text-ink-secondary">
        Escolha de quanto em quanto tempo quer guardar uma cópia fora do app (pasta do computador
        ou seu Drive). O app avisa aqui quando vencer — com o app fechado, nada é exportado
        sozinho.
      </p>
      {devido && (
        <p role="status" className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
          Está na hora da cópia externa (última: {formatarData(agendamento.ultimoEm)}).
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label>Lembrar</Label>
          <Select
            value={agendamento.frequencia}
            onChange={(e) => trocarFrequencia(e.target.value as FrequenciaBackup)}
            aria-label="Frequência do lembrete de backup externo"
          >
            <option value="desligado">Não lembrar</option>
            <option value="semanal">Toda semana</option>
            <option value="mensal">Todo mês</option>
          </Select>
        </div>
        {suportaSalvarEmPasta() && (
          <Button variant="secondary" disabled={trabalhando} onClick={() => void exportar('pasta')}>
            Salvar em uma pasta…
          </Button>
        )}
        {suportaCompartilharArquivo() && (
          <Button variant="secondary" disabled={trabalhando} onClick={() => void exportar('compartilhar')}>
            Compartilhar cópia…
          </Button>
        )}
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Última cópia externa: {formatarData(agendamento.ultimoEm)}
        {proximo && !devido ? ` · próxima até ${proximo.toLocaleDateString('pt-BR')}` : ''}
      </p>
      {mensagem && <p className="mt-2 text-sm text-ink-secondary">{mensagem}</p>}

      {!demonstracao && (
        <div className="mt-4 border-t border-hairline pt-4">
          <h4 className="mb-1 text-sm font-semibold text-ink">Diagnóstico de erros</h4>
          <p className="mb-3 text-sm text-ink-secondary">
            Se algo quebrar, o app guarda aqui um registro sanitizado do erro (sem e-mail, sem
            valores, sem descrições) — {totalErros === 0 ? 'nenhum até agora' : `${totalErros} neste aparelho`}.
            Nada sai daqui sem você baixar e mandar.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={totalErros === 0} onClick={baixarDiagnostico}>
              Baixar diagnóstico
            </Button>
            <Button
              variant="secondary"
              disabled={totalErros === 0}
              onClick={() => {
                limparErrosRegistrados()
                setTotalErros(0)
              }}
            >
              Limpar registros
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
