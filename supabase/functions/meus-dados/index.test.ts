import { describe, expect, it, vi } from 'vitest'
import {
  avaliarLimite,
  avaliarMfa,
  avaliarReautenticacao,
  decodificarClaims,
  filtrarLancamentosVisiveis,
  filtrarPorContaPrivadaAlheia,
  filtrarPrivado,
  idsContasPrivadasDeOutros,
  montarExportacao,
  orquestrarExclusao,
  sanitizarLinha,
  sanitizarValor,
  TABELAS_HISTORICO,
  type DependenciasExclusao,
} from './index'

// Fixtures fictícias: nenhum dado real, nenhum segredo de verdade.

const EU = '11111111-1111-1111-1111-111111111111'
const OUTRA = '22222222-2222-2222-2222-222222222222'

function jwtFicticio(claims: Record<string, unknown>): string {
  const codificar = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url')
  return `${codificar({ alg: 'none' })}.${codificar(claims)}.assinatura-ficticia`
}

describe('sanitização da exportação', () => {
  it('remove hash, endpoint de push, segredo e token em qualquer nível', () => {
    const limpo = sanitizarValor({
      nome: 'Chave da IA',
      chave_hash: 'nao-pode-sair',
      codigo_hash: 'nao-pode-sair',
      prefixo: 'ffmcp_ab',
      endpoint: 'https://push.exemplo/segredo',
      auth: 'nao-pode-sair',
      p256dh: 'nao-pode-sair',
      stripe_customer_id: 'cus_ficticio',
      aninhado: { clientSecret: 'x', meu_token: 'y', valor: 10 },
      lista: [{ senha: 'z', ok: true }],
    }) as Record<string, unknown>
    const texto = JSON.stringify(limpo)
    expect(texto).not.toContain('nao-pode-sair')
    expect(texto).not.toContain('ffmcp_ab')
    expect(texto).not.toContain('push.exemplo')
    expect(texto).not.toContain('cus_ficticio')
    expect(limpo.nome).toBe('Chave da IA')
    expect((limpo.aninhado as Record<string, unknown>).valor).toBe(10)
  })

  it('linha só leva colunas permitidas, mesmo se o banco tiver mais', () => {
    const linha = sanitizarLinha(
      { id: 1, nome: 'Mercado', chave_hash: 'x', coluna_nova_secreta: 'y' },
      ['id', 'nome'],
    )
    expect(linha).toEqual({ id: 1, nome: 'Mercado' })
  })
})

describe('histórico em que a pessoa é parte entra na exportação', () => {
  it('familia_transferencias e consultor_auditoria com filtro dos dois lados', () => {
    const porTabela = Object.fromEntries(TABELAS_HISTORICO.map((e) => [e.tabela, e]))
    expect(Object.keys(porTabela).sort()).toEqual([
      'consultor_auditoria',
      'familia_transferencias',
    ])
    expect(porTabela.familia_transferencias.filtro(EU)).toBe(
      `or=(de_user_id.eq.${EU},para_user_id.eq.${EU})`,
    )
    expect(porTabela.consultor_auditoria.filtro(EU)).toBe(
      `or=(consultor_user_id.eq.${EU},dono_user_id.eq.${EU})`,
    )
  })

  it('allowlist sem segredo e detalhe jsonb sanitizado', () => {
    for (const espec of TABELAS_HISTORICO) {
      for (const coluna of espec.colunas) {
        expect(coluna).not.toMatch(/hash|secret|token|senha|password/i)
      }
    }
    const espec = TABELAS_HISTORICO.find((e) => e.tabela === 'consultor_auditoria')!
    const linha = sanitizarLinha(
      {
        id: 'a1',
        consultor_user_id: OUTRA,
        dono_user_id: EU,
        entidade: 'lancamento',
        entidade_id: '42',
        acao: 'salvar',
        detalhe: { campo: 'valor', meu_token: 'nao-pode-sair', codigo_hash: 'x' },
        criado_em: '2026-12-29T20:00:00.000Z',
        coluna_fora_da_lista: 'nao-pode-sair',
      },
      espec.colunas,
    )
    expect(JSON.stringify(linha)).not.toContain('nao-pode-sair')
    expect(linha.acao).toBe('salvar')
    expect((linha.detalhe as Record<string, unknown>).campo).toBe('valor')
  })
})

