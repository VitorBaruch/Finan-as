import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { listarTitulares, TITULAR_CASAL } from '../domain/titulares'
import {
  adicionarTitular,
  excluirTitular,
  marcarTitularPrincipal,
  renomearTitular,
} from '../cloud/titulares'
import { Button, Input, Label, Select } from './ui'
import { CardRecolhivel } from './CardRecolhivel'

/**
 * Titulares (Configurações): quem são as pessoas da casa nos
 * lançamentos. Dá para adicionar, renomear e excluir — renomear e
 * excluir migram contas, lançamentos e recorrentes para o nome novo
 * ou para o destino escolhido, sem apagar dado nenhum.
 * "Casal" é o titular especial do gasto compartilhado: aparece
 * explicado, mas não se edita.
 */

type Acao =
  | { tipo: 'renomear'; nome: string }
  | { tipo: 'excluir'; nome: string }
  | null

export default function TitularesCard() {
  const cadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const recorrentes = useLiveQuery(() => db.recorrentes.toArray(), [])

  const [novoNome, setNovoNome] = useState('')
  const [acao, setAcao] = useState<Acao>(null)
  const [nomeEditado, setNomeEditado] = useState('')
  const [destino, setDestino] = useState('')
  const [executando, setExecutando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')

  const titulares = listarTitulares(cadastrados ?? [], contas ?? [], lancamentos ?? [], recorrentes ?? [])

  async function executar(fn: () => Promise<string>) {
    setExecutando(true)
    setErro('')
    setAviso('')
    try {
      setAviso(await fn())
      setAcao(null)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível concluir agora.')
    } finally {
      setExecutando(false)
    }
  }

  function usoTexto(t: (typeof titulares)[number]): string {
    const partes: string[] = []
    if (t.contas) partes.push(`${t.contas} conta(s)`)
    if (t.lancamentos) partes.push(`${t.lancamentos} lançamento(s)`)
    if (t.recorrentes) partes.push(`${t.recorrentes} recorrência(s)`)
    return partes.length ? partes.join(' · ') : 'ainda sem dados'
  }

  return (
    <CardRecolhivel id="titulares">
      <p className="mb-3 text-sm text-ink-secondary">
        As pessoas da casa nos lançamentos e no acerto do casal. Renomear ou excluir alguém{' '}
        <strong>não apaga nada</strong>: contas, lançamentos e recorrências passam para o nome novo
        ou para o destino que você escolher. O titular <strong>principal</strong> é o nome padrão do
        banco conectado.
      </p>

      <ul className="space-y-3">
        {titulares.map((t) => (
          <li key={t.nome} className="border-t border-hairline pt-3 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="avatar-titular" data-cor="0" aria-hidden="true">
                {t.nome.trim().charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">
                  {t.nome}
                  {t.principal && (
                    <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      principal
                    </span>
                  )}
                  {t.soEmUso && (
                    <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-secondary">
                      só nos dados
                    </span>
                  )}
                </p>
                <p className="text-xs text-ink-muted">{usoTexto(t)}</p>
              </div>
            </div>

            {acao?.nome !== t.nome ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={executando}
                  onClick={() => {
                    setAcao({ tipo: 'renomear', nome: t.nome })
                    setNomeEditado(t.nome)
                    setErro('')
                    setAviso('')
                  }}
                >
                  Renomear
                </Button>
                {!t.principal && (
                  <Button
                    variant="secondary"
                    disabled={executando}
                    onClick={() =>
                      executar(async () => {
                        await marcarTitularPrincipal(t.nome)
                        return `${t.nome} agora é o titular principal.`
                      })
                    }
                  >
                    Tornar principal
                  </Button>
                )}
                <Button
                  variant="danger"
                  disabled={executando}
                  onClick={() => {
                    setAcao({ tipo: 'excluir', nome: t.nome })
                    setDestino('')
                    setErro('')
                    setAviso('')
                  }}
                >
                  Excluir
                </Button>
              </div>
            ) : acao.tipo === 'renomear' ? (
              <div className="mt-2 space-y-2">
                <div>
                  <Label>Novo nome de {t.nome}</Label>
                  <Input value={nomeEditado} onChange={(e) => setNomeEditado(e.target.value)} autoFocus />
                </div>
                <p className="text-xs text-ink-muted">
                  Tudo que está como {t.nome} passa para o nome novo, em todos os aparelhos.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={executando}
                    onClick={() =>
                      executar(async () => {
                        const r = await renomearTitular(t.nome, nomeEditado)
                        return `${t.nome} virou ${nomeEditado.trim()}: ${r.contas} conta(s), ${r.lancamentos} lançamento(s) e ${r.recorrentes} recorrência(s) atualizados neste aparelho.`
                      })
                    }
                  >
                    {executando ? 'Renomeando…' : 'Salvar novo nome'}
                  </Button>
                  <Button variant="secondary" disabled={executando} onClick={() => setAcao(null)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-2 space-y-2">
                <div>
                  <Label>Para onde vão os dados de {t.nome}?</Label>
                  <Select value={destino} onChange={(e) => setDestino(e.target.value)}>
                    <option value="">Sem titular (conta como {TITULAR_CASAL})</option>
                    {titulares
                      .filter((outro) => outro.nome !== t.nome)
                      .map((outro) => (
                        <option key={outro.nome} value={outro.nome}>
                          Mover para {outro.nome}
                        </option>
                      ))}
                  </Select>
                </div>
                <p className="text-xs text-ink-muted">
                  Nenhum lançamento é apagado. Só o nome {t.nome} sai da lista.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="danger"
                    disabled={executando}
                    onClick={() =>
                      executar(async () => {
                        const r = await excluirTitular(t.nome, destino || null)
                        return `${t.nome} foi excluído(a): ${r.contas} conta(s), ${r.lancamentos} lançamento(s) e ${r.recorrentes} recorrência(s) ${destino ? `agora estão como ${destino}` : `ficaram sem titular (${TITULAR_CASAL})`}.`
                      })
                    }
                  >
                    {executando ? 'Excluindo…' : `Excluir ${t.nome}`}
                  </Button>
                  <Button variant="secondary" disabled={executando} onClick={() => setAcao(null)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
        <li className="border-t border-hairline pt-3">
          <p className="font-semibold text-ink">{TITULAR_CASAL}</p>
          <p className="text-xs text-ink-muted">
            Titular especial do gasto compartilhado — lançamento sem titular conta como do casal.
            Não é uma pessoa, por isso não se renomeia nem se exclui.
          </p>
        </li>
      </ul>

      <div className="mt-4 flex items-end gap-2">
        <div className="flex-1">
          <Label>Adicionar titular</Label>
          <Input
            value={novoNome}
            onChange={(e) => setNovoNome(e.target.value)}
            placeholder="Ex.: Nicole, mãe, filho…"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void executar(async () => {
                  const criado = await adicionarTitular(novoNome)
                  setNovoNome('')
                  return `${criado.nome} entrou na lista de titulares.`
                })
              }
            }}
          />
        </div>
        <Button
          disabled={executando}
          onClick={() =>
            executar(async () => {
              const criado = await adicionarTitular(novoNome)
              setNovoNome('')
              return `${criado.nome} entrou na lista de titulares.`
            })
          }
        >
          Adicionar
        </Button>
      </div>

      {erro && <p className="mt-3 text-xs font-medium text-[#d03b3b]">{erro}</p>}
      {aviso && <p className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-300">{aviso}</p>}
    </CardRecolhivel>
  )
}
