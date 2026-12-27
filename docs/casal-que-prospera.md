# Casal que prospera

Pesquisa de estratégias de casais (26/12/2026) virando acordo, decisão e
alocação na aba Casal e família, sem duplicar orçamento, acerto, metas ou
planejador de dívidas. Princípio: junto no comum, livre no individual.

- Constituição versionada com aceite dos dois; mudar cria versão nova.
- Rateio proporcional / meio a meio / sobra igual + estresse de renda zero.
- Dinheiro livre igual; parceiro vê só o total, detalhe nunca entra no app.
- Motor próximo real: essenciais → mini-reserva → match → dívida com CET
  acima do retorno seguro líquido + margem (parametrizado, taxas mudam) →
  reserva → proteção → metas → aposentadoria. Soma exata ao centavo.
- Reserva por cenário (perda de A/B/ambas/licença), proteção por
  necessidades, aposentadoria a dois com lacuna de INSS e PGBL por CPF
  (12% só na declaração completa; economia é diferimento).
- Reunião guiada de 20 min com pauta dos números, rodízio e ata; mapa de
  transparência/emergência sem senhas, visibilidade total ou detalhe;
  compra grande a duas chaves com espera escalonada (heurística rotulada).
- Pré-compromisso de aumento, compensação de cuidado, revisão anual fiscal
  (PGBL em dezembro, FGTS, FGC, LCI/LCA, beneficiários) e saída segura:
  exportar acordo/mapa, sair da família e excluir conta sem permissão do
  outro. Nunca bloquear um parceiro a pedido do outro.
- Sugestão de aula da Academia CFO pelo momento (dívida cara, reserva
  curta, rateio injusto, sem combinado): um card discreto, dispensável
  por 30 dias. As aulas vivem na Academia, nos dois modos.

Persistência: Dexie v17 `casalProsperar` + tabela `casal_prosperar`
(jsonb, PK (user_id,id), RLS dono+família, realtime), migração
`20261226_casal_prosperar.sql` aplicada com backup antes. Backup local e
automático incluem a tabela (função vale no próximo deploy dela).
Domínio puro em `src/domain/casalProsperar.ts` (35 testes); heurísticas
voltam rotuladas e nenhum ativo específico é recomendado.
