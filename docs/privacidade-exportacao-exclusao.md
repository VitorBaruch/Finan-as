# Privacidade: exportação no servidor + exclusão orquestrada (29/12/2026)

Implementação local, **sem publicação** nesta frente. Peças:

- Edge Function `supabase/functions/meus-dados/index.ts`
  (`supabase/config.toml`: `[functions.meus-dados] verify_jwt = true`).
- Migração `supabase/migrations/20261229_meus_dados_exportacao_exclusao.sql`
  (só a tabela de auditoria sem conteúdo `meus_dados_auditoria`).
- Cliente `src/cloud/meusDados.ts` + `src/components/MeusDadosCard.tsx`.
- Testes puros em `supabase/functions/meus-dados/index.test.ts` e
  `src/cloud/meusDados.test.ts` (fixtures fictícias; nenhuma exclusão real).

## Ordem de publicação (integração)

1. Backup e aplicar a migração da auditoria.
2. Deploy da função `meus-dados` preservando `verify_jwt = true`.
3. Publicar o cliente.
4. Alinhar Privacidade/Termos (frente de integração; este documento é a
   fonte do comportamento real).

A função **falha fechada (503)** enquanto a tabela de auditoria não
existir: inverter a ordem não exporta nem apaga sem auditoria/rate limit.
O caminho antigo (RPC `excluir_minha_conta` direto do cliente) deixa de
ser usado pela tela; a RPC continua existindo e é chamada pela função.

## Exportação completa gerada no servidor

`POST { acao: 'exportar' }` com o JWT do usuário. O gateway confere o JWT
(`verify_jwt = true`) e o handler valida de novo em `/auth/v1/user`.
Havendo authenticator verificado (consultado no admin API do Auth), a
sessão precisa estar **aal2**; sem fator, aal1 basta.

Conteúdo (JSON versionado `formato: financas-da-familia/meus-dados`,
`versao: 1`, com `exportado_em`, `completo`, `contagens`, `total_linhas`):

- `usuario`: id, e-mail, datas da conta, provedores, se há MFA, nome.
- `familia`: vínculo, acesso e membros (nome/relação/acesso; **sem
  e-mail dos outros**).
- `dados_familia`: espaço que a pessoa pode ver (`user_id` = dono da
  família; sem família, ela mesma) — categorias, contas, recorrentes,
  lançamentos, orçamentos, metas, regras, patrimônio, titulares,
  mesclas, casal/planejador/avançado, limpezas, empresas de trabalho.
  **Privado de outra pessoa fica fora**: conta/lançamento com
  `privado_de` alheio, lançamento em conta privada alheia (mesmo legado
  com `privado_de` nulo) e recorrente/meta apontando para ela. O privado
  da própria pessoa entra.
- `dados_pessoais` (sempre `user_id` de quem pede): preferências, ponto,
  freelances, ajustes, pagamentos, **aceites próprios**, assinatura
  (sem ids do Stripe), aparelhos de push (sem endpoint/chaves), chaves
  MCP só metadados (**sem hash, sem prefixo**) e auditoria MCP, e a
  auditoria de exportação/exclusão da própria pessoa. Também entram o
  histórico em que ela é parte: `familia_transferencias` (de/para ela) e
  `consultor_auditoria` (como consultor ou como dono dos dados), com
  allowlist de colunas e `detalhe`/`linhas_migradas` sanitizados —
  linha de terceiros, em que ela não é parte, nunca sai.
- `banco_conectado`: **somente as conexões próprias** (`user_id` de quem
  pede) — credencial só metadados (titular/ativa/datas; o segredo do
  Vault nunca sai), conexões, contas (número mascarado), transações,
  investimentos/movimentos, faturas, empréstimos e sincronizações.
- `academia` do espaço familiar e `consultor`: vínculos dos dois lados
  (**sem `codigo_hash`**) e registros do próprio consultor. Dados de
  cliente atendido pelo consultor **não** entram: não são dados de quem
  pede. Idem convites de família/consultor: código/hash nunca sai.

Defesa em profundidade: lista explícita de colunas permitidas por tabela
+ sanitização recursiva que remove qualquer chave `*_hash`, `*secret*`,
`*token*`, `*senha*`, `*password*`, endpoint/auth de push, ids do Stripe
etc., inclusive dentro de jsonb livre (preferências/detalhes).

Paginação de 1000 linhas por tabela e teto de 500 mil linhas por
exportação. Se o teto cortar algo, `completo: false` e `truncado_em`
nomeiam as tabelas — nunca finge completo. Rate limit pela auditoria:
cooldown de 60s e no máximo 10 exportações/hora por usuário. A tentativa
é registrada antes da leitura (vale também em chamadas paralelas).

No cliente, o download é via blob (`meus-dados-financas-da-familia-
AAAA-MM-DD.json`). A exportação local deste aparelho e a planilha
continuam existindo, com rótulos separados na tela. Na demonstração,
nada disso roda: o card fictício continua isolado, sem cliente Supabase.

## Exclusão de conta orquestrada