describe('privado de outra pessoa fora da exportação', () => {
  const contas = [
    { id: 1, nome: 'Casa', privado_de: null },
    { id: 2, nome: 'Minha privada', privado_de: EU },
    { id: 3, nome: 'Privada dela', privado_de: OUTRA },
  ]

  it('conta privada alheia fora, a própria dentro', () => {
    expect(filtrarPrivado(contas, EU).map((c) => c.id)).toEqual([1, 2])
    expect([...idsContasPrivadasDeOutros(contas, EU)]).toEqual(['3'])
  })

  it('lançamento privado alheio e lançamento em conta privada alheia fora', () => {
    const lancamentos = [
      { id: 10, conta_id: 1, privado_de: null },
      { id: 11, conta_id: 2, privado_de: EU },
      { id: 12, conta_id: 1, privado_de: OUTRA },
      // Legado: privado_de nulo, mas a conta é privada de outra pessoa.
      { id: 13, conta_id: 3, privado_de: null },
      { id: 14, conta_id: 1, conta_destino_id: 3, privado_de: null },
    ]
    const visiveis = filtrarLancamentosVisiveis(
      lancamentos,
      EU,
      idsContasPrivadasDeOutros(contas, EU),
    )
    expect(visiveis.map((l) => l.id)).toEqual([10, 11])
  })

  it('recorrente/meta apontando para conta privada alheia fora', () => {
    const linhas = [
      { id: 1, conta_id: 1 },
      { id: 2, conta_id: 3 },
    ]
    expect(
      filtrarPorContaPrivadaAlheia(linhas, idsContasPrivadasDeOutros(contas, EU)).map((l) => l.id),
    ).toEqual([1])
  })
})

describe('montarExportacao', () => {
  it('versiona, conta linhas e não deixa segredo escapar', () => {
    const exportacao = montarExportacao({
      exportadoEm: '2026-12-29T20:00:00.000Z',
      usuario: { id: EU, email: 'ficticio@exemplo.com' },
      familia: null,
      consultor: { vinculos_como_dono: [{ id: 'v1', codigo_hash: 'x' }] },
      espaco: { lancamentos: [{ id: 1, valor: 10 }] },
      pessoal: { aceites: [{ id: 1, tipo: 'termos-privacidade' }] },
      banco: { banco_conexoes: [] },
      academia: {},
      truncadoEm: [],
      avisos: [],
    })
    expect(exportacao.formato).toBe('financas-da-familia/meus-dados')
    expect(exportacao.versao).toBe(1)
    expect(exportacao.completo).toBe(true)
    expect(exportacao.total_linhas).toBe(3)
    expect(JSON.stringify(exportacao)).not.toContain('codigo_hash')
  })

  it('marca incompleto quando truncado', () => {
    const exportacao = montarExportacao({
      exportadoEm: '2026-12-29T20:00:00.000Z',
      usuario: { id: EU },
      familia: null,
      consultor: {},
      espaco: {},
      pessoal: {},
      banco: {},
      academia: {},
      truncadoEm: ['lancamentos'],
      avisos: [],
    })
    expect(exportacao.completo).toBe(false)
    expect(exportacao.truncado_em).toEqual(['lancamentos'])
  })
})

describe('MFA e reautenticação', () => {
  it('com authenticator verificado exige aal2; sem fator, aal1 basta', () => {
    const fatores = [{ id: 'f1', factor_type: 'totp', status: 'verified' }]
    expect(avaliarMfa(fatores, 'aal1').ok).toBe(false)
    expect(avaliarMfa(fatores, 'aal2').ok).toBe(true)
    expect(avaliarMfa([], 'aal1').ok).toBe(true)
    expect(avaliarMfa([{ status: 'unverified' }], 'aal1').ok).toBe(true)
  })

  it('decodifica claims sem verificar assinatura (quem verifica é o Auth)', () => {
    const claims = decodificarClaims(jwtFicticio({ sub: EU, aal: 'aal2' }))
    expect(claims?.sub).toBe(EU)
    expect(decodificarClaims('lixo')).toBeNull()
  })

  it('reauth: mesmo usuário, senha no amr e token fresco', () => {
    const agora = 1_800_000_000
    const bom = { sub: EU, iat: agora - 30, amr: [{ method: 'password', timestamp: agora - 30 }] }
    expect(avaliarReautenticacao(bom, EU, agora).ok).toBe(true)
    // Outra pessoa.
    expect(avaliarReautenticacao({ ...bom, sub: OUTRA }, EU, agora).ok).toBe(false)
    // Token velho (sessão antiga não prova a senha agora).
    expect(avaliarReautenticacao({ ...bom, iat: agora - 3600 }, EU, agora).ok).toBe(false)
    // Sem método password (ex.: só refresh/OAuth).
    expect(
      avaliarReautenticacao({ sub: EU, iat: agora, amr: [{ method: 'token_refresh' }] }, EU, agora).ok,
    ).toBe(false)
    expect(avaliarReautenticacao(null, EU, agora).ok).toBe(false)
  })
})

