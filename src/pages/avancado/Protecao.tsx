import { useMemo, useState } from 'react'
import {
  resumirProtecao,
  type ProtecaoAvancadoEstendido,
} from '../../domain/avancadoProtecao'
import {
  ROTULO_TIPO_SEGURO,
  type BemAvancado,
  type DocumentoAvancado,
  type ProtecaoAvancado,
  type SeguroAvancado,
  type TipoSeguro,
} from '../../domain/avancadoEstado'
import { formatBRL, formatDataCurta, hojeISO } from '../../domain/format'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoData, CampoNumero, CampoSelect, CampoTexto, Grade, HeroRelatorio, Secao,
} from './comum'
import { btn, btnPerigo, uid } from './estilos'
import { useEstadoAvancado } from '../../cloud/avancado'

export default function ProtecaoAvancado() {
  const { estado, atualizar } = useEstadoAvancado()
  const p = estado.protecao as ProtecaoAvancadoEstendido
  const r = useMemo(() => resumirProtecao(p, hojeISO()), [p])
  const [seguro, setSeguro] = useState<Omit<SeguroAvancado, 'id'>>({
    tipo: 'vida', seguradora: '', pessoa: '', capital: 0, premioMensal: 0,
    beneficiario: '', vencimento: '',
  })
  const [bem, setBem] = useState<Omit<BemAvancado, 'id'>>({
    nome: '', tipo: '', valor: 0, ondeEsta: '', beneficiario: '',
  })
  const [doc, setDoc] = useState<Omit<DocumentoAvancado, 'id'>>({
    nome: '', ondeEsta: '', quemSabe: '',
  })
  // Premissas extras são opcionais e viajam no mesmo objeto salvo.
  const set = (patch: Partial<ProtecaoAvancadoEstendido>) =>
    atualizar((e) => ({
      ...e,
      protecao: { ...e.protecao, ...patch } as ProtecaoAvancado,
    }))

  return (
    <div className="space-y-4">
      <CabecalhoAvancado
        pergunta="Se algo acontecer, a família está coberta?"
        apoio="Seguros, beneficiários, bens e documentos num inventário só — sem senha nenhuma."
        ajuda="Aprofunda a proteção do Casal que prospera: além da conta do capital que falta, fica o inventário de apólices, bens e onde cada documento está, com as lacunas apontadas."
        primeiroPasso="Informe quanto a família precisa por mês e cadastre os seguros que já existem."
      />
      <HeroRelatorio
        tom={r.gapVida > 0 ? 'warn' : 'good'}
        rotulo="Cobertura de vida que falta (estimativa)"
        valor={formatBRL(r.gapVida)}
        frase={
          p.necessidadeMensalFamilia <= 0
            ? 'Informe a necessidade mensal da família para a conta aparecer.'
            : r.gapVida > 0
              ? 'É a diferença entre o capital necessário e os seguros de vida cadastrados.'
              : 'Os seguros cadastrados cobrem a necessidade informada.'
        }
        selo={`${r.lacunas.length} lacuna(s)`}
        contas={[
          { rotulo: 'Capital necessário', valor: formatBRL(r.capitalNecessario) },
          { rotulo: 'Seguro de vida atual', valor: formatBRL(r.capitalVidaTotal) },
          { rotulo: 'Prêmios por mês', valor: formatBRL(r.premioMensalTotal) },
          { rotulo: 'Bens inventariados', valor: formatBRL(r.totalBens) },
          { rotulo: 'Invalidez que falta', valor: formatBRL(r.gapInvalidez) },
          { rotulo: 'ITCMD + inventário (estimativa)', valor: formatBRL(r.sucessao.totalCustosSucessao) },
        ]}
      />

      {r.lacunas.length > 0 && (
        <Secao titulo="Lacunas para resolver" apoio="O que está faltando ou sem anotação." aberta>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">
            {r.lacunas.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {r.segurosVencendo.length > 0 && (
            <p className="text-sm text-ink-secondary">
              Vencendo em até 60 dias:{' '}
              {r.segurosVencendo
                .map((s) => `${s.nome} (${s.dias < 0 ? `venceu há ${-s.dias}d` : `em ${s.dias}d`})`)
                .join(' · ')}
            </p>
          )}
        </Secao>
      )}

      <Secao titulo="A conta da necessidade" apoio="Método das necessidades: sustentar a família, quitar dívidas e cobrir custos finais." aberta>
        <Grade>
          <CampoNumero rotulo="Família precisa (R$/mês)" valor={p.necessidadeMensalFamilia} aoMudar={(necessidadeMensalFamilia) => set({ necessidadeMensalFamilia })} />
          <CampoNumero rotulo="Renda de quem fica (R$/mês)" valor={p.rendaQuemFicaMensal} aoMudar={(rendaQuemFicaMensal) => set({ rendaQuemFicaMensal })} />
          <CampoNumero rotulo="Anos de dependência" valor={p.anosDependencia} passo="1" aoMudar={(anosDependencia) => set({ anosDependencia })} />
          <CampoNumero rotulo="Dívidas a quitar (R$)" valor={p.dividasAQuitar} aoMudar={(dividasAQuitar) => set({ dividasAQuitar })} />
          <CampoNumero rotulo="Custos finais/objetivos (R$)" valor={p.custosFinais} aoMudar={(custosFinais) => set({ custosFinais })} />
          <CampoNumero rotulo="Recursos que a família já tem (R$)" valor={p.recursosDisponiveis} aoMudar={(recursosDisponiveis) => set({ recursosDisponiveis })} />
          <CampoNumero rotulo="Desconto real do capital (% ao ano, 0 = soma simples)" valor={p.taxaDescontoRealAnualPct ?? 0} aoMudar={(taxaDescontoRealAnualPct) => set({ taxaDescontoRealAnualPct })} />
        </Grade>
        <p className="text-sm text-ink-secondary">
          Invalidez: capital necessário de {formatBRL(r.capitalNecessarioInvalidez)},
          cobertura atual de {formatBRL(r.capitalInvalidezTotal)} —{' '}
          {r.gapInvalidez > 0
            ? <>faltam <strong className="text-ink">{formatBRL(r.gapInvalidez)}</strong>.</>
            : 'a cobertura cadastrada alcança a necessidade informada.'}
        </p>
        <Grade>
          <CampoNumero rotulo="Necessidade na invalidez (R$/mês, 0 = igual à da família)" valor={p.necessidadeInvalidezMensal ?? 0} aoMudar={(necessidadeInvalidezMensal) => set({ necessidadeInvalidezMensal })} />
          <CampoNumero rotulo="Benefício na invalidez (R$/mês, INSS etc.)" valor={p.beneficioInvalidezMensal ?? 0} aoMudar={(beneficioInvalidezMensal) => set({ beneficioInvalidezMensal })} />
          <CampoNumero rotulo="Anos de necessidade na invalidez" valor={p.anosInvalidez ?? p.anosDependencia} passo="1" aoMudar={(anosInvalidez) => set({ anosInvalidez })} />
          <CampoNumero rotulo="Custos de adaptação/tratamento (R$)" valor={p.custosAdaptacaoInvalidez ?? 0} aoMudar={(custosAdaptacaoInvalidez) => set({ custosAdaptacaoInvalidez })} />
        </Grade>
      </Secao>

      <Secao titulo="Sucessão: ITCMD e inventário (estimativa)" apoio="Alíquota varia por estado e pode ser progressiva (teto constitucional de 8%). Premissas editáveis — confira a tabela do seu estado.">
        <Grade>
          <CampoNumero rotulo="Alíquota efetiva do ITCMD (%)" valor={p.aliquotaItcmdPct ?? 4} aoMudar={(aliquotaItcmdPct) => set({ aliquotaItcmdPct })} />
          <CampoNumero rotulo="Base do ITCMD (R$, 0 = bens + recursos − dívidas)" valor={p.baseItcmdManual ?? 0} aoMudar={(baseItcmdManual) => set({ baseItcmdManual })} />
          <CampoNumero rotulo="Custos de inventário (% da base)" valor={p.custosInventarioPct ?? 0} aoMudar={(custosInventarioPct) => set({ custosInventarioPct })} />
          <CampoNumero rotulo="Custos de inventário fixos (R$)" valor={p.custosInventarioFixo ?? 0} aoMudar={(custosInventarioFixo) => set({ custosInventarioFixo })} />
        </Grade>
        <p className="text-sm text-ink-secondary">
          Base de {formatBRL(r.sucessao.baseItcmd)} × {r.sucessao.aliquotaItcmdPct.toLocaleString('pt-BR')}%
          {r.sucessao.aliquotaLimitadaAoTeto ? ' (limitada ao teto de 8%)' : ''} = ITCMD estimado de{' '}
          {formatBRL(r.sucessao.itcmdEstimado)}; inventário estimado de{' '}
          {formatBRL(r.sucessao.custosInventario)}. Líquido estimado para a família:{' '}
          <strong className="text-ink">{formatBRL(r.sucessao.liquidoEstimadoParaFamilia)}</strong>{' '}
          (bens + recursos − dívidas − ITCMD − inventário).
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">
          {r.premissas.map((premissa) => (
            <li key={premissa}>{premissa}</li>
          ))}
        </ul>
      </Secao>

      <Secao titulo="Seguros" apoio="Apólice, capital e beneficiário — sem número completo de apólice." aberta={p.seguros.length === 0}>
        {p.seguros.length > 0 && (
          <ul className="space-y-2 text-sm">
            {p.seguros.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5">
                <span className="text-ink">
                  <strong>{ROTULO_TIPO_SEGURO[s.tipo]}</strong> · {s.seguradora || 'sem seguradora'}
                  {s.pessoa ? ` · ${s.pessoa}` : ''}
                  <span className="block text-ink-secondary">
                    Beneficiário: {s.beneficiario || 'não anotado'}
                    {s.vencimento ? ` · vence ${formatDataCurta(s.vencimento)}` : ''}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{formatBRL(s.capital)}</span>
                  <button type="button" className={btnPerigo} onClick={() => set({ seguros: p.seguros.filter((x) => x.id !== s.id) })}>
                    Remover
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <Grade>
          <CampoSelect<TipoSeguro>
            rotulo="Tipo"
            valor={seguro.tipo}
            opcoes={(Object.keys(ROTULO_TIPO_SEGURO) as TipoSeguro[]).map((t) => ({ valor: t, rotulo: ROTULO_TIPO_SEGURO[t] }))}
            aoMudar={(tipo) => setSeguro({ ...seguro, tipo })}
          />
          <CampoTexto rotulo="Seguradora" valor={seguro.seguradora} aoMudar={(seguradora) => setSeguro({ ...seguro, seguradora })} />
          <CampoTexto rotulo="Pessoa coberta" valor={seguro.pessoa} aoMudar={(pessoa) => setSeguro({ ...seguro, pessoa })} />
          <CampoTexto rotulo="Beneficiário" valor={seguro.beneficiario} aoMudar={(beneficiario) => setSeguro({ ...seguro, beneficiario })} />
          <CampoNumero rotulo="Capital (R$)" valor={seguro.capital} aoMudar={(capital) => setSeguro({ ...seguro, capital })} />
          <CampoNumero rotulo="Prêmio (R$/mês)" valor={seguro.premioMensal} aoMudar={(premioMensal) => setSeguro({ ...seguro, premioMensal })} />
          <CampoData rotulo="Vencimento/renovação" valor={seguro.vencimento} aoMudar={(vencimento) => setSeguro({ ...seguro, vencimento })} />
        </Grade>
        <button
          type="button"
          className={btn}
          onClick={() => {
            set({ seguros: [...p.seguros, { ...seguro, id: uid() }] })
            setSeguro({ tipo: 'vida', seguradora: '', pessoa: '', capital: 0, premioMensal: 0, beneficiario: '', vencimento: '' })
          }}
        >
          Adicionar seguro
        </button>
      </Secao>

      <Secao titulo="Bens" apoio="O que existe, quanto vale e para quem iria.">
        {p.bens.length > 0 && (
          <ul className="space-y-2 text-sm">
            {p.bens.map((b) => (
              <li key={b.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5">
                <span className="text-ink">
                  <strong>{b.nome}</strong>{b.tipo ? ` · ${b.tipo}` : ''}
                  <span className="block text-ink-secondary">
                    Documento: {b.ondeEsta || 'não anotado'} · Beneficiário: {b.beneficiario || 'não anotado'}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{formatBRL(b.valor)}</span>
                  <button type="button" className={btnPerigo} onClick={() => set({ bens: p.bens.filter((x) => x.id !== b.id) })}>Remover</button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <Grade>
          <CampoTexto rotulo="Nome do bem" valor={bem.nome} aoMudar={(nome) => setBem({ ...bem, nome })} placeholder="Casa, carro…" />
          <CampoTexto rotulo="Tipo" valor={bem.tipo} aoMudar={(tipo) => setBem({ ...bem, tipo })} />
          <CampoNumero rotulo="Valor estimado (R$)" valor={bem.valor} aoMudar={(valor) => setBem({ ...bem, valor })} />
          <CampoTexto rotulo="Onde está o documento" valor={bem.ondeEsta} aoMudar={(ondeEsta) => setBem({ ...bem, ondeEsta })} />
          <CampoTexto rotulo="Beneficiário/destino" valor={bem.beneficiario} aoMudar={(beneficiario) => setBem({ ...bem, beneficiario })} />
        </Grade>
        <button
          type="button"
          className={btn}
          disabled={!bem.nome.trim()}
          onClick={() => {
            set({ bens: [...p.bens, { ...bem, id: uid() }] })
            setBem({ nome: '', tipo: '', valor: 0, ondeEsta: '', beneficiario: '' })
          }}
        >
          Adicionar bem
        </button>
      </Secao>

      <Secao titulo="Documentos" apoio="Onde está e quem sabe — nunca a senha.">
        {p.documentos.length > 0 && (
          <ul className="space-y-2 text-sm">
            {p.documentos.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5">
                <span className="text-ink">
                  <strong>{d.nome}</strong>
                  <span className="block text-ink-secondary">
                    Onde: {d.ondeEsta || 'não anotado'} · Quem sabe: {d.quemSabe || 'ninguém anotado'}
                  </span>
                </span>
                <button type="button" className={btnPerigo} onClick={() => set({ documentos: p.documentos.filter((x) => x.id !== d.id) })}>Remover</button>
              </li>
            ))}
          </ul>
        )}
        <Grade>
          <CampoTexto rotulo="Documento" valor={doc.nome} aoMudar={(nome) => setDoc({ ...doc, nome })} placeholder="Escritura, certidões, testamento…" />
          <CampoTexto rotulo="Onde está" valor={doc.ondeEsta} aoMudar={(ondeEsta) => setDoc({ ...doc, ondeEsta })} placeholder="Pasta azul, gaveta, nuvem…" />
          <CampoTexto rotulo="Quem sabe" valor={doc.quemSabe} aoMudar={(quemSabe) => setDoc({ ...doc, quemSabe })} />
        </Grade>
        <button
          type="button"
          className={btn}
          disabled={!doc.nome.trim()}
          onClick={() => {
            set({ documentos: [...p.documentos, { ...doc, id: uid() }] })
            setDoc({ nome: '', ondeEsta: '', quemSabe: '' })
          }}
        >
          Adicionar documento
        </button>
      </Secao>
      <AvisoEstimativa texto="A conta do capital é estimativa pelo método das necessidades, com as premissas da tela. ITCMD e custos de inventário são estimativas por alíquota editável. Nada aqui substitui testamento nem orientação jurídica — o inventário só garante que a família encontre tudo." />
    </div>
  )
}
