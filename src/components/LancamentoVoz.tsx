import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import clsx from 'clsx'
import { db } from '../db/db'
import { interpretarFalaLancamento, type FalaInterpretada } from '../domain/voz'
import { titularesDisponiveis } from '../domain/reports'
import { padroesMaisUsados } from '../domain/sugestaoLancamento'
import { formatBRL, hojeISO } from '../domain/format'
import { Button, Input, Select } from './ui'
import { useRede } from './estadoOfflineUtil'
import { demonstracaoAtiva } from '../demonstracao/modo'

/**
 * Lançamento por voz: tocar no microfone, falar "Uber vinte reais" e
 * confirmar. O reconhecimento é a Web Speech API do navegador (pt-BR) —
 * o microfone só liga no toque, a gente não grava nem guarda áudio; no
 * Chrome o reconhecimento acontece no serviço de voz do Google, e isso
 * está escrito na tela. Sem suporte no navegador, o mesmo texto pode ser
 * digitado e o entendimento é o mesmo. Depois de confirmar, dá para falar
 * o próximo sem fechar.
 */

interface ResultadoReconhecimento {
  isFinal: boolean
  0: { transcript: string }
}
interface EventoReconhecimento {
  resultIndex: number
  results: ArrayLike<ResultadoReconhecimento>
}
interface ReconhecimentoVoz {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((evento: EventoReconhecimento) => void) | null
  onerror: ((evento: { error: string }) => void) | null
  onend: (() => void) | null
}

function construtorReconhecimento(): (new () => ReconhecimentoVoz) | null {
  if (typeof window === 'undefined') return null
  const janela = window as unknown as {
    SpeechRecognition?: new () => ReconhecimentoVoz
    webkitSpeechRecognition?: new () => ReconhecimentoVoz
  }
  return janela.SpeechRecognition ?? janela.webkitSpeechRecognition ?? null
}

type EstadoVoz = 'parado' | 'ouvindo' | 'previa'

