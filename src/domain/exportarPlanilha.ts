import { db } from '../db/db'
import { calcularDRE, calcularProgressoMeta, saldoConta, titularEfetivo, ultimosMeses } from './reports'
import { formatMesAno } from './format'
import { apenasContasBRL, moedaDaConta } from './moeda'
import type { Categoria, ContaFinanceira } from './types'

const TIPO_CONTA_LABEL: Record<string, string> = {
  corrente: 'Conta Corrente',
  poupanca: 'Poupança',
  carteira: 'Carteira',
  cartao: 'Cartão de Crédito',
  investimento: 'Investimento',
}

const TIPO_LANCAMENTO_LABEL: Record<string, string> = {
  receita: 'Receita',
  despesa: 'Despesa',
  transferencia: 'Transferência',
}

const STATUS_LABEL: Record<string, string> = {
  realizado: 'Realizado',
  previsto: 'Previsto',
}

function nomeConta(contas: ContaFinanceira[], id?: number): string {
  return contas.find((c) => c.id === id)?.nome ?? ''
}
function nomeCategoria(categorias: Categoria[], id?: number): string {
  return categorias.find((c) => c.id === id)?.nome ?? ''
}
function grupoCategoria(categorias: Categoria[], id?: number): string {
  return categorias.find((c) => c.id === id)?.grupo ?? ''
}

