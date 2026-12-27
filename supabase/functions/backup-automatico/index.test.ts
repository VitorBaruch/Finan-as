import { describe, expect, it } from 'vitest'
import {
  RETENCAO_DIARIA,
  RETENCAO_SEMANAL,
  TABELAS_BACKUP,
  ehDomingo,
  montarDocumentoBackup,
  nomeArquivoBackup,
  selecionarArquivosParaPoda,
} from './index'

describe('nomeArquivoBackup', () => {
  it('diário e semanal com a data no nome', () => {
    expect(nomeArquivoBackup('diario', '2026-12-26')).toBe('diario/backup-2026-12-26.json')
    expect(nomeArquivoBackup('semanal', '2026-12-27')).toBe('semanal/backup-2026-12-27.json')
  })
})

describe('ehDomingo', () => {
  it('2026-12-27 é domingo; 2026-12-26 (sábado) não', () => {
    expect(ehDomingo('2026-12-27')).toBe(true)
    expect(ehDomingo('2026-12-26')).toBe(false)
    expect(ehDomingo('2026-12-28')).toBe(false)
  })
})

describe('selecionarArquivosParaPoda', () => {
  const diarios = Array.from({ length: 20 }, (_, i) => {
    const dia = String(i + 1).padStart(2, '0')
    return `backup-2026-12-${dia}.json`
  })

  it('guarda os 14 diários mais recentes e poda o resto', () => {
    const podar = selecionarArquivosParaPoda(diarios, RETENCAO_DIARIA)
    expect(podar).toHaveLength(6)
    expect(podar).toContain('backup-2026-12-01.json')
    expect(podar).not.toContain('backup-2026-12-20.json')
    expect(podar).not.toContain('backup-2026-12-07.json')
  })

  it('guarda os 8 semanais mais recentes', () => {
    const semanais = diarios.slice(0, 10)
    expect(selecionarArquivosParaPoda(semanais, RETENCAO_SEMANAL)).toEqual([
      'backup-2026-12-02.json',
      'backup-2026-12-01.json',
    ])
  })

  it('não poda quando ainda não passou da retenção', () => {
    expect(selecionarArquivosParaPoda(diarios.slice(0, 14), RETENCAO_DIARIA)).toEqual([])
    expect(selecionarArquivosParaPoda([], RETENCAO_DIARIA)).toEqual([])
  })

  it('nunca apaga arquivo fora do padrão (não foi a rotina que criou)', () => {
    const nomes = [...diarios, 'anotacao.txt', 'backup-manual.json', 'backup-2026-13-40.json.bak']
    const podar = selecionarArquivosParaPoda(nomes, RETENCAO_DIARIA)
    expect(podar).not.toContain('anotacao.txt')
    expect(podar).not.toContain('backup-manual.json')
    expect(podar).toHaveLength(6)
  })

  it('ordenação independe da ordem de entrada', () => {
    const embaralhados = [...diarios].reverse()
    expect(selecionarArquivosParaPoda(embaralhados, 14).sort()).toEqual(
      selecionarArquivosParaPoda(diarios, 14).sort(),
    )
  })
})

describe('montarDocumentoBackup', () => {
  it('manifesto conta linhas por tabela e soma o total', () => {
    const doc = montarDocumentoBackup(
      { lancamentos: [{ id: 1 }, { id: 2 }], contas: [{ id: 1 }] },
      'manual',
      '2026-12-26T12:00:00.000Z',
    )
    expect(doc.versao).toBe(1)
    expect(doc.origem).toBe('manual')
    expect(doc.tabelas.lancamentos.linhas).toBe(2)
    expect(doc.tabelas.contas.linhas).toBe(1)
    expect(doc.tabelas.metas.linhas).toBe(0) // tabela ausente nos dados = 0, não quebra
    expect(doc.totalLinhas).toBe(3)
    expect(doc.totalTabelas).toBe(TABELAS_BACKUP.length)
  })

  it('registra as colunas excluídas no manifesto', () => {
    const doc = montarDocumentoBackup({}, 'agendado', '2026-12-26T06:30:00.000Z')
    expect(doc.tabelas.push_subscriptions.colunasExcluidas).toEqual(['endpoint', 'p256dh', 'auth'])
    expect(doc.tabelas.familia_convites.colunasExcluidas).toEqual(['codigo_hash'])
    expect(doc.tabelas.lancamentos.colunasExcluidas).toBeUndefined()
  })
})

describe('TABELAS_BACKUP', () => {
  it('cobre financeiro, família, ponto, consultor, academia e push', () => {
    const nomes = TABELAS_BACKUP.map((t) => t.nome)
    for (const esperada of [
      'lancamentos',
      'contas',
      'categorias',
      'familias',
      'familia_membros',
      'familia_convites',
      'ponto_registros',
      'freelances',
      'consultor_vinculos',
      'academia_progresso',
      'push_subscriptions',
      'assinaturas',
    ]) {
      expect(nomes).toContain(esperada)
    }
    expect(new Set(nomes).size).toBe(nomes.length) // sem duplicar tabela
  })

  it('cobre as tabelas do banco conectado (credencial vive no Vault, fora do backup)', () => {
    const nomes = TABELAS_BACKUP.map((t) => t.nome)
    for (const esperada of [
      'banco_credenciais',
      'banco_conexoes',
      'banco_contas',
      'banco_transacoes',
      'banco_sincronizacoes',
      'banco_investimentos',
      'banco_investimento_movimentos',
      'banco_faturas',
      'banco_emprestimos',
    ]) {
      expect(nomes).toContain(esperada)
    }
  })

  it('push_subscriptions não exporta endpoint nem chaves', () => {
    const push = TABELAS_BACKUP.find((t) => t.nome === 'push_subscriptions')!
    expect(push.colunas).not.toContain('endpoint')
    expect(push.colunas).not.toContain('p256dh')
    expect(push.colunas).not.toContain('auth')
  })
})
