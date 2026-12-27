import { describe, expect, it } from 'vitest'
import {
  alocarProximoReal,
  avaliarCompraGrandeDuasChaves,
  calcularAposentadoriaCasal,
  calcularCompensacaoCuidado,
  calcularPgblPorCpf,
  calcularPreCompromisso,
  calcularProtecaoPorNecessidades,
  calcularReservaPorCenarios,
  gerarChecklistRevisaoAnualFiscal,
  gerarPautaReuniaoCasal,
  simularArranjosRateio,
  simularEventoDeVida,
  sugerirAulasPorMomento,
  sugerirDinheiroLivreIgual,
} from '../casalProsperar'

describe('1) simularArranjosRateio', () => {
  const resultado = simularArranjosRateio({
    rendaMensalA: 6000,
    rendaMensalB: 3000,
    despesasCompartilhadas: 4500,
    nomeA: 'Ana',
    nomeB: 'Beto',
  })

  it('proporcional compromete o mesmo % da renda de cada um', () => {
    const proporcional = resultado.arranjos[0]
    expect(proporcional.tipo).toBe('proporcional')
    expect(proporcional.pessoas[0]).toMatchObject({
      nome: 'Ana',
      contribuicao: 3000,
      percentualDaRenda: 50,
      percentualDasDespesas: 66.67,
      sobra: 3000,
    })
    expect(proporcional.pessoas[1]).toMatchObject({
      contribuicao: 1500,
      percentualDaRenda: 50,
      sobra: 1500,
    })
    expect(proporcional.diferencaDeSobra).toBe(1500)
  })

  it('50/50 cobra o mesmo valor e sobra-igual iguala o livre', () => {
    const [cinquenta, sobraIgual] = [resultado.arranjos[1], resultado.arranjos[2]]
    expect(cinquenta.pessoas.map((p) => p.contribuicao)).toEqual([2250, 2250])
    expect(cinquenta.pessoas.map((p) => p.sobra)).toEqual([3750, 750])
    expect(sobraIgual.pessoas.map((p) => p.contribuicao)).toEqual([3750, 750])
    expect(sobraIgual.pessoas.map((p) => p.sobra)).toEqual([2250, 2250])
    expect(sobraIgual.diferencaDeSobra).toBe(0)
  })

  it('contribuições somam as despesas ao centavo, mesmo com valor quebrado', () => {
    const quebrado = simularArranjosRateio({
      rendaMensalA: 1000,
      rendaMensalB: 1000,
      despesasCompartilhadas: 100.01,
    })
    for (const arranjo of quebrado.arranjos) {
      const soma = arranjo.pessoas.reduce((s, p) => s + p.contribuicao, 0)
      expect(Math.round(soma * 100)).toBe(10001)
    }
  })

  it('estresse com renda de A zerada mostra déficit e sobras negativas', () => {
    const estresse = resultado.estresseRendaAZero
    expect(estresse.rendaMensalA).toBe(0)
    expect(estresse.cobreDespesas).toBe(false)
    expect(estresse.deficit).toBe(1500)
    const proporcional = estresse.arranjos[0]
    expect(proporcional.pessoas[0].contribuicao).toBe(0)
    expect(proporcional.pessoas[0].percentualDaRenda).toBeNull()
    expect(proporcional.pessoas[1].sobra).toBe(-1500)
    const sobraIgual = estresse.arranjos[2]
    expect(sobraIgual.pessoas.map((p) => p.sobra)).toEqual([-750, -750])
  })
})

describe('2) sugerirDinheiroLivreIgual', () => {
  const base = { rendaMensalA: 6000, rendaMensalB: 3000, despesasCompartilhadas: 4500 }

  it('fase de dívida sugere fatia menor, rotulada como heurística', () => {
    const divida = sugerirDinheiroLivreIgual({ ...base, fase: 'divida' })
    expect(divida.valorTotal).toBe(450)
    expect(divida.valorPorPessoa).toBe(225)
    expect(divida.percentualDaSobra).toBe(10)
    expect(divida.percentualDaRendaTotal).toBe(5)
    expect(divida.sobraAposDinheiroLivre).toBe(4050)
    expect(divida.heuristica.rotulo).toContain('Heurística')
  })

  it('fase estável sugere fatia maior da sobra', () => {
    const estavel = sugerirDinheiroLivreIgual({ ...base, fase: 'estavel' })
    expect(estavel.valorTotal).toBe(900)
    expect(estavel.valorPorPessoa).toBe(450)
    expect(estavel.percentualDaSobra).toBe(20)
  })

  it('sem sobra, sugere zero em vez de fingir que dá', () => {
    const semSobra = sugerirDinheiroLivreIgual({
      rendaMensalA: 2000,
      rendaMensalB: 1000,
      despesasCompartilhadas: 3500,
      fase: 'estavel',
    })
    expect(semSobra.valorTotal).toBe(0)
    expect(semSobra.viavel).toBe(false)
  })

  it('aceita percentuais do casal no lugar da heurística', () => {
    const custom = sugerirDinheiroLivreIgual({
      ...base,
      fase: 'estavel',
      percentualDaSobra: 10,
      percentualMaximoDaRenda: 100,
    })
    expect(custom.valorTotal).toBe(450)
    expect(custom.heuristica.percentualDaSobraAplicado).toBe(10)
  })
})

