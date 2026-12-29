import { describe, expect, it } from 'vitest'
import {
  IDS_WIDGETS,
  criarSnapshotWidgets,
  criarSnapshotWidgetsVazio,
  validarSnapshotWidgetsSeguro,
  type EntradaWidgetsSnapshot,
} from './widgetsSnapshot'

const AGORA = new Date('2026-12-29T16:40:00.000Z')
const OPCOES = { agora: AGORA, fusoHorario: 'UTC' }

function entradaCompleta(): EntradaWidgetsSnapshot {
  return {
    atualizadoEm: '2026-12-29T16:30:00.000Z',
    fonte: 'pluggy',
    livreHoje: { valor: 123.45, faixa: 'justo', diasRestantesMes: 2 },
    contasMes: {
      itens: [
        { rotulo: 'Aluguel', valor: 1000, status: 'paga', data: '2026-12-10' },
        { rotulo: 'Energia', valor: 180.5, status: 'pendente', data: '2026-12-30' },
        { rotulo: 'Conta secreta', valor: 9999, status: 'pendente', contaPrivada: true, contaNome: 'Banco Secreto' },
      ],
      proxima: { rotulo: 'Energia', valor: 180.5, data: '2026-12-30' },
    },
    proximaFatura: { rotulo: 'Cartão violeta', valor: 842.1, data: '2027-01-05', diasParaVencer: 7 },
    assinaturas: {
      itens: [
        { rotulo: 'Streaming', valor: 39.9, data: '2027-01-03' },
        { rotulo: 'App do titular oculto', valor: 500, titular: 'Pessoa Oculta', titularOculto: true },
        { rotulo: 'Serviço privado', valor: 700, privado: true },
      ],
      proxima: { rotulo: 'Streaming', valor: 39.9, data: '2027-01-03' },
    },
    acoesRapidas: { pontoAtivo: true, pontoDesde: '08:02' },
    casalFamilia: {
      saldoAcerto: -75.25,
      pendencias: 2,
      membros: [
        { nome: 'Pessoa Visível', valor: -75.25 },
        { nome: 'Pessoa Oculta', valor: 1234, titularOculto: true },
      ],
    },
    folego: { dias: 42, falta: 0 },
    meta: { nome: 'Reserva', atual: 3000, alvo: 6000, dataAlvo: '2027-06-01' },
    meuTrabalho: { pontoAtivo: true, horasHojeMin: 375, horasSemanaMin: 1500, valorEstimado: 210.5 },
    orcamento: { categoria: 'Mercado', gasto: 640, limite: 800 },
    movimentoHoje: {
      itens: [
        { rotulo: 'Pix recebido', valor: 200, tipo: 'entrada' },
        { rotulo: 'Mercado', valor: 85.4, tipo: 'saida' },
        { rotulo: 'Gasto privado', valor: 4000, tipo: 'saida', privado: true },
      ],
    },
    possoComprar: { limiteHoje: 95, faixa: 'justo' },
  }
}

