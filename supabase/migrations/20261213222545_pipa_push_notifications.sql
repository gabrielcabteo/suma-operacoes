-- Notificações push das pendências em aberto (aditivo).
-- Inscrições por aparelho, chaves VAPID e segredo do agendador no Vault, resumo diário via pg_cron.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table private.pipa_push_subscriptions(
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  user_agent text not null default '' check (length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz,
  failures int not null default 0
);
create index pipa_push_subscriptions_user on private.pipa_push_subscriptions(user_id);
alter table private.pipa_push_subscriptions enable row level security;
revoke all on private.pipa_push_subscriptions from public, anon, authenticated;

-- Conta com acesso ao piloto: administrador ou vinculada a uma equipe.
create function public.pipa_push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_agent text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_operation_member() or not (
    private.is_operation_admin() or exists(select 1 from public.pipa_members m where m.user_id = auth.uid())
  ) then raise exception 'Conta sem acesso ao piloto' using errcode = '42501'; end if;
  if (select count(*) from private.pipa_push_subscriptions s where s.user_id = auth.uid() and s.endpoint <> p_endpoint) >= 5 then
    raise exception 'Limite de 5 aparelhos com notificações por conta' using errcode = '23514';
  end if;
  -- O endpoint é único por aparelho/navegador: numa troca de conta, passa para a conta atual.
  insert into private.pipa_push_subscriptions(endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(coalesce(p_agent, ''), 300))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, user_agent = excluded.user_agent, failures = 0;
end $$;

create function public.pipa_push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from private.pipa_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke all on function public.pipa_push_subscribe(text, text, text, text), public.pipa_push_unsubscribe(text) from public, anon;
grant execute on function public.pipa_push_subscribe(text, text, text, text), public.pipa_push_unsubscribe(text) to authenticated;

-- Somente a função de envio (service_role): chaves, resumo e resultado de cada envio.
create function public.pipa_push_secrets()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'vapid', (select decrypted_secret from vault.decrypted_secrets where name = 'pipa_push_vapid'),
    'cron', (select decrypted_secret from vault.decrypted_secrets where name = 'pipa_push_cron_secret'));
$$;

create function public.pipa_push_store_vapid(p_keys text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from vault.secrets where name = 'pipa_push_vapid') then return false; end if;
  perform vault.create_secret(p_keys, 'pipa_push_vapid', 'Chaves VAPID das notificações push (JWK)');
  return true;
exception when unique_violation then return false;
end $$;

-- Pendências em aberto visíveis a cada conta inscrita (mesma regra de pipa_snapshot).
create function public.pipa_push_digest(p_user uuid default null)
returns table(endpoint text, p256dh text, auth text, user_id uuid, open_count int, new_count int)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'America/Sao_Paulo')::date d),
  backlog as (
    select j.id, j.team_id, j.service_date from public.pipa_jobs j, today
    where j.published and not j.cancelled and j.service_date < today.d and j.service_date >= today.d - 180
      and not exists(select 1 from public.pipa_jobs c where c.return_of = j.id and not c.cancelled)
      and not exists(select 1 from public.pipa_visits v where v.job_id = j.id and v.status in ('completed', 'cancelled', 'renovation'))
  ),
  accounts as (
    select m.user_id, bool_or(m.role = 'admin') admin
    from public.members m join auth.users u on u.id = m.user_id
    where u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until <= now())
    group by m.user_id
  )
  select s.endpoint, s.p256dh, s.auth, s.user_id,
    count(b.id)::int,
    count(b.id) filter (where b.service_date = (select d - 1 from today))::int
  from private.pipa_push_subscriptions s
  join accounts a on a.user_id = s.user_id
  left join public.pipa_members pm on pm.user_id = s.user_id
  left join backlog b on a.admin or b.team_id = pm.team_id
  where (p_user is null or s.user_id = p_user) and (a.admin or pm.team_id is not null)
  group by s.endpoint, s.p256dh, s.auth, s.user_id;
$$;

create function public.pipa_push_result(p_endpoint text, p_ok boolean, p_gone boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_gone then delete from private.pipa_push_subscriptions where endpoint = p_endpoint; return; end if;
  update private.pipa_push_subscriptions
  set last_sent_at = case when p_ok then now() else last_sent_at end,
      failures = case when p_ok then 0 else failures + 1 end
  where endpoint = p_endpoint;
  -- Depois de 10 falhas seguidas, o aparelho deixa de receber até se inscrever de novo.
  delete from private.pipa_push_subscriptions where endpoint = p_endpoint and failures >= 10;
end $$;

revoke all on function public.pipa_push_secrets(), public.pipa_push_store_vapid(text),
  public.pipa_push_digest(uuid), public.pipa_push_result(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.pipa_push_secrets(), public.pipa_push_store_vapid(text),
  public.pipa_push_digest(uuid), public.pipa_push_result(text, boolean, boolean) to service_role;

-- Segredo que o agendador envia à função; gerado e guardado só no banco.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'pipa_push_cron_secret',
  'Autoriza o pg_cron a chamar a função pipa-notify');

-- Todo dia às 7h05 de Brasília (10h05 UTC).
select cron.schedule('pipa-push-pendencias', '5 10 * * *', $job$
  select net.http_post(
    url := 'https://wpkprybiqhzfobeurqtn.supabase.co/functions/v1/pipa-notify',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pipa_push_cron_secret')),
    body := '{"action":"digest"}'::jsonb,
    timeout_milliseconds := 30000);
$job$);