describe('3) alocarProximoReal (waterfall)', () => {
  const entrada = {
    valorAAlocar: 25000,
    essenciaisEMinimosFaltantes: 500,
    despesasEssenciaisMensais: 3000,
    reservaAtual: 1000,
    mesesAlvoReserva: 6,
    matchEmpregadorFaltante: 400,
    matchEmpregadorValor: 400,
    dividas: [
      { id: 'cartao', nome: 'Cartão', saldo: 2000, cetPercentualAnual: 60 },
      { id: 'consignado', nome: 'Consignado', saldo: 5000, cetPercentualAnual: 10 },
    ],
    retornoSeguroLiquidoPercentualAnual: 10,
    margemDividaCaraPercentualPontos: 2,
    protecaoFaltante: 300,
    metas: [
      { id: 'viagem', nome: 'Viagem', valorAlvo: 1000, prazoMeses: 24 },
      { id: 'carro', nome: 'Entrada do carro', valorAlvo: 800, jaGuardado: 300, prazoMeses: 3 },
    ],
    aposentadoriaFaltante: 1000,
  }

  it('segue a ordem do waterfall e soma exatamente o valor', () => {
    const resultado = alocarProximoReal(entrada)
    expect(resultado.divisoes.map((d) => [d.destino, d.valor])).toEqual([
      ['essenciais-e-minimos', 500],
      ['mini-reserva', 2000],
      ['match-empregador', 400],
      ['divida-cara', 2000],
      ['reserva-completa', 15000],
      ['protecao', 300],
      ['meta', 500],
      ['meta', 1000],
      ['aposentadoria', 1000],
      ['livre', 2300],
    ])
    expect(resultado.totalAlocado).toBe(25000)
    expect(resultado.naoAlocado).toBe(0)
    expect(resultado.essenciaisJaCobertos).toBe(false)
    // Metas por prazo: a de 3 meses antes da de 24.
    expect(resultado.divisoes[6].referenciaId).toBe('carro')
    expect(resultado.divisoes.every((d) => d.justificativa.length > 0)).toBe(true)
  })

  it('dívida com CET até o limiar fica fora do corte, com motivo', () => {
    const resultado = alocarProximoReal(entrada)
    expect(resultado.limiarDividaCaraPercentualAnual).toBe(12)
    expect(resultado.dividasForaDoCorte).toHaveLength(1)
    expect(resultado.dividasForaDoCorte[0].id).toBe('consignado')
    const noLimiar = alocarProximoReal({
      valorAAlocar: 1000,
      despesasEssenciaisMensais: 0,
      reservaAtual: 0,
      dividas: [{ id: 'x', nome: 'X', saldo: 500, cetPercentualAnual: 12 }],
      retornoSeguroLiquidoPercentualAnual: 10,
      margemDividaCaraPercentualPontos: 2,
    })
    expect(noLimiar.divisoes.some((d) => d.destino === 'divida-cara')).toBe(false)
  })

  it('valor pequeno para no primeiro degrau e nunca passa do valor', () => {
    const resultado = alocarProximoReal({ ...entrada, valorAAlocar: 100 })
    expect(resultado.divisoes).toHaveLength(1)
    expect(resultado.divisoes[0]).toMatchObject({
      destino: 'essenciais-e-minimos',
      valor: 100,
      necessidadeAntes: 500,
      necessidadeDepois: 400,
    })
    expect(resultado.totalAlocado).toBe(100)
  })

  it('tudo coberto e sem teto de aposentadoria: restante vai para aposentadoria', () => {
    const resultado = alocarProximoReal({
      valorAAlocar: 1000,
      despesasEssenciaisMensais: 3000,
      reservaAtual: 18000,
      mesesAlvoReserva: 6,
    })
    expect(resultado.essenciaisJaCobertos).toBe(true)
    expect(resultado.divisoes).toEqual([
      expect.objectContaining({ destino: 'aposentadoria', valor: 1000 }),
    ])
  })

  it('valor zero não gera divisão nenhuma', () => {
    const resultado = alocarProximoReal({ ...entrada, valorAAlocar: 0 })
    expect(resultado.divisoes).toEqual([])
    expect(resultado.totalAlocado).toBe(0)
  })
})

