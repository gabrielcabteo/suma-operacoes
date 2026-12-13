# Migrações do banco (Supabase)

Os arquivos seguem a ordem e as versões já aplicadas no projeto `suma-operacoes`
(consultadas em `supabase_migrations.schema_migrations` em dezembro de 2026).
O nome é `AAAAMMDDHHMMSS_nome.sql`, com a mesma versão do histórico do Supabase.

| Versão aplicada                 | Arquivo                                                      | Observação                                                                                                                |
| ------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 20261026231735 a 20261027000907 | `20261026231735_operations_base.sql`                         | Consolida as seis primeiras migrações (armazenamento privado, políticas, admin, contas bloqueadas, inscrição automática). |
| 20261027092749                  | `20261027092749_admin_evidence_storage_usage.sql`            |                                                                                                                           |
| 20261029082519                  | `20261029082519_add_operational_entries_demands_washing.sql` |                                                                                                                           |
| 20261029092239                  | `20261029092239_washing_two_team_pilot.sql`                  | Piloto das duas equipes de pipa.                                                                                          |
| 20261029232333                  | `20261029232333_pipa_assigned_job_start.sql`                 |                                                                                                                           |
| 20261029232445                  | `20261029232445_pipa_start_record_check.sql`                 |                                                                                                                           |
| 20261029234435                  | `20261029234435_pipa_photon_authorized_lookup.sql`           | Cache e limite do endereço (Photon).                                                                                      |
| 20261108225036                  | `20261108225036_add_google_maps_url_to_pipa_jobs.sql`        |                                                                                                                           |
| 20261108225118                  | `20261108225118_fix_google_maps_url_validation.sql`          |                                                                                                                           |
| 20261118232917                  | `20261118232917_pipa_backlog_and_returns.sql`                |                                                                                                                           |
| 20261119001105                  | `20261119001105_pipa_water_and_photos.sql`                   |                                                                                                                           |
| 20261201004249                  | —                                                            | `backup_lavagens_2026_11`: cópia de dados feita direto no banco, sem arquivo.                                             |
| 20261205083504                  | `20261205083504_pipa_renovation_status.sql`                  |                                                                                                                           |

`supabase/notes/pipa_location_local.sql` é só uma nota histórica e **nunca** deve ser aplicada.

## Como publicar uma mudança no banco

1. Crie um arquivo novo aqui com a data e hora atuais em UTC: `AAAAMMDDHHMMSS_o_que_muda.sql`.
   A versão precisa ser maior que a última da lista (o CI confere).
2. Aplique **no Supabase primeiro** (painel SQL, MCP `apply_migration` ou CLI) e só depois publique a
   interface que depende da mudança.
3. Não reaplique arquivos antigos no projeto existente. Eles servem para montar um projeto novo, na ordem.

Atenção: como a primeira migração consolida seis versões, `supabase db push` vai acusar versões
remotas sem arquivo local. Use `supabase migration repair` ou aplique as novas migrações uma a uma.
