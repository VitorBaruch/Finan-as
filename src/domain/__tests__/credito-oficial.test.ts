import { describe, expect, it } from 'vitest'
import {
  analisarTextoCredito,
  conciliarItensCredito,
  historicoScore,
  incluirPorPadrao,
  mesclarRetratoCredito,
  normalizarEstadoCredito,
  posicaoCredito,
  retratoVisivelPara,
  sanitizarTextoCredito,
  type RetratoCredito,
} from '../creditoOficial'
import { extrairTextoDeFluxoPdf, extrairTextoPdf } from '../pdfTexto'
import {
  acumuladoAnoPj,
  fecharMesPj,
  normalizarEstadoPj,
  upsertLinhaPj,
  ESTADO_PJ_PADRAO,
} from '../pjMeiManual'

const retrato = (parcial: Partial<RetratoCredito>): RetratoCredito => ({
  id: 'r1',
  fonte: 'serasa',
  titular: 'Marina',
  visibilidade: 'privado',
  dataReferencia: '2026-12-20',
  importadoEm: '2026-12-20T12:00:00.000Z',
  metodo: 'texto',
  itens: [],
  ...parcial,
})

describe('Serasa/Registrato seguro — leitura com prévia, sem documento', () => {
  it('remove CPF/CNPJ/e-mail antes de ler e avisa', () => {
    const { texto, removidos } = sanitizarTextoCredito(
      'CPF: 123.456.789-09 CNPJ 12.345.678/0001-90 contato a@b.com',
    )
    expect(texto).not.toContain('123.456')
    expect(texto).not.toContain('12.345')
    expect(texto).not.toContain('a@b.com')
    expect(removidos).toEqual(expect.arrayContaining(['CPF', 'CNPJ', 'e-mail']))
  })

  it('lê score com data e dívidas do texto Serasa, sem transformar total em dívida', () => {
    const previa = analisarTextoCredito(
      [
        'Serasa — consulta em 20/12/2026',
        'CPF 123.456.789-09',
        'Seu score é 642 de 1000',
        'Loja Exemplo — R$ 349,90 — negativada, vencida em 10/01/2026',
        'Banco Fictício — R$ 1.200,00 — a vencer em 05/01/2027',
        'Total de dívidas R$ 1.549,90',
      ].join('\n'),
      { hoje: '2026-12-29' },
    )
    expect(previa.fonte).toBe('serasa')
    expect(previa.score).toEqual({ valor: 642, data: '2026-12-20' })
    expect(previa.itens).toHaveLength(2)
    expect(previa.itens[0]).toMatchObject({
      credor: 'Loja Exemplo',
      valor: 349.9,
      situacao: 'negativada',
      vencimento: '2026-01-10',
    })
    expect(previa.avisos.join(' ')).toContain('Removi CPF')
    expect(JSON.stringify(previa)).not.toContain('123.456')
  })

  it('lê blocos rotulados e resumo do Registrato sem inventar item do total', () => {
    const previa = analisarTextoCredito(
      [
        'Registrato — Relatório de Empréstimos do Banco Central',
        'Gerado em 15/12/2026',
        'Total de dívidas R$ 8.000,00',
        'Total a vencer R$ 7.500,00',
        'Total vencido R$ 500,00',
        'Limite de crédito R$ 10.000,00',
        'Instituição: Banco Fictício',
        'Modalidade: Empréstimo pessoal',
        'Saldo devedor: R$ 8.000,00',
        'Situação: vencida',
        'Vencimento: 01/11/2026',
      ].join('\n'),
      { hoje: '2026-12-29' },
    )
    expect(previa.fonte).toBe('registrato')
    expect(previa.resumo).toMatchObject({
      totalDividas: 8000,
      aVencer: 7500,
      vencidas: 500,
      limiteCredito: 10000,
    })
    expect(previa.itens).toHaveLength(1)
    expect(previa.itens[0]).toMatchObject({ credor: 'Banco Fictício', valor: 8000 })
  })

  it('remove CPF corrido sem rótulo e mantém dívida que continua marcada', () => {
    const { texto } = sanitizarTextoCredito('documento 12345678909 score 642')
    expect(texto).not.toContain('12345678909')
    expect(incluirPorPadrao('ja_importada')).toBe(true)
    expect(incluirPorPadrao('ja_no_app')).toBe(false)
    expect(incluirPorPadrao('nova')).toBe(true)
  })

  it('texto sem score nem dívida não inventa nada', () => {
    const previa = analisarTextoCredito('Olá, tudo bem?', { hoje: '2026-12-29' })
    expect(previa.itens).toEqual([])
    expect(previa.score).toBeUndefined()
    expect(previa.avisos.join(' ')).toContain('nada foi salvo')
  })
})