Tela exige: aviso para exportar antes, **senha atual**, digitar
**EXCLUIR** e checkbox. A senha é conferida num cliente Supabase isolado
(`signInWithPassword`, `persistSession: false`) que **não substitui a
sessão do app**; só o token fresco dessa conferência vai para a função.
A senha nunca chega à função nem é logada.

Servidor (`POST { acao: 'excluir-conta', ... }`), sem confiar só no
cliente:

1. JWT validado no Auth + MFA aal2 se houver authenticator verificado.
2. Confirmação `EXCLUIR` + `entendi` no corpo.
3. Reautenticação: token de reauth validado no Auth, do **mesmo**
   usuário, emitido há no máximo 5 minutos e com método `password` no
   `amr`. Essa sessão temporária é revogada (`logout?scope=local`) logo
   após a conferência. Token igual ao da sessão principal é recusado.
4. Rate limit: no máximo 10 tentativas/hora (auditoria). A tentativa é
   registrada antes de qualquer destruição.
5. **Pluggy primeiro**: lista as conexões do usuário
   (`banco_conexoes.user_id` + itemIds da credencial), lê a credencial do
   Vault pela RPC `banco_ler_credencial` (service_role), autentica na
   Pluggy (`POST /auth`) e faz `DELETE /items/{id}` em cada item.
   404 conta como já excluído (retry idempotente). Conexão registrada
   sem credencial no Vault também é etapa pendente.
6. Se a Pluggy não confirmar, **a conta não é apagada**: responde
   `409 { codigo: 'pluggy_pendente', etapa: 'pluggy' }`. A tela mostra o
   aviso e só permite seguir com checkbox explícito adicional de que a
   pessoa revoga no Passport/banco (`seguirSemPluggy`), registrado na
   auditoria. Nunca apaga silenciosamente com a conexão viva.
7. Revoga as chaves MCP e as concessões OAuth locais do usuário
   (`mcp_chaves`/`mcp_concessoes_oauth`, se a tabela já existir) e recusa
   pedidos de escrita pendentes, como defesa em profundidade na janela
   até a cascata. Concessões e pedidos também entram na exportação como
   metadados próprios, sem hash.
8. Chama a RPC `excluir_minha_conta` **com o JWT do usuário** (o
   `auth.uid()` dentro dela é quem pede, nunca um id do corpo): apaga
   privado do membro, credencial do Vault, vínculos/família e todas as
   tabelas `user_id`, preserva aceites anonimizados e remove
   `auth.users` — sessões e concessões OAuth do Supabase Auth caem junto.
9. Auditoria final anonimizada (`user_id` nulo) com contagens: itens
   Pluggy excluídos/pendentes, chaves revogadas, se seguiu sem Pluggy.
   Sem e-mail, itemId, conteúdo ou segredo.

Retry é seguro em qualquer ponto: item já excluído na Pluggy responde
404; falha na cascata depois da Pluggy devolve erro pedindo repetir, sem
fingir sucesso; nenhum passo aceita id de outro usuário (tudo é escopado
pelo `user_id` do JWT validado). Depois do sucesso, o cliente limpa os
dados do aparelho e sai, como antes.

## Riscos e limites conhecidos

- **Assinatura paga**: excluir a conta não cancela assinatura no Stripe
  (frente Stripe fora deste escopo). Se houver cobrança ativa, a
  integração precisa decidir cancelar antes/ao excluir e dizer isso na
  tela/Privacidade.
- **Cópias de segurança** do servidor saem no ciclo de retenção (a tela
  já avisa); aceites e auditoria de exclusão permanecem anonimizados.
- **Exportação grande** volta num JSON único via `functions.invoke`;
  contas muito grandes podem esbarrar no teto de 500 mil linhas (marcado
  `completo: false`) ou em limites de memória/tempo da função. Se isso
  aparecer na prática, o próximo passo é arquivo temporário com link
  assinado de curta duração — fora desta frente.
- **Coluna nova no banco** não entra na exportação até ser adicionada à
  lista de colunas permitidas da função (proposital: nada novo vaza por
  padrão; o preço é manter a lista).
- **MFA**: a conferência usa fatores do admin API do Auth; se ele não
  responder, vale a lista de `/auth/v1/user` e o `aal` do JWT. Conta com
  MFA em sessão aal1 recebe `mfa_necessario` e precisa confirmar o
  código antes (fluxo já existente no login/Segurança).
- **Reauth**: quem entra só por provedor social/OAuth e não tem senha
  não consegue excluir por esta tela; precisaria definir senha antes.
  Registrar na Privacidade/suporte se esse caso existir.
- A função usa `service_role` para ler (fura RLS): todo filtro é manual
  e escopado pelo JWT validado. Qualquer tabela nova com dado do usuário
  precisa ser adicionada aqui conscientemente, com o mesmo cuidado de
  privado alheio.

## Validação feita nesta frente

- Testes puros (sem rede, sem dado real): sanitização/hash/endpoint,
  privado alheio (incl. legado por conta), montagem/versionamento,
  MFA aal2, reautenticação (usuário/método/idade), rate limit e a
  orquestração (ordem Pluggy → MCP → cascata, falha Pluggy sem apagar,
  confirmação explícita, retry de cascata, sem banco conectado).
- Nenhuma exclusão real, nenhum deploy, nenhuma migração aplicada.