export function LancamentoVoz({ onConcluir }: { onConcluir?: () => void }) {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const regras = useLiveQuery(() => db.regrasCategorizacao.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])

  const demonstracao = demonstracaoAtiva()
  const [suporte] = useState(() => !demonstracao && construtorReconhecimento() !== null)
  const [estado, setEstado] = useState<EstadoVoz>('parado')
  const [transcricao, setTranscricao] = useState('')
  const [textoDigitado, setTextoDigitado] = useState('')
  const [previa, setPrevia] = useState<FalaInterpretada | null>(null)
  const [contaId, setContaId] = useState(0)
  const [categoriaId, setCategoriaId] = useState(0)
  const [titular, setTitular] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [lancados, setLancados] = useState<string[]>([])
  const online = useRede()
  const reconhecimentoRef = useRef<ReconhecimentoVoz | null>(null)
  const transcricaoFinalRef = useRef('')

  const titulares = useMemo(
    () => titularesDisponiveis(contas ?? [], lancamentos ?? [], titularesCadastrados ?? []),
    [contas, lancamentos, titularesCadastrados],
  )

  // Conta padrão: a mais usada, para confirmar em um toque.
  const contaPadrao = useMemo(() => {
    if (!lancamentos || !contas?.length) return 0
    const padrao = padroesMaisUsados(lancamentos).contaId
    return padrao && contas.some((c) => c.id === padrao)
      ? padrao
      : (contas.find((c) => !c.arquivada)?.id ?? 0)
  }, [lancamentos, contas])
  const contaEfetiva = contaId || contaPadrao

  useEffect(() => () => reconhecimentoRef.current?.abort(), [])

  function montarPrevia(texto: string) {
    const interpretada = interpretarFalaLancamento(texto, categorias ?? [], titulares, {
      regras: regras ?? [],
      historico: lancamentos ?? [],
    })
    setPrevia(interpretada)
    setCategoriaId(interpretada.categoriaSugeridaId ?? 0)
    setTitular(interpretada.titular ?? '')
    setEstado('previa')
    if (interpretada.valor == null) {
      setErro('Não ouvi um valor. Fale de novo incluindo o preço, tipo "Uber vinte reais", ou corrija no texto abaixo.')
    } else if (!interpretada.descricao) {
      setErro('Ouvi o valor, mas não o que foi. Fale de novo, tipo "Supermercado quinze reais".')
    } else {
      setErro(null)
    }
  }

  function ouvir() {
    if (demonstracao) return
    const Construtor = construtorReconhecimento()
    if (!Construtor) return
    setErro(null)
    setPrevia(null)
    setTranscricao('')
    transcricaoFinalRef.current = ''
    const reconhecimento = new Construtor()
    reconhecimento.lang = 'pt-BR'
    reconhecimento.interimResults = true
    reconhecimento.continuous = false
    reconhecimento.maxAlternatives = 1
    reconhecimento.onresult = (evento) => {
      let parcial = ''
      for (let i = evento.resultIndex; i < evento.results.length; i++) {
        const resultado = evento.results[i]
        if (resultado.isFinal) transcricaoFinalRef.current += resultado[0].transcript
        else parcial += resultado[0].transcript
      }
      setTranscricao((transcricaoFinalRef.current + parcial).trim())
    }
    reconhecimento.onerror = (evento) => {
      setEstado('parado')
      setErro(
        evento.error === 'not-allowed' || evento.error === 'service-not-allowed'
          ? 'O microfone não foi autorizado. Permita o microfone para este site nas configurações do navegador, ou digite o mesmo texto abaixo.'
          : evento.error === 'no-speech'
            ? 'Não ouvi nada. Toque no microfone e fale perto do aparelho, tipo "Uber vinte reais".'
            : evento.error === 'network'
              ? 'O reconhecimento de voz do navegador precisa de internet e ela falhou. Digite o mesmo texto abaixo que eu entendo igual.'
              : 'O reconhecimento de voz falhou agora. Tente de novo ou digite o mesmo texto abaixo.',
      )
    }
    reconhecimento.onend = () => {
      const texto = transcricaoFinalRef.current.trim()
      if (texto) montarPrevia(texto)
      else setEstado((atual) => (atual === 'ouvindo' ? 'parado' : atual))
    }
    reconhecimentoRef.current = reconhecimento
    try {
      reconhecimento.start()
      setEstado('ouvindo')
    } catch {
      setErro('Não consegui ligar o microfone agora. Digite o mesmo texto abaixo que eu entendo igual.')
    }
  }

  function pararDeOuvir() {
    reconhecimentoRef.current?.stop()
  }

  async function confirmar() {
    if (!previa) return
    if (!previa.valor || previa.valor <= 0) return setErro('Falta o valor. Fale de novo ou corrija no texto abaixo.')
    if (!previa.descricao) return setErro('Falta o que foi. Fale de novo ou corrija no texto abaixo.')
    if (!contaEfetiva) return setErro('Escolha a conta.')
    if (!categoriaId) return setErro('Escolha a categoria.')
    await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
      db.lancamentos.add({
        data: hojeISO(),
        descricao: previa.descricao,
        valor: previa.valor!,
        tipo: previa.tipo,
        categoriaId,
        contaId: contaEfetiva,
        status: 'realizado',
        ...(titular ? { titular } : {}),
        tags: ['voz'],
      }),
    )
    setLancados((atuais) => [
      `${previa.descricao} · ${previa.tipo === 'receita' ? '+' : '−'}${formatBRL(previa.valor!)}`,
      ...atuais,
    ])
    setPrevia(null)
    setTranscricao('')
    setTextoDigitado('')
    setErro(null)
    setEstado('parado')
  }

  const categoriasDoTipo = (categorias ?? []).filter((c) => c.tipo === (previa?.tipo ?? 'despesa'))

  return (
    <div>
      <p className="text-sm text-ink-secondary">
        Toque no microfone e fale do seu jeito: <strong className="text-ink">"Uber vinte reais"</strong>,{' '}
        <strong className="text-ink">"Supermercado quinze reais"</strong>,{' '}
        <strong className="text-ink">"Escola duzentos reais"</strong>. Eu entendo o valor, sugiro a
        categoria e você só confirma. Dá para lançar vários seguidos, um de cada vez.
      </p>
      {demonstracao && (
        <p role="status" className="mt-3 rounded-2xl bg-violet-50 px-4 py-3 text-sm text-violet-950 dark:bg-violet-500/10 dark:text-violet-100">
          Na demonstração, o microfone fica desligado para nenhum áudio sair do aparelho.
          Digite o mesmo texto abaixo — “Uber vinte reais” — que o entendimento é o mesmo.
        </p>
      )}
      {!online && !demonstracao && (
        <p role="status" className="mt-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink-secondary">
          Sem internet: o reconhecimento de voz do navegador pode não funcionar. Digite o mesmo
          texto abaixo — "Uber vinte reais" — que eu entendo igual, sem internet.
        </p>
      )}

      {suporte ? (
        <div className="mt-4 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={estado === 'ouvindo' ? pararDeOuvir : ouvir}
            aria-label={estado === 'ouvindo' ? 'Parar de ouvir' : 'Falar lançamento'}
            aria-pressed={estado === 'ouvindo'}
            className={clsx(
              'flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition active:scale-95',
              estado === 'ouvindo'
                ? 'animate-pulse bg-red-500 shadow-red-500/40'
                : 'bg-gradient-to-b from-accent to-accent-hover shadow-blue-500/30 hover:scale-105',
            )}
          >
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
            </svg>
          </button>
          <p className="text-sm font-semibold text-ink" aria-live="polite">
            {estado === 'ouvindo' ? 'Ouvindo… pode falar' : lancados.length > 0 ? 'Falar o próximo' : 'Toque e fale'}
          </p>
          {transcricao && (
            <p className="max-w-full rounded-2xl bg-surface-2 px-3 py-2 text-center text-sm text-ink" aria-live="polite">
              "{transcricao}"
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          {demonstracao
            ? 'Microfone desligado na demonstração. '
            : 'Este navegador não tem reconhecimento de voz (no Chrome do Android e no computador ele funciona). '}
          {demonstracao ? 'Digite' : 'Sem problema: digite'} o mesmo texto abaixo, tipo "Uber vinte reais", que eu
          entendo igual.
        </p>
      )}

      {previa && (
        <div className="mt-4 rounded-2xl border border-hairline bg-surface-2/60 p-3">
          <p className="text-sm text-ink" aria-live="polite">
            Entendi: <strong>{previa.descricao || '…'}</strong> ·{' '}
            {previa.tipo === 'receita' ? 'entrada' : 'saída'} de{' '}
            <strong>{previa.valor != null ? formatBRL(previa.valor) : 'valor não ouvido'}</strong>
            {categoriaId
              ? ` · ${categorias?.find((c) => c.id === categoriaId)?.nome ?? ''}`
              : ''}
            {titular ? ` · ${titular}` : ''}
          </p>
          {previa.motivoCategoria && categoriaId === previa.categoriaSugeridaId && (
            <p className="mt-1 text-xs text-ink-muted">Categoria: {previa.motivoCategoria}.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Select value={contaEfetiva || ''} onChange={(e) => setContaId(Number(e.target.value))} className="w-40" aria-label="Conta">
              <option value="">Conta</option>
              {(contas ?? []).filter((c) => !c.arquivada).map((c) => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </Select>
            <Select value={categoriaId || ''} onChange={(e) => setCategoriaId(Number(e.target.value))} className="w-48" aria-label="Categoria">
              <option value="">Categoria</option>
              {categoriasDoTipo.map((c) => (
                <option key={c.id} value={c.id}>{c.grupo} · {c.nome}</option>
              ))}
            </Select>
            {titulares.length > 0 && (
              <Select value={titular} onChange={(e) => setTitular(e.target.value)} className="w-36" aria-label="Titular">
                <option value="">Casal</option>
                {titulares.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            )}
          </div>
          <div className="sticky bottom-0 mt-3 flex gap-2 bg-surface-2/60 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1">
            <Button onClick={confirmar} className="min-h-12 flex-1 text-base">
              Confirmar lançamento
            </Button>
            {suporte && (
              <Button variant="secondary" onClick={ouvir} className="min-h-12">
                Falar de novo
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="mt-4">
        <p className="mb-1 text-xs font-medium text-ink-secondary">
          {suporte ? 'Ou digite o mesmo texto:' : 'Digite do mesmo jeito que falaria:'}
        </p>
        <div className="flex gap-2">
          <Input
            value={textoDigitado}
            onChange={(e) => setTextoDigitado(e.target.value)}
            placeholder='Ex: "Uber vinte reais"'
            aria-label="Lançamento por texto, do mesmo jeito que falaria"
            enterKeyHint="done"
            onKeyDown={(e) => e.key === 'Enter' && textoDigitado.trim() && montarPrevia(textoDigitado)}
          />
          <Button
            variant="secondary"
            disabled={!textoDigitado.trim()}
            onClick={() => montarPrevia(textoDigitado)}
          >
            Entender
          </Button>
        </div>
      </div>

      {erro && (
        <p className="mt-2 text-xs font-medium text-[var(--c-bad)]" role="alert">{erro}</p>
      )}
      {lancados.length > 0 && (
        <div className="mt-3" aria-live="polite">
          <p className="text-xs font-semibold text-[var(--c-good)]">
            Lançado{lancados.length > 1 ? `s (${lancados.length})` : ''}:
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-ink-secondary">
            {lancados.map((item, i) => (
              <li key={i}>✓ {item}</li>
            ))}
          </ul>
          {onConcluir && (
            <Button variant="secondary" onClick={onConcluir} className="mt-3 min-h-11 w-full">
              Pronto, fechar
            </Button>
          )}
        </div>
      )}

      <p className="mt-3 text-xs text-ink-muted">
        O microfone só liga quando você toca, e desliga ao terminar de falar. Quem reconhece a fala
        é o navegador — no Chrome, o áudio vai para o serviço de voz do Google e precisa de
        internet. A gente não grava nem guarda áudio nenhum: só entra o lançamento que você
        confirmar. Digitando o mesmo texto, funciona sem internet.
      </p>
    </div>
  )
}
