import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  identidadeCodigoPagamento,
  interpretarCodigoPagamento,
  observacaoCodigoPagamento,
} from '../domain/codigoPagamento'
import { mascararChavePix } from '../domain/pix'
import { privadoDeLancamento } from '../domain/casalFamilia'
import { titularesDisponiveis } from '../domain/reports'
import { formatBRL, formatDataCurta, hojeISO } from '../domain/format'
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
 * Boleto ou Pix vira conta a pagar: cola a linha digitável / Pix copia
 * e cola (ou lê código de barras/QR pela câmera, quando o navegador
 * suporta), confere a prévia (valor, vencimento, recebedor) e grava um
 * lançamento previsto de despesa. Nada entra sem confirmar, e o app
 * NUNCA paga: pagamento continua no banco da pessoa.
 *
 * Limites honestos: Pix não traz vencimento no código (a pessoa
 * informa); Pix dinâmico traz link do banco do recebedor e não
 * buscamos esse link. Foto de comprovante sem código vai pelo
 * compartilhamento/OCR, não por aqui.
 */
export function BoletoRapido({
  onSucesso,
  codigoInicial = '',
}: {
  onSucesso?: () => void
  /** Código vindo do compartilhamento: já entra na prévia, sem gravar. */
  codigoInicial?: string
}) {
  const { usuario } = useAuthNuvem()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const contasAtivas = (contas ?? []).filter((c) => !c.arquivada)
  const categoriasDespesa = (categorias ?? []).filter((c) => c.tipo === 'despesa')
  const titulares = useMemo(
    () => titularesDisponiveis(contas ?? [], lancamentos ?? [], titularesCadastrados ?? []),
    [contas, lancamentos, titularesCadastrados],
  )

  const [codigo, setCodigo] = useState('')
  const [descricao, setDescricao] = useState('')
  const [contaId, setContaId] = useState(0)
  const [categoriaId, setCategoriaId] = useState(0)
  const [titular, setTitular] = useState('')
  const [privado, setPrivado] = useState(false)
  const [confirmouDuplicado, setConfirmouDuplicado] = useState(false)
  // Valor/vencimento editáveis: convênio, Pix e valor em aberto não
  // trazem tudo no código.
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
    () => (codigo.trim() ? interpretarCodigoPagamento(codigo) : null),
    [codigo],
  )
  const valido =
    interpretado?.tipo === 'boleto'
      ? interpretado.boleto.valido
      : interpretado?.tipo === 'pix'
        ? interpretado.pix.valido
        : false

  // Mesma conta já lançada? Compara a identidade (código de barras ou
  // txid do Pix) com a observação dos previstos existentes.
  const duplicado = useMemo(() => {
    if (!interpretado || !valido) return null
    const identidade = identidadeCodigoPagamento(interpretado)
    if (!identidade) return null
    return (
      (lancamentos ?? []).find(
        (l) => l.status === 'previsto' && l.tipo === 'despesa' && l.observacao?.includes(identidade),
      ) ?? null
    )
  }, [interpretado, valido, lancamentos])

  // Quando o código muda e é válido, preenche a prévia com o que foi
  // interpretado (a pessoa ainda pode corrigir nos campos).
  function aplicarCodigo(novoCodigo: string) {
    setCodigo(novoCodigo)
    setConfirmouDuplicado(false)
    const resultado = novoCodigo.trim() ? interpretarCodigoPagamento(novoCodigo) : null
    if (resultado?.tipo === 'boleto' && resultado.boleto.valido) {
      if (resultado.boleto.valor !== null) {
        setValorTexto(resultado.boleto.valor.toFixed(2).replace('.', ','))
      }
      if (resultado.boleto.vencimento) setVencimento(resultado.boleto.vencimento)
      setDescricao((atual) => atual || 'Boleto')
    }
    if (resultado?.tipo === 'pix' && resultado.pix.valido) {
      if (resultado.pix.valor !== null) {
        setValorTexto(resultado.pix.valor.toFixed(2).replace('.', ','))
      }
      setVencimento((atual) => atual || hojeISO())
      setDescricao(
        (atual) =>
          atual ||
          (resultado.pix.descricao
            ? `Pix · ${resultado.pix.descricao}`
            : resultado.pix.nomeRecebedor
              ? `Pix · ${resultado.pix.nomeRecebedor}`
              : 'Pix a pagar'),
      )
    }
  }

  // Código vindo do compartilhamento entra na prévia uma vez.
  const codigoInicialAplicado = useRef('')
  useEffect(() => {
    if (codigoInicial && codigoInicialAplicado.current !== codigoInicial) {
      codigoInicialAplicado.current = codigoInicial
      aplicarCodigo(codigoInicial)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigoInicial])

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
        'Leitura pela câmera não é suportada neste navegador (funciona no Chrome do Android). Cole o código no campo acima.',
      )
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setErroCamera('Este navegador não liberou acesso à câmera. Cole o código no campo acima.')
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
          ? 'Permissão da câmera negada. Libere a câmera nas configurações do navegador ou cole o código.'
          : nome === 'NotFoundError'
            ? 'Nenhuma câmera encontrada neste aparelho. Cole o código no campo acima.'
            : 'Não foi possível abrir a câmera. Cole o código no campo acima.',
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
        // itf = código de barras do boleto; qr_code = QR do Pix.
        detector = new Detector({ formats: ['itf', 'qr_code', 'code_128', 'ean_13', 'codabar'] })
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

    if (!interpretado) return setErro('Cole a linha digitável, o Pix copia e cola ou leia o código pela câmera.')
    if (!valido) {
      const mensagem =
        interpretado.tipo === 'boleto'
          ? interpretado.boleto.erro
          : interpretado.tipo === 'pix'
            ? interpretado.pix.erro
            : interpretado.erro
      return setErro(mensagem ?? 'Código não reconhecido. Confira e tente de novo.')
    }
    if (duplicado && !confirmouDuplicado) {
      return setErro(
        `Parece que esta conta já está lançada ("${duplicado.descricao}", vence em ${formatDataCurta(duplicado.data)}). Marque a confirmação abaixo se for outra conta mesmo.`,
      )
    }
    const valor = Number(valorTexto.replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(valor) || valor <= 0) {
      return setErro('Informe o valor (este código não traz valor, ou ele precisa de correção).')
    }
    if (!vencimento) return setErro('Informe a data de vencimento.')
    if (!descricao.trim()) return setErro('Informe uma descrição para identificar a conta.')
    if (!contaId) return setErro('Selecione a conta de onde vai sair o pagamento.')
    if (!categoriaId) return setErro('Selecione a categoria.')

    const privadoDe =
      privado && usuario?.id
        ? usuario.id
        : privadoDeLancamento(contas ?? [], { contaId })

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
          observacao: observacaoCodigoPagamento(interpretado),
          ...(titular ? { titular } : {}),
          ...(privadoDe ? { privadoDe } : {}),
        }),
      )
      setSucesso(
        `Conta a pagar lançada: ${descricao.trim()} · ${formatBRL(valor)} · vence em ${formatDataCurta(vencimento)}. O pagamento em si continua no seu banco.`,
      )
      setCodigo('')
      setDescricao('')
      setValorTexto('')
      setVencimento('')
      setConfirmouDuplicado(false)
      onSucesso?.()
    } catch {
      setErro('Não foi possível salvar. Tente de novo.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <h3 className="text-sm font-semibold text-ink">Boleto ou Pix como conta a pagar</h3>
      <p className="mt-1 text-xs text-ink-muted">
        Cole a linha digitável do boleto ou o Pix copia e cola
        {temDetector ? ', ou leia o código de barras/QR pela câmera' : ''}. O app mostra a prévia
        e lança como despesa prevista depois que você confirmar. Ele não paga nada: o pagamento
        continua no seu banco.
      </p>

      <div className="mt-3">
        <Label>Linha digitável, código de barras ou Pix copia e cola</Label>
        <Input
          value={codigo}
          onChange={(e) => {
            aplicarCodigo(e.target.value)
            setSucesso(null)
          }}
          placeholder="Ex.: 23793.38128 60007… ou 00020126… (Pix)"
          autoComplete="off"
          aria-label="Linha digitável, código de barras ou Pix copia e cola"
        />
      </div>

      {temDetector && !cameraAberta && !demonstracaoAtiva() && (
        <div className="mt-2">
          <Button variant="secondary" onClick={abrirCamera}>
            Ler código de barras ou QR Pix com a câmera
          </Button>
        </div>
      )}
      {!temDetector && (
        <p className="mt-2 text-xs text-ink-muted">
          Leitura pela câmera só funciona no Chrome do Android; neste aparelho, cole o código.
        </p>
      )}

      {cameraAberta && (
        <div className="mt-3">
          <video
            ref={videoRef}
            className="w-full rounded-xl border border-hairline-strong bg-black"
            playsInline
            muted
            aria-label="Câmera para ler código de barras do boleto ou QR do Pix"
          />
          <p className="mt-1 text-xs text-ink-muted" aria-live="polite">
            Aponte para o código de barras do boleto ou para o QR do Pix…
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
          {interpretado.tipo === 'boleto' &&
            (interpretado.boleto.valido ? (
              <p>
                Boleto {interpretado.boleto.tipo === 'convenio' ? 'de convênio (água, luz, tributo…)' : 'bancário'}
                {interpretado.boleto.valor !== null && <> · valor {formatBRL(interpretado.boleto.valor)}</>}
                {interpretado.boleto.vencimento && (
                  <> · vencimento {formatDataCurta(interpretado.boleto.vencimento)}</>
                )}
                {interpretado.boleto.valor === null && <> · sem valor no código (informe abaixo)</>}
                {interpretado.boleto.vencimento === null && <> · sem vencimento no código (informe abaixo)</>}
              </p>
            ) : (
              <p className="font-medium text-[#d03b3b]">
                {interpretado.boleto.erro ?? 'Código não reconhecido. Confira os números.'}
              </p>
            ))}
          {interpretado.tipo === 'pix' &&
            (interpretado.pix.valido ? (
              <p>
                Pix{interpretado.pix.dinamico ? ' de cobrança' : ''}
                {interpretado.pix.nomeRecebedor && <> para {interpretado.pix.nomeRecebedor}</>}
                {interpretado.pix.valor !== null ? (
                  <> · valor {formatBRL(interpretado.pix.valor)}</>
                ) : (
                  <> · sem valor no código (informe abaixo)</>
                )}
                {mascararChavePix(interpretado.pix.chave) && (
                  <> · chave {mascararChavePix(interpretado.pix.chave)}</>
                )}
                <> · confira o vencimento abaixo (Pix não traz a data no código)</>
              </p>
            ) : (
              <p className="font-medium text-[#d03b3b]">
                {interpretado.pix.erro ?? 'Código Pix não reconhecido. Copie de novo, inteiro.'}
              </p>
            ))}
          {interpretado.tipo === 'desconhecido' && (
            <p className="font-medium text-[#d03b3b]">{interpretado.erro}</p>
          )}
        </div>
      )}

      {duplicado && (
        <label className="mt-3 flex items-start gap-2 rounded-xl bg-[var(--c-warn-soft)] px-3 py-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={confirmouDuplicado}
            onChange={(e) => setConfirmouDuplicado(e.target.checked)}
            className="mt-1 h-5 w-5 shrink-0"
          />
          <span>
            Já existe uma conta parecida lançada: “{duplicado.descricao}” · {formatBRL(duplicado.valor)} ·
            vence em {formatDataCurta(duplicado.data)}. Marque aqui só se for outra conta mesmo.
          </span>
        </label>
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
            aria-label="Valor em reais"
          />
        </div>
        <div>
          <Label>Vencimento</Label>
          <Input
            type="date"
            value={vencimento}
            onChange={(e) => setVencimento(e.target.value)}
            aria-label="Data de vencimento"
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
        {titulares.length > 0 && (
          <div>
            <Label>Quem paga</Label>
            <Select value={titular} onChange={(e) => setTitular(e.target.value)} aria-label="Titular">
              <option value="">Casal</option>
              {titulares.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {usuario?.id && (
        <label className="mt-3 flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={privado}
            onChange={(e) => setPrivado(e.target.checked)}
            className="h-5 w-5"
          />
          Só meu (privado): família e consultor não veem esta conta
        </label>
      )}

      <div className="mt-3 space-y-2">
        <FormError>{erro}</FormError>
        {sucesso && (
          <p className="text-xs font-medium text-[#0ca30c]" aria-live="polite">
            {sucesso}
          </p>
        )}
        <Button onClick={lancar} disabled={salvando}>
          {salvando ? 'Lançando…' : 'Confirmar e lançar como conta a pagar'}
        </Button>
      </div>
    </Card>
  )
}
