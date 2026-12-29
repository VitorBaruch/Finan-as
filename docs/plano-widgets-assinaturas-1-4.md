# Plano detalhado — Widgets, assinaturas e caça-vazamentos (1.4.0)

Aprovado por Vitor em 29/12/2026: fazer tudo, completo e excepcional,
mantendo design bonito, UI/UX simples, modo simples, offline, demonstração
isolada, privacidade da família e nenhuma função removida. Este documento é
o plano vivo da frente: cada etapa é marcada conforme conclui, com evidência.

Base: demonstração 1.3.0 publicada (commit
`2336f31bf0ed0e4d6d2026a94b1468fafd89b0c4`, 859/859 testes). Trabalho local;
publicação web e APK acontecem depois, com aprovação do agente principal.

## Objetivo

Transformar o Finanças da Família em um app que também **descobre vazamentos**
e **responde sem abrir**: assinaturas/cobranças esquecidas, contas esperadas
do mês, central de cartões, pareamento entre contas próprias, revisão mensal
guiada e widgets Android nativos com privacidade. Sem inventar dado ausente,
sem mover dinheiro, sem cancelar nada externamente e sem prometer tempo real.

## Arquitetura

Princípio: cálculo puro em `src/domain/`, tela fina em `src/pages/` e
`src/components/`, snapshot mínimo para widget, decisão da pessoa gravada de
forma sincronizável sem migração quando possível.

### Módulos novos previstos

- `src/domain/assinaturas.ts` — detecção de recorrências reais sem cadastro,
  sinais (aumento, dormência, duplicidade parecida, trial, renovação anual,
  cobrança após cancelamento), custo mensal/anual, próxima cobrança provável,
  decisões e checklist de cancelamento honesto.
- `src/domain/contasEsperadas.ts` — progresso do mês, conta que não chegou,
  vencida, valor fora do normal, débito automático só com evidência e total
  comprometido até a próxima receita.
- `src/domain/centralCartoes.ts` — consolidação por cartão reutilizando
  `cartao.ts`, parceladas futuras, assinaturas por cartão e comprometimento.
- `src/domain/pareamentoContas.ts` — pares saída/entrada entre contas
  próprias, confiança, aprendizado e desfazer sem dupla contagem.
- `src/domain/cacaVazamentos.ts` — revisão mensal guiada agregando as frentes
  acima, categorias fora do padrão, parcelamentos acabando e economia
  potencial sem somar o mesmo real duas vezes.
- `src/domain/frescor.ts` — idade/fonte do dado (Pluggy, notificação
  provisória, manual), banco atrasado e pendências de categorização.
- `src/domain/widgetsSnapshot.ts` — retrato mínimo e versionado para widgets,
  com privacidade aplicada antes de sair do app.
- `src/nativo/widgets.ts` — ponte Capacitor para gravar snapshot, pedir
  atualização e ler estado de instalação/privacidade.
- `src/components/WidgetsCard.tsx` — configuração em Configurações, com
  busca/índice, explicação de instalação e modos de privacidade.
- Telas: `src/pages/Assinaturas.tsx`, evolução de `src/pages/Cartoes.tsx`,
  integração em Hoje/Vencimentos e revisão em rota própria ou seção guiada
  sem duplicar telas existentes.
- Android: providers/layouts/XML/Java em `android/app/src/main/`, plugin de
  snapshot, deep links `financasfamilia://abrir/...`, atalhos do app e Quick
  Settings tile quando seguro.

### Modelo de dados, sincronização e privacidade

- Preferir **sem migração Supabase**: decisões de assinatura/revisão e
  aprendizado de pareamento gravados em tags sincronizáveis dos lançamentos
  e/ou preferências sincronizadas já existentes, sempre reversíveis.
- Se algum estado não couber sem risco, documentar limite local explícito ou
  criar migração versionada **sem executar** em produção.
- Conta/lançamento privado nunca entra em widget, MCP, família ou consultor.
- Widget recebe só o snapshot já filtrado e com privacidade aplicada:
  completo, discreto ou oculto. Padrão seguro: discreto/sem valores até a
  pessoa escolher mostrar. Toque abre o app e respeita trava/biometria.
- Offline: cálculo local continua; snapshot guarda carimbo e fonte. Dado de
  notificação é marcado provisório até conciliar com Pluggy.
- Demonstração: seed fictício exercita todas as frentes com datas relativas;
  banco Dexie separado e nuvem desligada continuam valendo. Widget nunca
  mostra demo como se fosse dado real; ao entrar/sair da demo o snapshot é
  refeito ou limpo conforme o estado real.
- Começar do zero continua sem apagar regras/categorias/contas/ajustes.
  Nenhuma cobrança/lançamento é apagado sem confirmação específica.

## Frentes em ordem de dependência

### 0. Plano e inventário — em andamento

- [x] Plano detalhado criado antes de codar.
- [ ] Rotas antes registradas para comparar depois.
- [ ] Arquivos/donos por frente definidos para evitar conflito.

Aceite: plano versionado no projeto e atualizado a cada frente.

### 1. Domínio: assinaturas e cobranças esquecidas

Detectar por estabelecimento normalizado/CNPJ quando houver, cadência,
valor e conta/cartão; separar assinatura, academia, seguro, tag/pedágio,
clube/app/serviço e recorrência comum. Sinais e decisões completos do escopo.

