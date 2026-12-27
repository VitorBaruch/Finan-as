import { describe, expect, it } from 'vitest'
import {
  MENSAGEM_SO_VER,
  criarLancamentoFamilia,
  editarLancamentoFamilia,
  excluirLancamentoFamilia,
  exigirPodeLancar,
  montarPayloadLancamentoConsultor,
  traduzirErroLancamentoConsultor,
  validarLancamentoConsultor,
  type EntradaLancamentoConsultor,
  type ReferenciasFamilia,
} from './consultorLancamento'
import type { Lancamento } from '../domain/types'

const DONO = '00000000-0000-0000-0000-000000000001'

const referencias: ReferenciasFamilia = {
  contas: [
    { id: 1, nome: 'Corrente', tipo: 'corrente', saldoInicial: 0, cor: '#000' },
    {
      id: 2,
      nome: 'VR',
      tipo: 'corrente',
      saldoInicial: 0,
      cor: '#0a0',
      categoriasPermitidasIds: [10],
    },
  ],
  categorias: [
    { id: 10, nome: 'Alimentação', tipo: 'despesa', grupo: 'Variáveis', cor: '#f00', ordem: 1 },
    { id: 11, nome: 'Transporte', tipo: 'despesa', grupo: 'Variáveis', cor: '#f80', ordem: 2 },
    { id: 20, nome: 'Salário', tipo: 'receita', grupo: 'Renda', cor: '#0c0', ordem: 1 },
  ],
}

const despesa: EntradaLancamentoConsultor = {
  descricao: '  Mercado  ',
  valor: 350.9,
  tipo: 'despesa',
  data: '2026-12-20',
  categoriaId: 10,
  contaId: 1,
  status: 'realizado',
}

describe('payload do lançamento do consultor', () => {
  it('cria com user_id do dono, descrição aparada e valor em centavos', () => {
    const payload = montarPayloadLancamentoConsultor(
      { ...despesa, valor: 10.005 },
      DONO,
      123,
    )
    expect(payload).toEqual({
      id: 123,
      user_id: DONO,
      data: '2026-12-20',
      descricao: 'Mercado',
      valor: 10.01,
      tipo: 'despesa',
      categoria_id: 10,
      conta_id: 1,
      status: 'realizado',
    })
  })

  it('edição não carrega id nem campos fora do formulário (preserva o resto da linha)', () => {
    const payload = montarPayloadLancamentoConsultor(despesa, DONO)
    expect(payload).not.toHaveProperty('id')
    expect(payload).not.toHaveProperty('observacao')
    expect(payload).not.toHaveProperty('titular')
    expect(payload).not.toHaveProperty('tags')
    expect(payload).not.toHaveProperty('conta_destino_id')
  })

  it('transferência (só edição) vai sem categoria', () => {
    const payload = montarPayloadLancamentoConsultor(
      { ...despesa, tipo: 'transferencia', categoriaId: 10 },
      DONO,
    )
    expect(payload.categoria_id).toBeNull()
    expect(payload.tipo).toBe('transferencia')
  })
})

