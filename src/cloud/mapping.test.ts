import { describe, expect, it } from 'vitest'
import { ORDEM_TABELAS, paraLocal, paraRemoto } from './mapping'

const USER = '00000000-0000-0000-0000-000000000001'

describe('mapeamento Dexie <-> Supabase', () => {
  it('lançamento com divisão e tags ida e volta sem perder campos', () => {
    const local = {
      id: 42, data: '2026-12-10', descricao: 'Mercado', valor: 350.9, tipo: 'despesa',
      categoriaId: 3, contaId: 1, status: 'realizado', titular: 'Casal',
      tags: ['mercado'], divisaoPersonalizada: [{ titular: 'Vitor', percentual: 60 }, { titular: 'Nicole', percentual: 40 }],
    }
    const remoto = paraRemoto('lancamentos', local, USER)
    expect(remoto).toMatchObject({ id: 42, user_id: USER, categoria_id: 3, conta_id: 1, conta_destino_id: null })
    expect(paraLocal('lancamentos', { ...remoto, valor: '350.90' })).toMatchObject(local)
  })

  it('transferência sem categoria vira null e volta undefined', () => {
    const remoto = paraRemoto('lancamentos', {
      id: 1, data: '2026-12-01', descricao: 'Transf', valor: 100, tipo: 'transferencia',
      contaId: 1, contaDestinoId: 2, status: 'realizado',
    }, USER)
    expect(remoto.categoria_id).toBeNull()
    const local = paraLocal('lancamentos', remoto)
    expect(local.categoriaId).toBeUndefined()
    expect(local.contaDestinoId).toBe(2)
  })

  it('conta cartão preserva fechamento/vencimento e moeda', () => {
    const local = {
      id: 2, nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, cor: '#111', arquivada: false,
      diaFechamentoFatura: 20, diaVencimentoFatura: 5, moeda: 'BRL', classificacaoPatrimonial: 'circulante',
    }
    const remoto = paraRemoto('contas', local, USER)
    expect(remoto).toMatchObject({ saldo_inicial: 0, dia_fechamento_fatura: 20, dia_vencimento_fatura: 5 })
    expect(paraLocal('contas', remoto)).toMatchObject(local)
  })

  it('todas as tabelas sincronizadas têm mapeamento nos dois sentidos', () => {
    const exemplos: Record<string, Record<string, unknown>> = {
      categorias: { id: 1, nome: 'Mercado', tipo: 'despesa', grupo: 'Variáveis', cor: '#f00', ordem: 1, financeira: false, essencial: true },
      contas: { id: 1, nome: 'Corrente', tipo: 'corrente', saldoInicial: 10, cor: '#000' },
      recorrentes: { id: 1, descricao: 'Aluguel', valor: 1200, tipo: 'despesa', categoriaId: 1, contaId: 1, diaDoMes: 10, dataInicio: '2026-01-10', ativo: true },
      lancamentos: { id: 1, data: '2026-01-10', descricao: 'Aluguel', valor: 1200, tipo: 'despesa', categoriaId: 1, contaId: 1, status: 'previsto' },
      orcamentos: { id: 1, categoriaId: 1, valorLimite: 800 },
      metas: { id: 1, nome: 'Reserva', contaId: 1, valorAlvo: 10000, dataAlvo: '2027-12-31', cor: '#0f0', tipo: 'reserva_emergencia', prioridade: 1 },
      regras_categorizacao: { id: 1, palavraChave: 'mercado', categoriaId: 1, ativa: true },
      itens_patrimoniais: { id: 1, nome: 'Carro', tipo: 'ativo', categoria: 'veiculo', classificacao: 'nao_circulante', valor: 50000 },
      ponto_registros: { id: 1, data: '2026-12-22', tipo: 'trabalho', entrada: '08:00', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '17:30', observacao: 'extra' },
      freelances: { id: 1, data: '2026-12-20', cliente: 'Pizzaria', descricao: 'entrega', horas: 5, inicio: '18:00', fim: '23:00', valor: 150, recebido: 150, transporte: 20, alimentacao: 0, pago: true },
      ajustes_trabalho: { id: 1, salarioBase: 2260.33, salarioNovo: 3260, dataSalarioNovo: '2027-03-21', dataInicio: '2026-12-21', divisor: 220, horaEntrada: '08:00', horaSaida: '17:00', almocoMin: 60, extraDiaUtilPct: 50, extraFimSemanaPct: 100, diaAdiantamento: 15, pctAdiantamento: 40, diaSalario: 30, corteAdiantamento: 15, corteSalario: 30, vtPct: 0, dependentesIrrf: 0, feriados: ['2026-12-25'], folgas: [], primeiroPagamentoExcepcional: { data: '2027-01-08', competencia: '2026-12' }, metaMes: 3000 },
      ponto_pagamentos: { id: 1, dataPagamento: '2027-01-08', competencia: '2026-12', tipo: 'salario', valorPrevisto: 946.07, valorReal: 946.07 },
      titulares: { id: 1, nome: 'Vitor Baruch', principal: true },
      empresas_trabalho: { id: 1, nome: 'LTA Transportes', cargo: 'Auxiliar Administrativo de Expedição', inicio: '2026-12-21', atual: true, ajustes: { salarioBase: 2260.33, diaAdiantamento: 30, diaSalario: 15 } },
      preferencias_usuario: { id: 1, chave: 'seguranca', valor: { emailMensal: true } },
      casal_prosperar: { id: 1, dados: { constituicoes: [], reservaAtual: 1000 } },
      plano_dividas: { id: 1, dados: { dividasManuais: [], reservaMensal: 500, estrategia: 'avalanche', aporteExtraMensal: 800, aporteUnico: 0, aporteUnicoMes: 1, excluidas: [], taxasOverride: {}, essenciaisDispensadas: [], pagamentos: [] } },
    }
    for (const tabela of ORDEM_TABELAS) {
      const remoto = paraRemoto(tabela, exemplos[tabela], USER)
      expect(remoto.user_id).toBe(USER)
      expect(paraLocal(tabela, remoto)).toMatchObject(exemplos[tabela])
    }
  })
})
