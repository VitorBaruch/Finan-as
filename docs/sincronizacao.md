# Sincronização com a nuvem (Supabase)

## Como funciona

O app é **local-first**: as telas leem e escrevem no Dexie (IndexedDB do
navegador). Sem login — ou sem as variáveis `VITE_SUPABASE_URL` /
`VITE_SUPABASE_ANON_KEY` — ele funciona 100% local, como sempre funcionou.

Ao entrar com e-mail e senha (Supabase Auth), acontece a sincronização
inicial (`src/cloud/sync.ts`):

1. Baixa as 8 tabelas principais do usuário: `categorias`, `contas`,
   `recorrentes`, `lancamentos`, `orcamentos`, `metas`,
   `regras_categorizacao`, `itens_patrimoniais` (nessa ordem, por causa das
   chaves estrangeiras).
2. Mescla com o que já existe no aparelho (regras abaixo).
3. A partir daí, cada criar/editar/excluir nessas tabelas é enfileirado e
   enviado como `upsert`/`delete` para o Supabase, em ordem, sem travar a
   tela. O estado (sincronizando / sincronizado / erro) aparece no rodapé do
   menu.

Ao sair da conta, a sincronização para e a **cópia financeira local é
apagada** (sessão, autorização offline e dados do Dexie), com aviso se
houver alterações ainda não sincronizadas. Ver `docs/offline-seguro.md`.

## IDs

As tabelas remotas usam `id bigint` sem valor padrão e chave primária só no
`id`: o desenho original já era o cliente enviar o mesmo id numérico do
Dexie. Mantemos isso — **id local = id remoto**, sem tabela de
correspondência, e as referências (`categoria_id`, `conta_id` etc.) valem
nos dois lados.

⚠️ Consequência: ids são globais entre usuários. Se um segundo usuário
criar uma categoria com `id=1`, colide com a do primeiro. Para o uso atual
(um usuário real) não é problema. **Antes de abrir para outros usuários**,
migrar a chave primária para `(user_id, id)` (e as FKs junto) ou para UUID.

## Conflitos (regras da mescla inicial)

- Linha com o mesmo id nos dois lados: **a da nuvem vence**.
- Linha só na nuvem: entra no aparelho.
- Linha só local: sobe para a nuvem — exceto categorias/contas quando a
  nuvem já tem dados e nada local as referencia: nesse caso são o seed de um
  navegador novo e são descartadas para não duplicar o plano de contas.
- Depois da mescla, vale o último que escreveu: editar o mesmo lançamento
  em dois aparelhos ao mesmo tempo faz o segundo envio sobrescrever o
  primeiro. Não há `updated_at` nas tabelas para detectar conflito fino.

Exclusões propagam: apagar no app apaga na nuvem. Apagar uma conta na nuvem
apaga em cascata os lançamentos dela (FK `ON DELETE CASCADE`) — o mesmo
cuidado que já existia no banco.

## O que NÃO sincroniza (por enquanto)

Anexos (arquivos), cotações, auditoria local, Academia CFO, diagnóstico,
simulações e painel do consultor continuam só no aparelho. As tabelas
correspondentes existem no Supabase, mas ficaram fora desta reconstrução
para priorizar o uso diário: lançamentos, contas a pagar, orçamento e
importação.

## Segurança

- Só a chave **anon/publishable** vai no cliente (`.env.local` / variáveis da
  Vercel). Ela é pública por desenho; quem protege é o RLS
  (`auth.uid() = user_id` nas tabelas).
- `service_role` e segredos do Stripe nunca entram no front-end.
- Planos/limites (30 lançamentos/mês no básico etc.) continuam impostos por
  gatilhos no banco; um erro de limite aparece como "Erro de sincronização"
  no rodapé do menu.

## Antes de publicar com segurança

