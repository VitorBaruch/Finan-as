/**
 * Edge Function `backup-automatico` — cópia diária de TODAS as tabelas
 * públicas para o bucket privado `backups-automaticos` do Storage.
 *
 * Quem chama:
 * - O agendamento diário (pg_cron + pg_net, ver
 *   supabase/migrations/20261226_backup_automatico.sql) às 03:30 de
 *   São Paulo, com o cabeçalho `x-backup-secret`. Sem esse segredo e
 *   sem login de administrador, nada acontece (verify_jwt fica
 *   desligado porque o cron não tem JWT de usuário; a proteção é o
 *   segredo compartilhado, guardado só nos secrets do Supabase e no
 *   Vault — mesmo desenho da função avisos-vencimento).
 * - O app (Configurações → Backup automático), logado como usuário
 *   listado em `backup_administradores`: ação `executar` ("fazer
 *   backup agora") e ação `baixar` (URL assinada de 5 minutos do
 *   arquivo mais recente, para guardar a cópia fora do Supabase).
 *
 * O arquivo é um JSON único: manifesto (quando, origem, linhas por
 * tabela) + os dados de cada tabela. Retenção com poda a cada
 * execução: diários guardam os últimos 14, semanais (cópia extra de
 * domingo) os últimos 8. Cada execução — sucesso ou erro — vira uma
 * linha em `backup_execucoes`, que é o que a tela de Configurações lê.
 *
 * Segredos NÃO entram no arquivo: de `push_subscriptions` ficam só
 * id/usuário/aparelho/datas (endpoint e chaves p256dh/auth são
 * capacidade de envio; quem restaurar reativa os avisos no aparelho)
 * e os `codigo_hash` de convites/vínculos ficam de fora (convite
 * pendente morre na restauração; é só gerar outro).
 *
 * Limite honesto: o bucket vive no MESMO projeto Supabase. Ele protege
 * contra apagar/estragar dados, não contra perder a conta ou o
 * projeto. A cópia fora é o download manual ("Baixar cópia").
 *
 * Secrets esperados: BACKUP_CRON_SECRET.
 * SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são injetados pelo Supabase.
 * A resposta nunca traz dado de usuário — só contagens e nomes de arquivo.
 */

// ---------------------------------------------------------------------------
// Constantes e lógica pura (testada em index.test.ts)
// ---------------------------------------------------------------------------

export const BUCKET = 'backups-automaticos'
export const RETENCAO_DIARIA = 14
export const RETENCAO_SEMANAL = 8

export interface TabelaBackup {
  nome: string
  /** Colunas exportadas; '*' = todas. */
  colunas: string
  /** Colunas sensíveis que ficam de fora, registradas no manifesto. */
  colunasExcluidas?: string[]
  /** Ordenação estável para paginar sem repetir/pular linhas. */
  ordem: string
}

/**
 * Todas as tabelas públicas relevantes. Ao criar tabela nova no
 * banco, adicione aqui — senão ela fica fora do backup em silêncio
 * (o manifesto lista o que entrou, e é ele que a tela mostra).
 */
