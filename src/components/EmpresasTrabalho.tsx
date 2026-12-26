import { useState } from 'react'
import clsx from 'clsx'
import {
  AJUSTES_TRABALHO_PADRAO,
  type AjustesTrabalho,
  type EmpresaTrabalho,
} from '../domain/ponto'
import { formatBRL } from '../domain/format'
import { excluirEmpresa, salvarEmpresa, tornarEmpresaAtual } from '../cloud/empresasTrabalho'
import { Button, Card, FormError, Input, Label } from './ui'

/**
 * Empresas do Meu trabalho: atual + histórico. Selecionar uma empresa
 * filtra ponto, fechamentos, pagamentos, extras e holerites só dela
 * (ou "Todas"); trocar a atual troca salário/jornada/pagamento junto,
 * sem apagar a anterior nem misturar cálculo. Só a atual alimenta a
 * receita prevista do livre por dia.
 */

export type FiltroEmpresa = number | 'todas'

interface Props {
  empresas: EmpresaTrabalho[]
  filtro: FiltroEmpresa
  aoFiltrar: (filtro: FiltroEmpresa) => void
  ajustesBase: AjustesTrabalho
  aoAvisar: (mensagem: string) => void
  aoErrar: (mensagem: string) => void
}

function periodo(empresa: EmpresaTrabalho): string {
  const fmt = (data?: string) => (data ? data.split('-').reverse().join('/') : null)
  const inicio = fmt(empresa.inicio)
  const fim = fmt(empresa.fim)
  if (inicio && fim) return `${inicio} a ${fim}`
  if (inicio) return `desde ${inicio}`
  if (fim) return `até ${fim}`
  return 'período não informado'
}

