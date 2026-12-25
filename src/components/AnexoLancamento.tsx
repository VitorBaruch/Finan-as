import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'

// Evita encher o IndexedDB com arquivos grandes sem necessidade (é uma foto de recibo, não um documento escaneado em alta resolução).
const TAMANHO_MAXIMO = 5 * 1024 * 1024

function Miniatura({ dados, tipoMime }: { dados: Blob; tipoMime: string }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const objectUrl = URL.createObjectURL(dados)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [dados])

  if (!url) return null
  if (tipoMime.startsWith('image/')) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer">
        <img src={url} alt="Comprovante" className="h-16 w-16 rounded-md border border-hairline object-cover" />
      </a>
    )
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex h-16 w-16 items-center justify-center rounded-md border border-hairline bg-surface p-1 text-center text-[11px] leading-tight text-ink-secondary hover:border-accent hover:text-accent"
    >
      Abrir PDF
    </a>
  )
}

export function AnexoLancamento({ lancamentoId }: { lancamentoId: number }) {
  const anexos = useLiveQuery(() => db.anexos.where('lancamentoId').equals(lancamentoId).toArray(), [lancamentoId])
  const [erro, setErro] = useState<string | null>(null)

  async function adicionar(file: File) {
    setErro(null)
    if (file.size > TAMANHO_MAXIMO) return setErro('Arquivo muito grande (máximo 5 MB).')
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      return setErro('Envie uma imagem (foto do comprovante) ou um PDF.')
    }
    await db.anexos.add({
      lancamentoId,
      nomeArquivo: file.name,
      tipoMime: file.type,
      tamanho: file.size,
      criadoEm: new Date().toISOString(),
      dados: file,
    })
  }

  async function remover(id: number) {
    await db.anexos.delete(id)
  }

  return (
    <div className="flex flex-wrap items-start gap-3 bg-surface-2/60 px-4 py-3">
      {(anexos ?? []).map((a) => (
        <div key={a.id} className="flex flex-col items-center gap-1">
          <Miniatura dados={a.dados} tipoMime={a.tipoMime} />
          <button onClick={() => remover(a.id!)} className="text-xs text-ink-muted hover:text-red-600 hover:underline">
            Remover
          </button>
        </div>
      ))}
      <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border border-dashed border-hairline-strong text-center text-xs text-ink-secondary hover:border-accent hover:text-accent">
        <span>+ Comprovante</span>
        <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => e.target.files?.[0] && adicionar(e.target.files[0])} />
      </label>
      {erro && <p className="w-full text-xs font-medium text-[#d03b3b]">{erro}</p>}
    </div>
  )
}