export const TABELAS_BACKUP: TabelaBackup[] = [
  // Financeiro sincronizado
  { nome: 'categorias', colunas: '*', ordem: 'user_id,id' },
  { nome: 'contas', colunas: '*', ordem: 'user_id,id' },
  { nome: 'recorrentes', colunas: '*', ordem: 'user_id,id' },
  { nome: 'lancamentos', colunas: '*', ordem: 'user_id,id' },
  { nome: 'orcamentos', colunas: '*', ordem: 'user_id,id' },
  { nome: 'metas', colunas: '*', ordem: 'user_id,id' },
  { nome: 'regras_categorizacao', colunas: '*', ordem: 'user_id,id' },
  { nome: 'itens_patrimoniais', colunas: '*', ordem: 'user_id,id' },
  { nome: 'configuracoes_impostos', colunas: '*', ordem: 'id' },
  { nome: 'cotacoes', colunas: '*', ordem: 'id' },
  { nome: 'auditoria', colunas: '*', ordem: 'id' },
  { nome: 'assinaturas', colunas: '*', ordem: 'user_id' },
  { nome: 'perfil_onboarding', colunas: '*', ordem: 'user_id' },
  // Família
  { nome: 'familias', colunas: '*', ordem: 'id' },
  { nome: 'familia_membros', colunas: '*', ordem: 'familia_id,user_id' },
  {
    nome: 'familia_convites',
    colunas: 'id,familia_id,nome_convidado,relacao,acesso,criado_por,criado_em,expira_em,usado_em,usado_por',
    colunasExcluidas: ['codigo_hash'],
    ordem: 'id',
  },
  // Ponto e freelance
  { nome: 'ponto_registros', colunas: '*', ordem: 'user_id,id' },
  { nome: 'freelances', colunas: '*', ordem: 'user_id,id' },
  { nome: 'ajustes_trabalho', colunas: '*', ordem: 'user_id,id' },
  { nome: 'ponto_pagamentos', colunas: '*', ordem: 'user_id,id' },
  // Consultor
  { nome: 'consultor_perfis', colunas: '*', ordem: 'user_id' },
  { nome: 'consultor_config', colunas: '*', ordem: 'id' },
  { nome: 'consultor_clientes', colunas: '*', ordem: 'id' },
  {
    nome: 'consultor_vinculos',
    colunas:
      'id,consultor_user_id,dono_user_id,familia_id,nome_familia,status,acesso,expira_em,consentido_em,revogado_em,honorario_mensal,criado_em',
    colunasExcluidas: ['codigo_hash'],
    ordem: 'id',
  },
  { nome: 'consultor_tarefas', colunas: '*', ordem: 'id' },
  { nome: 'consultor_plano_acao', colunas: '*', ordem: 'id' },
  { nome: 'consultor_reunioes', colunas: '*', ordem: 'id' },
  { nome: 'consultor_honorarios', colunas: '*', ordem: 'id' },
  { nome: 'consultor_notas', colunas: '*', ordem: 'id' },
  { nome: 'consultor_metas', colunas: '*', ordem: 'id' },
  { nome: 'consultor_auditoria', colunas: '*', ordem: 'id' },
  // Academia CFO (tabelas atuais e as da primeira versão)
  { nome: 'academia_progresso', colunas: '*', ordem: 'id' },
  { nome: 'academia_diagnosticos', colunas: '*', ordem: 'id' },
  { nome: 'cfo_aulas', colunas: '*', ordem: 'id' },
  { nome: 'cfo_diagnosticos', colunas: '*', ordem: 'id' },
  { nome: 'cfo_simulacoes', colunas: '*', ordem: 'id' },
  // Avisos push: sem endpoint/chaves (segredo/capacidade de envio)
  {
    nome: 'push_subscriptions',
    colunas: 'id,user_id,aparelho,criada_em,atualizada_em',
    colunasExcluidas: ['endpoint', 'p256dh', 'auth'],
    ordem: 'id',
  },
  // Banco conectado (Pluggy Passport): metadados/conexões/contas/
  // transações/execuções. A credencial em si vive no Vault e NUNCA
  // entra no backup — restaurar não restaura o acesso ao banco, é só
  // conectar de novo em Configurações.
  { nome: 'banco_credenciais', colunas: '*', ordem: 'user_id' },
  { nome: 'banco_conexoes', colunas: '*', ordem: 'id' },
  { nome: 'banco_contas', colunas: '*', ordem: 'id' },
  { nome: 'banco_transacoes', colunas: '*', ordem: 'id' },
  { nome: 'banco_sincronizacoes', colunas: '*', ordem: 'id' },
  { nome: 'banco_investimentos', colunas: '*', ordem: 'id' },
  { nome: 'banco_investimento_movimentos', colunas: '*', ordem: 'id' },
  { nome: 'banco_faturas', colunas: '*', ordem: 'id' },
  { nome: 'banco_emprestimos', colunas: '*', ordem: 'id' },
  // Planejador de Dívidas (linha única, estado em jsonb)
  { nome: 'plano_dividas', colunas: '*', ordem: 'id' },
  { nome: 'casal_prosperar', colunas: '*', ordem: 'id' },
  // O próprio backup: administradores e histórico de execuções
  // (a linha da execução atual entra só no backup seguinte).
  // Tabelas criadas depois da primeira lista (auditoria 29/12/2026):
  // sem elas, restaurar perdia aceites, titulares e estado em silêncio.
  { nome: 'aceites', colunas: '*', ordem: 'id' },
  { nome: 'avancado_estado', colunas: '*', ordem: 'user_id' },
  { nome: 'consultor_interessados', colunas: '*', ordem: 'id' },
  { nome: 'consultor_propostas', colunas: '*', ordem: 'id' },
  { nome: 'consultor_recomendacoes', colunas: '*', ordem: 'id' },
  { nome: 'conta_limpezas', colunas: '*', ordem: 'user_id' },
  { nome: 'conta_mesclas', colunas: '*', ordem: 'user_id' },
  { nome: 'empresas_trabalho', colunas: '*', ordem: 'user_id,id' },
  { nome: 'mcp_auditoria', colunas: '*', ordem: 'id' },
  {
    nome: 'mcp_chaves',
    colunas: 'id,user_id,nome,escopos,criada_em,ultimo_uso_em,revogada_em',
    colunasExcluidas: ['chave_hash'],
    ordem: 'id',
  },
  { nome: 'preferencias_usuario', colunas: '*', ordem: 'user_id' },
  { nome: 'titular_migracoes', colunas: '*', ordem: 'user_id' },
  { nome: 'titulares', colunas: '*', ordem: 'user_id,id' },
  // Segurança 29/12/2026 (2ª rodada): transferência/retenção, aprovação
  // MCP/OAuth, auditoria de meus-dados e idempotência Stripe. Sem hashes:
  // mcp_pedidos_escrita entra sem hash_argumentos.
  { nome: 'familia_transferencias', colunas: '*', ordem: 'id' },
  {
    nome: 'mcp_pedidos_escrita',
    colunas:
      'id,user_id,dono_user_id,chave_id,origem,client_id,ferramenta,argumentos,previa,status,criado_em,expira_em,decidido_em,executado_em,erro_codigo',
    colunasExcluidas: ['hash_argumentos'],
    ordem: 'id',
  },
  { nome: 'mcp_concessoes_oauth', colunas: '*', ordem: 'id' },
  { nome: 'meus_dados_auditoria', colunas: '*', ordem: 'id' },
  { nome: 'stripe_eventos_processados', colunas: '*', ordem: 'event_id' },
  { nome: 'backup_administradores', colunas: '*', ordem: 'user_id' },
  { nome: 'backup_execucoes', colunas: '*', ordem: 'id' },
]

