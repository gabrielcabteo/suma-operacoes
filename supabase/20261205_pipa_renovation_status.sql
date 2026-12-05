-- Situação "Em reforma" (aditivo). Não conta como pendência.
alter table public.pipa_visits drop constraint pipa_visits_status_check;
alter table public.pipa_visits add constraint pipa_visits_status_check check (status in ('in_progress','completed','partial','pending','cancelled','renovation'));
do $m$ declare d text; begin
 d=pg_get_functiondef('public.pipa_snapshot(date)'::regprocedure);
 if position($a$v.status in ('completed','cancelled')$a$ in d)=0 then raise exception 'pipa_snapshot diferente do esperado'; end if;
 execute replace(d,$a$v.status in ('completed','cancelled')$a$,$b$v.status in ('completed','cancelled','renovation')$b$);
end $m$;
