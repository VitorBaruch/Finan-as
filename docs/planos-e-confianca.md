# Planos e confiança visível — frente A (29/12/2026)

Estado: **cobrança desligada**. Nada foi publicado por esta frente, nenhum
checkout foi ligado e ninguém perdeu acesso. A página de Planos é vitrine
honesta + lista de espera por e-mail.

## Catálogo aprovado (fonte: `src/domain/planos.ts`)

| Plano | Preço | Limite | Situação |
| --- | --- | --- | --- |
| Essencial | Grátis | 1 pessoa, lançamentos ilimitados | Uso de hoje |
| Família | R$ 24,90/mês ou R$ 199,90/ano | Até 5 pessoas | Lista de espera |
| Família Conectada | R$ 39,90/mês ou R$ 359,90/ano | Até 5 pessoas | **Em breve — não vender** |
| Consultor Inicial | R$ 79,90/mês | Até 10 famílias | Lista de espera |
| Consultor Profissional | R$ 149,90/mês | Até 30 famílias | Lista de espera |
| Consultor Escritório | R$ 299,90/mês | Até 100 famílias; acima, R$ 2,90/família ativa/mês | Lista de espera |

- **Essencial:** manual, orçamento, vencimentos, metas, importar OFX/CSV,
  demonstração isolada, Academia básica.
- **Família:** tudo do Essencial + família/casal/conta privada/permissões,
  Pluggy Passport próprio, notificações Android, voz/foto/widgets,
  assinaturas/contas esperadas/cartões/pareamento/caça-vazamentos,
  ponto/freelance/prestador, investimentos/dívidas/relatórios/fôlego,
  Academia completa, MCP com aprovação, backup/alertas.
- **Família Conectada:** futura conexão bancária comercial. Hoje ela **não
  existe**; o recurso `conexao-bancaria-comercial` está em
  `RECURSOS_INDISPONIVEIS` e `podeUsar` devolve `false` até para fundador.
  Banco conectado hoje = Pluggy Passport pessoal de cada um, somente
  leitura, no Família.
- **Sempre grátis, em qualquer plano:** segurança, MFA, exportar, excluir,
  privacidade (`RECURSOS_SEMPRE_GRATIS`).
- **Beta fundador:** primeiras 100 famílias, R$ 99,90 no primeiro ano,
  preço travado enquanto mantiverem a assinatura. Lista de espera não
  garante vaga nem trava preço.
- **Teste:** 14 dias do Família, sem cartão, quando a cobrança existir.
- **Consultor:** família vinculada a consultor pagante ganha o Família sem
  pagar duas vezes (quando a cobrança existir).

## Travas preparadas, sem bloquear o uso atual

`resolverAcesso(ctx)` / `podeUsar(recurso, ctx)` em `src/domain/planos.ts`
são funções puras. Com `COBRANCA_ATIVA = false` (padrão), tudo que existe
hoje fica liberado para qualquer conta — Vitor, Nicole e quem mais já usa
não são travados, e nenhuma tela deve bloquear recurso com base nisto
nesta fase.

Ordem quando a cobrança um dia ligar: fundador → admin → acesso legado
(contas existentes marcadas antes de qualquer trava) → assinatura → teste
vigente → consultor pagante vinculado → Essencial. O sempre-grátis vale em
todos os degraus.

## Confiança visível

`src/domain/confianca.ts` + `src/components/ConfiancaCard.tsx`, reusando
rotas existentes (`/planos`, `/termos`, `/privacidade`, `/configuracoes`) —
**nenhuma rota nova foi criada** e `App.tsx`/`Layout.tsx`/`Configuracoes.tsx`
não foram tocados por esta frente. O card completo aparece em Planos; a
versão compacta, no fim de Termos e Privacidade. Cobre: dados não
vendidos, segurança, exportar/excluir, Pluggy explicado, status honesto
(projeto pessoal sem CNPJ, cobrança desligada), suporte por e-mail sem
SLA inventado, versões (app/Termos/Privacidade) e demonstração isolada.
Na demonstração, lista de espera e suporte por e-mail ficam desligados.

Termos e Privacidade subiram para a versão `2026-12-29`
(`src/domain/juridico.ts`), então o mecanismo existente pede novo aceite
registrado de quem já tinha aceitado a versão anterior.

## Antes de ligar a cobrança (fora do código)

1. CNPJ e emissão de nota.
2. Política de reembolso/cancelamento publicada.
3. Revisão jurídica de Termos/Privacidade com os planos reais.
4. Decidir cobrança dentro/fora da loja (Play) e preços live no provedor.
5. Marcar fundador/admin/acesso legado nas contas existentes **antes** de
   virar `COBRANCA_ATIVA` — e só então ligar travas nas telas.
6. Família Conectada só sai de "em breve" quando a conexão comercial
   existir de verdade (contrato Pluggy comercial ou equivalente).

## Testes

`src/domain/__tests__/planos.test.ts`,
`src/domain/__tests__/confianca.test.ts` e
`src/components/ConfiancaCard.test.tsx` (catálogo, preços, degraus do
consultor, travas com cobrança desligada/ligada, sempre-grátis,
indisponível nunca liberado, lista de espera honesta, renderização sem
botão de compra).
