# Pacote Play Store — textos e declarações

Preparado em 27/12/2026 a partir do que o app realmente faz.
Nada foi publicado e nenhuma conta de loja foi criada.
**Decisão do dono (29/12/2026): loja fica para depois, sem previsão.**
Este pacote é material guardado, não promessa de publicação próxima;
não há aplicativo para iPhone.

## Identidade

- Nome: **Finanças da Família**
- Pacote Android: `com.vitorbaruch.financasfamilia`
- Categoria sugerida: Finanças
- Ícone: `loja/icone-512.png` (512×512, logo casa-coração)
- Gráfico de destaque: `loja/grafico-destaque-1024x500.png` (1024×500)
- Telas de celular: `loja/telas/01` a `08` (780×1688, capturas reais do app
  com família fictícia Marina/Rafael; nenhum dado real do dono)

## Descrição curta (até 80 caracteres)

> Quanto pode gastar hoje, contas, orçamento e família num lugar só.

(68 caracteres.)

## Descrição longa (pt-BR)

Sua casa sabe quanto pode gastar hoje?

O Finanças da Família junta o dinheiro da casa num lugar só e responde, em
português claro: quanto dá para gastar hoje sem quebrar o mês, o que vence e
ainda não foi pago, se o orçamento está vivo ou já estourou, e como o casal e
a família cuidam do dinheiro juntos.

O que tem dentro:

• **Livre por dia** — saldo, receitas previstas, contas e fatura de cartão no
caminho viram um número por dia, com a conta aberta.
• **Vencimentos** — vencida não some; pagar recalcula o livre na hora.
• **Orçamento vivo** — limite, gasto, contratado e folga projetada por categoria.
• **Casal e família** — combinado de vocês, rateio proporcional, acerto do mês
e convite por link para cada um ver no próprio aparelho, em tempo real.
• **Lançar sem sofrimento** — falando ("Uber vinte reais"), por texto, foto do
caderno ou do cartão de ponto, extrato OFX/CSV ou banco conectado somente
leitura pelo Open Finance, com categorização que aprende a sua loja.
• **Meu trabalho** — ponto, horas extras, holerite conferido, freelance e
prestador de serviço com preço sugerido pelos seus custos.
• **Dívidas e quitação** — plano mês a mês, ordem de ataque e a conta de
quitar antes contra guardar rendendo.
• **Relatórios sem nome difícil** — resultado do mês, fluxo, balanço, fôlego
para atravessar 30 dias e o que acontece se as contas subirem.
• **Academia** — aprender com os números da sua casa ou do zero.
• **Consultor** — painel para quem acompanha várias famílias, sempre com
consentimento revogável de cada família.

Privacidade, sem letra miúda: sem conta, tudo fica só no seu aparelho. Com
conta, sincroniza para você acessar de outros aparelhos — só você, quem você
convidar para a família e um consultor que você aceitar enxergam. Não vendemos
dados e não usamos suas informações para publicidade. Exportar e excluir a
conta ficam dentro do app, em Configurações.

Importante: este app é uma ferramenta de organização e educação financeira.
Ele não é banco, não movimenta o seu dinheiro, não guarda senha de banco e não
recomenda onde investir. Estimativas (livre por dia, fôlego, dívidas,
aposentadoria, impostos) são planejamento com premissas visíveis — confira
antes de decidir. Banco conectado é opcional, somente leitura e só das suas
próprias contas, pelo Pluggy Passport/Open Finance, revogável quando quiser.

Para maiores de 18 anos.

## Declaração de segurança de dados (Data safety)

Preencher no Play Console exatamente assim, conferindo de novo no dia do envio
se algo tiver mudado no app:

**Coleta dados?** Sim, quando a pessoa cria conta ou usa recursos conectados.
Sem conta (modo local), os registros ficam só no aparelho e não são coletados.

**Compartilha dados?** Com processadores necessários ao serviço e com pessoas
que a própria pessoa convida (família/consultor). Não vende dados. Sem
publicidade nem rastreadores de anúncio.

