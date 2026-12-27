# Casal e família

A antiga tela "Casal" virou **"Casal e família"** (menu, barra inferior,
busca Ctrl+K, ajuda de atalhos `G C` e apresentação). A rota continua
`/casal` para não quebrar link antigo, com `/casal-e-familia` como
apelido. O titular especial **"Casal"** nos dados não mudou: continua
sendo o gasto compartilhado, não uma pessoa.

## O que a tela mostra

1. **O combinado de vocês (modo de gestão)** — três jeitos, em linguagem
   simples, com a privacidade de cada um explicada na tela:
   - **Tudo junto**: um dinheiro só; o acerto vira conferência.
   - **Cada um com o seu, com acerto**: contas separadas, despesas da
     casa divididas e acerto no fim do mês.
   - **Híbrido, com conta da casa**: cada um coloca sua parte na conta
     comum; o resto continua individual.
   Escolher o modo ajusta o escopo do acerto (tudo × só compartilhado);
   o seletor de escopo continua livre depois.
2. **Acerto do mês** — o de sempre (`src/domain/divisaoCasal.ts`):
   quem transfere quanto, percentuais combinados, WhatsApp/copiar.
3. **O mês de cada um** — entrou, pagou no total, contas da casa que
   pagou, gasto só dela/dele e quanto colocou/tirou da conta da casa
   por transferência. Só realizado em conta de real.
4. **As contas da família** — agrupadas por titular, compartilhadas por
   último, com saldo (cartão negativo = fatura). Moeda estrangeira fica
   listada com o código, fora da soma em real.
5. **Quem é da família** — titulares (nome nos lançamentos) separados
   de membros (login que vê a família), com o card de convite/acesso
   reaproveitado das Configurações (`FamiliaCard`): relação livre,
   pode lançar ou só vê, convidar por código.

## Privacidade, sem promessa falsa

Quem está na família vê o que está lançado em comum, inclusive o gasto
marcado como individual — titular organiza, não esconde. A exceção é a
**conta privada** (Contas): ela e os lançamentos dela (origem ou
destino) só aparecem para o login que a marcou, nem o dono do espaço
vê o privado de outra pessoa, e consultor também não. Marcar/desmarcar
vale em cascata para os lançamentos que já existem; o banco fecha a
porta com `20261227_privacidade_lancamento_conta_privada.sql` (lançamento
de conta privada de outro não é lido nem escrito por ele, venha de onde
vier). Lançamento privado fica fora do acerto que a outra pessoa vê.
Cópia já baixada em outro aparelho some na próxima atualização dele
(recarregar ao focar/minuto), não no ato de marcar. O nível "só vê"
barra escrita no banco, não a leitura; remover alguém corta a nuvem na
hora e a cópia já baixada no aparelho dela é apagada na próxima
sincronização completa dela (marcador de dono em `sync.ts`: cópia de
outro espaço nunca sobe como dado próprio).

## Quem lança em nome de quem

Login e titular são coisas separadas: o acerto conta pelo titular do
lançamento (sem ele, o da conta; sem os dois, casa), não por quem
digitou. Quem pode lançar lança/edita/apaga em nome de qualquer
titular e não há registro de autor no lançamento — o combinado é lançar
na conta/titular de quem pagou. Os percentuais do acerto moram no
mesmo combinado sincronizado do modo (`casal-familia`), então os dois
aparelhos mostram o mesmo acerto; "só vê" não altera modo nem
percentual (tela desabilita e o banco barra).

## Onde o modo fica salvo

Dexie + `preferencias_usuario`, chave `casal-familia` (modo + percentuais)
(`src/cloud/preferenciasCasalFamilia.ts`), sincronizando como as
outras preferências; modo local funciona. Como o combinado é da
família, a migração `20261226_casal_familia_modo.sql` abre **só esta
chave** para membros verem e quem pode lançar alterar (as chaves
pessoais seguem só do dono). Ela ainda precisa ser aplicada, com
backup antes, junto da publicação; sem ela, o dono salva e sincroniza
normalmente e o membro vê o padrão (híbrido) no aparelho dele.

## Código

- `src/domain/casalFamilia.ts` — modos, contas por titular e resumo do
  mês por pessoa (puro, testado em `__tests__/casal-familia.test.ts`).
- `src/pages/nova/Casal.tsx` — a tela (nome do arquivo mantido).
- Quem pagou uma despesa é o dono da conta de onde saiu; sem dono na
  conta, o titular do lançamento; sem os dois, a conta da casa.
  Despesa da casa é a sem titular pessoa ou com divisão personalizada.
