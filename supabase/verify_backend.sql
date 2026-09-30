-- Run in SQL Editor on the EXACT project connected to the Lovable app.
-- Read-only diagnostics: this script does not modify data.

-- 1) Confirm the core tables exist.
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('sellers', 'products', 'product_images', 'categories', 'services')
ORDER BY table_name;

-- 2) Confirm payment/product columns exist.
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'sellers' AND column_name IN ('payment_methods', 'payment_details', 'user_id', 'can_publish'))
    OR (table_name = 'products' AND column_name IN ('seller_id', 'status', 'delivery_location', 'contact_email'))
    OR (table_name = 'product_images' AND column_name IN ('product_id', 'url', 'position'))
    OR (table_name = 'services' AND column_name IN (
      'seller_id', 'title', 'category', 'description', 'price_from',
      'pricing_details', 'municipality', 'contact_phone', 'travel_mode',
      'portfolio_urls', 'is_available', 'availability_note', 'working_days',
      'working_hours', 'service_area', 'contact_email', 'status', 'rejection_reason'
    ))
  )
ORDER BY table_name, ordinal_position;

-- 3) Inspect active row-level security policies for the critical tables.
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('sellers', 'products', 'product_images', 'services')
ORDER BY tablename, cmd, policyname;

-- 4) Check whether the protection triggers are installed.
SELECT event_object_table AS table_name, trigger_name, action_timing, event_manipulation
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND trigger_name IN ('guard_seller_privileged_fields', 'guard_product_privileged_fields')
ORDER BY event_object_table, trigger_name;
