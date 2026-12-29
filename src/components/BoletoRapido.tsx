import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { interpretarBoleto } from '../domain/boleto'
import { formatBRL, formatDataCurta } from '../domain/format'
import { Button, Card, FormError, Input, Label, Select } from './ui'
import { demonstracaoAtiva } from '../demonstracao/modo'

/*
 * BarcodeDetector não está na lib DOM do TypeScript e só existe no
 * Chrome/Android (não tem no Safari/iPhone nem no Firefox). Tipos
 * mínimos locais + narrowing com unknown, sem any solto.
 */
interface CodigoDetectado {
  rawValue?: unknown
}

interface DetectorCodigos {
  detect(fonte: HTMLVideoElement): Promise<CodigoDetectado[]>
}

type ConstrutorDetector = new (opcoes?: { formats?: string[] }) => DetectorCodigos

function obterConstrutorDetector(): ConstrutorDetector | null {
  const candidato: unknown = (window as unknown as Record<string, unknown>)['BarcodeDetector']
  return typeof candidato === 'function' ? (candidato as ConstrutorDetector) : null
}

/**
 * Boleto vira conta a pagar: cola a linha digitável (ou lê o código
 * de barras pela câmera, quando o navegador suporta), confere valor
 * e vencimento interpretados e grava um lançamento previsto de
 * despesa na data do vencimento.
 *
 * Limite honesto: só lê código de barras/linha digitável. Foto de
 * comprovante sem código (OCR) NÃO é lida automaticamente — dá para
 * anexar a foto depois, no lançamento criado.
 */