describe('conciliação anti-duplicidade e posição', () => {
  it('marca já no app, já importada, parecida e nova', () => {
    const itens = analisarTextoCredito(
      [
        'Serasa consulta em 20/12/2026 score 600',
        'Loja Exemplo — R$ 349,90 — negativada',
        'Banco Fictício — R$ 1.000,00 — vencida',
        'Financeira Nova — R$ 777,00 — vencida',
        'Outra Loja — R$ 100,00 — vencida',
      ].join('\n'),
      { hoje: '2026-12-29' },
    ).itens
    const conciliados = conciliarItensCredito(itens, {
      dividasDoApp: [
        { chave: 'manual-1', nome: 'Loja Exemplo', saldoDevedor: 349.9 },
        { chave: 'item-2', nome: 'Banco Fictício empréstimo', saldoDevedor: 1100 },
      ],
      retratosAnteriores: [
        retrato({
          itens: [
            { id: 'old', credor: 'Outra Loja', valor: 100, situacao: 'vencida' },
          ],
        }),
      ],
    })
    const porCredor = Object.fromEntries(conciliados.map((c) => [c.item.credor, c.situacao]))
    expect(porCredor).toEqual({
      'Loja Exemplo': 'ja_no_app',
      'Banco Fictício': 'parecida',
      'Financeira Nova': 'nova',
      'Outra Loja': 'ja_importada',
    })
  })

  it('reimportar o mesmo retrato não duplica; score tem histórico com variação', () => {
    const r1 = retrato({ id: 'a', score: { valor: 600, data: '2026-11-20' }, dataReferencia: '2026-11-20' })
    const r2 = retrato({ id: 'b', score: { valor: 642, data: '2026-12-20' } })
    const primeiro = mesclarRetratoCredito({ versao: 1, retratos: [] }, r1)
    const segundo = mesclarRetratoCredito(primeiro.estado, r2)
    const repetido = mesclarRetratoCredito(segundo.estado, { ...r2, id: 'outro-id' })
    expect(repetido.duplicado).toBe(true)
    expect(repetido.estado.retratos).toHaveLength(2)
    expect(historicoScore(segundo.estado.retratos, 'Marina')).toEqual([
      { data: '2026-11-20', valor: 600, variacao: null },
      { data: '2026-12-20', valor: 642, variacao: 42 },
    ])
  })

  it('posição não conta a mesma dívida em Serasa e Registrato duas vezes', () => {
    const item = { id: 'i1', credor: 'Loja Exemplo', valor: 349.9, situacao: 'negativada' as const }
    const posicao = posicaoCredito(
      [
        retrato({ id: 's', fonte: 'serasa', itens: [item] }),
        retrato({
          id: 'r',
          fonte: 'registrato',
          itens: [{ ...item, id: 'i2', situacao: 'vencida' }],
        }),
      ],
      'Marina',
      '2026-12-29',
    )
    expect(posicao.totalItens).toBe(349.9)
    expect(posicao.quantidadeNegativadas + posicao.quantidadeVencidas).toBe(1)
    expect(posicao.alertas.join(' ')).toContain('negativada')
  })

  it('privado falha fechado para outro login; família é visível', () => {
    expect(retratoVisivelPara({ visibilidade: 'privado', donoLoginId: 'u1' }, 'u1')).toBe(true)
    expect(retratoVisivelPara({ visibilidade: 'privado', donoLoginId: 'u1' }, 'u2')).toBe(false)
    expect(retratoVisivelPara({ visibilidade: 'privado', donoLoginId: 'u1' }, null)).toBe(false)
    expect(retratoVisivelPara({ visibilidade: 'familia', donoLoginId: 'u1' }, 'u2')).toBe(true)
  })

  it('normalização descarta documento e limita score', () => {
    const estado = normalizarEstadoCredito({
      retratos: [
        {
          ...retrato({ score: { valor: 5000, data: '2026-12-20' } }),
          cpf: '123.456.789-09',
        },
      ],
    })
    expect(estado.retratos[0].score?.valor).toBe(1000)
    expect(JSON.stringify(estado)).not.toContain('123.456')
  })
})

