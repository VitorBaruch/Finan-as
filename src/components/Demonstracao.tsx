import { useState } from 'react'
import { demonstracaoAtiva, restaurarPreferenciasDemonstracao } from '../demonstracao/modo'
import { restaurarDemonstracao } from '../demonstracao/seed'
import { entrarNaDemonstracao, sairDaDemonstracao } from '../demonstracao/acoes'
import { Button, Card } from './ui'
import { CardRecolhivel } from './CardRecolhivel'
import { formatBRL } from '../domain/format'
import { RETRATO_DEMONSTRACAO } from '../demonstracao/retrato'

function recarregarPara(hash: string) {
  window.location.hash = hash.startsWith('#') ? hash : `#${hash}`
  window.location.reload()
}

/** Faixa discreta em todas as telas enquanto a família fictícia está aberta. */
export function FaixaDemonstracao() {
  if (!demonstracaoAtiva()) return null
  return (
    <div
      role="status"
      className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-violet-300/70 bg-violet-50 px-3.5 py-2 text-[13px] leading-snug text-violet-950 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-100"
    >
      <span>
        <strong className="font-semibold">Demonstração — família fictícia.</strong>{' '}
        Marina, Rafael, Theo e Luna — nada mistura com seus dados reais.
      </span>
      <button
        type="button"
        onClick={sairDaDemonstracao}
        className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 font-semibold text-white transition hover:bg-violet-700"
      >
        Sair
      </button>
    </div>
  )
}

/** Card de Configurações: entrar, sair e recomeçar a família fictícia. */
export function DemonstracaoCard() {
  const ativa = demonstracaoAtiva()
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function restaurar() {
    if (!window.confirm('Restaurar a demonstração? Só os dados fictícios de Marina e Rafael serão recomeçados.')) return
    setOcupado(true)
    setErro(null)
    try {
      const dados = await restaurarDemonstracao()
      restaurarPreferenciasDemonstracao(window.localStorage, dados.extrasLocalStorage)
      recarregarPara('#/configuracoes')
    } catch {
      setErro('Não foi possível restaurar a demonstração agora. Seus dados reais não foram tocados.')
      setOcupado(false)
    }
  }

  function entrar() {
    setErro(null)
    try {
      entrarNaDemonstracao()
    } catch {
      setErro('Não foi possível abrir a demonstração agora. Seus dados reais não foram tocados.')
    }
  }

  return (
    <Card>
      <h3 className="text-base font-semibold text-ink">Demonstração com família fictícia</h3>
      <p className="mt-1 text-sm text-ink-secondary">
        Veja o aplicativo cheio com Marina, Rafael, Theo e Luna: contas, cartão, metas,
        investimentos, trabalho, Academia e relatórios. É um exemplo isolado, sem senha e
        sem internet para entrar. Nada da demonstração mistura com seus dados reais nem sobe
        para sua conta.
      </p>
      {erro && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {erro}
        </p>
      )}
      {ativa ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" onClick={sairDaDemonstracao}>
            Sair da demonstração
          </Button>
          <Button type="button" variant="secondary" onClick={restaurar} disabled={ocupado}>
            {ocupado ? 'Restaurando…' : 'Restaurar demonstração'}
          </Button>
        </div>
      ) : (
        <Button type="button" className="mt-4" onClick={entrar}>
          Ver demonstração
        </Button>
      )}
      <p className="mt-3 text-xs text-ink-muted">
        {ativa
          ? 'Ao sair, você volta exatamente para onde estava, com seus dados reais do jeito que estavam.'
          : 'Ao sair, você volta exatamente para onde estava. A família fictícia fica guardada separada neste aparelho.'}
      </p>
    </Card>
  )
}


function NotaDemo({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-xl bg-violet-50 px-3 py-2 text-xs text-violet-900 dark:bg-violet-500/10 dark:text-violet-100">
      {children}
    </p>
  )
}

export function FamiliaDemonstracaoCard() {
  const familia = RETRATO_DEMONSTRACAO.familia
  return (
    <CardRecolhivel id="familia">
      <p className="text-sm text-ink-secondary">
        <strong className="text-ink">{familia.nome}</strong>. Marina e Rafael aparecem como
        vinculados no espaço familiar fictício. Theo e Luna são titulares dos gastos, sem login.
      </p>
      <ul className="mt-3 space-y-2">
        {familia.membros.map((membro) => (
          <li key={membro.nome} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2/60 px-3 py-2 text-sm">
            <span className="font-semibold text-ink">{membro.nome}</span>
            <span className="text-ink-secondary">{membro.papel} · {membro.acesso} · {membro.login}</span>
          </li>
        ))}
      </ul>
      <NotaDemo>Nenhum convite real foi criado e nenhuma credencial é pedida na demonstração.</NotaDemo>
    </CardRecolhivel>
  )
}

