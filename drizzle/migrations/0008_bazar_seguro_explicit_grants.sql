-- Remove inherited/default grants before restoring the least-privilege surface.
REVOKE ALL ON public.safety_cards FROM anon, authenticated;
REVOKE ALL ON public.safety_card_keys FROM anon, authenticated;
REVOKE ALL ON public.safety_card_events FROM anon, authenticated;
GRANT SELECT (id,user_id,holder_id,category,public_code,status,issued_at,expires_at,replaced_by,created_by) ON public.safety_cards TO authenticated;
GRANT SELECT ON public.safety_card_events TO authenticated;
REVOKE ALL ON FUNCTION public.safety_card_token(uuid),public.safety_holder(text,uuid),public.safety_card_public(uuid),public.safety_issue_internal(text,uuid,boolean),public.safety_eligibility_trigger() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.manage_safety_card(text,text,uuid,uuid),public.my_safety_cards(),public.admin_safety_cards() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_safety_card(text,text,uuid,uuid),public.my_safety_cards(),public.admin_safety_cards() TO authenticated;