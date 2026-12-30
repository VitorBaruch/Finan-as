# Suporte formal sem custo e beta real

Tela **Suporte e beta** (`/suporte`, pública — abre antes do login, como
Termos/Privacidade), também no menu (visível no modo simples), na busca
rápida e em Configurações → Aparência e ajuda → Suporte e beta.
Lógica pura em `src/domain/suporteBeta.ts`, tela em `src/pages/Suporte.tsx`.

## O que existe (sem inventar estrutura)

- **Status honesto**: beta real em evolução, projeto pessoal ainda sem
  empresa/CNPJ, sem encarregado de dados (DPO) formal, cobrança desligada
  e sem rastreamento invasivo.
- **Canal provisório**: o e-mail já existente da pessoa física responsável
  (`CONTATO_DADOS` em `src/domain/juridico.ts`, o mesmo de Termos e
  Privacidade), para suporte e direitos da LGPD. Sem central de
  atendimento, telefone ou prazo garantido de resposta — isso é dito na
  tela, no FAQ e no card de confiança.
- **FAQ** pesquisável (16 perguntas): demonstração isolada, local x nuvem,
  convite de família, banco conectado opcional/só leitura, offline,
  exportar/excluir, privacidade/LGPD, planos gratuitos sem fila de
  aviso, sem aplicativo para iPhone/loja, sem WhatsApp oficial, cópia
  externa de backup, Serasa/Registrato/PJ sem senha nem CNPJ, tempo de
  resposta, privacidade do feedback, o que é beta e modo simples.

## Feedback sem envio automático

- O formulário **não envia nada** para serviço externo e a tela **não lê
  nenhum dado financeiro** (nem banco local, nem nuvem).
- Só prepara o texto no aparelho: tipo, tela opcional e mensagem. Por
  padrão, sem valores, contas, nome, e-mail ou identificadores.
- Diagnóstico opcional (desligado por padrão): versão do app e contexto
  genérico (demonstração/conta real, modo simples, online/offline).
- Aviso automático se o texto parecer conter CPF, número longo
  (cartão/conta), senha ou valor em reais — avisa, não bloqueia nem
  altera o texto; quem decide apagar é a pessoa.
- Prévia sempre visível (no modo simples, recolhida em "Prévia do texto").
  Copiar, compartilhar (nativo do aparelho) ou abrir o e-mail (`mailto:`
  preenchido) são ações explícitas da pessoa, que confirma o envio fora
  do app.

## Convite e teste guiado do beta

- **Checklist beta** em 7 passos, começando pela demonstração isolada e
  terminando no feedback. Estado só neste aparelho
  (`financas-familia:beta:checklist:v1`); na demonstração, o snapshot da
  demo isola a chave do estado real.
- **Convite para testar**: texto pronto com o link do app, honesto (beta,
  gratuito hoje, começar pela demonstração), sem nenhum dado de quem
  convida. Copiar/compartilhar é ação da pessoa.

## Métricas apenas locais e consentidas

- Opt-in explícito, **desligado por padrão**
  (`financas-familia:beta:metricas-locais:v1`).
- Lista fechada de contadores de ações desta tela (abrir suporte, buscar
  FAQ, preparar/copiar/compartilhar/abrir e-mail de feedback, concluir
  item do beta, copiar convite). Sem PII, sem valores, sem telas livres,
  sem timestamps por evento e sem envio para servidor.
- A pessoa vê o resumo, pode copiar/compartilhar por vontade própria e
  desligar apaga os contadores. Na demonstração, isolado pelo snapshot.

## Limites (o que isto não é)

- Não é central de atendimento, SLA, DPO formal nem estrutura jurídica:
  quando houver CNPJ/revisão jurídica, o canal e os textos devem ser
  atualizados (e Termos/Privacidade ganham nova versão/aceite).
- Sem custo novo: nenhum serviço externo, tabela nova ou coleta nova.
- Feedback de quem testar só chega se a pessoa enviar; não há caixa de
  entrada dentro do app nem leitura automática de respostas.
