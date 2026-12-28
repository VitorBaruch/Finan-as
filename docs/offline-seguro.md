# Acesso offline seguro (app instalado e PWA)

Frente de 2026-12-28. Problema: no app do celular, sem internet, o token
expirava, o refresh falhava e a tela caía no login (ou em "Carregando…"),
mesmo com todos os dados já guardados no aparelho. Além disso, a fila de
sincronização era só memória: edição/exclusão offline podia se perder ao
fechar o app ou ser sobrescrita pelo download ao reconectar.

## Como ficou

Depois de **entrar uma vez com internet, concluir o MFA quando houver e
sincronizar**, o app abre direto nos dados locais sem internet — Hoje,
Vencimentos, Orçamento, Casal e família (dados já baixados), Lançamentos,
Contas, Meu trabalho/ponto e relatórios locais. Login, cadastro e
recuperação de senha continuam exigindo internet.

### Autorização offline (`src/cloud/offline.ts`)

- Guardada no armazenamento seguro do aparelho (Android Keystore
  AES-256-GCM no nativo, via `SecureStorage`; `localStorage` na web).
- Conteúdo mínimo: usuário, e-mail, dono dos dados, retrato da
  família/acesso, nível de MFA já concluído (`sem-mfa`/`aal2`), última
  autenticação online, última sincronização e expiração.
  **Nenhuma senha é guardada.** Não é uma sessão nova e não vale no
  servidor.
- **Validade: 30 dias** desde a última autenticação/sincronização online
  bem-sucedida. Cada sincronização online renova.
- **MFA pendente nunca é contornado**: sessão `aal1` com authenticator
  ativo não sincroniza, não libera a conta e apaga a autorização antiga
  do mesmo usuário até o código ser confirmado. Sem leitura do nível
  (AAL), nenhuma autorização nova é criada (fail closed).
- **Expiração, logout, revogação detectada ao reconectar e troca de
  usuário** apagam sessão guardada, autorização e a cópia financeira
  local (todas as tabelas do Dexie, incluindo outbox e retratos de
  nuvem). O modo local genérico não expõe dado sincronizado depois
  disso: a tela de login mostra o motivo e usar sem conta exige escolha
  nova, já sem a cópia antiga.
- Logout com alterações ainda não sincronizadas avisa quantas seriam
  perdidas e só sai após confirmação.
- **Ações sensíveis exigem internet e sessão real**: senha/e-mail/MFA,
  conectar/desconectar/sincronizar banco, convite/acesso de família e
  consultor, exportar/excluir conta, chaves de IA (MCP), backup no
  servidor e começar do zero. A trava mora em
  `exigirOnlineParaAcaoSensivel` e nas telas (botões desativados com
  aviso).
- O refresh automático do Supabase foi desligado
  (`autoRefreshToken: false`): a renovação é manual, só com rede, para a
  falha de refresh offline não apagar a sessão guardada.

### Outbox durável (`src/cloud/outbox.ts`, Dexie v18)

- Tabela `syncOutbox` no Dexie: toda criação/edição/exclusão local de
  tabela sincronizada vira operação gravada **antes** de tentar a rede.
  Sobrevive fechar o app.
- Coalescência por linha (editar dez vezes = uma operação; excluir
  depois de editar = exclusão; recriar = upsert), mantendo a posição.
- Ordem: upserts na ordem das referências (`ORDEM_TABELAS`), exclusões
  na ordem inversa. Para na primeira falha, com retry/backoff
  (5s, 15s, 45s, 2min, teto 5min) ao reconectar, focar ou retomar.
- Idempotente: upsert/delete por `(user_id, id)`; repetir não duplica.
- **Conflito documentado**: se outro aparelho editou a mesma linha
  enquanto este estava offline, a edição offline sobe por último ao
  reconectar e **vence** (última escrita vence). O download e o tempo
  real **nunca sobrescrevem nem apagam** linha com operação pendente
  neste aparelho; se a outbox não drenar, o download espera.
- Família **só-ver não enfileira escrita** (nem offline); o RLS continua
  barrando no servidor.
