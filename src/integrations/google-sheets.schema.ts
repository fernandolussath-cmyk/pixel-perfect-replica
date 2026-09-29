/** Google Sheets headers mapped to current Supabase public tables. */
export const BAZAR_SHEETS_SCHEMA: Record<string, string[]> = {
 bank_settings:["account_holder","account_number","bank_name","iban","id","notes","updated_at"],
 categories:["active","created_at","description","id","name","position","slug"],
 comments:["author_name","created_at","id","product_id","status","text"],
 commission_payments:["admin_note","amount","commission_id","confirmed_at","created_at","id","method","paid_on","proof_path","reference","seller_id","status"],
 commissions:["amount","created_at","id","paid_at","percent","sale_id","seller_id","status"],
 municipalities:["active","country","created_at","id","name","province"],
 notifications:["created_at","id","message","metadata","read","recipient","type"],
 product_images:["created_at","id","position","product_id","url"],
 product_reservations:["buyer_address","buyer_name","buyer_phone","created_at","expires_at","id","payment_method","product_id","public_landmarks","resolved_at","seller_id","status"],
 products:["category_id","condition","contact_phone","created_at","description","delivery_location","contact_email","id","is_demo","location","name","price","quantity","rejection_reason","seller_id","sold_count","status","updated_at"],
 profiles:["address","avatar_url","created_at","full_name","id","municipality","phone"],
 sales:["amount","buyer_name","created_at","id","product_id","seller_id","sold_at","status"],
 sellers:["account_status","address","block_reason","can_publish","created_at","full_name","id","logo_url","municipality","phone","payment_details","payment_methods","store_name","user_id"],
 site_settings:["admin_email","contact_email","delivery_note","id","instagram_url","updated_at","whatsapp"],
 user_roles:["created_at","id","role","user_id"],
};
