# Titulares editáveis e mescla de contas (26/12/2026)

## Titulares

Onde edita: **Configurações → Titulares** (a tela Contas aponta para lá).

- Cadastro de pessoas da casa (`titulares`, sincroniza, RLS de família):
  nome + **principal** (um por casa). O principal é o titular padrão
  de conta nova e da conexão do banco (Pluggy).
- **Renomear** migra contas, lançamentos, recorrentes, divisão
  personalizada, percentuais do casal, visão e a conexão do banco.
- **Excluir** pede destino: mover para outro titular ou deixar sem
  titular. Lançamento nunca é apagado junto.
- **Casal** é o titular especial do gasto compartilhado (sem titular
  conta como Casal). Não pode ser cadastrado, renomeado, excluído nem
  principal — e não entra na lista de pessoas do acerto.
- Nome que só existe nos dados (sem cadastro) aparece na lista com
  contagem e pode ser cadastrado, renomeado ou excluído do mesmo jeito.

### Anti-ressurreição

Renomear/excluir grava uma **migração** (`titular_migracoes`,
de → para; para nulo = sem titular) no servidor antes de mexer no
aparelho. O sync aplica as migrações nas linhas locais antes de
mesclar/subir e resolve o nome em toda linha que sobe, desce ou chega
em tempo real. Aparelho com o nome antigo no Dexie não ressuscita o
nome errado. Cadeias (A→B, B→C) resolvem até o fim; ciclo para no
último nome válido.

Correção feita nos dados do Vitor: "Vitor" → "Vitor Baruch"
(principal), Nicole cadastrada. Nenhuma conta/lançamento apagado.

## Mescla de contas duplicadas

Onde: **Contas → Mesclar em outra conta** (em cada conta).

- Lançamentos, recorrentes e metas da duplicada passam para a conta
  que fica; o saldo inicial soma **uma vez**; a conexão Pluggy passa a
  apontar para a conta que fica; a duplicada some.
- Marca `conta_mesclas` (de_id → para_id) no servidor: o sync aplica
  antes da mescla, reescreve referência à duplicada em linha que
  sobe/desce/tempo real e nunca sobe a duplicada de novo. Nos outros
  aparelhos o saldo **não** soma de novo (o somado desce da nuvem).

Mescla feita: MeuPluggy (29) → Nubank (12), titular Vitor Baruch,
saldo inicial 0,64, 229 lançamentos na Nubank, total preservado.

## Banco conectado (Pluggy)

O titular da conexão vem do **principal configurado** (resolvido pelas
migrações), nunca cria nome divergente. A Edge Function
`banco-conectado` resolve titular e conta mesclada ao sincronizar.
