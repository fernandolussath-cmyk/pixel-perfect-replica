-- Corrige definitivamente a ambiguidade entre a coluna tracking_code
-- e o parâmetro de saída tracking_code das funções PL/pgSQL do Express.
-- Mantém as assinaturas atuais para não quebrar o frontend.
BEGIN;

ALTER FUNCTION public.create_marketplace_express_delivery(
  uuid, text, text, text, uuid, uuid, text
) SET plpgsql.variable_conflict = 'use_column';

ALTER FUNCTION public.create_external_express_delivery(
  text, text, text, text, text, text, text, text, text, text, integer,
  text, text, text, uuid, uuid, text
) SET plpgsql.variable_conflict = 'use_column';

NOTIFY pgrst, 'reload schema';

COMMIT;
