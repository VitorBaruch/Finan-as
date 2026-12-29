# Retenção, auditoria e transferência de propriedade da família

Estado em 29/12/2026: código e migração preparados **localmente, sem
aplicar** (`supabase/migrations/20261229_familia_transferencia_retencao.sql`).
Aplicar exige backup + aprovação do dono, como as demais migrações.
Nada aqui agenda cron em produção nem apaga dado ao ser aplicado.

## Transferência de propriedade da família

Quem criou a família pode passar a propriedade — e o espaço de dados,
que mora no `user_id` do dono — para um membro que já **pode lançar**,
em Configurações → Minha família → *Transferir a propriedade*.
Quem era dono vira `pode_lancar`; convite ativo é cancelado; a troca
fica em `familia_transferencias` (de, para, quando, linhas por tabela).

Como funciona no servidor (`familia_transferir_propriedade`, security
definer, `search_path` fixo, confirmação digitada `TRANSFERIR`):

- Uma transação só, com trava de escrita nas tabelas do espaço:
  membro lançando no meio da troca não fica órfão.
- IDs preservados: tabelas com FK composta são copiadas para o novo
  `user_id` e as antigas apagadas; o resto do espaço troca o
  `user_id`. Assim a cópia local de quem era dono continua casando
  linha a linha (não duplica), quem recebe limpa e baixa o espaço
  novo, e apagar a conta antiga depois **não** leva os dados da
  família junto.
- `privado_de` é preservado: conta privada de quem era dono continua
  só dele; o novo dono não passa a ver privado alheio.
- Vão junto: as 16 tabelas sincronizadas do espaço, marca de limpeza
  (a mais recente), migrações de titular, mesclas de conta, modo
  avançado, Academia (`dono_user_id`), banco conectado
  (`dono_dados_user_id` — a conexão continua de quem conectou) e
  vínculo/auditoria do consultor (`dono_user_id`).
- Não transfere (pessoal): preferências, avisos push, plano, chaves
  MCP, aceites, credencial Pluggy de cada um, perfil de consultor.

**Bloqueio seguro, sem gambiarra:** se quem recebe ainda tem linhas
próprias sincronizadas de antes de entrar na família (ou Academia,
banco ou consultor apontando para o espaço próprio), a transferência
**recusa com o motivo** — a prévia (`familia_transferencia_previa`)
mostra isso na tela antes de confirmar. Mesclar os dois espaços
colidiria IDs e exporia dado pessoal antigo para a família. Saída:
esvaziar o espaço próprio da conta que recebe (com backup antes) ou
manter a propriedade como está. Não existe hoje tela para esvaziar o
espaço próprio de um membro; é operação assistida do dono do projeto.

**Operação:** transferir com o app fechado nos outros aparelhos e
reabrir depois. Aparelho aberto com a família antiga em memória baixa
o espaço antigo (já vazio) e esvazia a cópia local até a próxima
sincronização completa — a nuvem não perde nada, mas a tela assusta.
Alteração pendente na outbox de qualquer aparelho pode ser descartada
na troca de espaço: sincronizar tudo antes.

## Prazos de retenção

| Registro | Prazo | Por quê |
|---|---|---|
| Auditoria MCP (`mcp_auditoria`: ferramenta/sucesso, sem conteúdo) | 180 dias | Investigar uso de chave recente; depois é só volume |
| Auditoria do consultor (`consultor_auditoria`) | 5 anos | Prova de quem mexeu nos dados da família |
| Transferências de propriedade (`familia_transferencias`) | Não apaga | Prova de quem era dono; volume mínimo |
| Aceites (`aceites`) | Não apaga | Prova legal; após excluir a conta ficam anonimizados (`user_id` nulo) |
| Convite de família usado/vencido (só hash) | 90 dias | Conferir convite recente; depois nem o hash precisa ficar |
| Convite de consultor expirado sem aceite | 90 dias | Idem |
| Vínculo de consultor revogado | 5 anos após revogar | Prova do consentimento e da revogação |
| Chave MCP revogada/expirada | 180 dias | Histórico curto; chave ativa nunca sai por idade |
| Log de sincronização do banco (`banco_sincronizacoes`) | 180 dias | Diagnóstico recente |
| Registro de execuções de backup (`backup_execucoes`) | 1 ano | Acompanhar a rotina; os arquivos têm retenção própria |
| Arquivos de backup automático | 14 diários + 8 semanais | Já implementado na Edge Function `backup-automatico` (cerca de dois meses, como a Privacidade diz) |
| Pendente de notificação bancária (aparelho) | 7 dias, máx. 50 | Revisar sem guardar texto por tempo indeterminado |
| Cópia offline autorizada (aparelho) | 30 dias | Já implementado; logout/expiração apaga |
| Pedidos/concessões OAuth | Provedor (Supabase Auth) | Não há tabela própria no `public`; revogação na UI continua lacuna registrada |
| Assinatura push morta | Ao responder 404/410 | A Edge Function de avisos já apaga; sem idade, para não quebrar aviso válido |
| Auditoria local do aparelho (Dexie `auditoria`) | **Sem prazo hoje** | Recomendado: teto de 1 ano ou de registros, implementado no cliente numa próxima frente (fora deste pacote) |

## Limpeza agendável (sem agendar ainda)

`public.retencao_limpeza(p_dry_run boolean default true, p_referencia
timestamptz default now())` devolve JSON com contagens por categoria e
total. **Dry-run é o padrão**; só `service_role` executa (anon e
authenticated revogados). Nunca toca aceites nem transferências.

Conferir antes de qualquer agendamento, no SQL Editor ou via service
role, primeiro só contando:

```sql
select public.retencao_limpeza(true);
```

Quando o dono aprovar agendar (decisão dele, não deste pacote), o
desenho é um `pg_cron` semanal chamando a função com `false`, depois
de rodar o dry-run e conferir as contagens. Exemplo **não aplicado**:

```sql
-- select cron.schedule('retencao-semanal', '0 7 * * 0',
--   $$select public.retencao_limpeza(false)$$);
```

## Integração pendente deste pacote

- Aplicar a migração (backup + aprovação) junto do app com a tela de
  transferência; antes disso, a prévia responde que a família "ainda
  não está liberada no servidor" e nada quebra.
- Adicionar `familia_transferencias` em `TABELAS_BACKUP` da Edge
  Function `backup-automatico` (fora do escopo deste pacote).
- Testar em staging/rollback: prévia com destino com dados próprios
  (bloqueia), transferência completa conferindo contagens e
  `privado_de`, remoção do antigo dono depois, `retencao_limpeza(true)`
  e `(false)` dentro de transação com rollback.
