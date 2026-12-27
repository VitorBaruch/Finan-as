import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { baixarBackup, limparTodosOsDados, montarBackup, restaurarBackup } from '../db/backup'
import { registrarBackupBaixado } from '../cloud/preferenciasSeguranca'
import { exportarPlanilhaCompleta } from '../domain/exportarPlanilha'
import { definirOperadorAtual, obterOperadorAtual } from '../domain/operador'
import { buscarCotacaoOnline, cotacaoAtual, MOEDAS_ESTRANGEIRAS, NOME_MOEDA } from '../domain/moeda'
import type { Moeda } from '../domain/types'
import { Button, Card, Input, Label, PageHeader } from '../components/ui'
import { ThemeToggle } from '../components/ThemeToggle'
import BackupAutomaticoCard from '../components/BackupAutomaticoCard'
import BancoConectadoCard from '../components/BancoConectadoCard'
import FamiliaCard from '../components/FamiliaCard'
import TitularesCard from '../components/TitularesCard'
import ConsultorCard from '../components/ConsultorCard'
import { MeuConsultorProCard } from './consultor/MeuConsultorPro'
import SegurancaCard from '../components/SegurancaCard'
import BiometriaCard from '../components/BiometriaCard'
import NotificacoesBancoCard from '../components/NotificacoesBancoCard'
import ConectarIaCard from '../components/ConectarIaCard'
import RevisaoDadosCard from '../components/RevisaoDadosCard'
import ComecarDoZeroCard from '../components/ComecarDoZeroCard'
import MeusDadosCard from '../components/MeusDadosCard'
import { AlertasVencimento } from '../components/AlertasVencimento'
import { abrirApresentacao } from '../components/Apresentacao'
import { abrirTour } from '../components/TourGuiado'
import { atualizarEstadoApresentacao, useEstadoApresentacao } from '../cloud/preferenciasApresentacao'
import { progressoPassos, resolverPassos } from '../domain/apresentacao'
import { useFatosPassos } from '../components/Apresentacao'

