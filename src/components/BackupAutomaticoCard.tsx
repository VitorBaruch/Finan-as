import { useCallback, useEffect, useState } from 'react'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  baixarCopiaBackup,
  buscarEstadoBackupAutomatico,
  executarBackupAgora,
  formatarTamanho,
  type EstadoBackupAutomatico,
} from '../cloud/backupAutomatico'
import { Button, Card } from './ui'
import { AvisoNuvemOffline } from './EstadoOffline'
import { BackupAutomaticoDemonstracaoCard } from './Demonstracao'
import { guardarRetratoNuvem, lerRetratoNuvem, useRede } from './estadoOfflineUtil'

/**
 * Backup automático da nuvem: todo dia às 03:30 o servidor copia
 * todas as tabelas para um cofre privado (bucket) e guarda os
 * últimos 14 diários e 8 semanais. Este card mostra a última
 * execução e oferece "fazer backup agora" e "baixar cópia".
 *
 * Só aparece para o administrador do backup (o dono): o arquivo tem
 * os dados de todos os usuários. Sem login, mostra só o aviso curto.
 */
export default function BackupAutomaticoCard() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const [estado, setEstado] = useState<EstadoBackupAutomatico | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [acaoEmCurso, setAcaoEmCurso] = useState<'executar' | 'baixar' | null>(null)
  const [mensagem, setMensagem] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [retratoEm, setRetratoEm] = useState<number | null>(null)
  const online = useRede()

  const recarregar = useCallback(async () => {
    if (!usuario) return
    const chave = `backup-automatico:${usuario.id}`
    const usarRetrato = async () => {
      const retrato = await lerRetratoNuvem<EstadoBackupAutomatico>(chave, usuario.id)
      if (!retrato) return false
      setEstado(retrato.dados); setRetratoEm(retrato.atualizadoEm)
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { await usarRetrato(); return }
    setCarregando(true)
    try {
      const novo = await buscarEstadoBackupAutomatico()
      setEstado(novo); setRetratoEm(null)
      void guardarRetratoNuvem(chave, usuario.id, novo)
    } catch {
      if (!(await usarRetrato())) setEstado(null)
    } finally {
      setCarregando(false)
    }
  }, [usuario])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  if (demonstracao) return <BackupAutomaticoDemonstracaoCard />
  if (!configurada) return null

  if (!usuario) {
    return (
      <Card>
        <h3 className="mb-2 text-sm font-semibold text-ink">Backup automático</h3>
        <p className="text-sm text-ink-secondary">
          Logado na nuvem, o servidor faz uma cópia de todos os dados todo dia às 03:30 e guarda as últimas
          semanas. Entre na sua conta para ver a última cópia e baixar uma para guardar fora daqui.
        </p>
      </Card>
    )
  }

  // Logado mas não é o administrador do backup: o card não é para esta conta.
  if (!carregando && estado && !estado.ehAdministrador) return null

  const sucesso = estado?.ultimoSucesso ?? null
  const ultima = estado?.ultima ?? null
  const ultimaFalhou = ultima?.status === 'erro'

  async function fazerAgora() {
    setAcaoEmCurso('executar')
    setMensagem(null)
    try {
      const resultado = await executarBackupAgora()
      setMensagem({
        tipo: 'ok',
        texto: `Backup feito agora: ${resultado.totalLinhas} linhas em ${formatarTamanho(resultado.tamanhoBytes)}.`,
      })
      await recarregar()
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'O backup falhou.' })
      await recarregar()
    } finally {
      setAcaoEmCurso(null)
    }
  }

  async function baixarCopia() {
    setAcaoEmCurso('baixar')
    setMensagem(null)
    try {
      const nome = await baixarCopiaBackup()
      setMensagem({
        tipo: 'ok',
        texto: `Cópia baixada (${nome}). Guarde fora do aparelho, por exemplo no Google Drive.`,
      })
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível baixar a cópia.' })
    } finally {
      setAcaoEmCurso(null)
    }
  }

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Backup automático</h3>
      <AvisoNuvemOffline oQue="o backup automático" retratoEm={retratoEm} />
      <p className="mb-3 text-sm text-ink-secondary">
        Todo dia às 03:30 o servidor copia todas as tabelas da nuvem para um cofre privado e guarda os últimos 14
        dias e as últimas 8 semanas (cópia de domingo).
      </p>

      {carregando && !estado ? (
        <p className="text-sm text-ink-muted">Consultando a última cópia…</p>
      ) : sucesso ? (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-ink-muted">Último backup</dt>
            <dd className="font-semibold text-ink">
              {new Date(sucesso.executadoEm).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })}
              {sucesso.origem === 'manual' ? ' (manual)' : ''}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Tamanho</dt>
            <dd className="font-semibold text-ink">{formatarTamanho(sucesso.tamanhoBytes)}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Tabelas</dt>
            <dd className="font-semibold text-ink">{sucesso.totalTabelas ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Linhas</dt>
            <dd className="font-semibold text-ink">{sucesso.totalLinhas ?? '—'}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-ink-secondary">Nenhum backup automático feito ainda.</p>
      )}

      {ultimaFalhou && (
        <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          A última tentativa falhou em {new Date(ultima.executadoEm).toLocaleString('pt-BR')}
          {sucesso ? ' — vale a cópia anterior, mostrada acima.' : '.'}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={fazerAgora} disabled={acaoEmCurso !== null || !online}>
          {acaoEmCurso === 'executar' ? 'Fazendo backup…' : 'Fazer backup agora'}
        </Button>
        <Button variant="secondary" onClick={baixarCopia} disabled={acaoEmCurso !== null || !online || !sucesso}>
          {acaoEmCurso === 'baixar' ? 'Baixando…' : 'Baixar cópia'}
        </Button>
      </div>

      <p className="mt-3 text-xs text-ink-muted">
        Atenção ao limite: a cópia automática fica no mesmo projeto da nuvem — protege contra apagar ou estragar
        dados, mas não contra perder a conta ou o projeto. A cópia de verdade, fora daqui, é o{' '}
        <strong>Baixar cópia</strong> guardado em outro lugar (ex.: Google Drive). Faça isso de vez em quando, num
        toque só.
      </p>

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
