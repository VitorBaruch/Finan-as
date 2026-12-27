# Painel do consultor

Quem presta gestão financeira acompanha **várias famílias** pelo painel
`/consultor`, com consentimento de cada uma.

## Como o vínculo nasce (e morre)

1. O consultor, no painel, toca em **Convidar família → Enviar convite**
   e manda o **link** gerado (copiar, compartilhar ou WhatsApp com texto
   pronto). O código vai dentro do link: validade de 7 dias, uso único,
   revogável; no banco fica só o hash.
2. A família abre o link (`/#/convite-consultor/CODIGO`), vê quem
   convidou, escolhe o acesso — **só vê** (não altera nada, o banco
   barra) ou **pode ver e lançar** —, cria a conta ou entra, e o aceite
   acontece sozinho, sem digitar nada. Se precisar confirmar o e-mail,
   o convite fica guardado no aparelho e é aceito na volta. Quem
   recebeu só o código ainda pode digitar em **Configurações → Meu
   consultor**.
3. Só então o vínculo fica ativo e o consultor enxerga os dados daquela
   família (políticas RLS adicionais nas 8 tabelas; as regras de sempre
   não mudam para quem não tem consultor).
4. Qualquer lado pode **revogar**: o acesso corta na hora, pelo banco.

O consultor **não vira membro da família** — membro é único por pessoa
(esposa, mãe...). Consultor é um vínculo separado, um para cada família
atendida, por isso ele consegue atender muitas ao mesmo tempo.

## Isolamento

Os dados de cada família são lidos direto da nuvem para a ficha e
**nunca gravados no aparelho** do consultor (nada de misturar cliente
com os dados pessoais dele no Dexie). Tarefas, plano de ação, reuniões,
honorários, notas e marca vivem nas tabelas `consultor_*`, acessíveis
só pelas funções `consultor_*` do banco.

## Lançando pela ficha

Na ficha da família há a seção **Lançamentos da família** (lista do mais
recente para o mais antigo). Com acesso **pode lançar**, o consultor cria,
edita e exclui lançamentos dali mesmo, num formulário simples (descrição,
valor, tipo receita/despesa, data, categoria, conta e situação
realizado/previsto; excluir pede confirmação). A escrita vai direto para
a tabela `lancamentos` do Supabase com o `user_id` do dono
(`src/cloud/consultorLancamento.ts`) — nunca passa pelo Dexie pessoal do
consultor — e a ficha relê os dados da nuvem depois de salvar. Editar só
mexe nos campos do formulário (observação, titular, tags e divisão que já
estavam lá ficam intactos); transferência existente pode ser ajustada
mantendo tipo e conta de destino, mas criar transferência pela ficha não
é oferecido. Com acesso **só vê**, a lista aparece sem nenhum botão de
escrita e a escrita é barrada no cliente e pelo RLS no banco.

## O que a família vê

Em Configurações → Meu consultor: quem acompanha, com que acesso, o
plano combinado, as reuniões e as orientações marcadas como visíveis.
E o botão de cortar o acesso.

## Auditoria

Ações do consultor (convite, consentimento, revogação, salvar/excluir
tarefa/plano/reunião/honorário/nota) e qualquer escrita dele nos dados
da família (quando o acesso é "pode lançar") ficam registradas em
`consultor_auditoria`.

## Saúde da família (semáforo)

Calculada dos dados reais em `src/domain/consultorSaude.ts`: resultado
do mês, contas vencidas, fôlego em dias, endividamento, orçamento
estourado, fatura de cartão contra a renda, dados parados e metas
atrasadas viram pontuação 0–100, semáforo e alertas que alimentam a
fila de trabalho do consultor.

Migração: `supabase/migrations/20261225_consultor.sql` (aplicada em
25/12/2026, com backup antes em `backups/backup-2026-12-25-antes-consultor.json`).
As tabelas antigas `consultor_clientes/config/metas` ficaram intactas
como histórico; o painel novo não depende delas.
