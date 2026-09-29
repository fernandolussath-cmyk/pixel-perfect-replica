/**
 * Canonical first-row headers for the Google Sheets-backed marketplace data.
 * IDs are stored as text; JSON fields are serialized JSON strings.
 */
export const BAZAR_SHEETS_SCHEMA: Record<string, string[]> = {
  sellers: ["id","user_id","full_name","store_name","phone","municipality","address","can_publish","account_status","block_reason","payment_methods","payment_details","created_at","updated_at"],
  products: ["id","seller_id","category_id","name","description","price","quantity","location","delivery_location","contact_phone","contact_email","condition","status","sold_count","is_demo","rejection_reason","created_at","updated_at"],
  product_images: ["id","product_id","url","position","created_at"],
  categories: ["id","name","slug","description","active","position","created_at"],
  municipalities: ["id","name","active"],
  user_roles: ["user_id","role","created_at"],
  sales: ["id","product_id","seller_id","buyer_name","amount","created_at"],
  commissions: ["id","sale_id","seller_id","percent","amount","status","created_at","paid_at"],
  commission_payments: ["id","commission_id","seller_id","amount","paid_on","method","reference","proof_path","status","admin_note","confirmed_at","created_at"],
  notifications: ["id","type","message","metadata","read","created_at"],
  comments: ["id","product_id","author_name","text","status","created_at"],
  product_reservations: ["id","product_id","buyer_name","buyer_phone","buyer_address","public_landmarks","payment_method","status","expires_at","resolved_at","created_at"],
  site_settings: ["id","contact_email","admin_email","whatsapp","instagram_url","delivery_note","updated_at"],
  bank_settings: ["id","bank_name","account_holder","account_number","iban","notes","updated_at"],
};
