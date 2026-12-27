# MCP — Conectar IA (Muse, Gemini, Claude)

Servidor MCP remoto do Finanças da Família, para a pessoa perguntar
conversando com a IA que já usa: “quanto posso gastar hoje?”, “quais
contas vencem essa semana?”, “lança Uber vinte reais”.

## Desenho

- **Transporte**: Streamable HTTP stateless, JSON-RPC 2.0
  (`initialize`, `ping`, `tools/list`, `tools/call`), Edge Function
  Supabase `mcp` em `supabase/functions/mcp/index.ts`.
- **Endereço**: `https://<projeto>.supabase.co/functions/v1/mcp`
  (a tela Configurações → Conectar IA mostra o endereço pronto).
- **Autenticação**: chave pessoal revogável `ffmcp_...`, gerada em
  Configurações → Conectar IA, enviada como
  `Authorization: Bearer SUA_CHAVE`. No banco (`mcp_chaves`) fica só o
  SHA-256; a chave em claro aparece uma única vez.
- **Escopo por pessoa**: a chave pertence a um usuário; o servidor
  resolve a família dele e lê/escreve só nos dados do dono da família,
  respeitando o acesso do membro (`so_ver` não escreve). Outra família
  nunca aparece.
- **Auditoria**: cada chamada vira linha em `mcp_auditoria`
  (ferramenta, sucesso, detalhe curto), visível na tela. Sem conteúdo
  financeiro no registro.
- **Cálculo sem duplicar**: as ferramentas importam `src/domain`
  (livre por dia, fôlego, orçamento, dívidas, acerto, ponto,
  investimentos, parse de texto) — o mesmo motor do app.

## Ferramentas

Leitura: `livre_por_dia`, `vencimentos`, `orcamento`, `folego`,
`dividas`, `casal_acerto`, `meu_trabalho_resumo`,
`investimentos_resumo`.

Escrita com confirmação explícita: `lancar_texto`, `marcar_pago`,
`bater_ponto`. Sem `confirmar=true`, a ferramenta devolve só a prévia
(`precisa_confirmacao`) e nada é gravado; a IA mostra a prévia e só
repete a chamada depois que a pessoa aprova. Chave só-leitura e membro
`só ver` são barrados no servidor.

Nunca: apagar, mover dinheiro, pagar boleto, recomendar investimento.
Estimativas são rotuladas como estimativa de planejamento.

## Como conectar

1. Configurações → Conectar IA → gerar chave e copiar.
2. Na IA, adicionar servidor MCP remoto com o endereço acima e o
   cabeçalho `Authorization: Bearer SUA_CHAVE` (a tela tem botão de
   copiar a configuração pronta em JSON).
3. Perguntar: “quanto posso gastar hoje?”

## Para ativar (pendências de publicação)

1. Publicar a Edge Function `mcp` no Supabase com `verify_jwt`
   desligado (a autenticação é a chave pessoal conferida dentro dela;
   mesmo desenho de `banco-conectado`). Secrets `SUPABASE_URL` e
   `SUPABASE_SERVICE_ROLE_KEY` são injetados pelo Supabase.
2. A migração `20261227_mcp_chaves.sql` já foi aplicada e verificada
   (RLS ligado nas duas tabelas).
3. Testar com uma chave real em cada cliente (Muse, Gemini, Claude):
   alguns clientes exigem OAuth em vez de chave fixa — nesses, a chave
   entra como cabeçalho personalizado quando o cliente permite; OAuth
   completo é evolução futura, não promessa atual.
4. Publicar o site para a tela Conectar IA aparecer em produção.