describe('rate limit', () => {
  it('cooldown e teto por hora', () => {
    const agora = 1_800_000_000_000
    expect(avaliarLimite([agora - 10_000], agora, { cooldownMs: 60_000, maxPorHora: 10 }).ok).toBe(false)
    expect(avaliarLimite([agora - 61_000], agora, { cooldownMs: 60_000, maxPorHora: 10 }).ok).toBe(true)
    const dez = Array.from({ length: 10 }, (_, i) => agora - 120_000 - i * 1000)
    expect(avaliarLimite(dez, agora, { cooldownMs: 0, maxPorHora: 10 }).ok).toBe(false)
    expect(avaliarLimite([agora - 3_700_000], agora, { cooldownMs: 60_000, maxPorHora: 10 }).ok).toBe(true)
  })
})

describe('orquestrarExclusao', () => {
  function dependencias(ordem: string[], ajustes: Partial<DependenciasExclusao> = {}): DependenciasExclusao {
    return {
      listarItensPluggy: vi.fn(async () => {
        ordem.push('listar-pluggy')
        return ['item-a', 'item-b']
      }),
      excluirItemPluggy: vi.fn(async () => {
        ordem.push('excluir-pluggy')
        return true
      }),
      revogarChavesMcp: vi.fn(async () => {
        ordem.push('revogar-mcp')
        return 2
      }),
      apagarConta: vi.fn(async () => {
        ordem.push('cascata')
      }),
      registrarAuditoria: vi.fn(async (resultado: string) => {
        ordem.push(`auditoria:${resultado}`)
      }),
      ...ajustes,
    }
  }

  it('ordem: Pluggy -> revogar MCP -> cascata -> auditoria final', async () => {
    const ordem: string[] = []
    const resultado = await orquestrarExclusao(dependencias(ordem), { seguirSemPluggy: false })
    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.itensPluggyExcluidos).toBe(2)
      expect(resultado.chavesMcpRevogadas).toBe(2)
    }
    expect(ordem).toEqual([
      'listar-pluggy',
      'excluir-pluggy',
      'excluir-pluggy',
      'auditoria:pluggy_ok',
      'revogar-mcp',
      'cascata',
      'auditoria:excluida',
    ])
  })

  it('falha na Pluggy NÃO apaga a conta (etapa pendente para retry)', async () => {
    const ordem: string[] = []
    const deps = dependencias(ordem, {
      excluirItemPluggy: vi.fn(async (itemId: string) => itemId === 'item-a'),
    })
    const resultado = await orquestrarExclusao(deps, { seguirSemPluggy: false })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.etapa).toBe('pluggy')
      expect(resultado.itensPendentes).toBe(1)
    }
    expect(deps.apagarConta).not.toHaveBeenCalled()
    expect(deps.revogarChavesMcp).not.toHaveBeenCalled()
  })

  it('com confirmação explícita adicional, segue mesmo sem a Pluggy', async () => {
    const ordem: string[] = []
    const deps = dependencias(ordem, {
      excluirItemPluggy: vi.fn(async () => false),
    })
    const resultado = await orquestrarExclusao(deps, { seguirSemPluggy: true })
    expect(resultado.ok).toBe(true)
    expect(deps.apagarConta).toHaveBeenCalledTimes(1)
  })

  it('sem credencial para revogar (listar falha) também para, salvo confirmação', async () => {
    const ordem: string[] = []
    const deps = dependencias(ordem, {
      listarItensPluggy: vi.fn(async () => {
        throw new Error('credencial ausente')
      }),
    })
    const semConfirmacao = await orquestrarExclusao(deps, { seguirSemPluggy: false })
    expect(semConfirmacao.ok).toBe(false)
    expect(deps.apagarConta).not.toHaveBeenCalled()

    const comConfirmacao = await orquestrarExclusao(deps, { seguirSemPluggy: true })
    expect(comConfirmacao.ok).toBe(true)
    expect(deps.apagarConta).toHaveBeenCalledTimes(1)
  })

  it('falha na cascata depois da Pluggy é retry seguro (não finge sucesso)', async () => {
    const ordem: string[] = []
    const deps = dependencias(ordem, {
      apagarConta: vi.fn(async () => {
        throw new Error('rpc falhou')
      }),
    })
    const resultado = await orquestrarExclusao(deps, { seguirSemPluggy: false })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.etapa).toBe('cascata')
    expect(ordem).toContain('auditoria:cascata_erro')
    expect(ordem).not.toContain('auditoria:excluida')
  })

  it('sem banco conectado, exclui direto (nenhum item Pluggy)', async () => {
    const ordem: string[] = []
    const deps = dependencias(ordem, {
      listarItensPluggy: vi.fn(async () => []),
    })
    const resultado = await orquestrarExclusao(deps, { seguirSemPluggy: false })
    expect(resultado.ok).toBe(true)
    expect(deps.excluirItemPluggy).not.toHaveBeenCalled()
    expect(deps.apagarConta).toHaveBeenCalledTimes(1)
  })
})
