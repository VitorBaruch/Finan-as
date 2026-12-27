# Apresentação, tour e primeiros passos (onboarding v2)

Visual aprovado mantido (Colorido, logo casa-coração, barrinhas,
pular sempre visível, botões embaixo). O que mudou: quem entra
aprende a mexer, sem maratona. A apresentação automática aparece
para todo usuário que nunca viu/concluiu — inclusive quem entra por
convite numa família que já tem dados (os dados são da família, a
pessoa é nova). Só não interrompe quem já concluiu ou pulou; esse
estado é por usuário e sincroniza, valendo em aparelho novo.

## Roteiro por perfil (8–10 telas)

Tela 2 pergunta quem vai usar: **sozinho** (8 telas, sem família nem
consultor), **casal/família** (9) ou **consultor** (10). Agrupado:
boas-vindas, perfil, quatro perguntas, dados que entram sozinhos
(banco só leitura, extrato, foto do caderno/ponto, texto,
categorização que aprende, exportar/excluir), casal e família +
Casal que prospera, dívidas e simulador de quitação,
relatórios + Meu trabalho, Academia, consultor (só perfil
consultor) e configuração guiada. Pular sempre visível, retoma de
onde parou, arrastar/setas/Esc como antes.

## Tour guiado nas telas reais

Opcional, nunca abre sozinho: convite na tela final da apresentação,
no checklist, em Configurações e na busca rápida (Ctrl+K). Navega de
verdade (Hoje, botão +, Vencimentos, Orçamento, Casal e família,
Planejador de Dívidas, Academia, Configurações — sozinho pula o
casal), destaca o elemento (`data-tour`), cartão embaixo no celular,
próximo/voltar, sair quando quiser e retomar de onde parou. Estado
no mesmo `preferencias_usuario` chave `apresentacao`.

## Ajuda da tela sem poluir

Nada de faixa no topo: o card de destaque (hero) de cada aba é a
primeira coisa ao abrir. A ajuda mora num botão "?" discreto ao lado
do título da tela; tocar abre uma folha (embaixo no celular) com o
que a tela é, o primeiro passo e o link do passeio guiado. Quem está
chegando vê um pulso único no "?" na primeira visita a cada tela;
quem já usava o app não recebe pulso, mas o "?" está sempre lá.

## Primeiros passos e aprender fazendo

Checklist só na tela Hoje, depois do hero, recolhível e recolhido
por padrão (progresso e próximo passo numa linha). Filtrado por
perfil, agora com tour, dívidas/simulação,
combinado do casal, primeira missão da Academia e onde ficam os
dados (exportar/excluir), além dos seis originais. Passo feito de
verdade se marca sozinho (inclusive tour, plano de dívidas,
combinado e Academia começada). A tela final traz missões curtas
(2–5 min) ligadas às telas e à Academia.

Lógica pura em `src/domain/apresentacao.ts` (testada); telas em
`Apresentacao.tsx`, `TourGuiado.tsx`, `AjudaContextual.tsx`,
`PrimeirosPassosCard.tsx`. Sem migração nova.