describe('validação do lançamento do consultor', () => {
  it('despesa e receita válidas passam', () => {
    expect(validarLancamentoConsultor(despesa, referencias)).toBeNull()
    expect(
      validarLancamentoConsultor(
        { ...despesa, descricao: 'Salário', tipo: 'receita', categoriaId: 20 },
        referencias,
      ),
    ).toBeNull()
  })

  it('barra descrição vazia, valor zero/negativo e data inexistente', () => {
    expect(validarLancamentoConsultor({ ...despesa, descricao: '   ' }, referencias)).toMatch(
      /descrição/,
    )
    expect(validarLancamentoConsultor({ ...despesa, valor: 0 }, referencias)).toMatch(/maior que zero/)
    expect(validarLancamentoConsultor({ ...despesa, valor: -5 }, referencias)).toMatch(/maior que zero/)
    expect(validarLancamentoConsultor({ ...despesa, valor: Number.NaN }, referencias)).toMatch(
      /maior que zero/,
    )
    expect(validarLancamentoConsultor({ ...despesa, data: '2026-02-30' }, referencias)).toMatch(
      /data válida/,
    )
    expect(validarLancamentoConsultor({ ...despesa, data: '' }, referencias)).toMatch(/data válida/)
  })

  it('barra categoria de outro tipo, categoria/conta que sumiram e falta de escolha', () => {
    expect(
      validarLancamentoConsultor({ ...despesa, tipo: 'receita', categoriaId: 10 }, referencias),
    ).toMatch(/categoria de receita/)
    expect(validarLancamentoConsultor({ ...despesa, categoriaId: 99 }, referencias)).toMatch(
      /categoria não existe mais/,
    )
    expect(validarLancamentoConsultor({ ...despesa, contaId: 99 }, referencias)).toMatch(
      /conta não existe mais/,
    )
    expect(validarLancamentoConsultor({ ...despesa, categoriaId: null }, referencias)).toMatch(
      /Escolha a categoria/,
    )
    expect(validarLancamentoConsultor({ ...despesa, contaId: null }, referencias)).toMatch(
      /Escolha a conta/,
    )
  })

  it('respeita conta de uso restrito (VR só em Alimentação)', () => {
    expect(
      validarLancamentoConsultor({ ...despesa, contaId: 2, categoriaId: 11 }, referencias),
    ).toMatch(/uso restrito/)
    expect(
      validarLancamentoConsultor({ ...despesa, contaId: 2, categoriaId: 10 }, referencias),
    ).toBeNull()
  })

  it('criar transferência pela ficha é barrado; editar a existente mantendo o tipo passa', () => {
    const entradaTransferencia: EntradaLancamentoConsultor = {
      ...despesa,
      tipo: 'transferencia',
      categoriaId: null,
    }
    expect(validarLancamentoConsultor(entradaTransferencia, referencias)).toMatch(
      /receita e despesa/,
    )

    const existente: Lancamento = {
      id: 7,
      data: '2026-12-20',
      descricao: 'Para a poupança',
      valor: 500,
      tipo: 'transferencia',
      contaId: 1,
      contaDestinoId: 2,
      status: 'realizado',
    }
    expect(validarLancamentoConsultor(entradaTransferencia, referencias, existente)).toBeNull()
    // Origem igual ao destino corromperia a transferência.
    expect(
      validarLancamentoConsultor(
        { ...entradaTransferencia, contaId: 2 },
        referencias,
        existente,
      ),
    ).toMatch(/mesma que recebe/)
    // Transformar despesa em transferência também é barrado.
    expect(
      validarLancamentoConsultor(entradaTransferencia, referencias, {
        ...existente,
        tipo: 'despesa',
        categoriaId: 10,
        contaDestinoId: undefined,
      }),
    ).toMatch(/receita e despesa/)
  })
})

describe('acesso só_ver é barrado antes do banco', () => {
  it('exigirPodeLancar só libera pode_lancar com dono', () => {
    expect(exigirPodeLancar({ acesso: 'pode_lancar', donoUserId: DONO })).toBe(DONO)
    expect(() => exigirPodeLancar({ acesso: 'so_ver', donoUserId: DONO })).toThrow(MENSAGEM_SO_VER)
    expect(() => exigirPodeLancar({ acesso: 'pode_lancar', donoUserId: null })).toThrow(
      /ainda não liberou/,
    )
  })

  it('criar/editar/excluir com só_ver rejeitam sem tocar o banco', async () => {
    const alvo = { acesso: 'so_ver' as const, donoUserId: DONO }
    await expect(
      criarLancamentoFamilia(alvo, despesa, { ...referencias, idsExistentes: [1, 2] }),
    ).rejects.toThrow(MENSAGEM_SO_VER)
    await expect(
      editarLancamentoFamilia(
        alvo,
        { id: 7, data: despesa.data, descricao: 'Mercado', valor: 1, tipo: 'despesa', categoriaId: 10, contaId: 1, status: 'realizado' },
        despesa,
        referencias,
      ),
    ).rejects.toThrow(MENSAGEM_SO_VER)
    await expect(excluirLancamentoFamilia(alvo, 7)).rejects.toThrow(MENSAGEM_SO_VER)
  })
})

describe('tradução de erros do banco', () => {
  it('RLS vira explicação de acesso; FK vira recarregar a ficha', () => {
    expect(
      traduzirErroLancamentoConsultor({
        code: '42501',
        message: 'new row violates row-level security policy for table "lancamentos"',
      }),
    ).toMatch(/banco barrou/)
    expect(
      traduzirErroLancamentoConsultor({ code: '23503', message: 'violates foreign key' }),
    ).toMatch(/Recarregue a ficha/)
    expect(traduzirErroLancamentoConsultor({ message: 'Failed to fetch' })).toMatch(/Sem conexão/)
  })
})
