begin;
create table public.promo_advisors (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 2 and 100),
 active boolean not null default true, created_at timestamptz not null default now()
);
create unique index promo_advisors_name_unique on public.promo_advisors(lower(trim(name)));
create table public.promo_groups (
 id uuid primary key default gen_random_uuid(), advisor_id uuid not null references public.promo_advisors(id),
 name text not null check(length(trim(name)) between 1 and 100), active boolean not null default true,
 created_at timestamptz not null default now(), unique(id,advisor_id)
);
create unique index promo_groups_name_unique on public.promo_groups(advisor_id,lower(trim(name)));
alter table public.promo_people
 add column advisor_id uuid references public.promo_advisors(id),
 add column group_id uuid,
 add constraint promo_people_group_advisor_fk foreign key(group_id,advisor_id) references public.promo_groups(id,advisor_id),
 add constraint promo_people_assignment_pair check ((advisor_id is null)=(group_id is null));
create index promo_people_advisor_group_idx on public.promo_people(advisor_id,group_id);
create table public.promo_selfies (
 person_id uuid primary key references public.promo_people(id) on delete cascade,
 jpeg bytea not null check (octet_length(jpeg) between 128 and 262144
  and substring(jpeg from 1 for 3)=decode('ffd8ff','hex') and substring(jpeg from octet_length(jpeg)-1 for 2)=decode('ffd9','hex')),
 captured_at timestamptz not null default now()
);
do $$ declare t text; begin foreach t in array array['promo_advisors','promo_groups','promo_selfies'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated, public',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop; end $$;
create function public.promo_register_enrolled(p_username text,p_name text,p_phone text,p_locality text,p_email text,p_password text,p_kind text,p_advisor uuid,p_group uuid,p_selfie_base64 text)
 returns uuid language plpgsql set search_path='' as $$
 declare x uuid; a uuid; g uuid; photo bytea; begin
 if p_kind is null or p_kind not in ('seller','promoter') then raise exception 'Selecciona tu tipo de registro'; end if;
 if p_password is null or octet_length(p_password)<8 or octet_length(p_password)>72 then raise exception 'Contraseña inválida'; end if;
 select id into a from public.promo_advisors where id=p_advisor and active for share;
 select id into g from public.promo_groups where id=p_group and advisor_id=a and active for share;
 if a is null or g is null then raise exception 'Selecciona un asesor y un grupo activos que correspondan'; end if;
 if p_selfie_base64 is null or length(p_selfie_base64) not between 172 and 349528 or p_selfie_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'Captura una selfie válida'; end if;
 photo=decode(p_selfie_base64,'base64');
 if octet_length(photo) not between 128 and 262144 or substring(photo from 1 for 3)<>decode('ffd8ff','hex') or substring(photo from octet_length(photo)-1 for 2)<>decode('ffd9','hex') then raise exception 'Captura una selfie válida'; end if;
 insert into public.promo_people(username,full_name,phone,locality,email,password_hash,kind,advisor_id,group_id)
 values(p_username,p_name,p_phone,p_locality,p_email,extensions.crypt(p_password,extensions.gen_salt('bf',11)),p_kind,a,g) returning id into x;
 insert into public.promo_selfies(person_id,jpeg) values(x,photo);
 return x; end $$;
create function public.promo_selfie_for(p_id uuid) returns text language sql stable set search_path='' as $$
 select replace(encode(jpeg,'base64'),chr(10),'') from public.promo_selfies where person_id=p_id
$$;
revoke all on function public.promo_register_enrolled(text,text,text,text,text,text,text,uuid,uuid,text),public.promo_selfie_for(uuid) from public,anon,authenticated;
grant execute on function public.promo_register_enrolled(text,text,text,text,text,text,text,uuid,uuid,text),public.promo_selfie_for(uuid) to service_role;
commit;