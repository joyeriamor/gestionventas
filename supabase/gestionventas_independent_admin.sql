begin;
create table public.promo_admin_accounts (
 id uuid primary key default gen_random_uuid(), username text not null unique check(username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
 display_name text not null, password_hash text not null, active boolean not null default true, created_at timestamptz not null default now()
);
create table public.promo_admin_sessions (
 token_hash text primary key, admin_id uuid not null references public.promo_admin_accounts(id) on delete cascade, expires_at timestamptz not null default now()+interval '8 hours'
);
create index promo_admin_sessions_admin_idx on public.promo_admin_sessions(admin_id);
alter table public.promo_admin_accounts enable row level security;
alter table public.promo_admin_sessions enable row level security;
revoke all on public.promo_admin_accounts,public.promo_admin_sessions from anon,authenticated,public;
grant select,insert,update,delete on public.promo_admin_accounts,public.promo_admin_sessions to service_role;
create function public.promo_admin_login(p_username text,p_password text) returns text language plpgsql set search_path='' as $$
declare a public.promo_admin_accounts; tok text; begin
 if not public.promo_throttle('admin-user:'||p_username,8) then return null; end if;
 select * into a from public.promo_admin_accounts where username=p_username;
 if a.id is null or not a.active or octet_length(p_password)>72 or extensions.crypt(p_password,a.password_hash)<>a.password_hash then return null; end if;
 delete from public.promo_admin_sessions where expires_at<now();
 tok=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.promo_admin_sessions(token_hash,admin_id) values(encode(extensions.digest(tok,'sha256'),'hex'),a.id);
 delete from public.promo_attempts where key='admin-user:'||p_username;
 return tok;
end $$;
revoke all on function public.promo_admin_login(text,text) from public,anon,authenticated;
grant execute on function public.promo_admin_login(text,text) to service_role;
commit;