describe('4) calcularReservaPorCenarios', () => {
  const resultado = calcularReservaPorCenarios({
    despesasEssenciaisMensais: 4000,
    reservaAtual: 6000,
    rendaMensalA: 5000,
    rendaMensalB: 2000,
    mesesAlvo: 6,
    licenca: { pessoa: 'A', rendaMensalDuranteLicenca: 1000 },
  })
  const porCenario = Object.fromEntries(resultado.cenarios.map((c) => [c.cenario, c]))

  it('perda de A: déficit, alvo e meses de cobertura', () => {
    expect(porCenario['perda-renda-a']).toMatchObject({
      rendaRestanteMensal: 2000,
      deficitMensal: 2000,
      alvoReserva: 12000,
      faltamParaAlvo: 6000,
      mesesCoberturaAtual: 3,
      coberturaCompleta: false,
    })
  })

  it('perda de B sem déficit: alvo zero e cobertura sem número', () => {
    expect(porCenario['perda-renda-b']).toMatchObject({
      deficitMensal: 0,
      alvoReserva: 0,
      mesesCoberturaAtual: null,
      coberturaCompleta: true,
    })
  })

  it('perda das duas e licença com benefício informado', () => {
    expect(porCenario['perda-ambas']).toMatchObject({
      deficitMensal: 4000,
      alvoReserva: 24000,
      mesesCoberturaAtual: 1.5,
    })
    expect(porCenario['licenca']).toMatchObject({
      rendaRestanteMensal: 3000,
      deficitMensal: 1000,
      alvoReserva: 6000,
      mesesCoberturaAtual: 6,
      coberturaCompleta: true,
    })
    expect(resultado.maiorAlvoEntreCenarios).toBe(24000)
  })

  it('licença por percentual da renda mantido', () => {
    const porPercentual = calcularReservaPorCenarios({
      despesasEssenciaisMensais: 4000,
      reservaAtual: 0,
      rendaMensalA: 5000,
      rendaMensalB: 2000,
      licenca: { pessoa: 'A', percentualRendaMantido: 40 },
    })
    const licenca = porPercentual.cenarios.find((c) => c.cenario === 'licenca')
    expect(licenca?.rendaRestanteMensal).toBe(4000)
    expect(licenca?.deficitMensal).toBe(0)
  })
})

describe('5) calcularProtecaoPorNecessidades', () => {
  it('capital por necessidades, gap de vida e de invalidez', () => {
    const resultado = calcularProtecaoPorNecessidades([
      {
        nome: 'Ana',
        necessidadeAnualDaFamilia: 60000,
        rendaAnualDeQuemFica: 20000,
        anosDeDependencia: 10,
        dividasAQuitar: 50000,
        custosFinaisEObjetivos: 30000,
        recursosDisponiveis: 80000,
        coberturaVidaAtual: 100000,
        invalidez: {
          necessidadeAnual: 50000,
          beneficioAnualAtual: 20000,
          anos: 5,
          custosAdaptacaoUnicos: 10000,
        },
      },
    ])
    const ana = resultado.pessoas[0]
    expect(ana.necessidadeAnualLiquida).toBe(40000)
    expect(ana.capitalParaDependentes).toBe(400000)
    expect(ana.capitalNecessarioBruto).toBe(480000)
    expect(ana.capitalNecessarioLiquido).toBe(400000)
    expect(ana.gapVida).toBe(300000)
    expect(ana.invalidez).toEqual({ gapAnual: 30000, capitalGapInvalidez: 160000 })
    expect(resultado.gapVidaTotal).toBe(300000)
    expect(resultado.gapInvalidezTotal).toBe(160000)
  })

  it('taxa de desconto real reduz o capital necessário', () => {
    const resultado = calcularProtecaoPorNecessidades([
      {
        nome: 'Beto',
        necessidadeAnualDaFamilia: 10000,
        anosDeDependencia: 2,
        taxaDescontoRealPercentualAnual: 10,
      },
    ])
    expect(resultado.pessoas[0].capitalParaDependentes).toBeCloseTo(17355.37, 2)
    expect(resultado.pessoas[0].invalidez).toBeNull()
  })
})