export function BancoDemonstracaoCard() {
  const banco = RETRATO_DEMONSTRACAO.banco
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Banco conectado (demonstração)</h3>
      <p className="text-sm text-ink-secondary">
        <strong className="text-ink">{banco.nome}</strong> · {banco.estado} · {banco.ultimaAtualizacao}.
        Este é só um retrato fictício para mostrar como a tela fica; nenhum banco real está conectado aqui.
      </p>
      <ul className="mt-3 space-y-2 text-sm">
        {banco.contas.map((conta) => (
          <li key={conta.nome} className="flex justify-between gap-3">
            <span className="text-ink-secondary">{conta.nome}</span>
            <strong className="tabular-nums text-ink">{formatBRL(conta.saldo)}</strong>
          </li>
        ))}
        <li className="flex justify-between gap-3 border-t border-hairline pt-2">
          <span className="text-ink-secondary">
            {banco.cartao.nome} · limite {formatBRL(banco.cartao.limite)} · fecha dia {banco.cartao.fechamentoDia} · vence dia {banco.cartao.vencimentoDia}
          </span>
          <strong className="tabular-nums text-ink">{formatBRL(banco.cartao.faturaAtual)}</strong>
        </li>
        {banco.emprestimos.map((emprestimo) => (
          <li key={emprestimo.nome} className="flex justify-between gap-3">
            <span className="text-ink-secondary">{emprestimo.nome} · parcela {formatBRL(emprestimo.parcela)}</span>
            <strong className="tabular-nums text-ink">{formatBRL(emprestimo.saldo)}</strong>
          </li>
        ))}
      </ul>
      <NotaDemo>Sem Client ID, sem senha de banco e sem botão de sincronizar: na conta real, a conexão é somente leitura e você pode revogar.</NotaDemo>
    </Card>
  )
}

export function ConsultorDemonstracaoCard() {
  const consultor = RETRATO_DEMONSTRACAO.consultor
  return (
    <CardRecolhivel id="consultor">
      <p className="text-sm text-ink-secondary">
        <strong className="text-ink">{consultor.nome}</strong> · {consultor.papel}.
      </p>
      <p className="mt-2 text-sm text-ink-secondary">{consultor.plano}. {consultor.proximaReuniao}.</p>
      <NotaDemo>Nenhum código de convite foi gerado e nenhum consultor real tem acesso à demonstração.</NotaDemo>
    </CardRecolhivel>
  )
}

export function BackupAutomaticoDemonstracaoCard() {
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Backup automático (demonstração)</h3>
      <p className="text-sm text-ink-secondary">
        {RETRATO_DEMONSTRACAO.backup.ultimaCopia}. {RETRATO_DEMONSTRACAO.backup.retencao}
      </p>
      <NotaDemo>Nenhum backup foi executado no servidor e nenhum arquivo real pode ser baixado daqui.</NotaDemo>
    </Card>
  )
}

export function ConectarIaDemonstracaoCard() {
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Conectar IA (demonstração)</h3>
      <p className="text-sm text-ink-secondary">
        {RETRATO_DEMONSTRACAO.ia.estado}. {RETRATO_DEMONSTRACAO.ia.detalhe}
      </p>
      <NotaDemo>Na conta real, a chave é pessoal, revogável e a IA só escreve depois da sua confirmação.</NotaDemo>
    </Card>
  )
}

export function SegurancaDemonstracaoCard() {
  return (
    <CardRecolhivel id="seguranca">
      <p className="text-sm text-ink-secondary">
        A demonstração não tem conta, senha nem authenticator. Ela fica separada neste aparelho
        e não altera a segurança da sua conta real.
      </p>
      <NotaDemo>Para trocar senha ou revisar aparelhos, saia da demonstração e volte para sua conta.</NotaDemo>
    </CardRecolhivel>
  )
}

export function UsoSemInternetDemonstracaoCard() {
  return (
    <CardRecolhivel id="uso-sem-internet">
      <p className="text-sm text-ink-secondary">
        A família fictícia já mora neste aparelho: depois de abrir uma vez, a demonstração
        funciona sem internet e sem senha. Ela nunca sincroniza com sua conta real.
      </p>
      <NotaDemo>Alterações feitas aqui ficam só na demonstração e podem ser restauradas em Configurações.</NotaDemo>
    </CardRecolhivel>
  )
}

export function AvisosDemonstracaoCard() {
  return (
    <Card>
      <h3 className="text-sm font-semibold text-ink">Avisos de vencimento (demonstração)</h3>
      <p className="mt-1 text-sm text-ink-secondary">
        Na conta real, o aviso da manhã mostra vencidas, vencendo hoje e amanhã. Aqui nenhum
        aviso real é ativado, para a família fictícia não acordar seu celular.
      </p>
    </Card>
  )
}

export function NotificacoesBancoDemonstracaoCard() {
  return (
    <CardRecolhivel id="notificacoes-banco">
      <h3 className="mb-2 text-sm font-semibold text-ink">Lembretes e notificações do banco (demonstração)</h3>
      <p className="text-sm text-ink-secondary">
        Na conta real e no Android, a leitura opcional das notificações do banco adianta o
        lançamento provisório, sempre com sua confirmação. Na demonstração, nenhuma permissão
        é pedida e nenhuma notificação real é lida.
      </p>
    </CardRecolhivel>
  )
}

export function MeusDadosDemonstracaoCard() {
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Meus dados (demonstração)</h3>
      <p className="text-sm text-ink-secondary">
        Exportar e excluir conta são ações da conta real. Aqui só existem dados fictícios:
        para recomeçar, use “Restaurar demonstração”; para voltar, use “Sair da demonstração”.
      </p>
    </Card>
  )
}

export function PainelConsultorDemonstracaoCard() {
  return (
    <Card>
      <h3 className="mb-2 text-sm font-semibold text-ink">Painel do consultor (demonstração)</h3>
      <p className="text-sm text-ink-secondary">
        {RETRATO_DEMONSTRACAO.consultor.nome} acompanha a família fictícia com plano, reunião
        e evolução. Nenhum cliente real aparece aqui.
      </p>
    </Card>
  )
}
