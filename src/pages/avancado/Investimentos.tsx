import { useMemo, useState } from 'react'
import { resumirInvestimentos } from '../../domain/avancadoInvestimentos'
import {
  ROTULO_TIPO_INVESTIMENTO,
  type InvestimentoAvancado,
  type TipoInvestimento,
} from '../../domain/avancadoEstado'
import { formatBRL, formatDataCurta, hojeISO } from '../../domain/format'
import {
  AvisoEstimativa, CabecalhoAvancado, CampoData, CampoNumero, CampoSelect, CampoTexto, Grade, HeroRelatorio, ListaFatias, Secao,
} from './comum'
import { btn, btn2, btnPerigo, uid } from './estilos'
import { useEstadoAvancado } from '../../cloud/avancado'

const VAZIO: Omit<InvestimentoAvancado, 'id'> = {
  nome: '', tipo: 'renda-fixa', instituicao: '', valorAplicado: 0,
  valorAtual: 0, objetivo: '', vencimento: '', dataAplicacao: '',
}

export default function InvestimentosAvancado() {
  const { estado, atualizar, origem } = useEstadoAvancado()
  const [novo, setNovo] = useState(VAZIO)
  const resumo = useMemo(
    () => resumirInvestimentos(estado.investimentos, hojeISO()),
    [estado.investimentos],
  )

  const editar = (id: string, patch: Partial<InvestimentoAvancado>) =>
    atualizar((e) => ({
      ...e,
      investimentos: e.investimentos.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    }))

  return (
    <div className="space-y-4">
      <CabecalhoAvancado
        pergunta="Quanto você tem investido?"
        apoio="Todos os investimentos num lugar só, por objetivo e vencimento."
        ajuda="Cadastro manual: o banco conectado hoje traz contas e transações, mas não os investimentos — por isso você anota aqui e atualiza o valor de vez em quando. Sem senha, sem recomendação de onde investir."
        primeiroPasso="Cadastre o primeiro investimento com quanto aplicou e quanto vale hoje."
      />
      <HeroRelatorio
        tom={resumo.ganho < 0 ? 'warn' : 'good'}
        rotulo="Total investido hoje"
        valor={formatBRL(resumo.totalAtual)}
        frase={
          resumo.quantidade === 0
            ? 'Nenhum investimento cadastrado ainda.'
            : `${resumo.quantidade} investimento(s) · ${origem === 'nuvem' ? 'salvo na nuvem' : 'salvo neste aparelho'}`
        }
        contas={[
          { rotulo: 'Você aplicou', valor: formatBRL(resumo.totalAplicado) },
          {
            rotulo: 'Ganho até aqui (estimativa)',
            valor:
              resumo.rentabilidadeSimplesPct == null
                ? formatBRL(resumo.ganho)
                : `${formatBRL(resumo.ganho)} (${resumo.rentabilidadeSimplesPct.toLocaleString('pt-BR')}%)`,
          },
          { rotulo: 'Maior concentração', valor: `${resumo.maiorConcentracaoPct.toLocaleString('pt-BR')}% numa instituição` },
          { rotulo: 'Sem objetivo anotado', valor: String(resumo.semObjetivo) },
        ]}
      />

      {resumo.vencimentosProximos.length > 0 && (
        <Secao titulo="Vencimentos próximos" apoio="Nos próximos 180 dias (ou já vencidos): decida antes o que fazer com o dinheiro." aberta>
          <ul className="space-y-2 text-sm">
            {resumo.vencimentosProximos.map(({ investimento: i, diasParaVencer }) => (
              <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5">
                <span className="font-medium text-ink">{i.nome || 'Sem nome'} · {i.instituicao}</span>
                <span className="text-ink-secondary">
                  {formatBRL(i.valorAtual)} · vence {formatDataCurta(i.vencimento)}
                  {diasParaVencer < 0 ? ` (há ${-diasParaVencer} dia(s))` : ` (em ${diasParaVencer} dia(s))`}
                </span>
              </li>
            ))}
          </ul>
        </Secao>
      )}

      {resumo.quantidade > 0 && (
        <Secao titulo="Para onde o dinheiro está apontando" apoio="Alocação por objetivo, tipo e instituição." aberta>
          <div className="grid gap-6 md:grid-cols-3">
            <ListaFatias titulo="Por objetivo" fatias={resumo.porObjetivo} />
            <ListaFatias titulo="Por tipo" fatias={resumo.porTipo} />
            <ListaFatias titulo="Por instituição" fatias={resumo.porInstituicao} />
          </div>
          {resumo.maiorConcentracaoPct > 70 && (
            <p className="text-sm text-ink-secondary">
              Mais de 70% está numa instituição só. Não é erro, mas vale saber: se ela travar, trava quase tudo.
            </p>
          )}
        </Secao>
      )}

      <Secao titulo="Adicionar investimento" apoio="Valor aplicado é o que saiu do bolso; valor atual é quanto vale hoje." aberta={resumo.quantidade === 0}>
        <Grade>
          <CampoTexto rotulo="Nome" valor={novo.nome} aoMudar={(nome) => setNovo({ ...novo, nome })} placeholder="Ex.: CDB 110% CDI" />
          <CampoSelect<TipoInvestimento>
            rotulo="Tipo"
            valor={novo.tipo}
            opcoes={(Object.keys(ROTULO_TIPO_INVESTIMENTO) as TipoInvestimento[]).map((t) => ({ valor: t, rotulo: ROTULO_TIPO_INVESTIMENTO[t] }))}
            aoMudar={(tipo) => setNovo({ ...novo, tipo })}
          />
          <CampoTexto rotulo="Instituição" valor={novo.instituicao} aoMudar={(instituicao) => setNovo({ ...novo, instituicao })} />
          <CampoTexto rotulo="Objetivo" valor={novo.objetivo} aoMudar={(objetivo) => setNovo({ ...novo, objetivo })} placeholder="Reserva, casa…" />
          <CampoNumero rotulo="Valor aplicado (R$)" valor={novo.valorAplicado} aoMudar={(valorAplicado) => setNovo({ ...novo, valorAplicado })} />
          <CampoNumero rotulo="Valor atual (R$)" valor={novo.valorAtual} aoMudar={(valorAtual) => setNovo({ ...novo, valorAtual })} />
          <CampoData rotulo="Vencimento (se tiver)" valor={novo.vencimento} aoMudar={(vencimento) => setNovo({ ...novo, vencimento })} />
          <CampoData rotulo="Data da aplicação" valor={novo.dataAplicacao} aoMudar={(dataAplicacao) => setNovo({ ...novo, dataAplicacao })} />
        </Grade>
        <button
          type="button"
          className={btn}
          disabled={!novo.nome.trim()}
          onClick={() => {
            atualizar((e) => ({ ...e, investimentos: [...e.investimentos, { ...novo, id: uid() }] }))
            setNovo(VAZIO)
          }}
        >
          Adicionar
        </button>
      </Secao>

      {estado.investimentos.length > 0 && (
        <Secao titulo="Seus investimentos" apoio="Atualize o valor atual de vez em quando para a conta ficar honesta.">
          <ul className="space-y-4">
            {estado.investimentos.map((i) => (
              <li key={i.id} className="rounded-2xl border border-hairline p-3">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold text-ink">
                    {i.nome || 'Sem nome'}{' '}
                    <span className="text-sm font-normal text-ink-secondary">
                      {ROTULO_TIPO_INVESTIMENTO[i.tipo]} · {i.instituicao || 'sem instituição'}
                      {i.objetivo ? ` · ${i.objetivo}` : ''}
                    </span>
                  </p>
                  <button
                    type="button"
                    className={btnPerigo}
                    onClick={() => atualizar((e) => ({ ...e, investimentos: e.investimentos.filter((x) => x.id !== i.id) }))}
                  >
                    Remover
                  </button>
                </div>
                <Grade>
                  <CampoNumero rotulo="Valor aplicado (R$)" valor={i.valorAplicado} aoMudar={(valorAplicado) => editar(i.id, { valorAplicado })} />
                  <CampoNumero rotulo="Valor atual (R$)" valor={i.valorAtual} aoMudar={(valorAtual) => editar(i.id, { valorAtual })} />
                  <CampoTexto rotulo="Objetivo" valor={i.objetivo} aoMudar={(objetivo) => editar(i.id, { objetivo })} />
                  <CampoData rotulo="Vencimento" valor={i.vencimento} aoMudar={(vencimento) => editar(i.id, { vencimento })} />
                </Grade>
              </li>
            ))}
          </ul>
          <p className="text-sm text-ink-secondary">
            <button type="button" className={btn2} onClick={() => atualizar((e) => ({ ...e, investimentos: e.investimentos.map((i) => ({ ...i, valorAtual: i.valorAtual || i.valorAplicado })) }))}>
              Preencher valor atual vazio com o aplicado
            </button>
          </p>
        </Secao>
      )}
      <AvisoEstimativa texto="Rentabilidade aqui é simples (ganho ÷ aplicado, sem considerar datas nem impostos) e rotulada como estimativa. O banco conectado (Pluggy) ainda não expõe investimentos nesta versão — por isso o cadastro é manual, sem credencial nova." />
    </div>
  )
}
