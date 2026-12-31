-- One person, one participant account across both categories.
CREATE UNIQUE INDEX IF NOT EXISTS promo_identity_documents_curp_unique ON public.promo_identity_documents (curp);

-- Preserve source identity and readable advisor/group details after synchronizing.
ALTER TABLE public.promo_sales
  ADD COLUMN IF NOT EXISTS source_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS source_advisor_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_group_name text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.promo_link_sales(p_keys text[], p_person uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE n integer; affected integer;
BEGIN
  n:=cardinality(p_keys);
  IF n IS NULL OR n<1 OR n>200 OR EXISTS(SELECT 1 FROM unnest(p_keys) k WHERE k IS NULL OR length(k)>250) OR (SELECT count(DISTINCT k) FROM unnest(p_keys) k)<>n THEN
    RAISE EXCEPTION 'Selecciona de 1 a 200 folios distintos.';
  END IF;
  IF p_person IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.promo_people WHERE id=p_person AND status='active' FOR SHARE) THEN
    RAISE EXCEPTION 'Selecciona una vendedora o promotora activa.';
  END IF;
  UPDATE public.promo_sales SET person_id=p_person WHERE source_key=ANY(p_keys);
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>n THEN RAISE EXCEPTION 'Uno o más folios ya no están disponibles. Actualiza la lista.'; END IF;
  RETURN affected;
END
$function$;
REVOKE ALL ON FUNCTION public.promo_link_sales(text[],uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promo_link_sales(text[],uuid) TO service_role;