export const schema=`
create table if not exists fa_campaigns(id text primary key);
insert into fa_campaigns values ('night-signal') on conflict do nothing;
create table if not exists fa_sessions(
  token_hash text primary key, member text not null check(member in ('marketer','reviewer')),
  expires_at timestamptz not null
);
create table if not exists fa_login_limits(
  key text primary key, attempts integer not null, until_at timestamptz not null
);
create table if not exists fa_artwork(
  campaign text not null references fa_campaigns(id), hash text not null,
  media text not null, width integer not null, height integer not null,
  bytes bytea not null, display bytea not null, primary key(campaign,hash)
);
create table if not exists fa_artwork_parts(
  token_hash text not null references fa_sessions(token_hash) on delete cascade,
  hash text not null, part integer not null, bytes bytea not null,
  primary key(token_hash,hash,part)
);
create table if not exists fa_revisions(
  id uuid primary key, campaign text not null references fa_campaigns(id), number integer not null,
  hash text not null, workspace jsonb not null, audit jsonb not null, changes jsonb not null,
  created_at timestamptz not null default now(), submitted_at timestamptz, submitted_by text,
  unique(campaign,number)
);
create unique index if not exists fa_one_draft on fa_revisions(campaign) where submitted_at is null;
create table if not exists fa_revision_decisions(
  revision uuid primary key references fa_revisions(id), request_id uuid not null,
  actor text not null, kind text not null check(kind in ('approve','request_changes')),
  reason text, decided_at timestamptz not null default now()
);
create table if not exists fa_evidence(
  revision uuid not null references fa_revisions(id), placement text not null, kind text not null,
  jpeg bytea not null, primary key(revision,placement,kind)
);
create or replace function fa_keep_submitted() returns trigger language plpgsql as $$
begin
  if old.submitted_at is not null then
    raise exception 'Submitted campaign revisions are immutable';
  end if;
  return new;
end
$$;
do $$
begin
  if not exists (select 1 from pg_trigger where tgname='fa_keep_submitted') then
    create trigger fa_keep_submitted before update or delete on fa_revisions
      for each row execute function fa_keep_submitted();
  end if;
end
$$;
`

export const workspaceSchema = `
create table if not exists fa_schema_migrations(version integer primary key, applied_at timestamptz not null default now());
alter table fa_campaigns add column if not exists name text not null default 'NIGHT SIGNAL';
alter table fa_revisions add column if not exists edited_at timestamptz;
alter table fa_revisions add column if not exists edited_by text;
create table if not exists fa_members(
  campaign text not null references fa_campaigns(id), user_id text not null references "user"(id),
  role text not null check(role in ('marketer','reviewer')), administrator boolean not null default false,
  primary key(campaign,user_id)
);
create table if not exists fa_invites(
  digest text primary key, campaign text not null references fa_campaigns(id),
  email text not null, role text not null check(role in ('marketer','reviewer')),
  expires_at timestamptz not null default now()+interval '48 hours', accepted_at timestamptz
);
create table if not exists fa_upload_chunks(
  campaign text not null references fa_campaigns(id), session_id text not null,
  hash text not null, part integer not null, bytes bytea not null,
  created_at timestamptz not null default now(),
  primary key(campaign,session_id,hash,part)
);
insert into fa_schema_migrations(version) values (2) on conflict do nothing;
`

export const campaignQaSchema = `
create table if not exists fa_launch_packs(
  revision uuid not null references fa_revisions(id), format integer not null, filename text not null,
  export_id text not null, bytes bytea not null, primary key(revision,format)
);
create table if not exists fa_templates(
  campaign text not null references fa_campaigns(id), name text not null, version integer not null,
  settings jsonb not null, primary key(campaign,name,version)
);
create table if not exists fa_revision_comments(
  id uuid primary key, revision uuid not null references fa_revisions(id),
  placement text not null, fingerprint text not null, region_id text,
  x double precision not null check (x between 0 and 1), y double precision not null check (y between 0 and 1),
  author text not null references "user"(id), message text not null,
  blocking boolean not null, created_at timestamptz not null default now(),
  resolved_at timestamptz, resolved_by text references "user"(id)
);
create index if not exists fa_revision_comments_revision on fa_revision_comments(revision,created_at);
insert into fa_schema_migrations(version) values (4) on conflict do nothing;
`
