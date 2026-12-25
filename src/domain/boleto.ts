/**
 * Interpreta boleto colado/digitado: linha digitável ou código de barras, bancário ou de
 * convênio (arrecadação — luz, água, impostos...). Valida os dígitos verificadores antes de
 * confiar em valor/vencimento: código com DV errado volta `valido: false` e sem valor, pra
 * pessoa conferir em vez de lançar um número errado.
 *
 * Formatos aceitos (depois de tirar espaços, pontos e hífens):
 * - 47 dígitos: linha digitável bancária.
 * - 48 dígitos começando com 8: linha digitável de convênio (4 blocos de 11 + DV).
 * - 44 dígitos: código de barras (começando com 8 = convênio; senão bancário).
 *
 * Vencimento bancário vem do fator de vencimento (dias desde 07/10/1997). Na virada FEBRABAN
 * de 22/02/2025 o fator recomeçou em 1000 (fator 9999 = 21/02/2025, fator 1000 = 22/02/2025),
 * então fator >= 1000 tem duas datas possíveis, separadas por 9000 dias. A regra simples
 * "data antiga < 22/02/2025 soma 9000" quebraria o fim do ciclo antigo (fator 9999 viraria
 * 2049), por isso aqui vale o ciclo cuja data está mais perto de hoje — boleto de 2026 com
 * fator ~1400 cai no ciclo novo, boleto vencido em 21/02/2025 continua em 2025.
 * Fator 0000 = boleto sem vencimento no código (null).
 * Convênio não carrega vencimento no código: sempre null.
 * Valor zerado no código = valor em aberto: null, a pessoa informa.
 */

export interface BoletoInterpretado {
  valido: boolean
  tipo: 'bancario' | 'convenio' | null
  valor: number | null
  vencimento: string | null // yyyy-MM-dd
  codigoBarras: string | null // 44 dígitos reconstruídos
  erro: string | null
}

function erro(mensagem: string, tipo: BoletoInterpretado['tipo'] = null, codigoBarras: string | null = null): BoletoInterpretado {
  return { valido: false, tipo, valor: null, vencimento: null, codigoBarras, erro: mensagem }
}

/** Módulo 10 FEBRABAN: pesos 2,1 alternados da direita pra esquerda, somando os dígitos dos produtos. */
function dvModulo10(digitos: string): number {
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    const produto = Number(digitos[i]) * peso
    soma += Math.floor(produto / 10) + (produto % 10)
    peso = peso === 2 ? 1 : 2
  }
  return (10 - (soma % 10)) % 10
}

