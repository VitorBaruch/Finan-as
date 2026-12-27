import { useState } from 'react'
import { salvarPerfilConsultor, type PerfilConsultor } from '../../cloud/consultor'
import { Button, Card, Input, Label } from '../../components/ui'
import type { ContextoConsultor } from './tipos'
import { CampoTexto, ErroFormulario, mensagemErro } from './comum'
import { SecaoPerfilEscopo } from './PerfilEscopo'

export function AbaMarca({ dados, recarregar }: ContextoConsultor) {
  const [perfil, setPerfil] = useState<PerfilConsultor>({
    nomeEmpresa: dados.perfil.nomeEmpresa ?? '',
    nomeConsultor: dados.perfil.nomeConsultor ?? '',
    logoUrl: dados.perfil.logoUrl ?? '',
    corPrimaria: dados.perfil.corPrimaria || '#2563eb',
    telefone: dados.perfil.telefone ?? '',
  })
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [logoQuebrou, setLogoQuebrou] = useState(false)

  function mudar(campo: keyof PerfilConsultor, valor: string) {
    setPerfil((atual) => ({ ...atual, [campo]: valor }))
    setSalvo(false)
    if (campo === 'logoUrl') setLogoQuebrou(false)
  }

  async function salvar() {
    setErro(null)
    if (!perfil.nomeEmpresa.trim() && !perfil.nomeConsultor.trim()) {
      return setErro('Informe o nome da empresa ou o seu nome.')
    }
    setSalvando(true)
    try {
      await salvarPerfilConsultor({
        nomeEmpresa: perfil.nomeEmpresa.trim(),
        nomeConsultor: perfil.nomeConsultor.trim(),
        logoUrl: perfil.logoUrl.trim(),
        corPrimaria: perfil.corPrimaria,
        telefone: perfil.telefone.trim(),
      })
      await recarregar()
      setSalvo(true)
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="grid gap-4">
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <h3 className="mb-1 font-display text-base font-semibold text-ink">Sua marca</h3>
        <p className="mb-4 text-sm text-ink-secondary">
          É assim que as famílias veem você: no convite, nas orientações e no relatório em PDF.
        </p>
        <div className="grid gap-3">
          <CampoTexto
            rotulo="Nome da empresa"
            valor={perfil.nomeEmpresa}
            aoMudar={(v) => mudar('nomeEmpresa', v)}
            placeholder="Ex.: Prosperar Consultoria Financeira"
          />
          <CampoTexto
            rotulo="Seu nome"
            valor={perfil.nomeConsultor}
            aoMudar={(v) => mudar('nomeConsultor', v)}
            placeholder="Como a família vai te chamar"
          />
          <CampoTexto
            rotulo="Telefone / WhatsApp"
            valor={perfil.telefone}
            aoMudar={(v) => mudar('telefone', v)}
            placeholder="(11) 99999-9999"
          />
          <CampoTexto
            rotulo="Endereço da logo (link da imagem)"
            valor={perfil.logoUrl}
            aoMudar={(v) => mudar('logoUrl', v)}
            placeholder="https://…"
            ajuda="Opcional. Cole o link de uma imagem pública da sua logo."
          />
          <div>
            <Label>Cor da marca</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(perfil.corPrimaria) ? perfil.corPrimaria : '#2563eb'}
                onChange={(e) => mudar('corPrimaria', e.target.value)}
                className="h-10 w-16 shrink-0 cursor-pointer rounded-xl border border-hairline-strong bg-transparent"
                aria-label="Escolher cor da marca"
              />
              <Input
                value={perfil.corPrimaria}
                onChange={(e) => mudar('corPrimaria', e.target.value)}
                className="w-32 tabular-nums"
              />
            </div>
          </div>
          <ErroFormulario erro={erro} />
          {salvo && (
            <p className="rounded-xl bg-[var(--c-good-soft)] px-3 py-2 text-xs font-semibold text-[var(--c-good)]">
              Marca salva.
            </p>
          )}
          <Button onClick={salvar} disabled={salvando} className="w-full py-3">
            {salvando ? 'Salvando…' : 'Salvar marca'}
          </Button>
        </div>
      </Card>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Prévia do relatório
        </p>
        <div className="overflow-hidden rounded-3xl border border-hairline shadow-sm">
          <div
            className="flex items-center gap-3 px-5 py-4 text-white"
            style={{ background: perfil.corPrimaria || '#2563eb' }}
          >
            {perfil.logoUrl.trim() && !logoQuebrou ? (
              <img
                src={perfil.logoUrl.trim()}
                alt=""
                className="h-11 w-11 shrink-0 rounded-xl bg-white/20 object-contain"
                onError={() => setLogoQuebrou(true)}
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20 font-display text-lg font-bold"
              >
                {(perfil.nomeEmpresa || perfil.nomeConsultor || 'C').trim().charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold">
                {perfil.nomeEmpresa.trim() || 'Sua consultoria'}
              </p>
              <p className="truncate text-sm opacity-90">
                {[perfil.nomeConsultor.trim(), perfil.telefone.trim()].filter(Boolean).join(' · ') ||
                  'Seu nome e telefone aparecem aqui'}
              </p>
            </div>
          </div>
          <div className="bg-surface px-5 py-4">
            <p className="font-display font-semibold text-ink">Como está o mês da família</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Situação geral, números do mês, evolução dos últimos 6 meses e o próximo passo
              combinado — tudo com a sua cor e o seu nome no topo.
            </p>
            {logoQuebrou && (
              <p className="mt-2 text-xs font-medium text-[var(--c-warn)]">
                Não consegui carregar essa logo. Confira se o link abre a imagem direto.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
    <SecaoPerfilEscopo />
    </div>
  )
}
