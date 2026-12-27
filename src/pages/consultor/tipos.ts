import { analisarFamilia, resumoWhatsAppConsultor } from '../../domain/consultorSaude'
import type { DadosFamiliaRemota, PainelConsultorDados } from '../../cloud/consultor'

/**
 * Forma do retorno de `analisarFamilia` (contrato de src/domain/consultorSaude.ts).
 * Declarada aqui para a UI não depender de um nome de tipo exportado de lá.
 */
export type Semaforo = 'verde' | 'amarelo' | 'vermelho' | 'sem_dados'
export type Urgencia = 'alta' | 'media' | 'baixa'

export interface AlertaAnalise {
  chave: string
  titulo: string
  descricao: string
  urgencia: Urgencia
}

export interface IndicadoresFamilia {
  receitaMes: number
  despesaMes: number
  resultadoMes: number
  taxaPoupanca: number | null
  vencidasQtd: number
  vencidasValor: number
  folegoDias: number | null
  endividamento: number | null
  orcamentosEstourados: { categoria: string; limite: number; gasto: number }[]
  diasSemLancar: number | null
  faturaCartao: number
  livrePorDia: number | null
  saldo: number
  patrimonioLiquido: number
  evolucao6m: { mes: string; receita: number; despesa: number; resultado: number }[]
  maioresCategorias: { categoria: string; valor: number }[]
  dividas: unknown
}

export interface AnaliseFamilia {
  semaforo: Semaforo
  pontuacao: number
  motivos: string[]
  alertas: AlertaAnalise[]
  indicadores: IndicadoresFamilia
}

/**
 * Estado da leitura remota de uma família (cache em memória, nada no
 * aparelho). No 'ok' vão também os dados crus lidos da nuvem: a ficha
 * lista os lançamentos deles e, com acesso pode_lancar, lança/edita/
 * exclui direto no Supabase (src/cloud/consultorLancamento.ts).
 */
export type EstadoAnalise =
  | { estado: 'carregando' }
  | { estado: 'ok'; analise: AnaliseFamilia; dados: DadosFamiliaRemota }
  | { estado: 'erro'; erro: string }
  | { estado: 'sem_acesso' }

/** O que o painel passa para cada aba. `recarregar` relê a nuvem após salvar. */
export interface ContextoConsultor {
  dados: PainelConsultorDados
  analises: Record<string, EstadoAnalise>
  recarregar: () => Promise<void>
  abrirFicha: (vinculoId: string) => void
}

export const analisar = analisarFamilia as unknown as (
  dados: DadosFamiliaRemota,
  hojeISO: string,
) => AnaliseFamilia

export const montarResumoWhatsApp = resumoWhatsAppConsultor as unknown as (
  nomeFamilia: string,
  analise: AnaliseFamilia,
  proximoPasso?: string,
) => string
