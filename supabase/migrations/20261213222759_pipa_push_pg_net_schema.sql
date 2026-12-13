-- pg_net fora do schema public (recomendação do linter do Supabase). As funções continuam em net.*.
drop extension if exists pg_net;
create extension pg_net with schema extensions;
