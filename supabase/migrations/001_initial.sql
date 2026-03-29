create table lobbies (
  id              text primary key,                
  phase           text not null default 'waiting',
  admin_auth_id   uuid not null,                   
  common_q        text,
  impostor_q      text,
  impostor_name   text,
  phase_ends_at   timestamptz,
  created_at      timestamptz not null default now()
);

create table players (
  id            uuid primary key default gen_random_uuid(),
  lobby_id      text not null references lobbies(id) on delete cascade,
  auth_id       uuid not null,                    
  username      text not null,
  profile_image int not null default 1,
  profile_desc  text,
  answer        text,
  voted         bool not null default false,
  voted_for     text,
  points        int not null default 0,
  joined_at     timestamptz not null default now(),
  unique (lobby_id, username),
  unique (lobby_id, auth_id)
);

alter publication supabase_realtime add table lobbies;
alter publication supabase_realtime add table players;

alter table lobbies enable row level security;
alter table players enable row level security;

create policy "lobbies_select"
  on lobbies for select
  using (true);

create policy "lobbies_insert"
  on lobbies for insert
  with check (false);

create policy "lobbies_update"
  on lobbies for update
  using (false);

create policy "lobbies_delete"
  on lobbies for delete
  using (false);

create policy "players_select"
  on players for select
  using (
    exists (
      select 1 from players p2
      where p2.lobby_id = players.lobby_id
        and p2.auth_id = auth.uid()
    )
  );

create policy "players_insert"
  on players for insert
  with check (auth_id = auth.uid());

create policy "players_update"
  on players for update
  using (false);

create policy "players_delete"
  on players for delete
  using (false);