/** Monta e baixa um .xlsx com uma aba para cada área do app, com nomes/valores legíveis (não IDs). */
export async function exportarPlanilhaCompleta() {
  const XLSX = await import('xlsx')

  const [contas, categorias, lancamentos, metas, itensPatrimoniais, orcamentos, recorrentes, regras, cotacoes] =
    await Promise.all([
      db.contas.toArray(),
      db.categorias.toArray(),
      db.lancamentos.toArray(),
      db.metas.toArray(),
      db.itensPatrimoniais.toArray(),
      db.orcamentos.toArray(),
      db.recorrentes.toArray(),
      db.regrasCategorizacao.toArray(),
      db.cotacoes.toArray(),
    ])

  const wb = XLSX.utils.book_new()

  // --- Lançamentos ---
  const linhasLancamentos = lancamentos
    .slice()
    .sort((a, b) => b.data.localeCompare(a.data))
    .map((l) => ({
      Data: l.data,
      Descrição: l.descricao,
      Tipo: TIPO_LANCAMENTO_LABEL[l.tipo] ?? l.tipo,
      Categoria: nomeCategoria(categorias, l.categoriaId),
      Grupo: grupoCategoria(categorias, l.categoriaId),
      Conta: nomeConta(contas, l.contaId),
      'Conta Destino': l.tipo === 'transferencia' ? nomeConta(contas, l.contaDestinoId) : '',
      Valor: l.tipo === 'despesa' ? -l.valor : l.valor,
      Moeda: moedaDaConta(contas.find((c) => c.id === l.contaId)),
      Status: STATUS_LABEL[l.status] ?? l.status,
      Titular: titularEfetivo(l, contas),
      Parcela: l.numeroParcela ?? '',
      Tags: (l.tags ?? []).map((t) => `#${t}`).join(' '),
      'Divisão Personalizada': (l.divisaoPersonalizada ?? []).map((d) => `${d.titular}: ${d.percentual}%`).join(' · '),
    }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasLancamentos), 'Lançamentos')

  // --- Contas ---
  const linhasContas = contas.map((c) => ({
    Nome: c.nome,
    Tipo: TIPO_CONTA_LABEL[c.tipo] ?? c.tipo,
    Moeda: moedaDaConta(c),
    'Saldo Inicial': c.saldoInicial,
    'Saldo Atual': saldoConta(c, lancamentos),
    Titular: c.titular ?? 'Casal',
    Prazo: c.classificacaoPatrimonial === 'nao_circulante' ? 'Longo prazo' : 'Curto prazo',
    'Uso Restrito': c.categoriasPermitidasIds && c.categoriasPermitidasIds.length > 0 ? 'Sim' : 'Não',
    'Dia Fechamento Fatura': c.diaFechamentoFatura ?? '',
    'Dia Vencimento Fatura': c.diaVencimentoFatura ?? '',
    Arquivada: c.arquivada ? 'Sim' : 'Não',
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasContas), 'Contas')

  // --- Plano de Contas ---
  const linhasCategorias = categorias.map((c) => ({
    Nome: c.nome,
    Tipo: c.tipo === 'receita' ? 'Receita' : 'Despesa',
    Grupo: c.grupo,
    'Despesa Financeira': c.financeira ? 'Sim' : 'Não',
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasCategorias), 'Plano de Contas')

  // --- Metas ---
  const linhasMetas = metas.map((m) => {
    const p = calcularProgressoMeta(m, contas, lancamentos)
    return {
      Nome: m.nome,
      Tipo: m.tipo === 'reserva_emergencia' ? 'Reserva de emergência' : 'Objetivo',
      Conta: nomeConta(contas, m.contaId),
      'Valor Alvo': m.valorAlvo,
      Guardado: p.guardado,
      '% Concluído': Math.round(p.percentual),
      'Data Alvo': m.dataAlvo,
      Prioridade: m.prioridade,
    }
  })
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasMetas), 'Metas')

  // --- Patrimônio ---
  const linhasPatrimonio = itensPatrimoniais.map((i) => ({
    Nome: i.nome,
    Tipo: i.tipo === 'ativo' ? 'Ativo' : 'Passivo',
    Categoria: i.categoria,
    Prazo: i.classificacao === 'nao_circulante' ? 'Longo prazo' : 'Curto prazo',
    Valor: i.valor,
    Observação: i.observacao ?? '',
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasPatrimonio), 'Patrimônio')

  // --- Orçamento ---
  const linhasOrcamento = orcamentos.map((o) => ({
    Categoria: nomeCategoria(categorias, o.categoriaId),
    Grupo: grupoCategoria(categorias, o.categoriaId),
    'Limite Mensal': o.valorLimite,
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasOrcamento), 'Orçamento')

  // --- Recorrências ---
  const linhasRecorrentes = recorrentes.map((r) => ({
    Descrição: r.descricao,
    Tipo: TIPO_LANCAMENTO_LABEL[r.tipo] ?? r.tipo,
    Valor: r.valor,
    Categoria: nomeCategoria(categorias, r.categoriaId),
    Conta: nomeConta(contas, r.contaId),
    'Dia do Mês': r.diaDoMes,
    Início: r.dataInicio,
    Parcelas: r.totalParcelas ?? 'Indefinida',
    Ativa: r.ativo ? 'Sim' : 'Não',
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasRecorrentes), 'Recorrências')

  // --- Regras de Categorização ---
  const linhasRegras = regras.map((r) => ({
    'Palavra-chave': r.palavraChave,
    Categoria: nomeCategoria(categorias, r.categoriaId),
    Ativa: r.ativa ? 'Sim' : 'Não',
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasRegras), 'Regras de Categorização')

  // --- Cotações ---
  if (cotacoes.length > 0) {
    const linhasCotacoes = cotacoes.map((c) => ({
      Moeda: c.moeda,
      '1 unidade = R$': c.paraBRL,
      'Atualizado em': new Date(c.atualizadoEm).toLocaleString('pt-BR'),
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasCotacoes), 'Cotações')
  }

  // --- Resumo mensal (DRE dos últimos 12 meses; não inclui contas em moeda estrangeira) ---
  const lancamentosBRL = apenasContasBRL(contas, lancamentos)
  const meses12 = ultimosMeses(12)
  const linhasResumo = meses12.map((mes) => {
    const dre = calcularDRE(lancamentosBRL, categorias, mes)
    return {
      Mês: formatMesAno(mes),
      Receitas: dre.totalReceitas,
      Despesas: dre.totalDespesas,
      Resultado: dre.resultado,
    }
  })
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasResumo), 'Resumo Mensal')

  const dataArquivo = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `financas-familiares-planilha-${dataArquivo}.xlsx`)
}
