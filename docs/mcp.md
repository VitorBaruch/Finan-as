# MCP — Conectar IA (Muse, Gemini, Claude)

Servidor MCP remoto do Finanças da Família, para a pessoa perguntar
conversando com a IA que já usa: “quanto posso gastar hoje?”, “quais
contas vencem essa semana?”, “lança Uber vinte reais”.

## Por que o Gemini recusava só o endereço (corrigido)

Gemini e Claude não aceitam chave colada na tela de servidor MCP: eles
esperam OAuth 2.1 com descoberta. Antes, `initialize` sem token
respondia 200, `tools/list` respondia 401 sem `WWW-Authenticate`, não
havia Protected Resource Metadata (RFC 9728) e o servidor OAuth do
Supabase Auth estava desligado (`OAuth server is disabled`). Resultado:
“Não foi possível se conectar a este servidor”.

## Desenho atual

- **Transporte**: Streamable HTTP stateless, JSON-RPC 2.0
  (`initialize`, `ping`, `tools/list`, `tools/call`), protocolos
  2025-11-25 / 2025-06-18 / 2025-03-26, Edge Function Supabase `mcp`.
- **Endereço**: `https://<projeto>.supabase.co/functions/v1/mcp`.
- **Descoberta**: sem token, toda chamada responde `401` com
  `WWW-Authenticate: Bearer resource_metadata="<endereço>/.well-known/oauth-protected-resource", scope="openid email"`.
  Esse GET devolve o PRM (RFC 9728): `resource` = endereço do MCP e
  `authorization_servers` = `https://<projeto>.supabase.co/auth/v1`.
  A raiz `/.well-known/...` do domínio Supabase não é nossa; por isso o
  ponteiro no cabeçalho é o caminho oficial.
- **Autorização**: Supabase Auth como servidor OAuth 2.1 — metadata
  RFC 8414/OIDC, registro dinâmico de cliente (RFC 7591, exigido pelo
  Gemini), PKCE S256, callbacks do Google e do Claude aceitos pelo
  registro dinâmico. A pessoa aprova em `/#/oauth/consent`
  (`src/pages/OAuthConsent.tsx`). Escopos do Supabase são só de
  identidade (`openid email`); o que a IA pode fazer é governado pelas
  ferramentas e pela confirmação de escrita, não pelo escopo.
- **Token**: a função valida emissor, papel `authenticated`, expiração
  e audiência, e confirma o usuário no Auth antes de ler qualquer dado.
  O Supabase ignora o `resource` (RFC 8707) e emite `aud=authenticated`.
- **Alternativa**: chave pessoal revogável `ffmcp_...` (hash SHA-256 em
  `mcp_chaves`) para clientes que aceitam cabeçalho personalizado.
- **Escopo por pessoa**: resolve a família e lê/escreve só nos dados do
  dono, respeitando `so_ver`. Auditoria em `mcp_auditoria`, sem conteúdo
  financeiro. Cálculo vem de `src/domain`, sem duplicar.
- **Anotações**: cada ferramenta declara `readOnlyHint`,
  `destructiveHint: false` e `openWorldHint: false` (o Gemini pede).

## Ferramentas

Leitura: `livre_por_dia`, `vencimentos`, `orcamento`, `folego`,
`dividas`, `casal_acerto`, `meu_trabalho_resumo`,
`investimentos_resumo`.

Escrita com confirmação explícita: `lancar_texto`, `marcar_pago`,
`bater_ponto`. Sem `confirmar=true`, só prévia. Nunca apagar, mover
dinheiro, pagar boleto ou recomendar investimento.

## Como conectar

- **Gemini/Claude**: colar só o endereço, sem chave. A IA abre o app,
  a pessoa entra e aprova.
- **Cliente com cabeçalho**: gerar chave em Configurações → Conectar IA
  e usar `Authorization: Bearer SUA_CHAVE`.

## Para ativar (o que falta, nesta ordem)

1. Publicar o site (tela de consentimento + instruções novas).
2. Republicar a Edge Function `mcp` com `verify_jwt` desligado
   (autenticação é OAuth/chave conferidos dentro dela).
3. No Supabase: Authentication → OAuth Server → ativar, Authorization
   Path `/#/oauth/consent` (o app usa HashRouter) e ativar Dynamic
   Client Registration. Conferir Site URL =
   `https://financas-da-familia-gules.vercel.app`.
4. Testar no Gemini e no Claude com conta real: colar endereço →
   login → aprovar → `tools/list` → “quanto posso gastar hoje?”.
   Registro dinâmico permite qualquer cliente se registrar; a proteção
   é a aprovação da pessoa na tela de consentimento.
