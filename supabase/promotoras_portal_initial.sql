begin;
create table public.promo_people (
 id uuid primary key default gen_random_uuid(), username text not null unique check(username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
 full_name text not null check(length(trim(full_name)) between 3 and 150), phone text not null check(length(phone) between 7 and 30),
 locality text not null default '', email text not null default '', status text not null default 'pending' check(status in ('pending','active','disabled')),
 password_hash text not null, created_at timestamptz not null default now()
);
create table public.promo_sessions (token_hash text primary key, person_id uuid not null references public.promo_people(id) on delete cascade, expires_at timestamptz not null default now()+interval '12 hours');
create index promo_sessions_person_idx on public.promo_sessions(person_id);
create table public.promo_attempts (key text primary key, window_at timestamptz not null default now(), hits int not null default 1);
create table public.promo_rules (
 id int primary key check(id=1), bronze numeric(14,2), silver numeric(14,2), gold numeric(14,2), period_start date, period_end date,
 metric text not null default 'net' check(metric in ('net','gross')), notes text not null default '',
 check((bronze is null and silver is null and gold is null) or (bronze>=0 and silver>bronze and gold>silver and bronze is not null and silver is not null and gold is not null)),
 check(period_end is null or period_start is null or period_end>=period_start)
);
insert into public.promo_rules(id) values (1);
create table public.promo_sales (
 source_key text primary key, source_id bigint not null, folio text not null, sale_date date not null, customer text not null, advisor_id bigint,
 gross numeric(14,2) not null check(gross>=0), net numeric(14,2) check(net>=0), cancelled boolean not null default false,
 person_id uuid references public.promo_people(id), synced_at timestamptz not null default now()
);
create index promo_sales_person_date_idx on public.promo_sales(person_id,sale_date);
create table public.promo_gifts (
 id uuid primary key default gen_random_uuid(), title text not null, description text not null default '', image_url text not null default '',
 level int not null check(level between 1 and 3), stock int not null check(stock>=0), active boolean not null default true, created_at timestamptz not null default now()
);
create table public.promo_rewards (
 id uuid primary key default gen_random_uuid(), person_id uuid not null references public.promo_people(id), gift_id uuid not null references public.promo_gifts(id),
 status text not null default 'requested' check(status in ('requested','approved','delivered','rejected')), created_at timestamptz not null default now(), delivered_at timestamptz,
 unique(person_id,gift_id)
);
create table public.promo_audit (id bigint generated always as identity primary key, actor text not null, action text not null, detail text not null default '', created_at timestamptz not null default now());
do $$ declare t text; begin foreach t in array array['promo_people','promo_sessions','promo_attempts','promo_rules','promo_sales','promo_gifts','promo_rewards','promo_audit'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated, public',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop; end $$;
grant usage,select on sequence public.promo_audit_id_seq to service_role;
create function public.promo_throttle(p_key text,p_limit int) returns boolean language sql set search_path='' as $$
 insert into public.promo_attempts as a (key) values(p_key)
 on conflict(key) do update set hits=case when a.window_at<now()-interval '15 minutes' then 1 else a.hits+1 end,
 window_at=case when a.window_at<now()-interval '15 minutes' then now() else a.window_at end
 returning hits<=p_limit
$$;
create function public.promo_register(p_username text,p_name text,p_phone text,p_locality text,p_email text,p_password text)
 returns uuid language plpgsql set search_path='' as $$ declare x uuid; begin
 if octet_length(p_password)<8 or octet_length(p_password)>72 then raise exception 'Contraseña inválida'; end if;
 insert into public.promo_people(username,full_name,phone,locality,email,password_hash) values(p_username,p_name,p_phone,p_locality,p_email,extensions.crypt(p_password,extensions.gen_salt('bf',11))) returning id into x;
 return x; end $$;
create function public.promo_login(p_username text,p_password text) returns text language plpgsql set search_path='' as $$
 declare p public.promo_people; tok text; begin
 if not public.promo_throttle('user:'||p_username,8) then return null; end if;
 select * into p from public.promo_people where username=p_username;
 if p.id is null or p.status='disabled' or octet_length(p_password)>72 or extensions.crypt(p_password,p.password_hash)<>p.password_hash then return null; end if;
 delete from public.promo_sessions where expires_at<now();
 tok=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.promo_sessions(token_hash,person_id) values(encode(extensions.digest(tok,'sha256'),'hex'),p.id);
 delete from public.promo_attempts where key='user:'||p_username;
 return tok; end $$;
create function public.promo_total(p_id uuid) returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(case when r.metric='gross' then s.gross else coalesce(s.net,0) end),0) from public.promo_sales s cross join public.promo_rules r
 where s.person_id=p_id and not s.cancelled and (r.period_start is null or s.sale_date>=r.period_start) and (r.period_end is null or s.sale_date<=r.period_end)
$$;
create function public.promo_claim(p_id uuid,p_gift uuid) returns uuid language plpgsql set search_path='' as $$
 declare g public.promo_gifts; r public.promo_rules; total numeric; lv int; x uuid; begin
 if not exists(select 1 from public.promo_people where id=p_id and status='active') then raise exception 'Cuenta pendiente de autorización'; end if;
 select * into g from public.promo_gifts where id=p_gift for update;
 select * into r from public.promo_rules where id=1;
 total=public.promo_total(p_id); lv=case when r.gold is not null and total>=r.gold then 3 when r.silver is not null and total>=r.silver then 2 when r.bronze is not null and total>=r.bronze then 1 else 0 end;
 if g.id is null or not g.active or g.stock<1 or lv<g.level then raise exception 'Regalo no disponible para tu nivel'; end if;
 insert into public.promo_rewards(person_id,gift_id) values(p_id,p_gift) returning id into x;
 update public.promo_gifts set stock=stock-1 where id=p_gift;
 return x; end $$;
create function public.promo_reward_status(p_reward uuid,p_status text) returns void language plpgsql set search_path='' as $$
 declare r public.promo_rewards; begin
 select * into r from public.promo_rewards where id=p_reward for update;
 if r.id is null or not ((r.status='requested' and p_status in ('approved','rejected')) or (r.status='approved' and p_status in ('delivered','rejected'))) then raise exception 'Transición no permitida'; end if;
 update public.promo_rewards set status=p_status,delivered_at=case when p_status='delivered' then now() else null end where id=p_reward;
 if p_status='rejected' then update public.promo_gifts set stock=stock+1 where id=r.gift_id; end if;
 end $$;
revoke all on function public.promo_throttle(text,int),public.promo_register(text,text,text,text,text,text),public.promo_login(text,text),public.promo_total(uuid),public.promo_claim(uuid,uuid),public.promo_reward_status(uuid,text) from public,anon,authenticated;
grant execute on function public.promo_throttle(text,int),public.promo_register(text,text,text,text,text,text),public.promo_login(text,text),public.promo_total(uuid),public.promo_claim(uuid,uuid),public.promo_reward_status(uuid,text) to service_role;
commit;