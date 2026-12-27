# Endereço antigo e domínio próprio (plano, sem compra)

Estado em 26/12/2026: app atual em
`https://financas-da-familia-gules.vercel.app`; projeto antigo `dist`
(`https://dist-zeta-umber-77.vercel.app`) **intocado** — não apagar sem
decisão do Vitor. Nenhum domínio foi comprado nesta rodada e a
disponibilidade de nomes **não foi confirmada** (RDAP/DNS do ambiente não
são prova); conferir no Registro.br/registrar na hora da compra.
Nomes plausíveis para checar: `financasdafamilia.com.br`,
`financas-da-familia.com.br`, `financasdafamilia.app`.

## Quando comprar o domínio (passos)
1. Vercel → projeto `financas-da-familia` → Domains → adicionar domínio e
   `www`, seguir os registros DNS mostrados; manter o endereço
   `*.vercel.app` funcionando (não remover).
2. Supabase → Authentication → URL Configuration: Site URL = domínio novo;
   Redirect URLs incluir domínio novo, `www` e o endereço vercel.app
   (transição). O app usa `window.location.origin` nos links de
   confirmação/recuperação, então nenhum código muda.
3. Brevo/Resend: autenticar o domínio (DKIM/SPF/DMARC) e repetir
   `scripts/configurar-smtp.py` com remetente
   `nao-responda@SEU_DOMINIO` (ver `docs/email-e-smtp.md`).
4. Avisar usuários, esperar semanas, só então decidir aposentar o `dist`
   antigo (redirect não é possível sem manter o projeto; no máximo uma
   página de aviso publicada nele, com aprovação do Vitor).
5. PWA instalado no endereço antigo continua abrindo o antigo; orientar
   reinstalar pelo domínio novo.
