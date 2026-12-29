import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthNuvem } from '../cloud/AuthContext'
import {
  classificarCompartilhado,
  type ConteudoCompartilhado,
} from '../domain/compartilhamento'
import { interpretarTextoLancamento } from '../domain/parseTexto'
import { privadoDeLancamento } from '../domain/casalFamilia'
import { titularesDisponiveis } from '../domain/reports'
import { hojeISO } from '../domain/format'
import {
  guardarArquivoParaImportar,
  lerCompartilhadoPendente,
  limparCompartilhadoPendente,
  type CompartilhamentoPendente,
} from '../nativo/compartilhamento'
import { demonstracaoAtiva } from '../demonstracao/modo'
import { BoletoRapido } from './BoletoRapido'
import { FotoCaderno } from './FotoCaderno'
import { Button, Card, FormError, Input, Label, Select } from './ui'

/**
 * Prévia do que foi compartilhado para o app (texto, link, PDF, imagem
 * ou planilha) — ou colado/escolhido manualmente aqui, para aparelhos
 * sem share target. Nada é gravado sem confirmar; descartar apaga o
 * pendente do aparelho. Na demonstração, conteúdo real não entra.
 */
export function CompartilhadoRecebido() {
  const navegar = useNavigate()
  const { usuario } = useAuthNuvem()
  const contas = useLiveQuery(() => db.contas.toArray(), [])
  const categorias = useLiveQuery(() => db.categorias.toArray(), [])
  const lancamentos = useLiveQuery(() => db.lancamentos.toArray(), [])
  const titularesCadastrados = useLiveQuery(() => db.titulares.toArray(), [])
  const titulares = useMemo(
    () => titularesDisponiveis(contas ?? [], lancamentos ?? [], titularesCadastrados ?? []),
    [contas, lancamentos, titularesCadastrados],
  )

  const [pendente, setPendente] = useState<CompartilhamentoPendente | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [textoManual, setTextoManual] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const inputArquivoRef = useRef<HTMLInputElement>(null)

  // Formulário do lançamento de texto/PDF (prévia editável).
  const [descricao, setDescricao] = useState('')
  const [valorTexto, setValorTexto] = useState('')
  const [tipo, setTipo] = useState<'despesa' | 'receita'>('despesa')
  const [data, setData] = useState(hojeISO())
  const [status, setStatus] = useState<'realizado' | 'previsto'>('realizado')
  const [contaId, setContaId] = useState(0)
  const [categoriaId, setCategoriaId] = useState(0)
  const [titular, setTitular] = useState('')
  const [privado, setPrivado] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let ativo = true
    lerCompartilhadoPendente().then((lido) => {
      if (!ativo) return
      setPendente(lido)
      setCarregando(false)
    })
    return () => {
      ativo = false
    }
  }, [])

  const classificacao = useMemo(
    () => (pendente ? classificarCompartilhado(pendente.conteudo) : null),
    [pendente],
  )
  const arquivoPrincipal = useMemo(() => {
    if (!pendente || !classificacao?.arquivo) return null
    const indice = pendente.conteudo.arquivos.indexOf(classificacao.arquivo)
    return pendente.arquivos[indice] ?? pendente.arquivos[0] ?? null
  }, [pendente, classificacao])

  // Texto compartilhado vira prévia editável (valor/descrição/titular).
  const pendentePreenchido = useRef<CompartilhamentoPendente | null>(null)
  useEffect(() => {
    if (!pendente || pendentePreenchido.current === pendente) return
    pendentePreenchido.current = pendente
    const texto = [pendente.conteudo.titulo, pendente.conteudo.texto].filter(Boolean).join(' ')
    if (texto && categorias) {
      const interpretado = interpretarTextoLancamento(texto, categorias, titulares)
      setDescricao(interpretado.descricao || pendente.conteudo.titulo || '')
      if (interpretado.valor) setValorTexto(interpretado.valor.toFixed(2).replace('.', ','))
      setTipo(interpretado.tipo)
      if (interpretado.categoriaSugeridaId) setCategoriaId(interpretado.categoriaSugeridaId)
      if (interpretado.titular) setTitular(interpretado.titular)
    } else if (pendente.conteudo.titulo) {
      setDescricao(pendente.conteudo.titulo)
    }
  }, [pendente, categorias, titulares])

  async function descartar() {
    await limparCompartilhadoPendente()
    setPendente(null)
    setSucesso('Conteúdo compartilhado descartado. Nada foi lançado.')
    setErro(null)
  }

  async function concluirComSucesso(mensagem: string) {
    await limparCompartilhadoPendente()
    setPendente(null)
    setSucesso(mensagem)
  }

  function usarTextoManual() {
    const texto = textoManual.trim()
    if (!texto) return setErro('Cole um texto, link, boleto ou Pix primeiro.')
    const conteudo: ConteudoCompartilhado = {
      titulo: '',
      texto,
      url: '',
      arquivos: [],
      recebidoEm: new Date().toISOString(),
    }
    setPendente({ conteudo, arquivos: [], origem: 'manual' })
    setTextoManual('')
    setErro(null)
    setSucesso(null)
  }

  function usarArquivoManual(arquivo: File) {
    const conteudo: ConteudoCompartilhado = {
      titulo: '',
      texto: '',
      url: '',
      arquivos: [{ nome: arquivo.name, tipoMime: arquivo.type, tamanho: arquivo.size }],
      recebidoEm: new Date().toISOString(),
    }
    setPendente({ conteudo, arquivos: [arquivo], origem: 'manual' })
    setErro(null)
    setSucesso(null)
  }

  async function confirmarLancamentoTexto() {
    setErro(null)
    const valor = Number(valorTexto.replace(/\./g, '').replace(',', '.'))
    if (!descricao.trim()) return setErro('Informe a descrição.')
    if (!Number.isFinite(valor) || valor <= 0) return setErro('Informe o valor.')
    if (!data) return setErro('Informe a data.')
    if (!contaId) return setErro('Selecione a conta.')
    if (!categoriaId) return setErro('Selecione a categoria.')
    const privadoDe =
      privado && usuario?.id ? usuario.id : privadoDeLancamento(contas ?? [], { contaId })
    setSalvando(true)
    try {
      const id = await db.transaction('rw', [db.lancamentos, db.anexos, db.auditoria], async () => {
        const lancamentoId = await db.lancamentos.add({
          data,
          descricao: descricao.trim(),
          valor,
          tipo,
          categoriaId,
          contaId,
          status,
          observacao: [
            'Lançado pelo compartilhamento',
            pendente?.conteudo.url || null,
            pendente?.conteudo.texto && pendente.conteudo.texto !== descricao.trim()
              ? pendente.conteudo.texto.slice(0, 300)
              : null,
          ]
            .filter(Boolean)
            .join(' · '),
          ...(titular ? { titular } : {}),
          ...(privadoDe ? { privadoDe } : {}),
        })
        if (lancamentoId == null) throw new Error('Não foi possível salvar o lançamento.')
        // PDF/imagem compartilhado fica anexado como comprovante.
        if (arquivoPrincipal && arquivoPrincipal.size <= 5 * 1024 * 1024) {
          await db.anexos.add({
            lancamentoId,
            nomeArquivo: arquivoPrincipal.name,
            tipoMime: arquivoPrincipal.type || 'application/octet-stream',
            tamanho: arquivoPrincipal.size,
            criadoEm: new Date().toISOString(),
            dados: arquivoPrincipal,
          })
        }
        return lancamentoId
      })
      void id
      await concluirComSucesso(
        arquivoPrincipal
          ? 'Lançamento confirmado e comprovante anexado.'
          : 'Lançamento confirmado.',
      )
    } catch {
      setErro('Não foi possível salvar. Tente de novo.')
    } finally {
      setSalvando(false)
    }
  }

  if (demonstracaoAtiva()) {
    return (
      <Card>
        <h3 className="text-sm font-semibold text-ink">Compartilhar para o app (demonstração)</h3>
        <p className="mt-1 text-sm text-ink-secondary">
          Na demonstração, nada compartilhado de verdade entra, para a família fictícia não
          misturar com seus dados. Saia da demonstração para usar.
        </p>
        {pendente && (
          <div className="mt-3">
            <Button variant="secondary" onClick={descartar}>
              Descartar o que foi compartilhado
            </Button>
          </div>
        )}
      </Card>
    )
  }

  const categoriasDoTipo = (categorias ?? []).filter((c) => c.tipo === tipo)
  const contasAtivas = (contas ?? []).filter((c) => !c.arquivada)
  const ehPdf = arquivoPrincipal?.type === 'application/pdf' || /\.pdf$/i.test(arquivoPrincipal?.name ?? '')
  const ehImagem = !!arquivoPrincipal && !ehPdf && classificacao?.destino === 'comprovante'

  return (
    <div className="space-y-4">
      <Card>
        <h3 className="text-sm font-semibold text-ink">Receber compartilhamento</h3>
        <p className="mt-1 text-xs text-ink-muted">
          De outro app, toque em Compartilhar e escolha o Finanças da Família: texto, link, Pix,
          boleto, foto de comprovante, PDF ou planilha caem aqui em prévia. Nada entra sem você
          confirmar. Neste aparelho, também dá para colar ou escolher o arquivo abaixo.
        </p>

        {carregando && <p className="mt-3 text-sm text-ink-secondary">Procurando compartilhamento…</p>}

        {!pendente && !carregando && (
          <div className="mt-3 space-y-2">
            <Label>Colar texto, link, boleto ou Pix</Label>
            <Input
              value={textoManual}
              onChange={(e) => setTextoManual(e.target.value)}
              placeholder="Ex.: Uber 25,90 · Pix copia e cola · link do comprovante"
              aria-label="Texto compartilhado manualmente"
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={usarTextoManual}>
                Ver prévia do texto
              </Button>
              <Button variant="secondary" onClick={() => inputArquivoRef.current?.click()}>
                Escolher imagem, PDF ou planilha
              </Button>
              <input
                ref={inputArquivoRef}
                type="file"
                accept="image/*,.pdf,.csv,.xlsx,.xls,.ofx,.qfx,.txt"
                className="hidden"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0]
                  e.target.value = ''
                  if (arquivo) usarArquivoManual(arquivo)
                }}
              />
            </div>
          </div>
        )}

        {pendente && classificacao && (
          <div className="mt-3 rounded-2xl bg-surface-2 px-3 py-2 text-sm text-ink" aria-live="polite">
            <p className="font-medium">
              {classificacao.destino === 'codigo-pagamento' && 'Recebi um boleto/Pix para virar conta a pagar.'}
              {classificacao.destino === 'importacao' && `Recebi um arquivo para importar: ${classificacao.arquivo?.nome}`}
              {classificacao.destino === 'comprovante' && `Recebi um comprovante: ${classificacao.arquivo?.nome}`}
              {classificacao.destino === 'texto' && 'Recebi um texto/link para virar lançamento.'}
              {classificacao.destino === 'vazio' && 'Recebi algo que não sei ler.'}
            </p>
            {(pendente.conteudo.titulo || pendente.conteudo.texto || pendente.conteudo.url) && (
              <p className="mt-1 break-words text-xs text-ink-secondary">
                {[pendente.conteudo.titulo, pendente.conteudo.texto, pendente.conteudo.url]
                  .filter(Boolean)
                  .join(' · ')
                  .slice(0, 500)}
              </p>
            )}
            {classificacao.avisos.map((aviso) => (
              <p key={aviso} className="mt-1 text-xs font-medium text-[var(--c-warn)]">{aviso}</p>
            ))}
            <button type="button" onClick={descartar} className="mt-2 text-xs font-medium text-[#d03b3b] hover:underline">
              Descartar sem lançar
            </button>
          </div>
        )}

        <div className="mt-2 space-y-2">
          <FormError>{erro}</FormError>
          {sucesso && <p className="text-xs font-medium text-[var(--c-good)]" aria-live="polite">{sucesso}</p>}
        </div>
      </Card>

      {pendente && classificacao?.destino === 'codigo-pagamento' && classificacao.codigoPagamento && classificacao.codigoPagamento.tipo !== 'desconhecido' && (
        <BoletoRapido
          codigoInicial={classificacao.codigoPagamento.codigo}
          onSucesso={() => void concluirComSucesso('Conta a pagar lançada a partir do compartilhamento.')}
        />
      )}

      {pendente && classificacao?.destino === 'importacao' && arquivoPrincipal && (
        <Card>
          <h3 className="text-sm font-semibold text-ink">Importar {arquivoPrincipal.name}</h3>
          <p className="mt-1 text-sm text-ink-secondary">
            A prévia de importação mostra mapeamento de contas/categorias/cartões e duplicados
            antes de gravar. O arquivo continua guardado aqui até você confirmar ou descartar.
          </p>
          <div className="mt-3">
            <Button
              onClick={() => {
                guardarArquivoParaImportar(arquivoPrincipal)
                navegar('/importar')
              }}
            >
              Revisar na importação
            </Button>
          </div>
        </Card>
      )}

      {pendente && ehImagem && arquivoPrincipal && (
        <>
          <FotoCaderno
            arquivoInicial={arquivoPrincipal}
            onSucesso={() => void concluirComSucesso('Lançamento(s) do comprovante confirmado(s).')}
          />
          <p className="text-xs text-ink-muted">
            A foto é lida no aparelho (OCR) e tudo fica em prévia editável. Se a leitura errar,
            corrija os campos ou descarte e lance na mão.
          </p>
        </>
      )}

      {pendente && (classificacao?.destino === 'texto' || ehPdf) && (
        <Card>
          <h3 className="text-sm font-semibold text-ink">
            {ehPdf ? 'Comprovante em PDF' : 'Lançamento do texto compartilhado'}
          </h3>
          {ehPdf && (
            <p className="mt-1 text-xs text-ink-muted">
              PDF não é lido automaticamente (sem OCR de PDF): confira os dados, preencha abaixo e
              o arquivo fica anexado como comprovante ao confirmar.
            </p>
          )}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Descrição</Label>
              <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} aria-label="Descrição" />
            </div>
            <div>
              <Label>Valor (R$)</Label>
              <Input value={valorTexto} onChange={(e) => setValorTexto(e.target.value)} placeholder="0,00" inputMode="decimal" aria-label="Valor" />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={tipo} onChange={(e) => { setTipo(e.target.value as 'despesa' | 'receita'); setCategoriaId(0) }} aria-label="Tipo">
                <option value="despesa">Saiu (despesa)</option>
                <option value="receita">Entrou (receita)</option>
              </Select>
            </div>
            <div>
              <Label>Data</Label>
              <Input type="date" value={data} onChange={(e) => setData(e.target.value)} aria-label="Data" />
            </div>
            <div>
              <Label>Situação</Label>
              <Select value={status} onChange={(e) => setStatus(e.target.value as 'realizado' | 'previsto')} aria-label="Situação">
                <option value="realizado">Já aconteceu</option>
                <option value="previsto">Previsto (a pagar/receber)</option>
              </Select>
            </div>
            <div>
              <Label>Conta</Label>
              <Select value={contaId || ''} onChange={(e) => setContaId(Number(e.target.value))} aria-label="Conta">
                <option value="">Selecione a conta</option>
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Categoria</Label>
              <Select value={categoriaId || ''} onChange={(e) => setCategoriaId(Number(e.target.value))} aria-label="Categoria">
                <option value="">Selecione a categoria</option>
                {categoriasDoTipo.map((c) => (
                  <option key={c.id} value={c.id}>{c.grupo} · {c.nome}</option>
                ))}
              </Select>
            </div>
            {titulares.length > 0 && (
              <div>
                <Label>Quem</Label>
                <Select value={titular} onChange={(e) => setTitular(e.target.value)} aria-label="Titular">
                  <option value="">Casal</option>
                  {titulares.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </Select>
              </div>
            )}
          </div>
          {usuario?.id && (
            <label className="mt-3 flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={privado} onChange={(e) => setPrivado(e.target.checked)} className="h-5 w-5" />
              Só meu (privado): família e consultor não veem
            </label>
          )}
          <div className="mt-3">
            <Button onClick={confirmarLancamentoTexto} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Confirmar lançamento'}
            </Button>
          </div>
        </Card>
      )}
    </div>
  )
}