- A tela mostra, discreto: sem internet, última sincronização e quantas
  alterações aguardam. Sucesso limpa o aviso.
- Limite residual: o hook do Dexie grava a operação no `onsuccess`, de
  forma assíncrona — não é transação atômica com a escrita original.
  Fechar o app no instante exato entre a escrita e a gravação da
  operação ainda pode perder aquela alteração específica (janela de
  milissegundos). Linha excluída em outro aparelho enquanto este estava
  fechado pode ressuscitar no sync inicial se ainda existir localmente
  sem pendência (limitação anterior da mescla, sem `updated_at`).

### Telas de nuvem offline

Banco conectado/Pluggy, investimentos do banco, família, consultor,
backup automático e chaves de IA guardam o **último retrato com data**
(tabela `cacheNuvem`, por usuário/dono, sem segredo — chave de IA em
claro nunca é guardada) e mostram "último retrato de …, pode ter mudado,
não é o saldo de agora". Sem retrato, aviso claro de indisponível
offline. Cotações usam o valor já guardado com data e entrada manual; o
botão online desativa sem rede. Nada inventa saldo atual sem sync.

### Abertura sem dependência externa

- Google Fonts removido (`index.html`, CSS e CSP): fontes do sistema,
  sem aumentar o APK. Tema Rock usa condensada do sistema.
- OCR (foto do caderno/ponto): a foto é lida no aparelho e não sai dele;
  só a **primeira** leitura baixa o leitor em português (internet uma
  vez), depois lê offline do cache. Sem leitor baixado e sem internet,
  escrever/colar o texto funciona igual (botão "Escrever o texto sem
  foto").
- Voz: o reconhecimento do navegador (Chrome) precisa de internet; a
  tela avisa antes e digitar o mesmo texto funciona sem internet.

### Trava do aparelho e Android

- Biometria/PIN continua **opt-in** (ativar exige confirmar; desativar
  também), ao abrir e ao voltar de segundo plano após 60s. Offline
  nunca contorna a trava ativada. Se a credencial sumir do aparelho, a
  tela explica e oferece desativar a trava (remover a credencial já
  exige desbloquear o Android) para não virar bloqueio permanente — a
  conta continua exigindo sessão/autorização válida.
- Recomendação na tela (Configurações → Uso sem internet e Segurança do
  aparelho): ativar a trava, porque o app abre offline com dados
  guardados.
- `allowBackup=false`, `usesCleartextTraffic=false`,
  `android:debuggable="false"` explícitos. Privacidade em recentes no
  Android 13+ com `setRecentsScreenshotEnabled(false)` — sem
  `FLAG_SECURE`, para não bloquear captura/compartilhamento legítimo.
- **Honestidade sobre o Dexie**: os dados financeiros ficam na área
  privada do app (sandbox Android + criptografia do aparelho), mas
  **não são cifrados campo a campo**. Sessão e autorização offline ficam
  cifradas no Keystore. Aparelho desbloqueado na mão de outra pessoa, ou
  com root, não é barreira absoluta.

### Configurações

Card recolhível **Uso sem internet** (grupo Conta e segurança, entra na
busca/índice): estado da rede, última sincronização, alterações
aguardando, validade até quando, trava do aparelho, botão Sincronizar
agora (com rede) e a explicação de segurança acima, em linguagem
simples. Modo simples preservado; nenhuma função removida.

## Testes

`src/cloud/offline.test.ts` (token expirado offline, MFA pendente,
expiração, troca de usuário, registro adulterado, logout com/sem
pendências, ação sensível), `src/cloud/outbox.test.ts` (coalescência,
ordem/referências, reinício, edição/exclusão offline, reconexão sem
duplicar, backoff, conflito última-escrita-vence, só-ver) e
`src/components/EstadoOffline.test.tsx` (tela de nuvem offline com/sem
retrato). Validação em aparelho real (modo avião) fica no pacote do
Antigravity: `~/workspace/financas-familia/antigravity/OFFLINE-SEGURO-APK.md`.

Sem migração Supabase: a solução é local (Dexie v18 acrescenta
`syncOutbox` e `cacheNuvem`; nenhuma tabela existente muda).