describe('PDF local', () => {
  it('extrai texto Tj/TJ com quebra e espaço', () => {
    const texto = extrairTextoDeFluxoPdf(
      'BT /F1 12 Tf (Serasa score 642) Tj T* [(Loja) -200 (Exemplo) -50 ( R$ 349,90)] TJ ET',
    )
    expect(texto).toContain('Serasa score 642')
    expect(texto).toContain('Loja Exemplo')
  })

  it('lê PDF sem compressão e recusa arquivo que não é PDF', async () => {
    const conteudo = 'BT (Registrato total) Tj ET'
    const pdf = `%PDF-1.4\n1 0 obj <<>> stream\n${conteudo}\nendstream endobj\n%%EOF`
    const resultado = await extrairTextoPdf(new Blob([pdf], { type: 'application/pdf' }))
    expect(resultado.texto).toContain('Registrato total')
    await expect(extrairTextoPdf(new Blob(['não é pdf']))).rejects.toThrow('não parece um PDF')
  })
})

describe('PJ/MEI manual sem dupla contagem', () => {
  it('fecha o mês separando empresa e casa', () => {
    let estado = {
      ...ESTADO_PJ_PADRAO,
      perfil: { ...ESTADO_PJ_PADRAO.perfil, nomeEmpresa: 'Empresa Fictícia', dasMensalPadrao: 80 },
    }
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'r1', tipo: 'receita', descricao: 'Serviços já no freelance', valor: 3000, jaContadaNaCasa: true,
    })
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'c1', tipo: 'custo', descricao: 'Material', valor: 500, jaContadaNaCasa: false,
    })
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'd1', tipo: 'das', descricao: 'DAS dezembro', valor: 80, jaContadaNaCasa: false,
    })
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'p1', tipo: 'prolabore', descricao: 'Retirada', valor: 2000, jaContadaNaCasa: false,
    })
    // Mesmo id de novo não duplica.
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'p1', tipo: 'prolabore', descricao: 'Retirada', valor: 2000, jaContadaNaCasa: false,
    })
    const fechamento = fecharMesPj(estado, '2026-12')
    expect(fechamento).toMatchObject({
      receitaBruta: 3000,
      custos: 500,
      das: 80,
      resultadoAntesRetirada: 2420,
      proLabore: 2000,
      sobraNaEmpresa: 420,
      jaContadoNaCasa: 3000,
      extraParaCasa: 2000,
    })
    expect(fechamento.alertas.join(' ')).toContain('não soma de novo')
  })

  it('alerta DAS ausente/duplicado e acumulado vs limite informado', () => {
    let estado = {
      ...ESTADO_PJ_PADRAO,
      perfil: { ...ESTADO_PJ_PADRAO.perfil, limiteAnualInformado: 10000 },
    }
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'r1', tipo: 'receita', descricao: 'Vendas', valor: 8500, jaContadaNaCasa: false,
    })
    expect(fecharMesPj(estado, '2026-12').alertas.join(' ')).toContain('nenhum DAS')
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'd1', tipo: 'das', descricao: 'DAS', valor: 80, jaContadaNaCasa: false,
    })
    estado = upsertLinhaPj(estado, '2026-12', {
      id: 'i1', tipo: 'imposto', descricao: 'DAS de novo', valor: 80, jaContadaNaCasa: false,
    })
    expect(fecharMesPj(estado, '2026-12').alertas.join(' ')).toContain('duas vezes')
    const ano = acumuladoAnoPj(estado, '2026')
    expect(ano.pctDoLimiteInformado).toBe(85)
    expect(ano.alertas.join(' ')).toContain('85%')
  })

  it('normaliza estado vindo da persistência', () => {
    const estado = normalizarEstadoPj({
      perfil: { nomeEmpresa: ' X ', regime: 'inventado', diaVencimentoDas: 99 },
      meses: [{ competencia: '2026-12', linhas: [{ id: 'a', tipo: 'receita', descricao: 'Venda', valor: 10 }] }],
    })
    expect(estado.perfil).toMatchObject({ nomeEmpresa: 'X', regime: 'mei', diaVencimentoDas: 31 })
    expect(estado.meses[0].linhas[0].jaContadaNaCasa).toBe(false)
  })
})
