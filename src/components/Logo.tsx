import { useId } from 'react'

/**
 * Logo do Finanças da Família: casa violeta→rosa sobre roxo profundo, o
 * telhado subindo como gráfico de crescimento, coração vazado no meio e o
 * ponto lima (a folga) no topo. Mesmo desenho de public/favicon.svg e
 * public/icons/icon.svg — se mudar aqui, rode scripts/gerar-logo.py para
 * atualizar os arquivos. O fundo próprio mantém a marca legível nos temas
 * Colorido e Essencial, claro e escuro.
 */
export function Logo({ className = 'h-10 w-10' }: { className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg viewBox="0 0 512 512" role="img" aria-label="Finanças da Família" className={className}>
      <defs>
        <linearGradient id={`${id}fundo`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4c1d95" />
          <stop offset="1" stopColor="#2a065e" />
        </linearGradient>
        <linearGradient id={`${id}casa`} x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stopColor="#9333ea" />
          <stop offset="1" stopColor="#f472b6" />
        </linearGradient>
        <linearGradient id={`${id}telhado`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#a855f7" />
          <stop offset="1" stopColor="#f9a8d4" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${id}fundo)`} />
      <path
        fill={`url(#${id}casa)`}
        fillRule="evenodd"
        d="M116 284 L222 188 L292 254 L396 152 V398 Q396 428 366 428 H146 Q116 428 116 398 Z M256 390 C238 366 180 334 180 292 C180 263 201 244 226 244 C240 244 251 252 256 263 C261 252 272 244 286 244 C311 244 332 263 332 292 C332 334 274 366 256 390 Z"
      />
      <path
        d="M82 264 L222 126 L292 198 L390 98"
        fill="none"
        stroke={`url(#${id}telhado)`}
        strokeWidth="34"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="424" cy="82" r="27" fill="#a3e635" />
    </svg>
  )
}