function numero(texto: string): number {
  const valor = Number(texto.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(valor) ? valor : 0
}

function textoNumero(valor: number | undefined): string {
  return valor == null ? '' : String(valor).replace('.', ',')
}

export function EmpresasTrabalho({ empresas, filtro, aoFiltrar, ajustesBase, aoAvisar, aoErrar }: Props) {
  const [editando, setEditando] = useState<EmpresaTrabalho | 'nova' | null>(null)
  const atual = empresas.find((e) => e.atual)

  async function tornarAtual(empresa: EmpresaTrabalho) {
    if (empresa.id == null) return
    try {
      await tornarEmpresaAtual(empresa.id)
      aoFiltrar(empresa.id)
      aoAvisar(
        `${empresa.nome} agora é a empresa atual. Salário, jornada e dias de pagamento dela valem daqui para frente; a anterior ficou no histórico.`,
      )
    } catch (err) {
      aoErrar(err instanceof Error ? err.message : 'Não foi possível trocar a empresa atual.')
    }
  }

  async function excluir(empresa: EmpresaTrabalho) {
    if (empresa.id == null) return
    try {
      await excluirEmpresa(empresa.id)
      if (filtro === empresa.id) aoFiltrar(atual?.id ?? 'todas')
      aoAvisar(`${empresa.nome} saiu do histórico.`)
    } catch (err) {
      aoErrar(err instanceof Error ? err.message : 'Não foi possível excluir a empresa.')
    }
  }

  return (
    <Card className="animar-subir animar-subir-2 mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold text-ink">Minhas empresas</h3>
        <Button variant="secondary" onClick={() => setEditando('nova')}>
          Adicionar empresa
        </Button>
      </div>
      <p className="mt-1 text-sm text-ink-secondary">
        {atual ? (
          <>
            Empresa atual: <strong className="text-ink">{atual.nome}</strong>
            {atual.cargo ? ` · ${atual.cargo}` : ''} · {periodo(atual)}. Só ela alimenta a
            receita prevista do livre por dia.
          </>
        ) : (
          'Nenhuma empresa cadastrada ainda. Adicione a atual para separar o ponto dela do histórico.'
        )}
      </p>

      {empresas.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Empresa exibida">
          <button
            type="button"
            role="tab"
            aria-selected={filtro === 'todas'}
            onClick={() => aoFiltrar('todas')}
            className={clsx(
              'rounded-full px-3 py-1.5 text-sm font-semibold transition',
              filtro === 'todas'
                ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow'
                : 'bg-surface-2 text-ink-secondary hover:text-ink',
            )}
          >
            Todas
          </button>
          {empresas.map((empresa) => (
            <button
              key={empresa.id}
              type="button"
              role="tab"
              aria-selected={filtro === empresa.id}
              onClick={() => empresa.id != null && aoFiltrar(empresa.id)}
              className={clsx(
                'rounded-full px-3 py-1.5 text-sm font-semibold transition',
                filtro === empresa.id
                  ? 'bg-gradient-to-b from-accent to-accent-hover text-white shadow'
                  : 'bg-surface-2 text-ink-secondary hover:text-ink',
              )}
            >
              {empresa.nome}
              {empresa.atual ? ' (atual)' : ''}
            </button>
          ))}
        </div>
      )}

      <ul className="mt-3 space-y-2">
        {empresas.map((empresa) => (
          <li key={empresa.id} className="rounded-2xl border border-hairline p-3">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <strong className="text-ink">{empresa.nome}</strong>
              {empresa.atual && (
                <span className="rounded-full bg-[var(--c-good-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--c-good)]">
                  atual
                </span>
              )}
              <span className="text-sm text-ink-secondary">
                {empresa.cargo ? `${empresa.cargo} · ` : ''}
                {periodo(empresa)} · salário {formatBRL(empresa.ajustes.salarioBase)} ·
                adiantamento dia {empresa.ajustes.diaAdiantamento} ({empresa.ajustes.pctAdiantamento}%)
                · salário dia {empresa.ajustes.diaSalario}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => empresa.id != null && aoFiltrar(empresa.id)}>
                Ver só ela
              </Button>
              {!empresa.atual && (
                <Button variant="secondary" onClick={() => tornarAtual(empresa)}>
                  Tornar atual
                </Button>
              )}
              <Button variant="secondary" onClick={() => setEditando(empresa)}>
                Editar
              </Button>
              {!empresa.atual && (
                <Button variant="danger" onClick={() => excluir(empresa)}>
                  Excluir
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {editando && (
        <FormularioEmpresa
          key={editando === 'nova' ? 'nova' : editando.id}
          empresa={editando === 'nova' ? undefined : editando}
          ajustesBase={ajustesBase}
          aoFechar={() => setEditando(null)}
          aoSalvar={async (empresa, tornarAtual) => {
            const salva = await salvarEmpresa(empresa, tornarAtual)
            setEditando(null)
            if (salva.id != null) aoFiltrar(salva.id)
            aoAvisar(
              salva.atual
                ? `${salva.nome} salva como empresa atual.`
                : `${salva.nome} salva no histórico, sem mexer na empresa atual.`,
            )
          }}
          aoErrar={aoErrar}
        />
      )}
    </Card>
  )
}

function FormularioEmpresa({
  empresa,
  ajustesBase,
  aoFechar,
  aoSalvar,
  aoErrar,
}: {
  empresa?: EmpresaTrabalho
  ajustesBase: AjustesTrabalho
  aoFechar: () => void
  aoSalvar: (empresa: EmpresaTrabalho, tornarAtual: boolean) => Promise<void>
  aoErrar: (mensagem: string) => void
}) {
  const ajustes = empresa?.ajustes
  const [nome, setNome] = useState(empresa?.nome ?? '')
  const [cargo, setCargo] = useState(empresa?.cargo ?? '')
  const [inicio, setInicio] = useState(empresa?.inicio ?? '')
  const [fim, setFim] = useState(empresa?.fim ?? '')
  const [salario, setSalario] = useState(textoNumero(ajustes?.salarioBase ?? ajustesBase.salarioBase))
  const [diaAdiantamento, setDiaAdiantamento] = useState(
    textoNumero(ajustes?.diaAdiantamento ?? ajustesBase.diaAdiantamento),
  )
  const [pctAdiantamento, setPctAdiantamento] = useState(
    textoNumero(ajustes?.pctAdiantamento ?? ajustesBase.pctAdiantamento),
  )
  const [diaSalario, setDiaSalario] = useState(textoNumero(ajustes?.diaSalario ?? ajustesBase.diaSalario))
  const [horaEntrada, setHoraEntrada] = useState(ajustes?.horaEntrada ?? ajustesBase.horaEntrada)
  const [horaSaida, setHoraSaida] = useState(ajustes?.horaSaida ?? ajustesBase.horaSaida)
  const [almocoMin, setAlmocoMin] = useState(textoNumero(ajustes?.almocoMin ?? ajustesBase.almocoMin))
  const [tornarAtual, setTornarAtual] = useState(empresa?.atual ?? false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    if (!nome.trim()) return setErro('Informe o nome da empresa.')
    if (inicio && fim && fim < inicio) return setErro('A data de fim não pode ser antes do início.')
    if (numero(salario) <= 0) return setErro('Informe o salário-base dessa empresa.')
    setSalvando(true)
    setErro(null)
    try {
      const base = ajustes ?? { ...AJUSTES_TRABALHO_PADRAO, ...ajustesBase }
      const { id: _id, ...baseSemId } = base as AjustesTrabalho
      await aoSalvar(
        {
          id: empresa?.id,
          nome: nome.trim(),
          cargo: cargo.trim() || undefined,
          inicio: inicio || undefined,
          fim: fim || undefined,
          atual: empresa?.atual ?? false,
          ajustes: {
            ...baseSemId,
            salarioBase: numero(salario),
            dataInicio: inicio || baseSemId.dataInicio,
            diaAdiantamento: Math.min(31, Math.max(1, Math.round(numero(diaAdiantamento)) || 30)),
            pctAdiantamento: Math.min(100, Math.max(0, numero(pctAdiantamento))),
            diaSalario: Math.min(31, Math.max(1, Math.round(numero(diaSalario)) || 15)),
            horaEntrada,
            horaSaida,
            almocoMin: Math.max(0, Math.round(numero(almocoMin))),
            // Empresa nova não herda excepcional/meta da anterior.
            ...(empresa ? {} : { primeiroPagamentoExcepcional: null, salarioNovo: undefined, dataSalarioNovo: undefined }),
          },
        },
        tornarAtual,
      )
    } catch (err) {
      aoErrar(err instanceof Error ? err.message : 'Não foi possível salvar a empresa.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-hairline p-4">
      <h4 className="font-display font-semibold text-ink">
        {empresa ? `Editar ${empresa.nome}` : 'Nova empresa'}
      </h4>
      <p className="mt-1 text-sm text-ink-secondary">
        Salário, jornada e dias de pagamento são só dessa empresa. Adiantamento e salário são
        editáveis em qualquer ordem.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Label>Nome da empresa</Label>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: LTA Transportes" />
        </div>
        <div className="col-span-2">
          <Label>Cargo</Label>
          <Input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ex.: Auxiliar Administrativo de Expedição" />
        </div>
        <div>
          <Label>Início</Label>
          <Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </div>
        <div>
          <Label>Fim (se já saiu)</Label>
          <Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
        </div>
        <div>
          <Label>Salário-base (R$)</Label>
          <Input inputMode="decimal" value={salario} onChange={(e) => setSalario(e.target.value)} />
        </div>
        <div>
          <Label>Almoço (min)</Label>
          <Input inputMode="numeric" value={almocoMin} onChange={(e) => setAlmocoMin(e.target.value)} />
        </div>
        <div>
          <Label>Entrada</Label>
          <Input type="time" value={horaEntrada} onChange={(e) => setHoraEntrada(e.target.value)} />
        </div>
        <div>
          <Label>Saída</Label>
          <Input type="time" value={horaSaida} onChange={(e) => setHoraSaida(e.target.value)} />
        </div>
        <div>
          <Label>Dia do adiantamento</Label>
          <Input inputMode="numeric" value={diaAdiantamento} onChange={(e) => setDiaAdiantamento(e.target.value)} />
        </div>
        <div>
          <Label>Adiantamento (%)</Label>
          <Input inputMode="decimal" value={pctAdiantamento} onChange={(e) => setPctAdiantamento(e.target.value)} />
        </div>
        <div>
          <Label>Dia do salário</Label>
          <Input inputMode="numeric" value={diaSalario} onChange={(e) => setDiaSalario(e.target.value)} />
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm font-medium text-ink">
          <input type="checkbox" checked={tornarAtual} onChange={(e) => setTornarAtual(e.target.checked)} />
          É minha empresa atual
        </label>
      </div>
      <FormError>{erro}</FormError>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar empresa'}
        </Button>
        <Button variant="secondary" onClick={aoFechar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