describe('criarSnapshotWidgets', () => {
  it('gera os 12 widgets versionados com deep links financasfamilia://abrir', () => {
    const s = criarSnapshotWidgets(entradaCompleta(), OPCOES)
    expect(s.versao).toBe(1)
    expect(Object.keys(s.widgets).sort()).toEqual([...IDS_WIDGETS].sort())
    for (const id of IDS_WIDGETS) {
      expect(s.widgets[id].deepLink).toMatch(/^financasfamilia:\/\/abrir\//)
    }
    expect(s.widgets.acoesRapidas.acoes.map((a) => a.id)).toEqual(['voz', 'foto', 'boleto', 'ponto'])
    expect(validarSnapshotWidgetsSeguro(s)).toBe(true)
  })

  it('padrão é discreto: sem valores, sem nomes sensíveis, com contagem/percentual', () => {
    const s = criarSnapshotWidgets(entradaCompleta(), OPCOES)
    expect(s.privacidade).toBe('discreto')
    const json = JSON.stringify(s)
    expect(json).not.toMatch(/R\$\s*[0-9]/)
    expect(json).not.toContain('Streaming')
    expect(json).not.toContain('Cartão violeta')
    expect(json).not.toContain('Pessoa Visível')
    expect(json).not.toContain('Mercado')
    for (const id of IDS_WIDGETS) {
      expect(s.widgets[id].valorCentavos).toBeNull()
      expect(s.widgets[id].itens).toEqual([])
    }
    expect(s.widgets.contasMes.principal).toBe('1 de 2 contas pagas')
    expect(s.widgets.meta.percentual).toBe(50)
    expect(s.widgets.folego.principal).toContain('42 dia(s)')
  })

  it('completo mostra valores mas nunca conta privada nem titular oculto', () => {
    const s = criarSnapshotWidgets({ ...entradaCompleta(), privacidade: 'completo' }, OPCOES)
    const json = JSON.stringify(s)
    expect(s.widgets.livreHoje.valorCentavos).toBe(12345)
    // Privada fora do total de contas: só Energia pendente.
    expect(s.widgets.contasMes.valorCentavos).toBe(18050)
    // Assinaturas: só Streaming (oculto e privado fora do total e da lista).
    expect(s.widgets.assinaturas.valorCentavos).toBe(3990)
    expect(s.widgets.assinaturas.itens.map((i) => i.rotulo)).toEqual(['Streaming'])
    // Movimento: privado fora do saldo do dia.
    expect(s.widgets.movimentoHoje.valorCentavos).toBe(11460)
    expect(json).not.toContain('Conta secreta')
    expect(json).not.toContain('Banco Secreto')
    expect(json).not.toContain('Pessoa Oculta')
    expect(json).not.toContain('Serviço privado')
    expect(json).not.toContain('Gasto privado')
    expect(json).not.toContain('privadoDe')
    expect(validarSnapshotWidgetsSeguro(s)).toBe(true)
  })

  it('oculto não guarda dado nenhum, mas mantém ações rápidas', () => {
    const s = criarSnapshotWidgets({ ...entradaCompleta(), privacidade: 'oculto' }, OPCOES)
    expect(s.atualizadoEm).toBeNull()
    for (const id of IDS_WIDGETS) {
      const w = s.widgets[id]
      expect(w.estado).toBe('oculto')
      expect(w.principal).toBe('Oculto')
      expect(w.valorCentavos).toBeNull()
      expect(w.percentual).toBeNull()
      expect(w.atualizadoEm).toBeNull()
    }
    expect(s.widgets.acoesRapidas.acoes).toHaveLength(4)
    expect(JSON.stringify(s)).not.toMatch(/R\$\s*[0-9]/)
    expect(validarSnapshotWidgetsSeguro(s)).toBe(true)
  })

  it('resumo agregado com contemPrivado é descartado inteiro', () => {
    const s = criarSnapshotWidgets({
      privacidade: 'completo',
      livreHoje: { valor: 5000, faixa: 'tranquilo', contemPrivado: true },
      possoComprar: { limiteHoje: 5000, contemPrivado: true },
      proximaFatura: { valor: 900, data: '2027-01-05', contaPrivada: true },
      meta: { nome: 'Meta oculta', atual: 100, alvo: 200, titularOculto: true, titular: 'Pessoa Oculta' },
    }, OPCOES)
    expect(s.widgets.livreHoje.estado).toBe('sem-dado')
    expect(s.widgets.possoComprar.estado).toBe('sem-dado')
    expect(s.widgets.proximaFatura.estado).toBe('sem-dado')
    expect(s.widgets.meta.estado).toBe('sem-dado')
    expect(JSON.stringify(s)).not.toContain('Pessoa Oculta')
  })

  it('carimbo, fonte e provisório viajam no snapshot e no rodapé', () => {
    const s = criarSnapshotWidgets({
      fonte: 'notificacao',
      atualizadoEm: '2026-12-29T16:30:00.000Z',
      movimentoHoje: { entradas: 10, saidas: 0, quantidade: 1 },
    }, OPCOES)
    expect(s.provisorio).toBe(true)
    expect(s.widgets.movimentoHoje.provisorio).toBe(true)
    expect(s.widgets.movimentoHoje.rodape).toContain('Atualizado 29/12 16:30')
    expect(s.widgets.movimentoHoje.rodape).toContain('Notificação do banco')
    expect(s.widgets.movimentoHoje.rodape).toContain('provisório')
  })

  it('demonstração gera snapshot vazio, nunca dado fictício como real', () => {
    const s = criarSnapshotWidgets({ ...entradaCompleta(), demonstracao: true, privacidade: 'completo' }, OPCOES)
    expect(s.origem).toBe('demonstracao-limpo')
    expect(s.atualizadoEm).toBeNull()
    expect(s.widgets.livreHoje.estado).toBe('sem-dado')
    expect(JSON.stringify(s)).not.toMatch(/R\$\s*[0-9]/)
  })

  it('privacidade inválida cai para discreto e vazio é seguro', () => {
    expect(criarSnapshotWidgets({ privacidade: 'tudo-aberto' }, OPCOES).privacidade).toBe('discreto')
    const vazio = criarSnapshotWidgetsVazio('discreto', AGORA)
    expect(vazio.origem).toBe('vazio')
    expect(validarSnapshotWidgetsSeguro(vazio)).toBe(true)
  })

  it('validador recusa vazamento em discreto e marcador de privacidade', () => {
    const s = criarSnapshotWidgets(entradaCompleta(), OPCOES)
    const vazado = structuredClone(s)
    vazado.widgets.livreHoje.valorCentavos = 12345
    expect(validarSnapshotWidgetsSeguro(vazado)).toBe(false)
    const marcado = structuredClone(s) as unknown as Record<string, unknown>
    marcado.privadoDe = 'alguem'
    expect(validarSnapshotWidgetsSeguro(marcado)).toBe(false)
  })
})