describe('6) aposentadoria a dois e PGBL por CPF', () => {
  it('lacuna do INSS, patrimônio alvo e aporte necessário sem retorno real', () => {
    const resultado = calcularAposentadoriaCasal({
      anosAteAposentadoria: 10,
      anosNaAposentadoria: 20,
      gastoMensalDesejado: 8000,
      beneficioInssMensalA: 3000,
      beneficioInssMensalB: 2000,
      patrimonioAtual: 120000,
      retornoRealPercentualAnual: 0,
      aporteMensalAtual: 4000,
    })
    expect(resultado.lacunaMensal).toBe(3000)
    expect(resultado.lacunaAnual).toBe(36000)
    expect(resultado.patrimonioAlvo).toBe(720000)
    expect(resultado.patrimonioAtualProjetado).toBe(120000)
    expect(resultado.faltanteNaAposentadoria).toBe(600000)
    expect(resultado.aporteMensalNecessario).toBe(5000)
    expect(resultado.gapAporteMensal).toBe(1000)
  })

  it('retorno real positivo reduz alvo e aporte', () => {
    const comRetorno = calcularAposentadoriaCasal({
      anosAteAposentadoria: 10,
      anosNaAposentadoria: 20,
      gastoMensalDesejado: 8000,
      beneficioInssMensalA: 3000,
      beneficioInssMensalB: 2000,
      patrimonioAtual: 120000,
      retornoRealPercentualAnual: 4,
    })
    expect(comRetorno.patrimonioAlvo).toBeLessThan(720000)
    expect(comRetorno.aporteMensalNecessario).toBeLessThan(5000)
    expect(comRetorno.aporteMensalNecessario).toBeGreaterThan(0)
  })

  it('PGBL: 12% por CPF na completa, com economia estimada', () => {
    const resultado = calcularPgblPorCpf([
      {
        nome: 'Ana',
        rendaBrutaTributavelAnual: 100000,
        aportePgblAnualAtual: 2000,
        aliquotaMarginalPercentual: 27.5,
        tipoDeclaracao: 'completa',
      },
      {
        nome: 'Beto',
        rendaBrutaTributavelAnual: 50000,
        aliquotaMarginalPercentual: 15,
        tipoDeclaracao: 'simplificada',
      },
    ])
    expect(resultado.pessoas[0]).toMatchObject({
      limiteDedutivelAnual: 12000,
      aporteAdicionalSugerido: 10000,
      economiaFiscalDoAdicional: 2750,
      economiaFiscalNoLimite: 3300,
    })
    expect(resultado.pessoas[1].limiteDedutivelAnual).toBe(6000)
    expect(resultado.pessoas[1].aporteAdicionalSugerido).toBe(0)
    expect(resultado.pessoas[1].economiaFiscalDoAdicional).toBe(0)
    expect(resultado.pessoas[1].alerta).toContain('simplificada')
    expect(resultado.aporteAdicionalTotalSugerido).toBe(10000)
    expect(resultado.observacao).toContain('por CPF')
  })
})

describe('7) simularEventoDeVida', () => {
  it('queda de renda + custos − benefícios = reserva necessária', () => {
    const resultado = simularEventoDeVida({
      rendaMensalTotalAtual: 7000,
      quedaRendaMensal: 2000,
      duracaoMeses: 6,
      custoUnico: 5000,
      custoRecorrenteMensal: 500,
      beneficiosMensais: 1000,
      reservaAtual: 4000,
      despesasEssenciaisMensais: 4500,
    })
    expect(resultado.impactoQuedaRenda).toBe(12000)
    expect(resultado.impactoCustoRecorrente).toBe(3000)
    expect(resultado.beneficiosTotais).toBe(6000)
    expect(resultado.impactoLiquido).toBe(14000)
    expect(resultado.reservaNecessaria).toBe(14000)
    expect(resultado.faltamReserva).toBe(10000)
    expect(resultado.saldoMensalDuranteEvento).toBe(1000)
  })

  it('queda maior que a renda é limitada, com alerta', () => {
    const resultado = simularEventoDeVida({
      rendaMensalTotalAtual: 3000,
      quedaRendaMensal: 5000,
      duracaoMeses: 2,
    })
    expect(resultado.quedaRendaMensalConsiderada).toBe(3000)
    expect(resultado.alertas.length).toBeGreaterThan(0)
    expect(resultado.saldoMensalDuranteEvento).toBeNull()
  })
})

