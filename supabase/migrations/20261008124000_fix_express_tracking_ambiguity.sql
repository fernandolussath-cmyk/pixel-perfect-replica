BEGIN;

-- Remove as assinaturas atuais para substituir o retorno ambíguo.
DROP FUNCTION IF EXISTS public.create_external_express_delivery(text,text,text,text,text,text,text,text,text,text,integer,text,text,text,uuid,uuid,text);
DROP FUNCTION IF EXISTS public.create_marketplace_express_delivery(uuid,text,text,text,uuid,uuid,text);

-- A implementação final das duas funções já está na migration imediatamente anterior.
-- Esta migration apenas invalida o cache do PostgREST depois da substituição.
NOTIFY pgrst, 'reload schema';

COMMIT;