| Tipo de dado | Coletado | Compartilhado | Obrigatório/opcional | Para quê |
|---|---|---|---|---|
| E-mail | Sim | Supabase (login), serviço de e-mail transacional | Obrigatório só para conta na nuvem | Conta, confirmação, recuperação de senha, avisos de segurança |
| Nome (titulares/membros, como a pessoa digita) | Sim | Supabase; família/consultor convidados | Opcional | Identificar de quem é cada conta/gasto e membros |
| Informações financeiras (contas, saldos, lançamentos, cartão, dívidas, orçamento, metas, investimentos, ponto/salário, freelance) | Sim | Supabase; Pluggy quando a pessoa conecta o banco; família/consultor convidados | Necessário para o funcionamento com conta; banco conectado é opcional | Organizar, calcular, sincronizar e mostrar para quem foi autorizado |
| Credencial do Pluggy Passport colada pela pessoa | Sim, em cofre no servidor | Pluggy | Opcional | Ler as próprias contas em somente leitura; nunca senha de banco |
| Áudio do microfone (lançamento por voz) | Processado na hora | Serviço de reconhecimento de voz do navegador/sistema (no Chrome, Google) | Opcional, só ao tocar no microfone | Transformar fala em lançamento; o app não grava nem guarda áudio |
| Fotos (caderno/cartão de ponto) | Não sai do aparelho | Não | Opcional | Leitura OCR no aparelho; só vira lançamento o que a pessoa aprovar |
| Identificadores técnicos (IP, horário de acesso, inscrição de notificação push) | Sim, pelos provedores | Supabase, Vercel | Automático com conta/avisos | Segurança, funcionamento e entrega de avisos |
| Atividade no app (aceites de termos/consentimento, trilha de auditoria, preferências) | Sim | Supabase | Automático com conta | Prova de aceite, segurança e sincronizar preferências |
| Notificações bancárias lidas no aparelho (Android) | Sim, só dos bancos marcados pela pessoa | Não sai do aparelho até a pessoa confirmar o lançamento | Opcional, desligado por padrão | Adiantar lançamento de Pix/compra; nunca lê mensageiros |
| Resumos financeiros enviados a IA escolhida pela pessoa (MCP) | Sim, quando ela conecta | Provedor de IA escolhido (ex.: Google/Gemini, Anthropic/Claude) | Opcional | Conversar com as próprias finanças; OAuth nasce só leitura e escrita só executa com pedido aprovado no app |
| Token de notificação push (FCM/Web Push) | Sim | Google/Firebase ou serviço de push do navegador | Opcional | Avisos de vencimento, que podem mostrar descrição e valor |
| Consulta de câmbio | Não envia dado financeiro | Frankfurter (serviço público de cotação) | Automático ao abrir moedas | Converter valores em outra moeda |

- **Criptografia em trânsito:** sim (HTTPS).
- **Exclusão de dados:** sim, dentro do app em Configurações → Meus dados →
  excluir conta (pede a senha de novo e o código do authenticator, se houver;
  tenta desconectar o banco na Pluggy e apaga login e dados sincronizados em
  cascata; backups do servidor saem no ciclo de retenção de até cerca de dois
  meses; registros de aceite/transferência de família podem ser mantidos
  anonimizados para comprovação, sem lançamentos). Página pública sem login:
  `/#/excluir-conta`. Canal alternativo: e-mail do responsável publicado na
  Política de Privacidade.
- **Exportação de dados:** sim, em Configurações → Meus dados, incluindo a
  exportação completa gerada no servidor (sem senhas/tokens/credenciais).
- **Família:** quem criou pode transferir a propriedade para outro membro no
  app; os dados da família passam para a conta de quem recebe.
- **Localização, contatos, saúde, histórico de navegação:** não coleta.
- **Mensagens:** não lê conversas. No Android, com permissão expressa da
  pessoa, lê apenas notificações dos bancos que ela marcar (ver tabela);
  mensageiros são bloqueados antes de qualquer leitura.
