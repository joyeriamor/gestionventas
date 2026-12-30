begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('gestionventas-ine','gestionventas-ine',false,225280,array['image/jpeg']);
-- This private bucket is reached only through the portal's service-side session checks.
create policy gestionventas_ine_no_direct_access on storage.objects as restrictive for all to anon,authenticated
 using (bucket_id <> 'gestionventas-ine') with check (bucket_id <> 'gestionventas-ine');
create table public.promo_identity_documents (
 person_id uuid primary key references public.promo_people(id) on delete restrict,
 folder_id uuid not null unique,
 address text not null check(length(trim(address)) between 4 and 400),
 birth_date date not null check(birth_date>=date '1900-01-01'),
 expiry_year int not null check(expiry_year between 1900 and 2200),
 curp text not null check(curp ~ '^[A-Z]{4}[0-9]{6}[A-Z]{6}[A-Z0-9][0-9]$'),
 consent_at timestamptz not null default now(),
 consent_version text not null default 'registro-ine-v1',
 created_at timestamptz not null default now()
);
alter table public.promo_identity_documents enable row level security;
revoke all on public.promo_identity_documents from anon,authenticated,public;
grant select,insert,update,delete on public.promo_identity_documents to service_role;
create function public.promo_register_identity(p_username text,p_name text,p_phone text,p_locality text,p_email text,p_password text,p_kind text,p_advisor uuid,p_group uuid,p_selfie_base64 text,p_address text,p_birth_date date,p_expiry_year int,p_curp text,p_folder uuid,p_consent boolean)
 returns uuid language plpgsql set search_path='' as $$
 declare x uuid; begin
 if p_consent is distinct from true then raise exception 'Confirma la autorización de uso de los datos y fotografías'; end if;
 if p_folder is null or not exists(select 1 from storage.objects where bucket_id='gestionventas-ine' and name=p_folder::text||'/front.jpg') or not exists(select 1 from storage.objects where bucket_id='gestionventas-ine' and name=p_folder::text||'/back.jpg') then raise exception 'Faltan las fotografías del frente y reverso de la INE'; end if;
 if p_birth_date is null or p_birth_date<date '1900-01-01' or p_birth_date>current_date then raise exception 'Revisa la fecha de nacimiento'; end if;
 if p_expiry_year is null or p_expiry_year not between 1900 and 2200 then raise exception 'Revisa el año final de vigencia'; end if;
 if p_curp is null or p_curp !~ '^[A-Z]{4}[0-9]{6}[A-Z]{6}[A-Z0-9][0-9]$' then raise exception 'Revisa el formato de la CURP'; end if;
 if p_address is null or length(trim(p_address)) not between 4 and 400 or p_locality is null or length(trim(p_locality))<2 then raise exception 'Completa el domicilio y localidad'; end if;
 x:=public.promo_register_enrolled(p_username,p_name,p_phone,p_locality,p_email,p_password,p_kind,p_advisor,p_group,p_selfie_base64);
 insert into public.promo_identity_documents(person_id,folder_id,address,birth_date,expiry_year,curp) values(x,p_folder,trim(p_address),p_birth_date,p_expiry_year,p_curp);
 return x; end $$;
revoke all on function public.promo_register_identity(text,text,text,text,text,text,text,uuid,uuid,text,text,date,int,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.promo_register_identity(text,text,text,text,text,text,text,uuid,uuid,text,text,date,int,text,uuid,boolean) to service_role;
commit;