function CotacoesCard() {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const cotacoes = useLiveQuery(() => db.cotacoes.toArray(), [])
  const [valores, setValores] = useState<Partial<Record<Moeda, string>>>({})
  const [carregando, setCarregando] = useState<Moeda | null>(null)
  const [erros, setErros] = useState<Partial<Record<Moeda, string>>>({})

  const moedasEmUso = MOEDAS_ESTRANGEIRAS.filter((m) => (contas ?? []).some((c) => c.moeda === m))
  if (moedasEmUso.length === 0) return null

  function valorAtual(moeda: Moeda): string {
    if (valores[moeda] !== undefined) return valores[moeda]!
    return String(cotacaoAtual(moeda, cotacoes ?? []))
  }

  async function salvarManual(moeda: Moeda) {
    const numero = Number(valorAtual(moeda).replace(',', '.'))
    if (!Number.isFinite(numero) || numero <= 0) {
      setErros({ ...erros, [moeda]: 'Informe um número maior que zero.' })
      return
    }
    setErros({ ...erros, [moeda]: '' })
    const existente = cotacoes?.find((c) => c.moeda === moeda)
    if (existente) {
      await db.cotacoes.update(existente.id!, { paraBRL: numero, atualizadoEm: new Date().toISOString() })
    } else {
      await db.cotacoes.add({ moeda, paraBRL: numero, atualizadoEm: new Date().toISOString() })
    }
  }

  async function atualizarOnline(moeda: Moeda) {
    setCarregando(moeda)
    setErros({ ...erros, [moeda]: '' })
    try {
      const valor = await buscarCotacaoOnline(moeda)
      setValores({ ...valores, [moeda]: String(valor) })
      const existente = cotacoes?.find((c) => c.moeda === moeda)
      if (existente) {
        await db.cotacoes.update(existente.id!, { paraBRL: valor, atualizadoEm: new Date().toISOString() })
      } else {
        await db.cotacoes.add({ moeda, paraBRL: valor, atualizadoEm: new Date().toISOString() })
      }
    } catch (err) {
      setErros({ ...erros, [moeda]: err instanceof Error ? err.message : 'Não foi possível buscar a cotação.' })
    } finally {
      setCarregando(null)
    }
  }

  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Moedas e Cotações</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        Quanto vale 1 unidade dessa moeda em Reais — usado pra converter contas em moeda estrangeira nos totais
        consolidados (Dashboard, Indicadores, Patrimônio). "Atualizar" busca a cotação do dia numa fonte pública
        (Frankfurter/Banco Central Europeu); sem internet ou se o serviço estiver fora do ar, informe manualmente.
      </p>
      <div className="space-y-3">
        {moedasEmUso.map((moeda) => {
          const registro = cotacoes?.find((c) => c.moeda === moeda)
          return (
            <div key={moeda} className="border-t border-hairline pt-3 first:border-t-0 first:pt-0">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Label>
                    1 {moeda} ({NOME_MOEDA[moeda]}) =
                  </Label>
                  <Input value={valorAtual(moeda)} onChange={(e) => setValores({ ...valores, [moeda]: e.target.value })} />
                </div>
                <Button variant="secondary" onClick={() => salvarManual(moeda)}>
                  Salvar
                </Button>
                <Button onClick={() => atualizarOnline(moeda)} disabled={carregando === moeda}>
                  {carregando === moeda ? 'Buscando...' : 'Atualizar'}
                </Button>
              </div>
              {erros[moeda] && <p className="mt-1 text-xs font-medium text-[#d03b3b]">{erros[moeda]}</p>}
              <p className="mt-1 text-xs text-ink-muted">
                {registro ? `Atualizado em ${new Date(registro.atualizadoEm).toLocaleString('pt-BR')}` : 'Nunca cadastrada'}
              </p>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function ApresentacaoCard() {
  const estado = useEstadoApresentacao()
  const { fatos } = useFatosPassos()
  const passos = estado ? resolverPassos(estado, fatos) : []
  const progresso = progressoPassos(passos)
  const pendentes = passos.filter((p) => p.situacao === 'pendente').length
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Apresentação e primeiros passos</h3>
      <p className="mb-3 text-sm text-ink-secondary">
        O passeio de boas-vindas pelo app inteiro — as quatro perguntas, casal e família,
        dívidas, relatórios, trabalho e Academia, na ordem do seu perfil — a configuração
        guiada de quem está chegando e o tour nas telas de verdade.
        {estado && estado.situacao !== 'nova'
          ? ` Primeiros passos: ${progresso.resolvidos} de ${progresso.total} resolvidos.`
          : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={abrirApresentacao}>Ver apresentação</Button>
        <Button variant="secondary" onClick={abrirTour}>Passeio guiado pelas telas</Button>
        {estado?.checklistDispensado && pendentes > 0 && (
          <Button
            variant="secondary"
            onClick={() =>
              atualizarEstadoApresentacao((atual) => ({
                ...atual,
                checklistDispensado: false,
                situacao: atual.situacao === 'nova' ? 'pulada' : atual.situacao,
              }))
            }
          >
            Mostrar checklist na tela Hoje
          </Button>
        )}
      </div>
    </Card>
  )
}

export default function Configuracoes() {
  const totalContas = useLiveQuery(() => db.contas.count(), [])
  const totalLancamentos = useLiveQuery(() => db.lancamentos.count(), [])
  const totalCategorias = useLiveQuery(() => db.categorias.count(), [])
  const totalMetas = useLiveQuery(() => db.metas.count(), [])
  const totalItensPatrimoniais = useLiveQuery(() => db.itensPatrimoniais.count(), [])

  const inputRef = useRef<HTMLInputElement>(null)
  const [mensagem, setMensagem] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [operador, setOperador] = useState(obterOperadorAtual())

  function salvarOperador() {
    definirOperadorAtual(operador)
    setMensagem({ tipo: 'ok', texto: 'Nome salvo. Novas alterações vão aparecer com esse nome na Auditoria.' })
  }

  async function exportar() {
    const backup = await montarBackup()
    baixarBackup(backup)
    void registrarBackupBaixado()
    setMensagem({ tipo: 'ok', texto: 'Backup baixado com sucesso.' })
  }

  async function exportarPlanilha() {
    await exportarPlanilhaCompleta()
    setMensagem({ tipo: 'ok', texto: 'Planilha baixada com sucesso.' })
  }

  function abrirSeletorDeArquivo() {
    inputRef.current?.click()
  }

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return

    const confirmar = window.confirm(
      'Importar este backup vai APAGAR todos os dados atuais do app e substituir pelo conteúdo do arquivo. Tem certeza que quer continuar?',
    )
    if (!confirmar) return

    try {
      const texto = await arquivo.text()
      const json = JSON.parse(texto)
      await restaurarBackup(json)
      setMensagem({ tipo: 'ok', texto: 'Backup restaurado com sucesso.' })
    } catch (err) {
      setMensagem({ tipo: 'erro', texto: err instanceof Error ? err.message : 'Não foi possível importar o arquivo.' })
    }
  }

  async function limparTudo() {
    const confirmar = window.confirm(
      'Isso vai apagar TODOS os dados do app (contas, lançamentos, categorias, metas, patrimônio) permanentemente. Não é possível desfazer. Tem certeza?',
    )
    if (!confirmar) return
    await limparTodosOsDados()
    setMensagem({ tipo: 'ok', texto: 'Todos os dados foram apagados.' })
  }

  return (
    <div>
      <PageHeader title="Configurações" subtitle="Backup, restauração e informações sobre os dados do app." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-2 text-sm font-semibold text-ink">Aparência</h3>
          <p className="mb-3 text-sm text-ink-secondary">
            <strong>Colorido</strong> é o visual novo, com cor por significado. <strong>Essencial</strong> é a opção
            anterior, sem cores. Nos dois dá para usar claro, escuro ou seguir o aparelho.
          </p>
          <ThemeToggle comDescricao />
        </Card>

        <ApresentacaoCard />

        <AlertasVencimento />

        <Card>
          <h3 className="mb-2 text-sm font-semibold text-ink">Onde ficam seus dados</h3>
          <p className="text-sm text-ink-secondary">
            Seus dados ficam salvos neste aparelho e, quando você está logado, sincronizam com a sua conta na nuvem
            (Supabase). Sem login, vale só o aparelho: limpar os dados de navegação ou trocar de navegador apaga o
            que não foi sincronizado. Mesmo logado, faça backup com frequência e guarde o arquivo em lugar seguro
            (ex: Google Drive) — o backup inclui anexos e ajustes que não vão para a nuvem.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-ink-muted">Contas</dt>
              <dd className="font-semibold text-ink">{totalContas ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Categorias</dt>
              <dd className="font-semibold text-ink">{totalCategorias ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Lançamentos</dt>
              <dd className="font-semibold text-ink">{totalLancamentos ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Metas</dt>
              <dd className="font-semibold text-ink">{totalMetas ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Itens de patrimônio</dt>
              <dd className="font-semibold text-ink">{totalItensPatrimoniais ?? '—'}</dd>
            </div>
          </dl>
        </Card>

        <FamiliaCard />

        <TitularesCard />

        <BancoConectadoCard />

        <NotificacoesBancoCard />

        <ConectarIaCard />

        <RevisaoDadosCard />

        <ConsultorCard />
        <MeuConsultorProCard />

        <SegurancaCard />

        <BiometriaCard />

        <CotacoesCard />

        <Card>
          <h3 className="mb-2 text-sm font-semibold text-ink">Quem está usando agora</h3>
          <p className="mb-3 text-sm text-ink-secondary">
            Esse nome aparece como "operador" nos registros da Trilha de Auditoria a partir de agora. Não é uma senha
            nem um login — é só um rótulo pra saber quem mexeu no quê quando mais de uma pessoa usa o mesmo
            computador. Qualquer pessoa pode trocar esse nome a qualquer momento.
          </p>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Label>Nome</Label>
              <Input value={operador} onChange={(e) => setOperador(e.target.value)} placeholder="Ex: Você, Cônjuge..." />
            </div>
            <Button onClick={salvarOperador}>Salvar</Button>
          </div>
        </Card>

        <div className="space-y-6">
          <BackupAutomaticoCard />

          <Card>
            <h3 className="mb-2 text-sm font-semibold text-ink">Backup</h3>
            <p className="mb-3 text-sm text-ink-secondary">
              Baixa um arquivo .json com todos os seus dados. Guarde-o em um lugar seguro.
            </p>
            <Button onClick={exportar}>Baixar backup</Button>
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold text-ink">Planilha (Excel)</h3>
            <p className="mb-3 text-sm text-ink-secondary">
              Baixa um .xlsx com uma aba pra cada área do app — Lançamentos, Contas, Plano de Contas, Metas,
              Patrimônio, Orçamento, Recorrências e um resumo mensal — pronto pra abrir no Excel, analisar ou
              compartilhar. Diferente do backup, esse arquivo não serve para restaurar os dados aqui no app depois.
            </p>
            <Button onClick={exportarPlanilha}>Baixar planilha (.xlsx)</Button>
          </Card>

          <Card>
            <h3 className="mb-2 text-sm font-semibold text-ink">Restaurar backup</h3>
            <p className="mb-3 text-sm text-ink-secondary">
              Escolhe um arquivo .json exportado anteriormente. <strong>Isso substitui todos os dados atuais.</strong>
            </p>
            <input ref={inputRef} type="file" accept="application/json" onChange={importar} className="hidden" />
            <Button variant="secondary" onClick={abrirSeletorDeArquivo}>
              Escolher arquivo e restaurar
            </Button>
          </Card>

          <MeusDadosCard />

          <ComecarDoZeroCard />

          <Card>
            <h3 className="mb-2 text-sm font-semibold text-ink">Zona de risco</h3>
            <p className="mb-3 text-sm text-ink-secondary">
              Apaga todos os dados deste aparelho, incluindo categorias, contas e regras de categorização. É
              diferente de começar do zero, que preserva essa estrutura. Faça um backup antes.
            </p>
            <Button variant="danger" onClick={limparTudo}>
              Apagar todos os dados deste aparelho
            </Button>
          </Card>
        </div>
      </div>

      {mensagem && (
        <div
          className={
            mensagem.tipo === 'ok'
              ? 'mt-6 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'mt-6 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300'
          }
        >
          {mensagem.texto}
        </div>
      )}
    </div>
  )
}