describe('8) calcularPreCompromisso', () => {
  it('aumento com divisão padrão rotulada como heurística', () => {
    const resultado = calcularPreCompromisso({
      tipo: 'aumento',
      valor: 1000,
      percentualParaFuturo: 50,
    })
    expect(resultado.valorParaFuturo).toBe(500)
    expect(resultado.valorLivreAgora).toBe(500)
    expect(resultado.divisoes.map((d) => [d.destino, d.valor])).toEqual([
      ['reserva', 250],
      ['metas', 150],
      ['aposentadoria', 100],
    ])
    expect(resultado.heuristica?.rotulo).toContain('Heurística')
    expect(resultado.percentuaisNormalizados).toBe(false)
  })

  it('bônus com divisão do casal normaliza percentuais e fecha a soma', () => {
    const resultado = calcularPreCompromisso({
      tipo: 'bonus',
      valor: 900,
      percentualParaFuturo: 100,
      divisaoFuturo: [
        { destino: 'reserva', percentual: 2 },
        { destino: 'metas', percentual: 1 },
      ],
    })
    expect(resultado.divisoes.map((d) => d.valor)).toEqual([600, 300])
    expect(resultado.divisoes[0].percentual).toBe(66.67)
    expect(resultado.percentuaisNormalizados).toBe(true)
    expect(resultado.heuristica).toBeNull()
  })
})

describe('9) calcularCompensacaoCuidado', () => {
  it('renda perdida, aporte sugerido e lacuna no período', () => {
    const resultado = calcularCompensacaoCuidado({
      nomeCuidador: 'Ana',
      rendaMensalAntes: 5000,
      rendaMensalDuranteCuidado: 2000,
      mesesCuidado: 12,
      aporteMensalAtualDoCuidador: 100,
    })
    expect(resultado.rendaPerdidaMensal).toBe(3000)
    expect(resultado.rendaPerdidaTotal).toBe(36000)
    expect(resultado.aporteMensalSugerido).toBe(600)
    expect(resultado.aportePrevidenciaMensal).toBe(450)
    expect(resultado.aporteReservaMensal).toBe(150)
    expect(resultado.lacunaMensal).toBe(500)
    expect(resultado.lacunaTotalNoPeriodo).toBe(6000)
    expect(resultado.heuristica.rotulo).toContain('Heurística')
  })
})

describe('10) avaliarCompraGrandeDuasChaves', () => {
  it('acima do limiar: duas chaves, espera escalonada e atraso da meta', () => {
    const resultado = avaliarCompraGrandeDuasChaves({
      valorCompra: 6000,
      limiarDuasChaves: 2000,
      aporteMensalMeta: 500,
      rendaMensalTotal: 10000,
      despesasMensais: 6000,
      reservaAtual: 10000,
      nomeMeta: 'casa',
    })
    expect(resultado.exigeDuasChaves).toBe(true)
    expect(resultado.mesesAtrasoMeta).toBe(12)
    expect(resultado.esperaEscalonada.diasSugeridos).toBe(30)
    expect(resultado.testeQuedaRenda).toMatchObject({
      percentualQueda: 30,
      rendaAposQueda: 7000,
      saldoMensalAposQueda: 1000,
      reservaAposCompra: 4000,
      passa: true,
    })
    expect(resultado.decisaoSugerida).toBe('duas-chaves-e-espera')
    expect(resultado.resumo).toContain('casa')
  })

  it('reprova no teste de queda de renda', () => {
    const resultado = avaliarCompraGrandeDuasChaves({
      valorCompra: 1000,
      limiarDuasChaves: 2000,
      aporteMensalMeta: 500,
      rendaMensalTotal: 10000,
      despesasMensais: 8000,
    })
    expect(resultado.exigeDuasChaves).toBe(false)
    expect(resultado.esperaEscalonada.diasSugeridos).toBe(0)
    expect(resultado.testeQuedaRenda.saldoMensalAposQueda).toBe(-1000)
    expect(resultado.testeQuedaRenda.passa).toBe(false)
    expect(resultado.decisaoSugerida).toBe('revisar-antes')
  })
})