export function BoletoRapido({ onSucesso }: { onSucesso?: () => void }) {
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const contasAtivas = (contas ?? []).filter((c) => !c.arquivada)
  const categoriasDespesa = (categorias ?? []).filter((c) => c.tipo === 'despesa')

  const [codigo, setCodigo] = useState('')
  const [descricao, setDescricao] = useState('Boleto')
  const [contaId, setContaId] = useState(0)
  const [categoriaId, setCategoriaId] = useState(0)
  // Valor/vencimento editáveis: alguns boletos (convênio, valor em
  // aberto) não trazem valor ou vencimento no código.
  const [valorTexto, setValorTexto] = useState('')
  const [vencimento, setVencimento] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const [cameraAberta, setCameraAberta] = useState(false)
  const [erroCamera, setErroCamera] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const temDetector = useMemo(() => obterConstrutorDetector() !== null, [])

  const interpretado = useMemo(
    () => (codigo.trim() ? interpretarBoleto(codigo) : null),
    [codigo],
  )

  // Quando o código muda e é válido, preenche valor/vencimento com o
  // que foi interpretado (a pessoa ainda pode corrigir nos campos).
  function aplicarCodigo(novoCodigo: string) {
    setCodigo(novoCodigo)
    const resultado = novoCodigo.trim() ? interpretarBoleto(novoCodigo) : null
    if (!resultado?.valido) return
    if (resultado.valor !== null) {
      setValorTexto(resultado.valor.toFixed(2).replace('.', ','))
    }
    if (resultado.vencimento) setVencimento(resultado.vencimento)
  }

  function pararCamera() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((trilha) => trilha.stop())
    streamRef.current = null
    setCameraAberta(false)
  }

  // Garante que a câmera desliga ao sair da tela.
  useEffect(() => pararCamera, [])

  async function abrirCamera() {
    if (demonstracaoAtiva()) return
    setErroCamera(null)
    setSucesso(null)
    const Detector = obterConstrutorDetector()
    if (!Detector) {
      setErroCamera(
        'Leitura pela câmera não é suportada neste navegador (funciona no Chrome do Android). Cole a linha digitável no campo acima.',
      )
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setErroCamera('Este navegador não liberou acesso à câmera. Cole a linha digitável no campo acima.')
      return
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      })
    } catch (e) {
      const nome = e instanceof DOMException ? e.name : ''
      setErroCamera(
        nome === 'NotAllowedError'
          ? 'Permissão da câmera negada. Libere a câmera nas configurações do navegador ou cole a linha digitável.'
          : nome === 'NotFoundError'
            ? 'Nenhuma câmera encontrada neste aparelho. Cole a linha digitável no campo acima.'
            : 'Não foi possível abrir a câmera. Cole a linha digitável no campo acima.',
      )
      return
    }

    streamRef.current = stream
    setCameraAberta(true)

    // Espera o <video> montar para ligar o stream e começar a detectar.
    window.setTimeout(() => {
      const video = videoRef.current
      if (!video || streamRef.current !== stream) return
      video.srcObject = stream
      void video.play().catch(() => undefined)

      let detector: DetectorCodigos
      try {
        detector = new Detector({ formats: ['itf', 'code_128', 'ean_13', 'codabar'] })
      } catch {
        detector = new Detector()
      }

      timerRef.current = window.setInterval(() => {
        if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
        detector
          .detect(video)
          .then((codigos) => {
            const bruto = codigos.find((c) => typeof c.rawValue === 'string' && c.rawValue.length > 0)
            if (bruto && typeof bruto.rawValue === 'string') {
              aplicarCodigo(bruto.rawValue)
              pararCamera()
            }
          })
          .catch(() => {
            // Frame ilegível é normal durante a leitura; segue tentando.
          })
      }, 350)
    }, 50)
  }

  async function lancar() {
    setErro(null)
    setSucesso(null)

    if (!interpretado) return setErro('Cole a linha digitável ou leia o código de barras do boleto.')
    if (!interpretado.valido) {
      return setErro(interpretado.erro ?? 'Código não reconhecido. Confira os números e tente de novo.')
    }
    const valor = Number(valorTexto.replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(valor) || valor <= 0) {
      return setErro('Informe o valor do boleto (este código não traz valor, ou ele precisa de correção).')
    }
    if (!vencimento) return setErro('Informe a data de vencimento.')
    if (!descricao.trim()) return setErro('Informe uma descrição para identificar a conta.')
    if (!contaId) return setErro('Selecione a conta de onde vai sair o pagamento.')
    if (!categoriaId) return setErro('Selecione a categoria.')

    setSalvando(true)
    try {
      await db.transaction('rw', [db.lancamentos, db.auditoria], () =>
        db.lancamentos.add({
          data: vencimento,
          descricao: descricao.trim(),
          valor,
          tipo: 'despesa',
          categoriaId,
          contaId,
          status: 'previsto',
          observacao: interpretado.codigoBarras
            ? `Boleto (${interpretado.tipo === 'convenio' ? 'convênio' : 'bancário'}) · código de barras ${interpretado.codigoBarras}`
            : 'Boleto lançado pela linha digitável.',
        }),
      )
      setSucesso(
        `Conta a pagar lançada: ${descricao.trim()} · ${formatBRL(valor)} · vence em ${formatDataCurta(vencimento)}.`,
      )
      setCodigo('')
      setValorTexto('')
      setVencimento('')
      onSucesso?.()
    } catch {
      setErro('Não foi possível salvar. Tente de novo.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <h3 className="text-sm font-semibold text-ink">Boleto como conta a pagar</h3>
      <p className="mt-1 text-xs text-ink-muted">
        Cole a linha digitável do boleto
        {temDetector ? ' ou leia o código de barras pela câmera' : ''}. O app interpreta valor e
        vencimento e lança como despesa prevista. Foto de comprovante sem código de barras não é
        lida automaticamente (sem OCR) — você pode anexar a foto depois, no lançamento.
      </p>

      <div className="mt-3">
        <Label>Linha digitável / código de barras</Label>
        <Input
          value={codigo}
          onChange={(e) => {
            aplicarCodigo(e.target.value)
            setSucesso(null)
          }}
          placeholder="Ex.: 23793.38128 60007.827136 95000.063305 9 99990000012345"
          inputMode="numeric"
          autoComplete="off"
          aria-label="Linha digitável ou código de barras do boleto"
        />
      </div>

      {temDetector && !cameraAberta && !demonstracaoAtiva() && (
        <div className="mt-2">
          <Button variant="secondary" onClick={abrirCamera}>
            Ler código de barras com a câmera
          </Button>
        </div>
      )}
      {!temDetector && (
        <p className="mt-2 text-xs text-ink-muted">
          Leitura pela câmera só funciona no Chrome do Android; neste aparelho, cole a linha
          digitável.
        </p>
      )}

      {cameraAberta && (
        <div className="mt-3">
          <video
            ref={videoRef}
            className="w-full rounded-xl border border-hairline-strong bg-black"
            playsInline
            muted
            aria-label="Câmera para ler o código de barras do boleto"
          />
          <p className="mt-1 text-xs text-ink-muted" aria-live="polite">
            Aponte para o código de barras do boleto…
          </p>
          <div className="mt-2">
            <Button variant="secondary" onClick={pararCamera}>
              Cancelar leitura
            </Button>
          </div>
        </div>
      )}
      {erroCamera && (
        <p className="mt-2 text-xs font-medium text-[#d03b3b]" role="alert">
          {erroCamera}
        </p>
      )}

      {interpretado && (
        <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-sm text-ink" aria-live="polite">
          {interpretado.valido ? (
            <p>
              Boleto {interpretado.tipo === 'convenio' ? 'de convênio (água, luz, tributo…)' : 'bancário'}
              {interpretado.valor !== null && <> · valor {formatBRL(interpretado.valor)}</>}
              {interpretado.vencimento && (
                <> · vencimento {formatDataCurta(interpretado.vencimento)}</>
              )}
              {interpretado.valor === null && <> · sem valor no código (informe abaixo)</>}
              {interpretado.vencimento === null && <> · sem vencimento no código (informe abaixo)</>}
            </p>
          ) : (
            <p className="font-medium text-[#d03b3b]">
              {interpretado.erro ?? 'Código não reconhecido. Confira os números.'}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <Label>Descrição</Label>
          <Input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex.: Energia elétrica"
            aria-label="Descrição da conta a pagar"
          />
        </div>
        <div>
          <Label>Valor (R$)</Label>
          <Input
            value={valorTexto}
            onChange={(e) => setValorTexto(e.target.value)}
            placeholder="0,00"
            inputMode="decimal"
            aria-label="Valor do boleto em reais"
          />
        </div>
        <div>
          <Label>Vencimento</Label>
          <Input
            type="date"
            value={vencimento}
            onChange={(e) => setVencimento(e.target.value)}
            aria-label="Data de vencimento do boleto"
          />
        </div>
        <div>
          <Label>Conta</Label>
          <Select
            value={contaId || ''}
            onChange={(e) => setContaId(Number(e.target.value))}
            aria-label="Conta de onde sai o pagamento"
          >
            <option value="">Selecione a conta</option>
            {contasAtivas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>Categoria</Label>
          <Select
            value={categoriaId || ''}
            onChange={(e) => setCategoriaId(Number(e.target.value))}
            aria-label="Categoria da despesa"
          >
            <option value="">Selecione a categoria</option>
            {categoriasDespesa.map((c) => (
              <option key={c.id} value={c.id}>
                {c.grupo} · {c.nome}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <FormError>{erro}</FormError>
        {sucesso && (
          <p className="text-xs font-medium text-[#0ca30c]" aria-live="polite">
            {sucesso}
          </p>
        )}
        <Button onClick={lancar} disabled={salvando}>
          {salvando ? 'Lançando…' : 'Lançar como conta a pagar'}
        </Button>
      </div>
    </Card>
  )
}
