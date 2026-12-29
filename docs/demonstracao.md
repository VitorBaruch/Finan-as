# Demonstração com família fictícia

Aprovada por Vitor em 29/12/2026: **Configurações → “Ver demonstração”**
(também pela busca de Configurações: “demonstração”, “demo”, “família
fictícia”, “testar o app”). Serve para mostrar o aplicativo cheio — inclusive
em vídeo/story — sem expor dado real e sem criar conta teste na nuvem.

## Como funciona

- Entrar não pede senha nem internet (depois de o app estar instalado/aberto
  uma vez, funciona offline). A tela recarrega já na família fictícia, com a
  faixa discreta **“Demonstração — família fictícia”** e botão **Sair**.
- Dentro da demonstração, Configurações mostra **“Sair da demonstração”** e
  **“Restaurar demonstração”** (recomeça só os dados fictícios, com
  confirmação). Edições feitas na demo ficam guardadas no banco dela até
  restaurar.
- Sair volta exatamente ao estado anterior: mesma rota, mesmas preferências,
  mesma sessão. Nada da demo é sincronizado.

## Isolamento (arquitetura)

1. **Banco Dexie separado, escolhido antes da abertura**: real
   `financas-familiares`, demonstração `financas-familiares-demonstracao`
   (`src/demonstracao/modo.ts` + `src/db/db.ts`). A flag
   `financas-familia:demonstracao:ativa` é lida antes de banco e nuvem.
2. **Nuvem desligada na demo**: `src/cloud/supabaseClient.ts` devolve
   `supabase = null` e `nuvemConfigurada = false`; AuthContext bloqueia
   entrar/cadastrar/recuperar/sincronizar/sair da conta. Sem cliente, sync,
   outbox, família, banco conectado, consultor, backup automático, IA e MCP
   não têm como chamar rede — as telas mostram retrato fictício rotulado
   (`src/demonstracao/retrato.ts`), sem credencial, token ou botão externo.
3. **Preferências**: ao entrar, as chaves não protegidas do `localStorage`
   são guardadas num snapshot e trocadas por preferências fictícias; ao sair,
   o snapshot é restaurado. Chaves protegidas nunca são copiadas, apagadas ou
   restauradas: sessão Supabase (`sb-*`), autorização offline, dono dos dados,
   biometria, token FCM, hash da senha do consultor, convite/aceite pendentes
   e marcas de migração/limpeza/sync. Se gravar o snapshot falhar, a demo não
   entra.
4. **Ações externas desligadas ou rotuladas na demo**: backup/planilha/
   importar extrato/apagar tudo, PDF/CSV/compartilhar/WhatsApp, microfone,
   foto/OCR e câmera de boleto (texto digitado continua), convite real,
   OAuth/IA, push e leitura de notificação bancária. Texto copiado leva o
   prefixo “Demonstração — família fictícia”.
5. Entrar, sair e restaurar **recarregam o app**, para nenhum estado em
   memória atravessar a fronteira (vale também no Android/Capacitor).

## Família fictícia

Marina e Rafael vinculados como casal (55% / 45%), Theo e Luna como titulares
(sem login de menor; acerto só entre os dois adultos). Datas relativas ao dia
atual: 6 meses de histórico, mês atual e próximos vencimentos.

- 11 contas (casa, Marina, Rafael, cartão com limite/fechamento/vencimento,
  reserva, viagem, entrada do carro, investimentos, carteira e cofrinhos),
  saldos plausíveis que fecham por construção.
- 426 lançamentos na data de referência (29/12/2026), todos categorizados:
  salários dos dois, freelance/serviço, recorrentes, parceladas no cartão,
  orçamento por categoria, gastos dos filhos, acerto do casal e uma vencida
  pequena explicável.
- 20 categorias, 50 regras de categorização, 15 orçamentos, 18 recorrentes.
- Metas de reserva, viagem e carro; investimentos manuais (R$ 1.500) +
  retrato fictício do “Banco Exemplo” (R$ 2.100) = R$ 3.600, sem dupla
  contagem; patrimônio, financiamento, empréstimo, crediário e planejador.
- Meu trabalho com empresa fictícia, ponto, extras, freelance e próximos
  pagamentos; Academia com progresso; Casal que prospera com combinado;
  DRE, fluxo, balanço e fôlego coerentes.

## Limites honestos

- A demonstração é um retrato fictício local: banco, família, consultor,
  backup e IA mostrados nela **não são conexões reais**.
- O banco da demo continua no aparelho depois de sair (para reabrir rápido e
  preservar edições até restaurar); ele nunca é enviado à nuvem.
- No app instalado, a demonstração só chega no próximo APK (1.3.0,
  versionCode 5) compilado a partir da `main`.
