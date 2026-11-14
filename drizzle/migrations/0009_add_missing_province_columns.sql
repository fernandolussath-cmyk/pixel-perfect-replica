ALTER TABLE public.mototaxi_drivers ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.mototaxi_passengers ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.mototaxi_passengers ADD COLUMN IF NOT EXISTS municipality text;
ALTER TABLE public.food_restaurants ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.express_drivers ADD COLUMN IF NOT EXISTS province text;