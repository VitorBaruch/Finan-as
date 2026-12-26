# Apresentação e primeiros passos (onboarding)

Apresentação de boas-vindas completa, na identidade Colorido com a
logo casa-coração, linguagem simples. Antes disto não havia
onboarding de tela: só a tabela antiga `perfil_onboarding` no banco
(sem uso no cliente, preservada como histórico).

## Roteiro (9 telas, pulável)

1. Boas-vindas — a casa cuidada como empresa boa, sem complicar.
2. As quatro perguntas (Hoje, Vencimentos, Orçamento, Casal) com
   mini-exemplos visuais rotulados "Exemplo".
3. Como os dados entram: banco conectado só leitura, importar
   extrato, foto do caderno, lançamento por texto — com segurança.
4. Família junta em tempo real e divisão do casal.
5. Relatórios em linguagem simples (resultado do mês, fluxo,
   balanço, fôlego inclusive com contas +25%).
6. Meu trabalho: ponto, extras, holerite, freelance, salário.
7. Academia CFO nos dois modos (seus números / aprender do zero).
8. Painel do consultor para quem presta serviço.
9. Configuração inicial guiada e opcional (abaixo).

Progresso em barrinhas clicáveis, voltar/avançar com botões embaixo
(safe-area), arrastar no celular, setas/Esc no teclado, "Pular
apresentação" sempre visível. Quem pula retoma da tela em que parou.

## Quem vê, quem não vê

- **Conta nova/sem dados:** aparece sozinha, mas só depois do sync
  inicial concluir com sucesso (logado) — antes disso não dá para
  saber se a conta é nova. Modo local avalia no aparelho.
- **Quem já usa (dados reais): nunca é interrompido**, mesmo sem
  nunca ter visto. Seed (contas/categorias padrão) não conta como
  dado real; lançamento, meta, ponto ou freelance contam.
- **Rever quando quiser:** Configurações → "Ver apresentação",
  checklist da tela Hoje, ou busca rápida (Ctrl+K).

## Primeiros passos (checklist)

Seis passos, todos puláveis um a um: nome/titular principal,
convidar família, trazer movimentos (banco/importar), ativar
avisos, primeira conta a pagar, uma meta. Titular, conta a pagar e
meta têm formulário rápido dentro da própria apresentação; família
e banco levam para Configurações; avisos ativam no aparelho.

O checklist fica na tela Hoje até tudo resolver ou a pessoa
dispensar — e só aparece para quem passou pela apresentação. Passo
feito de verdade (titular principal existe, meta existe, push
ativo…) se marca sozinho; marca manual cobre o que o app não
enxerga (ex.: avisos ativados em outro aparelho).

## Estado

`preferencias_usuario`, chave `apresentacao` (mesma tabela dos
avisos de segurança, RLS só do dono): situação nova/vista/pulada,
tela atual, passos marcados/pulados, checklist dispensado.
Sincroniza por usuário — ver/pular num aparelho vale nos outros.
Modo local guarda no Dexie e sobe no login. Sem migração nova.

Lógica pura e testada em `src/domain/apresentacao.ts`
(`__tests__/apresentacao.test.ts`); tela em
`src/components/Apresentacao.tsx`, checklist em
`src/components/PrimeirosPassosCard.tsx`.
