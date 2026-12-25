import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from './ui'
import { adicionarDias, hojeISO } from '../domain/format'
import { avaliarDadosVelhos, deveMostrarLembreteImportacao } from '../domain/importacao'
import type { Lancamento } from '../domain/types'

const CHAVE_PREFERENCIA = 'financas-familia:lembrete-importacao'

interface PreferenciaLembrete {
  semanal: boolean
  adiadoAte?: string | null
  ultimaDataDispensada?: string | null
}

function lerPreferencia(): PreferenciaLembrete {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_PREFERENCIA) ?? '{}') as Partial<PreferenciaLembrete>
    return {
      semanal: bruto.semanal === true,
      adiadoAte: bruto.adiadoAte ?? null,
      ultimaDataDispensada: bruto.ultimaDataDispensada ?? null,
    }
  } catch {
    return { semanal: false }
  }
}

function dataDDMM(dataISO: string): string {
  const [, mes, dia] = dataISO.split('-')
  return `${dia}/${mes}`
}

/**
 * Quando o lançamento realizado mais recente tem mais de ~10 dias, os números da tela Hoje
 * estão velhos: este card avisa e leva direto para importar o extrato. O lembrete semanal é
 * opcional e fica só neste aparelho — sem notificação nova.
 */
export function CardDadosVelhos({ lancamentos }: { lancamentos: Lancamento[] }) {
  const [preferencia, setPreferencia] = useState<PreferenciaLembrete>(lerPreferencia)
  const hoje = hojeISO()
  const dadosVelhos = avaliarDadosVelhos(lancamentos, hoje)

  if (
    !dadosVelhos ||
    !deveMostrarLembreteImportacao({
      dadosVelhos,
      hoje,
      lembreteSemanal: preferencia.semanal,
      adiadoAte: preferencia.adiadoAte,
      ultimaDataDispensada: preferencia.ultimaDataDispensada,
    })
  ) {
    return null
  }

  function salvar(nova: PreferenciaLembrete) {
    setPreferencia(nova)
    try {
      localStorage.setItem(CHAVE_PREFERENCIA, JSON.stringify(nova))
    } catch {
      // preferência vale só nesta visita
    }
  }

  function agoraNao() {
    salvar({
      ...preferencia,
      adiadoAte: preferencia.semanal ? adicionarDias(hoje, 7) : preferencia.adiadoAte,
      ultimaDataDispensada: dadosVelhos!.ultimaData,
    })
  }

  return (
    <Card className="animar-subir animar-subir-1 mt-4 border-[var(--c-warn)]/40">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-lg font-semibold text-ink">
            Seus dados param em {dataDDMM(dadosVelhos.ultimaData)}
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            Faz {dadosVelhos.diasParado} dias que nada novo entra, então o livre por dia pode estar
            mentindo. Baixe o extrato no app do banco e importe aqui: leva poucos toques e eu não
            duplico o que já existe.
          </p>
        </div>
        <span className="rounded-full bg-[var(--c-warn-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--c-warn)]">
          dados velhos
        </span>
      </div>

      <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
        <input
          type="checkbox"
          checked={preferencia.semanal}
          onChange={(e) => salvar({ ...preferencia, semanal: e.target.checked })}
          className="h-4 w-4"
        />
        Lembrar toda semana enquanto os dados estiverem velhos (só neste aparelho)
      </label>

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={agoraNao}
          className="rounded-xl bg-surface-2 px-4 py-3 text-sm font-medium text-ink transition hover:bg-hairline-strong/40 sm:py-2"
        >
          Agora não
        </button>
        <Link
          to="/importar"
          className="rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-3 text-center text-sm font-semibold text-accent-ink shadow-md shadow-blue-500/20 transition hover:opacity-90 sm:py-2"
        >
          Importar extrato
        </Link>
      </div>
    </Card>
  )
}