- **Dados de pagamento:** não coleta hoje (uso gratuito, cobrança desligada;
  nenhum checkout ativo e nenhum cartão pedido).

## Conta de teste para o revisor

Não usar a conta pessoal do dono. Antes de enviar para revisão:

1. Criar uma conta exclusiva de revisão (e-mail próprio, senha forte guardada
   no cofre de senhas, nunca neste repositório).
2. Aceitar os termos, concluir ou pular a apresentação e lançar dados
   fictícios suficientes para ver Hoje, Vencimentos, Orçamento e Casal e
   família funcionando.
3. **Não** conectar banco real nem Pluggy na conta do revisor.
4. No Play Console, em "Acesso ao app", informar e-mail e senha dessa conta e
   escrever: "Conta de teste com dados fictícios. O app também funciona sem
   conta em 'Continuar sem conta'. Banco conectado é opcional e não é
   necessário para revisar."
5. Depois da aprovação, trocar a senha da conta de revisão ou excluí-la.

## Checklist de revisão financeira (antes de enviar)

- [ ] E-mail de cadastro/recuperação funcionando de verdade (Brevo/SMTP),
      testado com conta nova fora da equipe.
- [ ] Senha do dono trocada por uma única; conta de revisão separada.
- [ ] Política de privacidade pública, acessível sem login, com contato do
      responsável — hoje em `/#/privacidade` no site; conferir que a URL
      final abre direto para o revisor.
- [ ] Nenhuma promessa de rendimento, lucro ou "saia das dívidas garantido"
      em descrição, telas ou dentro do app.
- [ ] Nenhum pedido de senha de banco; consentimento do Open Finance claro,
      somente leitura, revogável nos três lugares.
- [ ] Recomendação de investimento travada para quem não é consultor CVM;
      textos de estimativa com premissas visíveis.
- [ ] Excluir conta e exportar dados testados ponta a ponta no app instalado.
- [ ] Permissões conferidas no manifesto final (`AndroidManifest.xml`):
      `INTERNET`, `RECORD_AUDIO` (voz, só ao tocar), `POST_NOTIFICATIONS`
      (avisos opt-in), `USE_BIOMETRIC` (trava opt-in) e o serviço
      `BankNotificationService` com `BIND_NOTIFICATION_LISTENER_SERVICE`
      (leitura opt-in só de notificações dos bancos marcados; permissão
      sensível na Play — exige declaração/vídeo de revisão ou flavor sem
      o serviço, decisão do dono antes do envio). O plugin de
      notificações locais traz `RECEIVE_BOOT_COMPLETED`/`WAKE_LOCK`;
      `SCHEDULE_EXACT_ALARM` foi removida de propósito
      (`tools:node="remove"` — aviso de vencimento não precisa de alarme
      exato e a Play restringe). Sem câmera (foto pelo seletor do
      sistema), sem localização, sem contatos.
- [ ] Classificação etária respondida como 18+ / público adulto; sem apelo
      para menores.
- [ ] Se um dia cobrar: CNPJ, nota, política de reembolso/cancelamento e
      regra de cobrança dentro/fora da loja revisados com advogado/contador
      antes — hoje é gratuito e a descrição diz isso sem prometer para sempre.
- [ ] Revisão de advogado dos Termos/Privacidade antes de abrir ao público.
- [ ] Teste fechado com família/poucas pessoas por uma semana no app
      instalado, sem erro de sincronização, antes da produção aberta.

## Planos na descrição da loja (29/12/2026)

Hoje o app é gratuito e a cobrança está desligada, sem previsão de
ligar: a descrição da loja não deve anunciar preço, assinatura nem
compra dentro do app. A página interna de Planos só descreve o uso
atual gratuito, sem preço e sem fila de aviso; conexão bancária
comercial está fora do produto (banco conectado é o Pluggy Passport
pessoal de cada um). Segurança, MFA, exportar, excluir e privacidade
são sempre grátis. Só anunciar plano pago um dia, com decisão nova,
depois de CNPJ, nota, política de reembolso/cancelamento e revisão
jurídica — ver `docs/planos-e-confianca.md`.