Aceite/QA: testes de cadência mensal/anual, aumento, dormência, duplicidade,
trial, pós-cancelamento, centavos, sem dupla contagem e perguntas honestas.

### 2. Domínio: contas esperadas, cartões e frescor

Progresso do mês e conta faltante; central de cartões sem inventar limite;
frescor/fonte/atraso/pendências.

Aceite/QA: testes de mês virando, conta esperada atrasada, valor anormal,
débito automático só com evidência, cartão sem limite compartilhado e fatura
ausente honesta.

### 3. Domínio: pareamento entre contas próprias

Pares por valor/janela/contraparte/contas, confiança explicável, confirmação,
aprendizado, desfazer e integração com auto-Pix/revisão existentes.

Aceite/QA: testes de par certo, ambiguidade, mesmo valor de terceiros,
transferência fora de receita/despesa/acerto e saldo sem duplicar.

### 4. Telas e integração UX

Assinaturas, cartões, Hoje/Vencimentos discretos, caça-vazamentos guiada,
frescor onde importa, navegação/busca e modo simples. Hero primeiro, cards
extensos recolhíveis, ação diária fácil, estados vazio/cheio/erro.

Aceite/QA: visual mobile/desktop, acessibilidade básica, rotas preservadas,
nenhuma função removida e textos em português simples.

### 5. Widgets Android e snapshot

Doze widgets do escopo, tamanhos responsivos, visual coerente, deep links,
privacidade, carimbo/provisório, atualização ao abrir/sincronizar/alterar e
periódica segura quando viável. Atalhos/tile se seguros. iOS documentado fora.

Aceite/QA: revisão nativa, manifesto/permissões mínimas, snapshot sem dado
privado, modos de privacidade testados no domínio/ponte e pacote Antigravity
com checklist de aparelho. Sem afirmar validação no celular sem aparelho.

### 6. Demo, MCP e lembretes

Seed fictício completo; MCP leitura segura e escrita só confirmada; lembretes
significativos/opt-in reusando infraestrutura, sem prometer push fechado sem
Firebase.

Aceite/QA: demo entrar/sair/restaurar sem vazar, MCP respeita só-totais e
titular oculto, lembrete não duplica nem assusta.

### 7. Versão, docs, pacote e QA final

Subir para 1.4.0/versionCode 6 se tudo entrar; atualizar docs e pacote
Antigravity do APK completo; testes, lint, typecheck, build, QA visual e
rotas antes/depois. Remover `dist`/`node_modules` ao final se exigido.

Aceite/QA: números reais reportados, limites honestos e próximos passos de
publicação web/APK sem executar push/deploy.

## Riscos e limites

- Pluggy atualiza cerca de uma vez por dia: widget mostra carimbo, não finge
  tempo real. Notificação Android adianta, mas é provisória até conciliar.
- Uso de assinatura e posse de bem não são inferidos: o app pergunta.
- Cancelamento externo nunca é executado pelo app; só checklist/lembrete e
  verificação posterior da cobrança.
- Widget na tela inicial pode ser visto por terceiros: padrão discreto.
- Android pode atrasar atualização periódica por economia de bateria.
- Sem Firebase, push com app fechado continua pendente.
- iOS/WidgetKit fora desta entrega.

## Publicação e APK

Depois do QA local: agente principal publica snapshot UTF-8 na `main`,
confere deploy pelo conteúdo/bundle e só então manda o pacote Antigravity
para compilar APK 1.4.0/versionCode 6 da main completa, mesma assinatura,
instalando por cima, com checklist de widgets, privacidade, deep links,
offline, demonstração e sincronização sem duplicar.

## Estado da implementação (29/12/2026, local, não publicado)

- Frentes 1–7 implementadas localmente: domínio puro (assinaturas, contas
  esperadas, central de cartões, frescor, caça-vazamentos, pareamento),
  telas `/assinaturas` e `/caca-vazamentos`, central de cartões em
  `/cartoes`, contas esperadas/frescor em Hoje e Vencimentos, pareamento em
  Caça-vazamentos e Revisão de dados, 12 widgets Android + snapshot +
  ponte Capacitor + Configurações → Widgets, deep links de ação
  (voz/foto/boleto/ponto), demo com tag esquecida/duplicidade/conta
  faltante/Pix entre contas próprias, MCP `assinaturas` e
  `caca_vazamentos` (só leitura), lembretes locais opt-in (renovação anual,
  cobrança após cancelamento, revisão dia 1º).
- Rotas: 48 → 50 caminhos `path="..."` (novas: `assinaturas`,
  `caca-vazamentos`); nenhuma removida.
- Versão: 1.4.0 / versionCode 6 (`package.json`, `android/app/build.gradle`).
- QA local: 934/934 testes (85 arquivos), `tsc -b` limpo, build Vite OK,
  oxlint 0 erros (55 warnings pré-existentes no projeto). QA visual em
  navegador/aparelho e compilação do APK ficam para publicação/Antigravity
  — não afirmados aqui.
- Sem migração Supabase: decisões e pareamento por tags sincronizáveis;
  limite de cartão segue local ao aparelho (explícito na tela).
