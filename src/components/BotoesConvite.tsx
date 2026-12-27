import { useState } from 'react'
import { linkWhatsApp } from '../cloud/conviteLink'
import { Button } from './ui'

/**
 * Botões para mandar o convite: copiar o link, compartilhar nativo do
 * aparelho e WhatsApp com o texto já pronto. Quem recebe só abre o
 * link — não digita código nenhum.
 */
export function BotoesConvite({ link, texto }: { link: string; texto: string }) {
  const [copiado, setCopiado] = useState<'link' | 'texto' | null>(null)

  async function copiar(oQue: 'link' | 'texto', valor: string) {
    try {
      await navigator.clipboard.writeText(valor)
      setCopiado(oQue)
      setTimeout(() => setCopiado(null), 2500)
    } catch {
      /* clipboard indisponível: o link está visível para copiar na mão */
    }
  }

  return (
    <div className="grid gap-2">
      <p className="select-all break-all rounded-xl bg-white/70 px-3 py-2 text-center text-sm font-medium text-ink dark:bg-white/5">
        {link}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button className="flex-1 py-2.5" onClick={() => void copiar('link', link)}>
          {copiado === 'link' ? 'Link copiado' : 'Copiar link'}
        </Button>
        <Button
          variant="secondary"
          className="flex-1 py-2.5"
          onClick={() => {
            if (navigator.share) {
              void navigator.share({ title: 'Convite — Finanças da Família', text: texto, url: link }).catch(() => undefined)
            } else {
              void copiar('texto', texto)
            }
          }}
        >
          {copiado === 'texto' ? 'Convite copiado' : 'Compartilhar'}
        </Button>
        <Button
          variant="secondary"
          className="flex-1 py-2.5"
          onClick={() => window.open(linkWhatsApp(texto), '_blank', 'noopener')}
        >
          WhatsApp
        </Button>
      </div>
    </div>
  )
}
