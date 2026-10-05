-- Commission payments are now made exclusively by reference.
-- Remove any previously stored bank details so they cannot be exposed by the application.
UPDATE public.bank_settings
SET bank_name = '',
    account_holder = '',
    account_number = '',
    iban = '',
    notes = 'Pagamentos de comissões exclusivamente por referência. Entidade: 00116. Referência: 926892288.',
    updated_at = now()
WHERE id = true;
