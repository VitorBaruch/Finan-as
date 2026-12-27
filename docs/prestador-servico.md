# Modo prestador de serviço

Aba Serviços no Meu trabalho, visível para quem tem freelance ou ativa
"Sou prestador de serviço" — quem só usa ponto CLT não vê.

Mesma base do freelance, sem cadastro duplicado: serviço planejado é um
freelance não pago (a receber), feito é o mesmo registro pago. O livre
por dia enxerga uma vez só (receita virtual existente). Testes em
`src/domain/prestadorServico.test.ts` provam a não-duplicação.

Inclui: meta do mês em serviços pela diária média líquida real, preço
certo com material/deslocamento/imposto (MEI DAS rateado, carnê-leão
por alíquota) e comparação por líquido/hora, agenda com recorrência
semanal idempotente e encaixes livres, clientes (atraso, material,
líquido), mês fraco com reserva sugerida e orçamento copiável/WhatsApp.

Perfil e custos extras por serviço ficam neste aparelho (localStorage);
os serviços em si sincronizam como freelance. DAS padrão é editável.