1. Definir `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no ambiente de
   produção (Vercel) — sem isso o build publicado fica em modo local.
2. Testar o login com a conta real num deploy de preview, conferindo se os
   dados de set–nov/2026 baixam e se uma edição de teste sobe.
3. Fazer backup do banco (export) antes do primeiro login em produção.
4. Versionar o esquema do Supabase (migrações) no repositório — hoje ele só
   existe no painel.
5. Se for abrir para outros usuários: resolver a colisão de ids acima,
   política de privacidade/LGPD, exclusão de conta e plano pago do Supabase
   (o gratuito pausa por inatividade).

## Referência órfã (23503) — reparo autocurativo

Desde 25/12/2026 (erro `regras_categorizacao_categoria_id_fkey` no
aparelho do Vitor): antes de cada upsert, `src/cloud/reparo.ts` valida
as FKs da linha. Alvo que existe no aparelho sobe antes (sem sobrescrever
se já existe na nuvem); cópia seed religa para o equivalente já na nuvem;
alvo sumido: regra seed religa/recria a categoria padrão da palavra-chave,
regra desconhecida órfã é descartada só localmente, lançamento e demais
ganham categoria/conta de fallback visível ("A classificar"/"Conta a
classificar"), referência opcional é anulada. Se mesmo assim vier 23503,
o reparo roda forçado e tenta de novo — não fica erro vermelho permanente
nem exige limpar dados. Cada ajuste fica registrado (`lerAjustesSync`,
console e rodapé da conta).

## Começar do zero — marca de limpeza (26/12/2026)

Apagar dados financeiros só no servidor não basta: o Dexie do aparelho
reenviaria as linhas antigas como "só locais". A tabela
`conta_limpezas` guarda a marca (`limpeza_em`) por dono dos dados. No
login/sync (`verificarEAplicarLimpeza` em `sync.ts`), marca mais nova
que a aplicada no aparelho apaga localmente os dados financeiros
antigos antes de mesclar/subir, e a marca aplicada fica no
localStorage por dono. Linha criada depois da marca sobrevive: a que
está no servidor volta no download; a criada no aparelho com esta
versão tem carimbo `criadoEmLocal` (hook de criação) e é preservada.

Escopo fechado (`src/cloud/limpeza.ts`): só `lancamentos`,
`recorrentes`, `orcamentos`, `metas`, `itens_patrimoniais`. Regra do
Vitor: regras de categorização, categorias, contas e ajustes nunca são
apagados pela limpeza — estrutura só sai manualmente, uma a uma. Há
teste cobrindo a sobrevivência da estrutura. O card "Começar do zero"
em Configurações executa a limpeza no servidor + marca para os outros
aparelhos. Aparelho com versão antiga do app (sem a marca) ainda pode
reenviar dados locais ao abrir — atualizar/recarregar antes de usar.

## Empresas, titulares, mescla e preferências (26/12/2026)

- `titulares` + `titular_migracoes`: ver `docs/titulares-e-contas.md`
  (renomear/excluir sem ressuscitar nome antigo).
- `conta_mesclas`: duplicada mesclada não volta pelo Dexie.
- `empresas_trabalho`: histórico de empresas do Meu trabalho, cada uma
  com os próprios ajustes; `ponto_registros.empresa_id` e
  `ponto_pagamentos.empresa_id` vinculam o dia/pagamento. Só a empresa
  atual alimenta receita prevista; `ajustes_trabalho` é o espelho dela.
- `preferencias_usuario`: chave/valor do dono (avisos de segurança).


## Atualização 2026-12-28: outbox durável e offline seguro

A fila de envio deixou de ser só memória: criar/editar/excluir grava uma
operação na tabela `syncOutbox` do Dexie (coalescência por linha, ordem
das referências, exclusões na ordem inversa, retry com backoff ao
reconectar/focar/retomar, idempotente por `(user_id, id)`). No sync
inicial, a outbox sobe **antes** do download; se não drenar, o download
espera. Linha com operação pendente nunca é sobrescrita nem apagada pelo
download/tempo real. Conflito: edição offline sobe por último ao
reconectar e vence (última escrita vence). Família só-ver não enfileira.
Autorização offline de 30 dias, MFA, logout/revogação/expiração e telas
de nuvem com retrato datado estão em `docs/offline-seguro.md`.