describe('11) gerarPautaReuniaoCasal', () => {
  it('ordena por importância e alterna quem apresenta', () => {
    const pauta = gerarPautaReuniaoCasal({
      decisoesPendentes: [{ titulo: 'Trocar de plano de saúde', urgencia: 'alta' }],
      dividas: [{ nome: 'Cartão', saldo: 3000, cetPercentualAnual: 60 }],
      variacoes: [
        { rotulo: 'Mercado', valorAtual: 1300, valorAnterior: 1000 },
        { rotulo: 'Transporte', valorAtual: 505, valorAnterior: 500 },
      ],
      metas: [{ nome: 'Reserva', percentualConcluido: 50, prazoMeses: 2 }],
      apresentadorAnterior: 'A',
      nomeA: 'Ana',
      nomeB: 'Beto',
    })
    expect(pauta.map((i) => i.tipo)).toEqual([
      'abertura',
      'decisao',
      'divida',
      'variacao',
      'meta',
      'fechamento',
    ])
    // Rodízio: a reunião anterior começou com A, esta começa com B.
    expect(pauta.map((i) => i.apresentador)).toEqual(['B', 'A', 'B', 'A', 'B', 'A'])
    expect(pauta[0].nomeApresentador).toBe('Beto')
    expect(pauta[2].perguntaGuia).toContain('60%')
    expect(pauta[3].titulo).toContain('+30%')
    // Variação pequena (1%) não vira item de pauta.
    expect(pauta.some((i) => i.titulo.includes('Transporte'))).toBe(false)
  })

  it('sem dados, a pauta tem abertura e fechamento', () => {
    const pauta = gerarPautaReuniaoCasal({})
    expect(pauta.map((i) => i.tipo)).toEqual(['abertura', 'fechamento'])
    expect(pauta[0].apresentador).toBe('A')
  })
})

describe('12) aulas por momento e revisão anual fiscal', () => {
  it('sugere aulas dos quatro momentos, por prioridade', () => {
    const sugestoes = sugerirAulasPorMomento({
      cetMaiorPercentualAnual: 80,
      mesesReserva: 0.5,
      diferencaSobraPercentualDaRenda: 15,
      temCombinadoCasal: false,
    })
    expect(sugestoes.map((s) => [s.momento, s.slugAula, s.prioridade])).toEqual([
      ['divida-cara', 'sair-do-rotativo', 1],
      ['sem-reserva', 'reserva-de-emergencia', 2],
      ['rateio-injusto', 'zero-divisao-proporcional', 3],
      ['sem-combinado', 'zero-casal-conversa', 5],
    ])
    expect(sugestoes.every((s) => s.texto.length > 0)).toBe(true)
  })

  it('sem momento de atenção, não sugere nada', () => {
    expect(
      sugerirAulasPorMomento({
        cetMaiorPercentualAnual: 10,
        mesesReserva: 6,
        diferencaSobraPercentualDaRenda: 2,
        temCombinadoCasal: true,
      }),
    ).toEqual([])
  })

  it('checklist fiscal ordena aplicáveis e urgentes primeiro', () => {
    const checklist = gerarChecklistRevisaoAnualFiscal({
      dataReferencia: '2026-12-10',
      temPgbl: true,
      tipoDeclaracao: 'completa',
      fgts: { optouSaqueAniversario: true, querVoltarSaqueRescisao: true },
      investimentosPorInstituicao: [{ instituicao: 'Banco X', valor: 300000 }],
      temLciLca: true,
      lciLcaVencimentoProximo: true,
      houveMudancaFamilia: true,
    })
    expect(checklist.map((i) => i.id)).toEqual([
      'pgbl-dezembro',
      'fgc',
      'beneficiarios',
      'fgts-dois-anos',
      'lci-lca',
    ])
    expect(checklist[0].prioridade).toBe('alta')
    expect(checklist.find((i) => i.id === 'fgc')?.acao).toContain('250 mil')
    expect(checklist.every((i) => i.aplicavel)).toBe(true)
  })

  it('condições desligam itens e a carência do FGTS é contada', () => {
    const checklist = gerarChecklistRevisaoAnualFiscal({
      mesAtual: 3,
      tipoDeclaracao: 'simplificada',
      fgts: { optouSaqueAniversario: true, mesesDesdePedidoRetorno: 6 },
    })
    const pgbl = checklist.find((i) => i.id === 'pgbl-dezembro')
    expect(pgbl?.aplicavel).toBe(false)
    expect(checklist[checklist.length - 1].aplicavel).toBe(false)
    const fgts = checklist.find((i) => i.id === 'fgts-dois-anos')
    expect(fgts?.acao).toContain('18 meses')
    const beneficiarios = checklist.find((i) => i.id === 'beneficiarios')
    expect(beneficiarios?.aplicavel).toBe(true)
  })
})
