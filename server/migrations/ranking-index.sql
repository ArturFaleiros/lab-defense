-- OPCIONAL — índice que acelera o ranking quando houver muitas partidas.
-- O ranking funciona sem ele (e sem nenhuma tabela nova): usa só labdefense.matches.
-- Rodar no SQL Editor do Supabase (como dono do banco); é seguro repetir.
create index if not exists matches_ranking_idx
  on labdefense.matches (stage_id, difficulty, player_id)
  where status in ('verified', 'abandoned');