/** Data de hoje (YYYY-MM-DD) em São Paulo, não em UTC. */
export function hojeSaoPaulo(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora)
}

/** Domingo (dia da cópia semanal) para uma data ISO YYYY-MM-DD. */
export function ehDomingo(dataIso: string): boolean {
  const [ano, mes, dia] = dataIso.split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay() === 0
}

/** Caminho no bucket: diario/backup-AAAA-MM-DD.json (ou semanal/...). */
export function nomeArquivoBackup(tipo: 'diario' | 'semanal', dataIso: string): string {
  return `${tipo}/backup-${dataIso}.json`
}

const PADRAO_ARQUIVO = /^backup-(\d{4}-\d{2}-\d{2})\.json$/

/**
 * Dado os nomes de arquivo de uma pasta (diario/ ou semanal/), diz
 * quais apagar para guardar só os `manter` mais recentes. Arquivo com
 * nome fora do padrão nunca é apagado (não foi esta rotina que criou).
 */
export function selecionarArquivosParaPoda(nomes: string[], manter: number): string[] {
  const reconhecidos = nomes
    .filter((nome) => PADRAO_ARQUIVO.test(nome))
    .sort((a, b) => b.localeCompare(a)) // mais recente primeiro (data no nome)
  return reconhecidos.slice(Math.max(manter, 0))
}

export interface ResumoTabela {
  linhas: number
  colunasExcluidas?: string[]
}

export interface DocumentoBackup {
  versao: 1
  geradoEm: string
  origem: 'agendado' | 'manual'
  totalTabelas: number
  totalLinhas: number
  tabelas: Record<string, ResumoTabela>
  dados: Record<string, unknown[]>
}

/** Monta o documento completo (manifesto + dados) a partir das linhas lidas. */
export function montarDocumentoBackup(
  dados: Record<string, unknown[]>,
  origem: 'agendado' | 'manual',
  geradoEm: string,
): DocumentoBackup {
  const tabelas: Record<string, ResumoTabela> = {}
  let totalLinhas = 0
  for (const tabela of TABELAS_BACKUP) {
    const linhas = dados[tabela.nome] ?? []
    totalLinhas += linhas.length
    tabelas[tabela.nome] = {
      linhas: linhas.length,
      ...(tabela.colunasExcluidas ? { colunasExcluidas: tabela.colunasExcluidas } : {}),
    }
  }
  return {
    versao: 1,
    geradoEm,
    origem,
    totalTabelas: TABELAS_BACKUP.length,
    totalLinhas,
    tabelas,
    dados,
  }
}

