import { useState } from 'react'
import clsx from 'clsx'

/**
 * Campo de senha com botão de olho para mostrar/ocultar enquanto digita.
 *
 * Ajuda quem está criando a conta pela primeira vez a conferir o que
 * digitou (a regra pede maiúscula, número e símbolo — fácil errar sem ver).
 * O botão é type="button" (não envia o formulário), tem aria-label e
 * aria-pressed, e o autoComplete do campo é preservado para o gerenciador
 * de senhas continuar reconhecendo login/cadastro.
 */
export function CampoSenha({
  rotuloOlho = 'senha',
  className,
  ref,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  /** Nome do campo no aria-label do olho: "Mostrar senha", "Mostrar nova senha"… */
  rotuloOlho?: string
  /** Referência ao input (ex.: ler o valor da tela no clique de enviar). */
  ref?: React.Ref<HTMLInputElement>
}) {
  const [mostrar, setMostrar] = useState(false)
  return (
    <div className="relative">
      <input
        {...props}
        ref={ref}
        type={mostrar ? 'text' : 'password'}
        className={clsx(
          // Mesmo desenho do Input de ui.tsx, sem importar ui (evita ciclo
          // com o AuthContext, que usa este campo na recuperação de senha).
          'w-full rounded-xl border border-slate-200 bg-white/60 px-3 py-2 pr-11 text-sm text-ink placeholder:text-ink-muted backdrop-blur-sm transition-colors focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent dark:border-white/10 dark:bg-white/5',
          className,
        )}
      />
      <button
        type="button"
        aria-label={mostrar ? `Ocultar ${rotuloOlho}` : `Mostrar ${rotuloOlho}`}
        aria-pressed={mostrar}
        title={mostrar ? `Ocultar ${rotuloOlho}` : `Mostrar ${rotuloOlho}`}
        onClick={() => setMostrar((v) => !v)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-ink-muted transition-colors hover:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
      >
        {mostrar ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
            <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
            <line x1="2" x2="22" y1="2" y2="22" />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  )
}
