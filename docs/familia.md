# Família: todo mundo vendo os mesmos gastos, ao mesmo tempo

Esposa, mãe, filho ou qualquer pessoa entra com **login próprio** e vê/lança
nos **mesmos dados** — contas, lançamentos, orçamento, metas,
recorrentes, titulares, ponto/empresas, plano de dívidas e o combinado
do casal (modo + percentuais). Preferências pessoais não compartilham.
Exceção: **conta privada** e os lançamentos dela só aparecem para o
login que a marcou (ver docs/casal-e-familia.md). Na tela, em Casal e
família e em Configurações → **Minha família**, com a explicação
completa de como funciona para os dois.

## Como a pessoa entra (ex.: a Nicole)

1. Vitor, logado, abre Casal e família (ou Configurações) → Minha
   família → preenche nome (Nicole), quem é (esposa — campo livre, com
   sugestões), o que ela pode fazer (**ver e lançar** ou **só ver**) e
   toca em **Enviar convite**. O app gera o **link do convite**
   (`/#/convite/K7QX-4MNP`, vale 7 dias, uso único, revogável) com
   botões de copiar, compartilhar e WhatsApp com texto pronto.
2. Nicole abre o link, vê quem convidou e o acesso, **cria a conta
   dela** (e-mail e senha dela) ou entra — e o convite é aceito
   sozinho, sem digitar nada. Se precisar confirmar o e-mail, o
   convite fica guardado no aparelho dela e o aceite acontece quando
   ela voltar e entrar. Quem recebeu só o código ainda pode digitar em
   Configurações → Minha família → "Recebeu um convite?".
3. Pronto: os dados da família baixam para o aparelho dela e, daí em
   diante, o que um lança aparece para o outro em segundos.

## Desenho (o mínimo seguro)

- **Dados continuam com o dono.** As 8 tabelas sincronizadas guardam
  `user_id` de quem criou a família. Membro não tem cópia: lê e escreve
  nas linhas do dono, autorizado por políticas RLS **adicionais**
  (`Familia ve os dados`, `Familia que pode lancar insere/edita/exclui`).
  As políticas antigas (`auth.uid() = user_id`) não foram tocadas; quem
  não tem família funciona exatamente como antes.
- **Acesso por membro:** `dono` (administra convites e membros),
  `pode_lancar` (vê e escreve) e `so_ver` (só lê — **o banco barra a
  escrita**, não é só a tela; o cliente nem tenta enviar). O dono muda o
  acesso ou remove a pessoa na tela; membro pode sair sozinho. O dono
  não sai nem é removido (apagar a família inteira ficou fora).
- **Uma família por pessoa** (`unique` em `familia_membros.user_id`):
  simples de entender e sem vazamento entre famílias.
- **Convite:** código de 8 caracteres sem confundíveis (sem 0/O, 1/I/L),
  gerado no aparelho com `crypto.getRandomValues`. No banco fica só o
  **SHA-256** do código, com validade de 7 dias e uso único; gerar outro
  cancela o anterior. Um convite ativo por vez.
- **Tabelas novas** (`familias`, `familia_membros`, `familia_convites`)
  têm RLS ligado, sem política e sem grant para o cliente: tudo passa
  pelas funções `familia_minha/criar_convite/entrar/atualizar_membro/
  remover_membro/cancelar_convite` (security definer, `search_path`
  fixo, execute só para `authenticated`).
- **Chave primária (user_id, id)** nas 8 tabelas (migração
  `20261225_pk_user_id_id.sql`): cada dono tem seu espaço de ids, então
  o id do Dexie continua igual ao remoto sem colidir entre usuários.
  FKs viraram compostas `(user_id, x_id)`, com `ON DELETE SET NULL
  (coluna)` onde era `SET NULL`. A migração também reparou 14 regras de
  categorização duplicadas que apontavam para categoria de outro dono
  (resto da colisão antiga) e aborta se sobrar referência cruzada.
- **Remover/sair** corta o acesso à nuvem na hora (RLS); a cópia já
  baixada no aparelho da pessoa é apagada na próxima sincronização
  completa dela e nunca sobe como dado próprio (marcador
  `financas:dono-dos-dados` + `deveLimparCopiaLocal`). O dono não sai
  nem é removido e não há transferência de dono.
- **Tempo real:** as tabelas sincronizadas entraram na publicação
  `supabase_realtime`; o cliente assina filtrando `user_id = dono` e
  aplica no Dexie. O Realtime confere o RLS de cada assinante. Reserva:
  recarregar ao focar a aba e a cada minuto, com indicador
  "atualizado agora há pouco" na tela da família. Exclusões propagam
  (a PK inclui `user_id`, então o evento de DELETE carrega o filtro).

## Cliente (`src/cloud/familia.ts`, `sync.ts`, `components/FamiliaCard.tsx`)

- Ao logar, o sync pergunta a família (`familia_minha`); se houver,
  baixa/envia com o `user_id` do dono. Se a chamada falhar (servidor
  antigo), cai para uso individual — nada quebra.
- Convidado que já tinha dados neste aparelho: seed de
  categorias/contas/regras é fundido por nome (como já era); linha
  própria com id igual ao de uma linha da família, mas conteúdo
  diferente, ganha id novo e sobe como linha nova — nada some em
  silêncio. Mesmo assim, a tela recomenda entrar na família **antes**
  de lançar.
- Em família, linha nova nasce com id alto baseado no relógio, para
  dois aparelhos criando ao mesmo tempo não pegarem o mesmo id.
- `so_ver`: baixa tudo, não envia nada; a tela avisa que lançamento
  feito naquele aparelho não vai para a família. Limite conhecido:
  não há trava de edição nas outras telas — o lançamento fica só local
  e é sobrescrito na próxima atualização.

## Publicação e rollback

- **App e banco sobem juntos:** o upsert novo usa
  `onConflict: 'user_id,id'`; app antigo em aba aberta mostra erro de
  sincronização até recarregar (dado local não se perde, reenvia depois).
- Rollback do banco: caminho inverso das duas migrações, viável
  enquanto não existirem ids repetidos entre donos diferentes. Backup
  de antes: `backups/backup-2026-12-25-antes-145.json` (fora do repo).
- Conflito de edição simultânea continua "último que escreve vence"
  (sem `updated_at`), como já era entre aparelhos do mesmo usuário.
