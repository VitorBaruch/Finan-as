# Compartilhar para o app, atalhos, importar de outro app, resumo semanal e boleto/Pix

Onda 1, itens 3–8 (frente C). Tudo cai em prévia e só grava depois da
confirmação da pessoa. Nada aqui paga boleto/Pix nem move dinheiro.

## Compartilhamento (texto, link, PDF, imagem, planilha)

- **PWA instalado (Android/Chrome):** o `manifest.webmanifest` declara
  `share_target` POST `/compartilhar`; o service worker
  (`public/sw.js`) guarda texto/arquivos (até 10 MB, até 5 arquivos)
  num cache separado **deste aparelho** e redireciona para
  `#/entrada-semana`. A prévia (`components/CompartilhadoRecebido.tsx`)
  classifica: boleto/Pix → conta a pagar; CSV/XLSX/OFX → importação;
  imagem → OCR no aparelho (mesma prévia da foto do caderno); PDF →
  lançamento manual com o PDF anexado (sem OCR de PDF); texto/link →
  lançamento editável. Confirmar ou descartar apaga o pendente.
- **Android (Capacitor):** intent filters `ACTION_SEND` /
  `ACTION_SEND_MULTIPLE` (text/plain, image/*, PDF, CSV, XLS/XLSX) no
  `AndroidManifest.xml` + `CompartilhamentoPlugin.java` (copia para a
  pasta privada do app, entrega texto/metadados e o arquivo em base64
  sob demanda; ponte em `src/nativo/compartilhamento.ts`).
  **Exige APK novo e ainda não foi validado em aparelho** — ver o
  pacote Antigravity atualizado. Sem o APK novo, o app simplesmente
  não aparece na folha de compartilhamento; nada quebra.
- **Navegador comum / iPhone:** não há share target. A tela
  Entrada e semana aceita colar o texto ou escolher o arquivo.
- **Demonstração:** conteúdo real compartilhado não entra na família
  fictícia; a tela só oferece descartar.
- **Privado:** texto/PDF e boleto/Pix têm a opção “só meu (privado)”;
  conta privada também torna o lançamento privado. Privado não vai
  para família, consultor, MCP nem widgets.

## Atalhos personalizáveis

Criados pela pessoa na entrada rápida (“Criar atalho de lançamento” /
“Personalizar atalhos”): nome, descrição, valor típico opcional, tipo,
conta, categoria e escopo **família toda** ou **só para uma pessoa**
(titular). Tocar preenche a entrada rápida; confirmar continua no
Adicionar. Os atalhos automáticos por frequência continuam existindo.

Guardados em `preferencias_usuario`, chave pessoal
`atalhos-lancamento-v1` (RLS só do dono): atalho de conta privada não
vaza para família/consultor/MCP/widgets, e na tela atalho de conta
privada de outra pessoa fica escondido. O escopo família/pessoa é
entre os titulares deste cadastro, não um compartilhamento entre
logins. Demonstração usa outro banco, isolada.

## Importar Mobills, Organizze e planilha

Na tela Importar: CSV/XLSX/XLS com colunas de data, descrição, valor e
conta/cartão/categoria/tipo é reconhecido como Mobills, Organizze ou
planilha própria (apelidos de cabeçalho, não posição fixa). Fluxo:
mapear cada conta/cartão e categoria do arquivo para o que já existe
(sugestão por nome) ou criar; titular e privado opcionais; prévia com
duplicados desmarcados (repetida no arquivo, já lançada, prevista
igual); linhas ilegíveis listadas com motivo; confirmar grava tudo
numa transação só. Situação “pendente” e data futura viram previsto;
transferência exige conta de destino no arquivo. Extrato/fatura de
banco (OFX/CSV) segue o fluxo que já existia.

## Resumo semanal e e-mail (Brevo)

Card em Entrada e semana: entrou/saiu dos últimos 7 dias, contas
vencidas e a vencer em 7 dias, assinaturas ativas (recorrentes sem
parcelas) e próximas cobranças, orçamento do mês e uma ação sugerida.
A tela inclui o privado da própria pessoa; copiar/compartilhar e o
e-mail **não** carregam nenhum lançamento privado.

O e-mail está só **preparado** para o Brevo
(`prepararEmailResumoSemanalBrevo` em `domain/resumoSemanal.ts`:
payload da API transacional com assunto, texto e HTML, sem chave e
sem enviar). Para um dia enviar de verdade: remetente verificado e
chave do Brevo no servidor, Edge Function agendada com opt-in e link
de descadastro, resumo montado no servidor sem privados. Ver
`docs/email-e-smtp.md`.

## Boleto e Pix como conta a pagar

Campo único aceita linha digitável, código de barras e Pix copia e
cola; câmera lê código de barras (boleto) e QR (Pix) onde o navegador
suporta `BarcodeDetector` (Chrome/Android). Pix é validado por
estrutura EMV + CRC16 antes de confiar em valor/recebedor
(`domain/pix.ts`); boleto mantém a validação de dígitos
verificadores. Prévia editável (descrição, valor, vencimento, conta,
categoria, quem paga, privado), aviso de duplicado pela identidade
(código de barras ou txid do Pix) e confirmação explícita. Pix não
traz vencimento no código; Pix dinâmico traz link do banco do
recebedor e **não** buscamos esse link. A observação guarda txid e
recebedor, não o Pix inteiro nem a chave completa.