// ---------------------------------------------------------------------------
// Handler (só roda no Deno do Supabase; nos testes este bloco não executa)
// ---------------------------------------------------------------------------

interface AmbienteDeno {
  env: { get(nome: string): string | undefined }
  serve: (handler: (req: Request) => Promise<Response>) => void
}

function segredosIguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diferenca = 0
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diferenca === 0
}

const deno = (globalThis as { Deno?: AmbienteDeno }).Deno

if (deno?.serve) {
  deno.serve(async (req: Request): Promise<Response> => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-backup-secret',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    }
    const responder = (status: number, corpo: Record<string, unknown>) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { 'Content-Type': 'application/json', ...cors },
      })

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return responder(405, { erro: 'use POST' })

    const urlSupabase = deno.env.get('SUPABASE_URL') ?? ''
    const chaveServico = deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const segredoCron = deno.env.get('BACKUP_CRON_SECRET') ?? ''
    if (!urlSupabase || !chaveServico) {
      return responder(500, { erro: 'configuração incompleta no servidor' })
    }
    const cabecalhosServico = {
      apikey: chaveServico,
      Authorization: `Bearer ${chaveServico}`,
    }

    let acao = 'executar'
    try {
      const corpo = (await req.json()) as { acao?: unknown }
      if (typeof corpo?.acao === 'string') acao = corpo.acao
    } catch {
      // Sem corpo = executar (é assim que o cron chama).
    }

    // Autenticação: segredo do cron OU login de administrador do backup.
    const segredoRecebido = req.headers.get('x-backup-secret') ?? ''
    const viaCron = Boolean(segredoCron) && segredosIguais(segredoRecebido, segredoCron)
    let viaAdmin = false
    if (!viaCron) {
      const autorizacao = req.headers.get('authorization') ?? ''
      const token = autorizacao.toLowerCase().startsWith('bearer ') ? autorizacao.slice(7) : ''
      if (token) {
        try {
          const respUsuario = await fetch(`${urlSupabase}/auth/v1/user`, {
            headers: { apikey: chaveServico, Authorization: `Bearer ${token}` },
          })
          if (respUsuario.ok) {
            const usuario = (await respUsuario.json()) as { id?: string }
            if (usuario.id) {
              const respAdmin = await fetch(
                `${urlSupabase}/rest/v1/backup_administradores?user_id=eq.${usuario.id}&select=user_id`,
                { headers: cabecalhosServico },
              )
              if (respAdmin.ok) {
                const linhas = (await respAdmin.json()) as unknown[]
                viaAdmin = linhas.length > 0
              }
            }
          }
        } catch {
          viaAdmin = false
        }
      }
    }
    if (!viaCron && !viaAdmin) return responder(401, { erro: 'não autorizado' })

    // --- Ação: baixar (só administrador; o cron não baixa nada) ---
    if (acao === 'baixar') {
      if (!viaAdmin) return responder(403, { erro: 'baixar exige login de administrador' })
      const respUltimo = await fetch(
        `${urlSupabase}/rest/v1/backup_execucoes?status=eq.sucesso&arquivo=not.is.null` +
          '&select=arquivo,executado_em&order=executado_em.desc&limit=1',
        { headers: cabecalhosServico },
      )
      if (!respUltimo.ok) return responder(502, { erro: 'não foi possível consultar o último backup' })
      const ultimos = (await respUltimo.json()) as { arquivo: string; executado_em: string }[]
      if (ultimos.length === 0) return responder(404, { erro: 'nenhum backup feito ainda' })
      const arquivo = ultimos[0].arquivo
      const respAssinatura = await fetch(
        `${urlSupabase}/storage/v1/object/sign/${BUCKET}/${arquivo}`,
        {
          method: 'POST',
          headers: { ...cabecalhosServico, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expiresIn: 300 }),
        },
      )
      if (!respAssinatura.ok) return responder(502, { erro: 'não foi possível assinar o download' })
      const assinatura = (await respAssinatura.json()) as { signedURL?: string }
      if (!assinatura.signedURL) return responder(502, { erro: 'não foi possível assinar o download' })
      return responder(200, {
        arquivo,
        executadoEm: ultimos[0].executado_em,
        url: `${urlSupabase}/storage/v1${assinatura.signedURL}`,
      })
    }

    if (acao !== 'executar') return responder(400, { erro: 'ação desconhecida' })

    // --- Ação: executar ---
    const origem: 'agendado' | 'manual' = viaCron ? 'agendado' : 'manual'
    const hoje = hojeSaoPaulo()
    const arquivoDiario = nomeArquivoBackup('diario', hoje)

    const registrarExecucao = async (registro: Record<string, unknown>) => {
      try {
        await fetch(`${urlSupabase}/rest/v1/backup_execucoes`, {
          method: 'POST',
          headers: { ...cabecalhosServico, 'Content-Type': 'application/json' },
          body: JSON.stringify(registro),
        })
      } catch {
        // Registrar é importante, mas não pode derrubar a resposta.
      }
    }

    try {
      // 1. Lê todas as tabelas, paginando de 1000 em 1000.
      const dados: Record<string, unknown[]> = {}
      for (const tabela of TABELAS_BACKUP) {
        const linhas: unknown[] = []
        for (let inicio = 0; ; inicio += 1000) {
          const resposta = await fetch(
            `${urlSupabase}/rest/v1/${tabela.nome}?select=${tabela.colunas}` +
              `&order=${tabela.ordem.split(',').map((c) => `${c}.asc`).join(',')}`,
            {
              headers: {
                ...cabecalhosServico,
                Range: `${inicio}-${inicio + 999}`,
                'Range-Unit': 'items',
              },
            },
          )
          if (!resposta.ok) throw new Error(`leitura de ${tabela.nome} falhou (${resposta.status})`)
          const pagina = (await resposta.json()) as unknown[]
          linhas.push(...pagina)
          if (pagina.length < 1000) break
        }
        dados[tabela.nome] = linhas
      }

      // 2. Monta o documento e sobe para o bucket privado.
      const documento = montarDocumentoBackup(dados, origem, new Date().toISOString())
      const conteudo = new TextEncoder().encode(JSON.stringify(documento))
      const arquivosGravados = [arquivoDiario]
      if (ehDomingo(hoje)) arquivosGravados.push(nomeArquivoBackup('semanal', hoje))

      for (const arquivo of arquivosGravados) {
        const subida = await fetch(`${urlSupabase}/storage/v1/object/${BUCKET}/${arquivo}`, {
          method: 'POST',
          headers: {
            ...cabecalhosServico,
            'Content-Type': 'application/json',
            'x-upsert': 'true',
          },
          body: conteudo as BodyInit,
        })
        if (!subida.ok) throw new Error(`upload de ${arquivo} falhou (${subida.status})`)
      }

      // 3. Poda: diários últimos 14, semanais últimos 8.
      let podados = 0
      for (const [pasta, manter] of [
        ['diario', RETENCAO_DIARIA],
        ['semanal', RETENCAO_SEMANAL],
      ] as const) {
        const listagem = await fetch(`${urlSupabase}/storage/v1/object/list/${BUCKET}`, {
          method: 'POST',
          headers: { ...cabecalhosServico, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefix: pasta, limit: 1000 }),
        })
        if (!listagem.ok) continue
        const objetos = (await listagem.json()) as { name: string }[]
        const paraApagar = selecionarArquivosParaPoda(
          objetos.map((o) => o.name),
          manter,
        ).map((nome) => `${pasta}/${nome}`)
        if (paraApagar.length === 0) continue
        const remocao = await fetch(`${urlSupabase}/storage/v1/object/${BUCKET}`, {
          method: 'DELETE',
          headers: { ...cabecalhosServico, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefixes: paraApagar }),
        })
        if (remocao.ok) podados += paraApagar.length
      }

      // 4. Registra a execução (é o que Configurações mostra).
      await registrarExecucao({
        origem,
        status: 'sucesso',
        arquivo: arquivoDiario,
        tamanho_bytes: conteudo.length,
        total_tabelas: documento.totalTabelas,
        total_linhas: documento.totalLinhas,
        tabelas: documento.tabelas,
      })

      return responder(200, {
        ok: true,
        origem,
        arquivo: arquivoDiario,
        arquivosGravados,
        tamanhoBytes: conteudo.length,
        totalTabelas: documento.totalTabelas,
        totalLinhas: documento.totalLinhas,
        podados,
      })
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : 'erro desconhecido'
      await registrarExecucao({ origem, status: 'erro', erro: mensagem.slice(0, 500) })
      return responder(500, { erro: 'o backup falhou; a falha ficou registrada' })
    }
  })
}
