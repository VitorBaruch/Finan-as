# Planos e confiança visível

## Decisão do dono (29/12/2026) — vale sobre qualquer texto anterior

- **Cobrança, CNPJ/nota e loja (Play) ficam para depois, sem previsão.**
  Nenhum plano pago está à venda, nenhum preço é prometido e não há
  fila de aviso/lista de espera (botão e função removidos).
- **Conexão bancária comercial está fora do produto.** Não há plano
  disso no catálogo. Banco conectado hoje = Pluggy Passport pessoal
  de cada um, somente leitura, nas próprias contas.
- **Sem aplicativo para iPhone** nem widgets de iPhone. O app
  instalado é Android; a web pode servir como acesso eventual pelo
  navegador, com limites (widgets, leitura de notificações do banco
  e avisos com o app fechado são do Android instalado).
- **WhatsApp oficial é só ideia futura separada**, se um dia houver
  decisão nova. Hoje suporte/privacidade são pelo e-mail do
  responsável; compartilhar acerto pelo próprio WhatsApp é só
  compartilhar texto, sem leitura de conversas.

A página de Planos (`src/pages/Planos.tsx`) só descreve o uso atual:
gratuito, tudo que existe liberado, sem preço nem botão de aviso.
Termos e Privacidade subiram para a versão `2026-12-29.2`
(`src/domain/juridico.ts`); o pedido de novo aceite não bloqueia os
dados (dá para adiar).

## Catálogo interno (não é oferta)

`src/domain/planos.ts` guarda, só como referência interna para uma
decisão futura, os degraus Essencial (grátis), Família e Consultor
(Inicial/Profissional/Escritório), com `situacao: 'nao-contratavel'`
nos pagos. Preços guardados ali **não são oferta, não reservam preço
e nenhuma tela deve exibi-los como promessa**. O recurso
`conexao-bancaria-comercial` ficou só como trava:
`RECURSOS_INDISPONIVEIS` + `podeUsar` sempre `false`, até para
fundador/admin.

- **Sempre grátis, em qualquer cenário:** segurança, MFA, exportar,
  excluir, privacidade (`RECURSOS_SEMPRE_GRATIS`).

## Travas preparadas, sem bloquear o uso atual

`resolverAcesso(ctx)` / `podeUsar(recurso, ctx)` são funções puras.
Com `COBRANCA_ATIVA = false` (padrão), tudo que existe hoje fica
liberado para qualquer conta — Vitor, Nicole e quem mais já usa não
são travados, e nenhuma tela deve bloquear recurso com base nisto
nesta fase. O backend de cobrança versionado (Stripe) continua
desligado por padrão (`STRIPE_COBRANCA_ATIVA` não definida) e não é
promessa de cobrança próxima; ver `docs/seguranca.md`.

## Confiança visível

`src/domain/confianca.ts` + `src/components/ConfiancaCard.tsx`,
reusando rotas existentes. Cobre: dados não vendidos, segurança,
exportar/excluir, Pluggy explicado (Passport pessoal, sem conexão
comercial), status honesto (projeto pessoal sem CNPJ, cobrança
desligada sem previsão), suporte por e-mail sem SLA inventado,
versões e demonstração isolada.

## Antes de qualquer cobrança um dia existir (decisão nova do dono)

1. CNPJ e emissão de nota.
2. Política de reembolso/cancelamento publicada.
3. Revisão jurídica de Termos/Privacidade com os planos reais.
4. Decidir canal de venda e preços live no provedor.
5. Marcar fundador/admin/acesso legado nas contas existentes **antes**
   de virar `COBRANCA_ATIVA` — e só então ligar travas nas telas.

## Testes

`src/domain/__tests__/planos.test.ts`,
`src/domain/__tests__/confianca.test.ts` e
`src/components/ConfiancaCard.test.tsx` (catálogo interno
não-contratável, sem plano de conexão comercial, travas com cobrança
desligada/ligada, sempre-grátis, indisponível nunca liberado e
página de Planos sem preço/fila/botão de aviso).
