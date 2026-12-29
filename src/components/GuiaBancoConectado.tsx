import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { Button } from './ui'
import {
  ALTERNATIVAS_SEM_CONECTAR,
  PASSOS_GUIA_BANCO,
  SEGURANCA_GUIA_BANCO,
  URL_PLUGGY_PASSPORT,
} from '../domain/guiaBanco'

/**
 * Guia visual passo a passo do Pluggy Passport: um passo de cada vez,
 * desenho da tela que a pessoa vai ver lá (abas com o nome como está
 * no Passport), botão para abrir o Passport e retomada de onde parou
 * (o passo fica guardado neste aparelho, em BancoConectadoCard).
 *
 * Não pede nem mostra segredo, não conecta nada por conta própria e
 * não promete Open Finance comercial: é o Passport pessoal, gratuito,
 * só leitura, do próprio titular. Consentimento, titular e conta
 * privada continuam no formulário atual (passo 4).
 */

const ABAS_PASSPORT = ['Carteira', 'Acesso via API', 'Conexões na API'] as const

function DesenhoPassport({ abaAtiva }: { abaAtiva: string | null }) {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-2xl border border-hairline bg-surface-2/60"
    >
      <div className="flex items-center gap-1.5 border-b border-hairline px-3 py-2">
        <span className="h-2.5 w-2.5 rounded-full bg-[#d03b3b]/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
        <span className="ml-2 truncate rounded-md bg-surface px-2 py-0.5 text-[11px] text-ink-muted">
          passport.pluggy.ai
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5 px-3 pt-3">
        {ABAS_PASSPORT.map((aba) => (
          <span
            key={aba}
            className={clsx(
              'rounded-full px-2.5 py-1 text-[11px] font-semibold',
              aba === abaAtiva
                ? 'bg-accent text-accent-ink'
                : 'bg-surface text-ink-muted',
            )}
          >
            {aba}
          </span>
        ))}
      </div>
      <div className="grid gap-1.5 px-3 py-3">
        <span className="h-2 w-3/4 rounded-full bg-surface" />
        <span className="h-2 w-1/2 rounded-full bg-surface" />
        <span
          className={clsx(
            'mt-1 inline-flex w-fit rounded-lg px-2.5 py-1 text-[11px] font-semibold',
            abaAtiva === 'Carteira'
              ? 'bg-accent text-accent-ink'
              : 'bg-surface text-ink-muted',
          )}
        >
          {abaAtiva === 'Carteira'
            ? 'Conectar minha conta'
            : abaAtiva === 'Acesso via API'
              ? 'Criar acesso'
              : abaAtiva === 'Conexões na API'
                ? 'Disponível na API'
                : 'Criar conta gratuita'}
        </span>
      </div>
    </div>
  )
}

export function SegurancaBancoResumo() {
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
      <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
        A senha do seu banco nunca entra neste app
      </p>
      <ul className="mt-1 grid gap-1 text-sm leading-relaxed text-emerald-800/90 dark:text-emerald-200/90">
        {SEGURANCA_GUIA_BANCO.slice(1).map((frase) => (
          <li key={frase}>{frase}</li>
        ))}
      </ul>
    </div>
  )
}

