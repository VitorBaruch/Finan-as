# Meu trabalho — melhorias da comparação com o app individual (27/12/2026)

Sem mudar cálculo: dezembro/2026 continua líquido R$ 772,52 com as extras
reais (21–23/12) e R$ 946,07 no cenário de 2h extras/dia, protegidos por
teste em `src/domain/pontoMelhorias.test.ts`.

1. **Batida rápida**: Meu trabalho abre na aba Hoje, direto no cartão de
   bater ponto com relógio grande e próxima batida óbvia. Deep link
   `/#/meu-trabalho?aba=hoje`, atalho "Bater ponto" no manifest do PWA
   (segurar o ícone do app) e card na tela Hoje de um toque.
2. **Abas internas** Hoje / Mês e pagamento / Ajustes (URL `?aba=mes|ajustes`).
   Freelance, meta, simulação, histórico e ferramentas ficam no Mês;
   empresas, ajustes, trazer dados e aviso ficam em Ajustes. Nada sumiu.
3. **Folgas/feriados tocáveis** no calendário dos ajustes, sem digitar data.
4. **Perguntas para o RH** geradas dos números reais (corte, extras × banco
   de horas, DSR, aumento por escrito, próximo pagamento, espelho do ponto),
   copiar/compartilhar, na aba Mês.
5. **Espelho do holerite** na conferência: linha a linha previsto × real com
   diferença por item e total aproveitável. Guardado neste aparelho junto da
   conferência (como a data de recebimento; não sincroniza ainda).
6. **Aviso de esquecimento** configurável (liga/desliga, tolerância em
   minutos) em Ajustes: notificação local ao abrir e a cada minuto com o app
   aberto, um aviso por batida por dia. Push com app fechado continua sendo o
   de vencimentos; ponto não tem push de servidor ainda.
7. **Banco de horas × extra paga** lado a lado na aba Mês, com líquido dos
   dois cenários e crédito de horas.
