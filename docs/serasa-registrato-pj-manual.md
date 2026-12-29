# Serasa, Registrato e PJ/MEI manual (versão segura)

## O que é

- **Serasa e Registrato (`/credito-oficial`)**: a pessoa baixa o relatório
  oficial no canal oficial (site/app da Serasa; Registrato no site do Banco
  Central) e traz **PDF, foto/print, texto colado ou informação manual**.
  A leitura é no aparelho (PDF sem biblioteca nova; foto pelo OCR local já
  existente), com **prévia editável e confirmação**.
- **Fechamento PJ/MEI manual** (dentro de Meu trabalho → prestador): perfil
  da empresa, receitas, custos, impostos, DAS, retirada/pró-labore e sobra
  na empresa, separados da casa. Sem Open Finance comercial.

## O que nunca acontece

- O app **não pede senha** da Serasa/Registrato, não acessa essas contas,
  não faz scraping e não chama endpoint privado.
- **CPF/CNPJ/e-mail/telefone são removidos** do texto antes da leitura e
  nunca são guardados. O arquivo (PDF/foto) também não é guardado nem
  enviado a servidor. PJ não pede CNPJ.
- Retrato de crédito é **posição/alerta**: importar não cria lançamento,
  não mexe em saldo e não duplica dívida. A prévia concilia cada item com
  as dívidas que o app já acompanha (cartão, parcelada, vencida, manual,
  patrimônio) e com retratos anteriores; dívida já acompanhada nasce
  desmarcada, dívida que continua do retrato anterior continua marcada
  para não sumir da posição. Serasa + Registrato da mesma dívida contam
  uma vez na posição.
- Fechamento PJ não cria lançamento. Linha "já contada na casa" (freelance
  já registrado, retirada já lançada) entra no resultado da empresa sem
  somar de novo no orçamento da casa.

## Privacidade e persistência

- Cada retrato tem **titular** e visibilidade; o padrão é **privado**
  (só o login que importou). Privado falha fechado para outro login.
- Persistência reusa `preferencias_usuario` (Dexie + sincronização
  existente), chaves `credito-oficial-v1` e `pj-mei-manual-v1`. **Nenhuma
  tabela nova, nenhuma migração.** No banco, essa tabela é só do dono
  (RLS `user_id = auth.uid()`), então família e consultor não leem retrato
  privado.
- Limite honesto: retrato marcado "família" aparece nesta conta/aparelho;
  ele **não viaja** para o aparelho de outra pessoa. Compartilhar entre
  aparelhos exigiria tabela própria com `privado_de` + RLS de família
  (migração auditada à parte, não aplicada aqui).
- Demonstração: retrato e fechamento fictícios no banco isolado da demo;
  na demo, importar retrato real é bloqueado na confirmação.

## Limites de leitura

- PDF escaneado/protegido por senha ou com fonte exótica pode não ser
  lido; foto ruim idem. Nesses casos a tela oferece colar o texto ou
  informar à mão, sem fingir leitura.
- Score/dívidas são o retrato da data do relatório, não tempo real.
  Registrato pode levar semanas para refletir pagamento.
- O app não afirma valor oficial de DAS nem limite do MEI: são valores
  informados pela pessoa, com alerta de conferir com contador perto do
  limite informado.
- Tetos de segurança: 60 retratos, 200 itens por retrato, 72 meses de
  fechamento PJ.

## Arquivos

- `src/domain/creditoOficial.ts` — parser, sanitização, conciliação,
  posição, histórico de score, privacidade, normalização.
- `src/domain/pdfTexto.ts` — extração de texto de PDF no aparelho.
- `src/domain/pjMeiManual.ts` — fechamento mensal e acumulado do ano.
- `src/cloud/creditoOficial.ts` — persistência em `preferencias_usuario`.
- `src/pages/CreditoOficial.tsx` — tela Serasa/Registrato.
- `src/components/PjMeiManualCard.tsx` — fechamento PJ no prestador.
- Testes: `src/domain/__tests__/credito-oficial.test.ts`.
