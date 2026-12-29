import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  aceitarConsultor,
  buscarMeuConsultor,
  revogarMeuConsultor,
  type AcessoConsultor,
  type MeuConsultor,
} from '../cloud/consultor'
import { Button, Input, Label, Select } from './ui'
import { CardRecolhivel } from './CardRecolhivel'
import { ConsultorDemonstracaoCard } from './Demonstracao'
import { AvisoNuvemOffline } from './EstadoOffline'
import { guardarRetratoNuvem, lerRetratoNuvem, useRede } from './estadoOfflineUtil'

/**
 * "Meu consultor": a família aceita o convite do consultor financeiro
 * (pelo link, automaticamente, ou digitando o código aqui), escolhe se
 * ele só vê ou também pode lançar, vê o plano combinado, as reuniões
 * e as orientações, e pode cortar o acesso quando quiser.
 */
export default function ConsultorCard() {
  const { configurada, usuario, demonstracao } = useAuthNuvem()
  const [dados, setDados] = useState<MeuConsultor | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [codigo, setCodigo] = useState('')
  const [acesso, setAcesso] = useState<AcessoConsultor>('so_ver')
  const [nomeFamilia, setNomeFamilia] = useState('')
  const [retratoEm, setRetratoEm] = useState<number | null>(null)
  const online = useRede()

  const recarregar = useCallback(async () => {
    if (!usuario) return
    const chave = `meu-consultor:${usuario.id}`
    const usarRetrato = async () => {
      const retrato = await lerRetratoNuvem<MeuConsultor>(chave, usuario.id)
      if (!retrato) return false
      setDados(retrato.dados); setRetratoEm(retrato.atualizadoEm); setErro('')
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { await usarRetrato(); return }
    setCarregando(true)
    try {
      const novo = await buscarMeuConsultor()
      setDados(novo); setRetratoEm(null); setErro('')
      void guardarRetratoNuvem(chave, usuario.id, novo)
    } catch (e) {
      if (!(await usarRetrato())) setErro(e instanceof Error ? e.message : 'Não foi possível carregar.')
    } finally {
      setCarregando(false)
    }
  }, [usuario])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  if (demonstracao) return <ConsultorDemonstracaoCard />
  if (!configurada || !usuario) return null

  async function agir(acao: () => Promise<void>, mensagem: string) {
    setErro('')
    setAviso('')
    setCarregando(true)
    try {
      await acao()
      setAviso(mensagem)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.')
    } finally {
      setCarregando(false)
    }
  }

  const temConsultor = (dados?.vinculos.length ?? 0) > 0

  return (
    <CardRecolhivel id="consultor">
      <AvisoNuvemOffline oQue="o consultor" retratoEm={retratoEm} />
      <p className="mb-3 text-sm text-ink-secondary">
        Se você tem um consultor financeiro, ele pode acompanhar os gastos, contas e orçamento da
        família para ajudar vocês. Você escolhe se ele só vê ou também pode lançar, e pode cortar o
        acesso quando quiser — o corte vale na hora. Se ele mandou um link de convite, é só abrir:
        o aceite é automático. Se mandou só o código, digite aqui embaixo.
      </p>

      {erro && <p className="mb-3 text-sm font-medium text-red-600 dark:text-red-400">{erro}</p>}
      {aviso && <p className="mb-3 text-sm font-medium text-emerald-600 dark:text-emerald-400">{aviso}</p>}

      {dados?.vinculos.map((v) => (
        <div key={v.id} className="mb-3 rounded-2xl border border-hairline p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-ink">
                {v.consultor.nomeEmpresa || v.consultor.nomeConsultor || 'Seu consultor'}
              </p>
              <p className="text-xs text-ink-secondary">
                {v.consultor.nomeConsultor && v.consultor.nomeEmpresa
                  ? `${v.consultor.nomeConsultor} · `
                  : ''}
                {v.acesso === 'pode_lancar' ? 'pode ver e lançar' : 'só vê, não altera nada'}
              </p>
            </div>
            <Button
              variant="danger"
              disabled={carregando || !online}
              onClick={() => {
                if (window.confirm('Cortar o acesso do consultor agora? Ele deixa de ver os dados da família na hora.')) {
                  void agir(() => revogarMeuConsultor(v.id), 'Acesso cortado.')
                }
              }}
            >
              Cortar acesso
            </Button>
          </div>
        </div>
      ))}

      {temConsultor && (dados?.plano.length ?? 0) > 0 && (
        <div className="mb-3">
          <p className="mb-1 text-sm font-semibold text-ink">Plano combinado</p>
          <ul className="space-y-1 text-sm text-ink-secondary">
            {dados!.plano.map((p) => (
              <li key={p.id}>
                {p.status === 'cumprido' ? '✓ ' : '• '}
                {p.titulo}
                {p.prazo ? ` — até ${p.prazo.split('-').reverse().join('/')}` : ''}
                {p.categoriaNome === 'Academia CFO' && p.status !== 'cumprido' && (
                  <>
                    {' '}
                    <Link to="/academia" className="font-semibold text-accent underline">
                      Abrir a Academia CFO
                    </Link>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {temConsultor && (dados?.reunioes.length ?? 0) > 0 && (
        <div className="mb-3">
          <p className="mb-1 text-sm font-semibold text-ink">Reuniões</p>
          <ul className="space-y-1 text-sm text-ink-secondary">
            {dados!.reunioes.slice(0, 5).map((r) => (
              <li key={r.id}>
                {new Date(r.quando).toLocaleString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {r.pauta ? ` — ${r.pauta}` : ''}
                {r.decisoes ? ` · Decidido: ${r.decisoes}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {temConsultor && (dados?.notas.length ?? 0) > 0 && (
        <div className="mb-3">
          <p className="mb-1 text-sm font-semibold text-ink">Orientações do consultor</p>
          <ul className="space-y-1 text-sm text-ink-secondary">
            {dados!.notas.slice(0, 5).map((n) => (
              <li key={n.id}>• {n.texto}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label>Código do consultor</Label>
          <Input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            placeholder="Ex.: K7QX-4MNP"
          />
        </div>
        <div>
          <Label>Nome da família</Label>
          <Input
            value={nomeFamilia}
            onChange={(e) => setNomeFamilia(e.target.value)}
            placeholder="Ex.: Família Baruch"
          />
        </div>
        <div>
          <Label>Acesso dele</Label>
          <Select value={acesso} onChange={(e) => setAcesso(e.target.value as AcessoConsultor)}>
            <option value="so_ver">Só vê</option>
            <option value="pode_lancar">Pode ver e lançar</option>
          </Select>
        </div>
      </div>
      <Button
        className="mt-3"
        disabled={carregando || codigo.trim().length < 8}
        onClick={() =>
          void agir(async () => {
            await aceitarConsultor(codigo, acesso, nomeFamilia)
            setCodigo('')
          }, 'Pronto! Seu consultor já pode acompanhar a família.')
        }
      >
        Aceitar consultor
      </Button>
    </CardRecolhivel>
  )
}
