import { Link } from 'react-router-dom'
import { Card } from './ui'
import { ITENS_CONFIANCA, VERSAO_APP } from '../domain/confianca'
import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Confiança visível: segurança, status, suporte, versões,
 * exportar/excluir, dados não vendidos e Pluggy explicado — reusando
 * as telas e rotas que já existem (Configurações, Termos, Privacidade,
 * Planos). Não cria rota nova nem remove função nenhuma.
 *
 * Na demonstração, o link de suporte (e-mail real) fica desligado:
 * a família fictícia não escreve para ninguém de verdade.
 */
export function ConfiancaCard({ compacto = false }: { compacto?: boolean }) {
  const demonstracao = demonstracaoAtiva()
  const itens = compacto ? ITENS_CONFIANCA.slice(0, 4) : ITENS_CONFIANCA
  return (
    <Card className="mt-4" aria-labelledby="confianca-titulo">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="confianca-titulo" className="text-base font-semibold text-ink">
          Confiança, sem letra miúda
        </h3>
        <p className="text-xs text-ink-muted">App versão {VERSAO_APP} · cobrança desligada</p>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {itens.map((item) => (
          <section key={item.id} className="space-y-1.5">
            <h4 className="text-sm font-semibold text-ink">{item.titulo}</h4>
            <p className="text-sm leading-relaxed text-ink-secondary">{item.texto}</p>
            {item.rota && item.rotuloLink ? (
              <Link to={item.rota} className="inline-block text-sm font-medium text-accent hover:underline">
                {item.rotuloLink} →
              </Link>
            ) : null}
            {item.href && item.rotuloLink ? (
              demonstracao ? (
                <p className="text-xs text-ink-muted">Na demonstração, o suporte por e-mail fica desligado.</p>
              ) : (
                <a href={item.href} className="inline-block text-sm font-medium text-accent hover:underline">
                  {item.rotuloLink} →
                </a>
              )
            ) : null}
          </section>
        ))}
      </div>
      {compacto ? (
        <p className="mt-4 text-sm text-ink-secondary">
          Status, suporte, versões e a demonstração isolada estão detalhados na{' '}
          <Link to="/planos" className="font-medium text-accent hover:underline">
            página de Planos
          </Link>
          .
        </p>
      ) : null}
    </Card>
  )
}