/** Soma ponderada módulo 11: pesos 2..9 ciclando da direita pra esquerda. Retorna o resto. */
function restoModulo11(digitos: string): number {
  let soma = 0
  let peso = 2
  for (let i = digitos.length - 1; i >= 0; i--) {
    soma += Number(digitos[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  return soma % 11
}

/** DV geral bancário: 11 - resto; resultado 0, 10 ou 11 vira 1. */
function dvGeralBancario(digitosSemDv: string): number {
  const dv = 11 - restoModulo11(digitosSemDv)
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv
}

/** DV módulo 11 de convênio: 11 - resto; resultado 10 ou 11 vira 0. */
function dvModulo11Convenio(digitos: string): number {
  const dv = 11 - restoModulo11(digitos)
  return dv === 10 || dv === 11 ? 0 : dv
}

function vencimentoDoFator(fator: number): string | null {
  if (fator === 0) return null
  const base = Date.UTC(1997, 9, 7) // 07/10/1997
  const cicloAntigo = base + fator * 86400000
  // Virada FEBRABAN: a partir de 22/02/2025 o fator recomeçou em 1000 (+9000 dias no ciclo novo).
  if (fator >= 1000) {
    const cicloNovo = base + (fator + 9000) * 86400000
    const agora = Date.now()
    const data = Math.abs(cicloNovo - agora) < Math.abs(cicloAntigo - agora) ? cicloNovo : cicloAntigo
    return new Date(data).toISOString().slice(0, 10)
  }
  return new Date(cicloAntigo).toISOString().slice(0, 10)
}

function interpretarBancario(codigoBarras: string): BoletoInterpretado {
  const dvInformado = Number(codigoBarras[4])
  const semDv = codigoBarras.slice(0, 4) + codigoBarras.slice(5)
  if (dvGeralBancario(semDv) !== dvInformado) {
    return erro(
      'O dígito verificador geral não bate — confira se copiou o código inteiro, sem trocar nenhum número.',
      'bancario',
      codigoBarras,
    )
  }
  const fator = Number(codigoBarras.slice(5, 9))
  const valorCentavos = Number(codigoBarras.slice(9, 19))
  return {
    valido: true,
    tipo: 'bancario',
    valor: valorCentavos > 0 ? valorCentavos / 100 : null,
    vencimento: vencimentoDoFator(fator),
    codigoBarras,
    erro: null,
  }
}

function interpretarConvenio(codigoBarras: string): BoletoInterpretado {
  // 3º dígito: 6/8 = valor em R$; 7/9 = quantidade de moeda (não é valor em reais).
  // 6/7 usam módulo 10; 8/9 usam módulo 11.
  const identificador = codigoBarras[2]
  if (!'6789'.includes(identificador)) {
    return erro('Código de convênio com identificador de valor inválido — confira os números.', 'convenio', codigoBarras)
  }
  const usaModulo10 = identificador === '6' || identificador === '7'
  const dvEsperado = usaModulo10
    ? dvModulo10(codigoBarras.slice(0, 3) + codigoBarras.slice(4))
    : dvModulo11Convenio(codigoBarras.slice(0, 3) + codigoBarras.slice(4))
  if (dvEsperado !== Number(codigoBarras[3])) {
    return erro(
      'O dígito verificador geral não bate — confira se copiou o código inteiro, sem trocar nenhum número.',
      'convenio',
      codigoBarras,
    )
  }
  const valorCentavos = Number(codigoBarras.slice(4, 15))
  const valorEmReais = identificador === '6' || identificador === '8'
  return {
    valido: true,
    tipo: 'convenio',
    valor: valorEmReais && valorCentavos > 0 ? valorCentavos / 100 : null,
    vencimento: null, // convênio não traz vencimento no código
    codigoBarras,
    erro: null,
  }
}

export function interpretarBoleto(entrada: string): BoletoInterpretado {
  const digitos = entrada.replace(/[\s.-]/g, '')
  if (!digitos) return erro('Cole ou digite o código do boleto.')
  if (!/^\d+$/.test(digitos)) {
    return erro('O código só pode ter números (espaços, pontos e hífens são ignorados).')
  }

  if (digitos.length === 44) {
    return digitos.startsWith('8') ? interpretarConvenio(digitos) : interpretarBancario(digitos)
  }

  if (digitos.length === 47) {
    if (digitos.startsWith('8')) {
      return erro('Isso parece linha digitável de convênio (luz, água...), que tem 48 dígitos — parece faltar um número.', 'convenio')
    }
    // Três campos com DV módulo 10 cada: [0..9) [10..21) [21..32), depois DV geral e fator+valor.
    const campos: [string, string][] = [
      [digitos.slice(0, 9), digitos[9]],
      [digitos.slice(10, 20), digitos[20]],
      [digitos.slice(21, 31), digitos[31]],
    ]
    for (const [campo, dv] of campos) {
      if (dvModulo10(campo) !== Number(dv)) {
        return erro('Um dos dígitos verificadores da linha digitável não bate — confira os números com calma.', 'bancario')
      }
    }
    const codigoBarras =
      digitos.slice(0, 4) + // banco + moeda
      digitos[32] + // DV geral
      digitos.slice(33, 47) + // fator + valor
      digitos.slice(4, 9) + // campo livre, parte 1
      digitos.slice(10, 20) + // parte 2
      digitos.slice(21, 31) // parte 3
    return interpretarBancario(codigoBarras)
  }

  if (digitos.length === 48) {
    if (!digitos.startsWith('8')) {
      return erro('Linha digitável com 48 dígitos é de convênio e começa com 8 — confira o código.', 'convenio')
    }
    const identificador = digitos[2]
    if (!'6789'.includes(identificador)) {
      return erro('Código de convênio com identificador de valor inválido — confira os números.', 'convenio')
    }
    const usaModulo10 = identificador === '6' || identificador === '7'
    let codigoBarras = ''
    for (let bloco = 0; bloco < 4; bloco++) {
      const dados = digitos.slice(bloco * 12, bloco * 12 + 11)
      const dv = Number(digitos[bloco * 12 + 11])
      const esperado = usaModulo10 ? dvModulo10(dados) : dvModulo11Convenio(dados)
      if (esperado !== dv) {
        return erro('Um dos dígitos verificadores da linha digitável não bate — confira os números com calma.', 'convenio')
      }
      codigoBarras += dados
    }
    return interpretarConvenio(codigoBarras)
  }

  return erro(
    `O código tem ${digitos.length} dígitos, mas boleto tem 44 (código de barras), 47 (linha digitável bancária) ou 48 (convênio). Confira se copiou inteiro.`,
  )
}
