begin;
-- Existing records, if any, retain their original promoter category.
alter table public.promo_people add column kind text not null default 'promoter' check (kind in ('seller','promoter'));
alter table public.promo_gifts add column kind text not null default 'promoter' check (kind in ('seller','promoter'));
alter table public.promo_rules drop constraint promo_rules_id_check;
alter table public.promo_rules add constraint promo_rules_id_check check (id in (1,2));
insert into public.promo_rules(id) values (2);
create function public.promo_register_kind(p_username text,p_name text,p_phone text,p_locality text,p_email text,p_password text,p_kind text)
returns uuid language plpgsql set search_path='' as $$
declare x uuid; begin
if p_kind is null or p_kind not in ('seller','promoter') then raise exception 'Selecciona tu tipo de registro'; end if;
if octet_length(p_password)<8 or octet_length(p_password)>72 then raise exception 'Contraseña inválida'; end if;
insert into public.promo_people(username,full_name,phone,locality,email,password_hash,kind)
values(p_username,p_name,p_phone,p_locality,p_email,extensions.crypt(p_password,extensions.gen_salt('bf',11)),p_kind) returning id into x;
return x; end $$;
revoke all on function public.promo_register_kind(text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.promo_register_kind(text,text,text,text,text,text,text) to service_role;
create or replace function public.promo_total(p_id uuid) returns numeric language sql stable set search_path='' as $$
select coalesce(sum(case when r.metric='gross' then s.gross else coalesce(s.net,0) end),0)
from public.promo_sales s join public.promo_people p on p.id=s.person_id
join public.promo_rules r on r.id=case when p.kind='seller' then 2 else 1 end
where p.id=p_id and not s.cancelled and (r.period_start is null or s.sale_date>=r.period_start) and (r.period_end is null or s.sale_date<=r.period_end)
$$;
create or replace function public.promo_claim(p_id uuid,p_gift uuid) returns uuid language plpgsql set search_path='' as $$
declare g public.promo_gifts; r public.promo_rules; p public.promo_people; total numeric; lv int; x uuid; begin
select * into p from public.promo_people where id=p_id and status='active';
if p.id is null then raise exception 'Cuenta pendiente de autorización'; end if;
select * into g from public.promo_gifts where id=p_gift for update;
select * into r from public.promo_rules where id=case when p.kind='seller' then 2 else 1 end;
total=public.promo_total(p_id); lv=case when r.gold is not null and total>=r.gold then 3 when r.silver is not null and total>=r.silver then 2 when r.bronze is not null and total>=r.bronze then 1 else 0 end;
if g.id is null or g.kind<>p.kind or not g.active or g.stock<1 or lv<g.level then raise exception 'Regalo no disponible para tu tipo de cuenta o nivel'; end if;
insert into public.promo_rewards(person_id,gift_id) values(p_id,p_gift) returning id into x;
update public.promo_gifts set stock=stock-1 where id=p_gift;
return x; end $$;
commit;