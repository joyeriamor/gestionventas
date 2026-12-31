-- Automatic, auditable assignment by exact name and advisor. Manual overrides are retained.
ALTER TABLE public.promo_sales
  ADD COLUMN IF NOT EXISTS assignment_method text CHECK (assignment_method IN ('automatic','manual')),
  ADD COLUMN IF NOT EXISTS linked_at timestamptz;
UPDATE public.promo_sales SET assignment_method='manual',linked_at=coalesce(linked_at,synced_at) WHERE person_id IS NOT NULL AND assignment_method IS NULL;

CREATE OR REPLACE FUNCTION public.promo_match_name(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path TO ''
AS $function$
 SELECT translate(upper(btrim(regexp_replace(p_value,'[[:space:]]+',' ','g'))),'ÁÉÍÓÚÜ','AEIOUU')
$function$;
REVOKE ALL ON FUNCTION public.promo_match_name(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_match_name(text) TO service_role;

CREATE INDEX IF NOT EXISTS promo_people_match_name_idx ON public.promo_people (public.promo_match_name(full_name),advisor_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS promo_advisors_match_name_idx ON public.promo_advisors (public.promo_match_name(name));
CREATE INDEX IF NOT EXISTS promo_sales_unlinked_match_idx ON public.promo_sales (public.promo_match_name(customer),public.promo_match_name(source_advisor_name)) WHERE person_id IS NULL AND assignment_method IS DISTINCT FROM 'manual' AND NOT cancelled;

CREATE OR REPLACE FUNCTION public.promo_link_sales(p_keys text[], p_person uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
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
  UPDATE public.promo_sales SET person_id=p_person,assignment_method='manual',linked_at=now() WHERE source_key=ANY(p_keys);
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>n THEN RAISE EXCEPTION 'Uno o más folios ya no están disponibles. Actualiza la lista.'; END IF;
  RETURN affected;
END
$function$;

CREATE OR REPLACE FUNCTION public.promo_autolink_sales(p_keys text[] DEFAULT NULL, p_recheck text[] DEFAULT NULL, p_reset_manual boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
DECLARE linked integer; reset_count integer:=0;
BEGIN
  IF p_reset_manual THEN
    IF p_keys IS NULL OR cardinality(p_keys)<1 OR cardinality(p_keys)>200 OR (SELECT count(DISTINCT k) FROM unnest(p_keys) k)<>cardinality(p_keys) THEN RAISE EXCEPTION 'Selecciona de 1 a 200 folios distintos.'; END IF;
    UPDATE public.promo_sales SET person_id=NULL,assignment_method=NULL,linked_at=NULL WHERE source_key=ANY(p_keys);
    GET DIAGNOSTICS reset_count=ROW_COUNT;
    IF reset_count<>cardinality(p_keys) THEN RAISE EXCEPTION 'Uno o más folios ya no están disponibles.'; END IF;
  ELSIF p_recheck IS NOT NULL THEN
    UPDATE public.promo_sales SET person_id=NULL,assignment_method=NULL,linked_at=NULL WHERE source_key=ANY(p_recheck) AND assignment_method='automatic';
    GET DIAGNOSTICS reset_count=ROW_COUNT;
  END IF;
  WITH matches AS (
    SELECT s.source_key,min(p.id::text)::uuid AS person_id,count(*) AS n
    FROM public.promo_sales s
    JOIN public.promo_people p ON p.status='active' AND public.promo_match_name(p.full_name)=public.promo_match_name(s.customer)
    JOIN public.promo_advisors a ON a.id=p.advisor_id AND public.promo_match_name(a.name)=public.promo_match_name(s.source_advisor_name)
    WHERE s.person_id IS NULL AND s.assignment_method IS DISTINCT FROM 'manual' AND NOT s.cancelled
      AND public.promo_match_name(s.customer)<>'' AND public.promo_match_name(s.source_advisor_name)<>''
      AND (p_keys IS NULL OR s.source_key=ANY(p_keys))
    GROUP BY s.source_key
  )
  UPDATE public.promo_sales s SET person_id=m.person_id,assignment_method='automatic',linked_at=now()
  FROM matches m WHERE s.source_key=m.source_key AND m.n=1 AND s.person_id IS NULL AND s.assignment_method IS DISTINCT FROM 'manual' AND NOT s.cancelled;
  GET DIAGNOSTICS linked=ROW_COUNT;
  RETURN jsonb_build_object('linked',linked,'reset',reset_count);
END
$function$;
REVOKE ALL ON FUNCTION public.promo_autolink_sales(text[],text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_autolink_sales(text[],text[],boolean) TO service_role;
REVOKE ALL ON FUNCTION public.promo_link_sales(text[],uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.promo_link_sales(text[],uuid) TO service_role;