export function AlternativasSemConectar() {
  return (
    <div className="rounded-xl border border-hairline p-3">
      <p className="text-sm font-semibold text-ink">Prefere não conectar? Sem problema</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
        O app funciona inteiro sem banco conectado. Estes caminhos trazem os movimentos do
        mesmo jeito, com você confirmando o que entra:
      </p>
      <ul className="mt-3 grid gap-3">
        {ALTERNATIVAS_SEM_CONECTAR.map((alternativa) => (
          <li key={alternativa.id} className="text-sm">
            <p className="font-medium text-ink">{alternativa.titulo}</p>
            <p className="mt-0.5 leading-relaxed text-ink-secondary">{alternativa.texto}</p>
            {alternativa.destino.startsWith('#') ? (
              <a
                href={alternativa.destino}
                className="mt-1 inline-block font-semibold text-accent underline-offset-2 hover:underline"
              >
                {alternativa.rotuloAcao}
              </a>
            ) : (
              <Link
                to={alternativa.destino}
                className="mt-1 inline-block font-semibold text-accent underline-offset-2 hover:underline"
              >
                {alternativa.rotuloAcao}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function GuiaBancoConectado({
  passo,
  simples,
  retomando,
  aoIrPasso,
  aoRecomecar,
}: {
  passo: number
  simples: boolean
  /** true quando a pessoa voltou e o passo guardado é maior que 1. */
  retomando: boolean
  aoIrPasso: (passo: number) => void
  aoRecomecar: () => void
}) {

  return (
    <div className="grid gap-3">
      <SegurancaBancoResumo />

      {retomando && (
        <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-ink-secondary">
          Você parou no <strong>passo {passo} de 4</strong> da última vez. Continue daqui, sem
          pressa — ou{' '}
          <button
            type="button"
            onClick={aoRecomecar}
            className="font-semibold text-accent underline-offset-2 hover:underline"
          >
            recomeçar do passo 1
          </button>
          .
        </p>
      )}

      <ol className="grid gap-2" aria-label="Passos para conectar o banco">
        {PASSOS_GUIA_BANCO.map((item) => {
          const feito = item.numero < passo
          const ehAtual = item.numero === passo
          return (
            <li
              key={item.numero}
              aria-current={ehAtual ? 'step' : undefined}
              className={clsx(
                'rounded-2xl border p-3.5 transition',
                ehAtual
                  ? 'border-accent bg-accent-soft/50 shadow-sm'
                  : 'border-hairline bg-surface/60',
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={clsx(
                    'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                    feito
                      ? 'bg-[#65a30d] text-white'
                      : ehAtual
                        ? 'bg-accent text-accent-ink'
                        : 'bg-surface-2 text-ink-muted',
                  )}
                >
                  {feito ? '✓' : item.numero}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={clsx(
                      'font-display font-semibold',
                      ehAtual ? 'text-ink' : 'text-ink-secondary',
                    )}
                  >
                    {item.titulo}
                  </p>
                  {ehAtual && (
                    <div className="mt-2 grid gap-3">
                      <p className="text-sm leading-relaxed text-ink-secondary">
                        {item.oQueFazer}
                      </p>
                      <DesenhoPassport abaAtiva={item.abaPassport} />
                      <p className="text-sm leading-relaxed text-ink-secondary">
                        <strong className="text-ink">O que você vai ver:</strong>{' '}
                        {item.oQueVoceVe}
                      </p>
                      <p className="rounded-xl bg-surface px-3 py-2 text-sm leading-relaxed text-ink-secondary">
                        {item.seguranca}
                      </p>
                      {!simples && item.numero === 3 && (
                        <p className="text-xs leading-relaxed text-ink-muted">
                          Detalhe técnico: Client ID e itemId são identificadores; o Client
                          Secret é a credencial do seu time pessoal no Passport (vale 180 dias)
                          e vai para o cofre criptografado do servidor no passo 4. Nenhum dos
                          três é senha de banco.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={URL_PLUGGY_PASSPORT}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center rounded-xl bg-gradient-to-b from-accent to-accent-hover px-4 py-2 text-sm font-semibold text-accent-ink shadow-sm transition hover:opacity-90"
                        >
                          Abrir o Pluggy Passport
                        </a>
                        {passo > 1 && (
                          <Button
                            variant="secondary"
                            onClick={() => aoIrPasso(passo - 1)}
                            className="min-h-11"
                          >
                            Voltar
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          onClick={() => aoIrPasso(passo + 1)}
                          className="min-h-11"
                        >
                          {item.rotuloConcluir}
                        </Button>
                      </div>
                      <p className="text-xs text-ink-muted">
                        Pode sair e voltar depois: este passo fica guardado neste aparelho e
                        você retoma daqui. Abrir o Passport em outra aba não perde nada aqui.
                      </p>
                    </div>
                  )}
                  {!ehAtual && (
                    <button
                      type="button"
                      onClick={() => aoIrPasso(item.numero)}
                      className="mt-1 text-sm font-medium text-accent underline-offset-2 hover:underline"
                    >
                      {feito ? 'Rever este passo' : 'Ir para este passo'}
                    </button>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ol>

      <AlternativasSemConectar />
    </div>
  )
}
