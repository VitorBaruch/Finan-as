# Capacidade: e se milhares de pessoas usarem ao mesmo tempo?

Simulação de 26/12/2026 **sem bombardear produção**: limites oficiais dos
fornecedores (fontes abaixo) + medição local/sintética do app. Nenhuma conta
real foi criada para o teste.

## O que um usuário ativo consome (medido/estimado)
- **Sync inicial**: ~12 consultas (uma por tabela, paginadas de 1.000 em
  1.000 desde esta rodada). 200 lançamentos ≈ 55 KB JSON; 1.000 ≈ 276 KB;
  5.000 ≈ 1,4 MB (sintético variado; gzip ~7% disso, mas egress do Supabase
  conta o tráfego real).
- **Uso diário**: realtime (1 conexão por aparelho aberto) + reserva de
  recarregar tudo ao focar/a cada minuto — **este é o vilão**: conta com
  1.000 lançamentos recarregando 20×/dia ≈ 5,5 MB/dia ≈ 165 MB/mês só dela.
- **Push**: 1 invocação de Edge Function/dia no total (não por usuário).
- **Banco conectado**: 1 sync/dia por conexão Pluggy.
- **Site (Vercel)**: bundle total 3,4 MB com code-splitting; primeira visita
  baixa uma fração, depois cache do PWA.

## Limites oficiais (26/12/2026)
- **Supabase Free**: 50 mil MAU, banco 500 MB, egress 5 GB/mês, realtime
  200 conexões de pico e 2 mi msgs/mês, Edge 500 mil/mês, pausa após ~7 dias
  de baixa atividade, **e-mail embutido 2/hora em qualquer plano**.
- **Supabase Pro**: US$ 25/mês, 100 mil MAU, disco 8 GB, egress 250 GB,
  realtime 500 conexões incluídas (teto técnico 10 mil), sem pausa, backup
  diário 7 dias.
- **Vercel Hobby**: 100 GB/mês, 1 mi requisições, **só uso não comercial**.
  **Pro**: US$ 20/mês, 1 TB.
- **Brevo Free**: 300 e-mails/dia. Starter a partir de US$ 9/mês.
- **Pluggy Passport**: grátis **só uso pessoal**, 1 conta/CPF, até 5
  conexões, só leitura. Cliente de consultor conectando banco exige plano
  pago da Pluggy API.

Fontes: supabase.com/pricing e docs de usage/rate-limits/realtime;
vercel.com/pricing e docs/plans/hobby; help.brevo.com (planos);
pluggy.ai/passport. Acessadas em 26/12/2026.

## Cenários (cadastrados × simultâneos)
Premissa: 10% dos cadastrados ativos no mês, 5% dos ativos simultâneos no
pico, conta típica com 500 lançamentos, recarga de reserva como hoje.

| Cadastrados | Simultâneos pico | Onde aperta | Custo p/ aguentar |
|---:|---:|---|---:|
| 100 | ~1 | Nada técnico. E-mail 2/hora já aperta no cadastro em massa | R$ 0 + Brevo grátis |
| 1.000 | ~5 | Egress Free (5 GB) se recarga total continuar; banco ~50–100 MB | R$ 0 otimizando sync; ou Pro US$ 25 |
| 5.000 | ~25 | Egress e banco 500 MB no Free; Brevo 300/dia em pico de cadastro | Supabase Pro US$ 25 + Brevo Starter US$ 9 |
| 10.000 | ~50 | Realtime ainda folgado (200 Free/500 Pro); egress/banco mandam; Vercel Hobby vira problema de regra se for comercial | Pro US$ 25 + Vercel Pro US$ 20 + Brevo |

Simultâneos de verdade (todos abertos ao mesmo tempo): Free aguenta
**200 aparelhos** no realtime; acima disso quem entra depois fica sem tempo
real (a reserva de 1 minuto segura). Pro: 500 incluídos.

## Ordem em que quebra
1. **E-mail de cadastro** (2/hora) — quebra com 3 pessoas se cadastrando na
   mesma hora. Resolve com Brevo, não com plano pago do Supabase.
2. **Egress do sync** que recarrega tudo — otimizar antes de pagar:
   sync incremental por `updated_at`, reserva só quando realtime cair.
3. **Banco 500 MB / pausa do Free** — Pro resolve os dois.
4. **Realtime 200 conexões** — só em pico grande simultâneo.
5. **Regra comercial** da Vercel Hobby e do Pluggy Passport — quebra por
   regra, não por volume, se virar produto vendido.

## Otimizações antes de gastar
- [x] Paginação do sync (feita nesta rodada; sem ela, >1.000 lançamentos
  truncava).
- [ ] Sync incremental (baixar só o que mudou) — maior ganho de egress.
- [ ] Índices por `(user_id, data)` em lançamentos (conferir/criar).
- [ ] Reserva de recarga: só com realtime desconectado, não a cada minuto.
- [ ] Retenção da tabela de auditoria (já era a maior: 1.200 linhas p/ 287
  lançamentos do dono).
