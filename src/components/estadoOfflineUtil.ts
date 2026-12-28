import { useEffect, useState } from 'react'
import { db } from '../db/db'

/** Rede do aparelho, ao vivo. */
export function useRede(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  useEffect(() => {
    const atualizar = () => setOnline(navigator.onLine !== false)
    window.addEventListener('online', atualizar)
    window.addEventListener('offline', atualizar)
    return () => {
      window.removeEventListener('online', atualizar)
      window.removeEventListener('offline', atualizar)
    }
  }, [])
  return online
}

export function formatarDataHora(quando: number | string | null | undefined): string {
  if (!quando) return 'ainda não sincronizado neste aparelho'
  const data = typeof quando === 'number' ? new Date(quando) : new Date(quando)
  if (Number.isNaN(data.getTime())) return 'data desconhecida'
  return data.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

/** Guarda o retrato de uma tela de nuvem para leitura offline com data. */
export async function guardarRetratoNuvem(chave: string, donoId: string, dados: unknown): Promise<void> {
  try {
    const existente = await db.cacheNuvem.where('chave').equals(chave).first()
    const registro = { chave, donoId, atualizadoEm: Date.now(), dados }
    if (existente?.id != null) await db.cacheNuvem.put({ ...registro, id: existente.id })
    else await db.cacheNuvem.add(registro)
  } catch { /* retrato é conforto; sem ele a tela avisa indisponível */ }
}

export async function lerRetratoNuvem<T>(chave: string, donoId: string): Promise<{ dados: T; atualizadoEm: number } | null> {
  try {
    const registro = await db.cacheNuvem.where('chave').equals(chave).first()
    if (!registro || registro.donoId !== donoId) return null
    return { dados: registro.dados as T, atualizadoEm: registro.atualizadoEm }
  } catch {
    return null
  }
}
