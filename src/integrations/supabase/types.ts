export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      affiliate_clicks: {
        Row: {
          affiliate_id: string
          created_at: string
          id: string
          product_id: string
          visitor_key: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          created_at?: string
          id?: string
          product_id: string
          visitor_key: string
        }
        Update: {
          affiliate_id?: string
          created_at?: string
          id?: string
          product_id?: string
          visitor_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_clicks_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_clicks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_commissions: {
        Row: {
          affiliate_id: string
          amount_kz: number
          base_amount_kz: number
          created_at: string
          delivered_at: string | null
          id: string
          paid_at: string | null
          payout_request_id: string | null
          percent: number
          product_id: string
          product_name_snapshot: string
          quantity: number
          reservation_id: string
          sale_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          amount_kz: number
          base_amount_kz: number
          created_at?: string
          delivered_at?: string | null
          id?: string
          paid_at?: string | null
          payout_request_id?: string | null
          percent: number
          product_id: string
          product_name_snapshot?: string
          quantity: number
          reservation_id: string
          sale_id: string
          status?: string
        }
        Update: {
          affiliate_id?: string
          amount_kz?: number
          base_amount_kz?: number
          created_at?: string
          delivered_at?: string | null
          id?: string
          paid_at?: string | null
          payout_request_id?: string | null
          percent?: number
          product_id?: string
          product_name_snapshot?: string
          quantity?: number
          reservation_id?: string
          sale_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_commissions_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_commissions_payout_request_id_fkey"
            columns: ["payout_request_id"]
            isOneToOne: false
            referencedRelation: "affiliate_payout_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_commissions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_commissions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_commissions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_payout_allocations: {
        Row: {
          amount_kz: number
          commission_id: string | null
          created_at: string
          id: string
          payout_request_id: string
          recruitment_reward_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_kz: number
          commission_id?: string | null
          created_at?: string
          id?: string
          payout_request_id: string
          recruitment_reward_id?: string | null
          status?: string
        }
        Update: {
          amount_kz?: number
          commission_id?: string | null
          created_at?: string
          id?: string
          payout_request_id?: string
          recruitment_reward_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_payout_allocations_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: false
            referencedRelation: "affiliate_commissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_payout_allocations_payout_request_id_fkey"
            columns: ["payout_request_id"]
            isOneToOne: false
            referencedRelation: "affiliate_payout_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_payout_allocations_recruitment_reward_id_fkey"
            columns: ["recruitment_reward_id"]
            isOneToOne: false
            referencedRelation: "affiliate_recruitment_rewards"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_payout_requests: {
        Row: {
          admin_note: string
          affiliate_id: string
          amount_kz: number
          client_request_key: string | null
          id: string
          note: string
          payment_date: string | null
          payment_observation: string
          payment_reference: string
          requested_at: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string
          affiliate_id: string
          amount_kz: number
          client_request_key?: string | null
          id?: string
          note?: string
          payment_date?: string | null
          payment_observation?: string
          payment_reference?: string
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          admin_note?: string
          affiliate_id?: string
          amount_kz?: number
          client_request_key?: string | null
          id?: string
          note?: string
          payment_date?: string | null
          payment_observation?: string
          payment_reference?: string
          requested_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_payout_requests_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_payout_status_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: string
          new_status: string
          note: string
          old_status: string | null
          payout_request_id: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_status: string
          note?: string
          old_status?: string | null
          payout_request_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_status?: string
          note?: string
          old_status?: string | null
          payout_request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_payout_status_history_payout_request_id_fkey"
            columns: ["payout_request_id"]
            isOneToOne: false
            referencedRelation: "affiliate_payout_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_program_settings: {
        Row: {
          daily_payout_limit_kz: number
          id: boolean
          minimum_payout_kz: number
          processing_hours_max: number
          processing_hours_min: number
          referral_reward_months: number
          referral_reward_percent: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          daily_payout_limit_kz?: number
          id?: boolean
          minimum_payout_kz?: number
          processing_hours_max?: number
          processing_hours_min?: number
          referral_reward_months?: number
          referral_reward_percent?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          daily_payout_limit_kz?: number
          id?: boolean
          minimum_payout_kz?: number
          processing_hours_max?: number
          processing_hours_min?: number
          referral_reward_months?: number
          referral_reward_percent?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      affiliate_recruitment_attributions: {
        Row: {
          created_at: string
          id: string
          recruiter_affiliate_id: string
          referral_code_snapshot: string
          referred_user_id: string
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          recruiter_affiliate_id: string
          referral_code_snapshot: string
          referred_user_id: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          recruiter_affiliate_id?: string
          referral_code_snapshot?: string
          referred_user_id?: string
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_recruitment_attributions_recruiter_affiliate_id_fkey"
            columns: ["recruiter_affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_recruitment_rewards: {
        Row: {
          created_at: string
          eligible_commission_amount_kz: number
          id: string
          paid_at: string | null
          payout_request_id: string | null
          percent: number
          recruited_affiliate_id: string
          recruiter_affiliate_id: string
          reward_amount_kz: number
          reward_window_expires_at: string
          reward_window_started_at: string
          source_commission_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          eligible_commission_amount_kz: number
          id?: string
          paid_at?: string | null
          payout_request_id?: string | null
          percent: number
          recruited_affiliate_id: string
          recruiter_affiliate_id: string
          reward_amount_kz: number
          reward_window_expires_at: string
          reward_window_started_at: string
          source_commission_id: string
          status?: string
        }
        Update: {
          created_at?: string
          eligible_commission_amount_kz?: number
          id?: string
          paid_at?: string | null
          payout_request_id?: string | null
          percent?: number
          recruited_affiliate_id?: string
          recruiter_affiliate_id?: string
          reward_amount_kz?: number
          reward_window_expires_at?: string
          reward_window_started_at?: string
          source_commission_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_recruitment_rewards_payout_request_id_fkey"
            columns: ["payout_request_id"]
            isOneToOne: false
            referencedRelation: "affiliate_payout_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_recruitment_rewards_recruited_affiliate_id_fkey"
            columns: ["recruited_affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_recruitment_rewards_recruiter_affiliate_id_fkey"
            columns: ["recruiter_affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_recruitment_rewards_source_commission_id_fkey"
            columns: ["source_commission_id"]
            isOneToOne: true
            referencedRelation: "affiliate_commissions"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_status_history: {
        Row: {
          affiliate_id: string
          changed_at: string
          changed_by: string | null
          id: string
          new_status: string
          old_status: string | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          affiliate_id: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_status: string
          old_status?: string | null
          reason?: string
        }
        Update: {
          affiliate_id?: string
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_status?: string
          old_status?: string | null
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_status_history_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliates: {
        Row: {
          affiliate_type: string
          block_reason: string | null
          code: string
          created_at: string
          id: string
          recruited_at: string | null
          recruited_by_affiliate_id: string | null
          recruitment_locked: boolean
          status: string
          subscription_expires_at: string | null
          subscription_months: number | null
          subscription_started_at: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_type?: string
          block_reason?: string | null
          code: string
          created_at?: string
          id?: string
          recruited_at?: string | null
          recruited_by_affiliate_id?: string | null
          recruitment_locked?: boolean
          status?: string
          subscription_expires_at?: string | null
          subscription_months?: number | null
          subscription_started_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          affiliate_type?: string
          block_reason?: string | null
          code?: string
          created_at?: string
          id?: string
          recruited_at?: string | null
          recruited_by_affiliate_id?: string | null
          recruitment_locked?: boolean
          status?: string
          subscription_expires_at?: string | null
          subscription_months?: number | null
          subscription_started_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliates_recruited_by_affiliate_id_fkey"
            columns: ["recruited_by_affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_settings: {
        Row: {
          account_holder: string
          account_number: string
          bank_name: string
          iban: string
          id: boolean
          notes: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_holder?: string
          account_number?: string
          bank_name?: string
          iban?: string
          id?: boolean
          notes?: string
          updated_at?: string
        }
        Update: {
          account_holder?: string
          account_number?: string
          bank_name?: string
          iban?: string
          id?: boolean
          notes?: string
          updated_at?: string
        }
        Relationships: []
      }
      buyer_payment_proofs: {
        Row: {
          admin_note: string | null
          buyer_phone: string
          id: string
          proof_path: string
          reservation_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          buyer_phone: string
          id?: string
          proof_path: string
          reservation_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string
        }
        Update: {
          admin_note?: string | null
          buyer_phone?: string
          id?: string
          proof_path?: string
          reservation_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "buyer_payment_proofs_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          active: boolean
          created_at: string
          description: string
          id: string
          name: string
          position: number
          slug: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          name: string
          position?: number
          slug: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          name?: string
          position?: number
          slug?: string
        }
        Relationships: []
      }
      chat_conversations: {
        Row: {
          context_id: string
          context_type: string
          created_at: string
          customer_user_id: string
          id: string
          last_message_at: string
          recipient_user_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          context_id: string
          context_type: string
          created_at?: string
          customer_user_id: string
          id?: string
          last_message_at?: string
          recipient_user_id: string
          status?: string
        }
        Update: {
          context_id?: string
          context_type?: string
          created_at?: string
          customer_user_id?: string
          id?: string
          last_message_at?: string
          recipient_user_id?: string
          status?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          read_at: string | null
          sender_user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          read_at?: string | null
          sender_user_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          read_at?: string | null
          sender_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_presence: {
        Row: {
          available: boolean
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          last_seen_at?: string
          user_id: string
        }
        Update: {
          available?: boolean
          last_seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      comments: {
        Row: {
          author_name: string
          created_at: string
          id: string
          product_id: string
          status: string
          text: string
        }
        ComputedFields: never
        Insert: {
          author_name: string
          created_at?: string
          id?: string
          product_id: string
          status?: string
          text: string
        }
        Update: {
          author_name?: string
          created_at?: string
          id?: string
          product_id?: string
          status?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_payments: {
        Row: {
          admin_note: string | null
          amount: number
          commission_id: string
          confirmed_at: string | null
          created_at: string
          id: string
          method: string
          paid_on: string
          proof_path: string | null
          reference: string
          seller_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount: number
          commission_id: string
          confirmed_at?: string | null
          created_at?: string
          id?: string
          method?: string
          paid_on: string
          proof_path?: string | null
          reference?: string
          seller_id: string
          status?: string
        }
        Update: {
          admin_note?: string | null
          amount?: number
          commission_id?: string
          confirmed_at?: string | null
          created_at?: string
          id?: string
          method?: string
          paid_on?: string
          proof_path?: string | null
          reference?: string
          seller_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_payments_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: false
            referencedRelation: "commissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      commissions: {
        Row: {
          amount: number
          created_at: string
          id: string
          paid_at: string | null
          percent: number
          sale_id: string
          seller_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          paid_at?: string | null
          percent?: number
          sale_id: string
          seller_id: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          paid_at?: string | null
          percent?: number
          sale_id?: string
          seller_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "commissions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      company_service_coverage: {
        Row: {
          created_at: string
          id: string
          municipality: string | null
          province: string
          service_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          municipality?: string | null
          province: string
          service_id: string
        }
        Update: {
          created_at?: string
          id?: string
          municipality?: string | null
          province?: string
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_service_coverage_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "company_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_service_coverage_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "company_services_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      company_service_request_events: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          new_status: string
          note: string
          previous_status: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_status: string
          note?: string
          previous_status?: string | null
          request_id: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_status?: string
          note?: string
          previous_status?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_service_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "company_service_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      company_service_requests: {
        Row: {
          admin_notes: string
          admin_quote: number | null
          category_name_snapshot: string
          created_at: string
          customer_name: string
          customer_phone: string
          customer_user_id: string | null
          id: string
          location: string
          modality_snapshot: string
          notes: string
          preferred_date: string | null
          preferred_time: string | null
          pricing_snapshot: NonNullable<Json>
          request_code: string
          service_id: string | null
          service_title_snapshot: string
          status: string
          updated_at: string
          vehicle_model: string | null
          vehicle_type: string | null
          wash_type: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string
          admin_quote?: number | null
          category_name_snapshot?: string
          created_at?: string
          customer_name: string
          customer_phone: string
          customer_user_id?: string | null
          id?: string
          location: string
          modality_snapshot?: string
          notes?: string
          preferred_date?: string | null
          preferred_time?: string | null
          pricing_snapshot?: NonNullable<Json>
          request_code: string
          service_id?: string | null
          service_title_snapshot: string
          status?: string
          updated_at?: string
          vehicle_model?: string | null
          vehicle_type?: string | null
          wash_type?: string | null
        }
        Update: {
          admin_notes?: string
          admin_quote?: number | null
          category_name_snapshot?: string
          created_at?: string
          customer_name?: string
          customer_phone?: string
          customer_user_id?: string | null
          id?: string
          location?: string
          modality_snapshot?: string
          notes?: string
          preferred_date?: string | null
          preferred_time?: string | null
          pricing_snapshot?: NonNullable<Json>
          request_code?: string
          service_id?: string | null
          service_title_snapshot?: string
          status?: string
          updated_at?: string
          vehicle_model?: string | null
          vehicle_type?: string | null
          wash_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_service_requests_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "company_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_service_requests_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "company_services_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      company_services: {
        Row: {
          active: boolean
          category_id: string | null
          created_at: string
          custom_quote_required: boolean
          description: string
          id: string
          image_url: string
          modalities: NonNullable<Json>
          price_display_enabled: boolean
          pricing_options: NonNullable<Json>
          slug: string
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_id?: string | null
          created_at?: string
          custom_quote_required?: boolean
          description?: string
          id?: string
          image_url?: string
          modalities?: NonNullable<Json>
          price_display_enabled?: boolean
          pricing_options?: NonNullable<Json>
          slug: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category_id?: string | null
          created_at?: string
          custom_quote_required?: boolean
          description?: string
          id?: string
          image_url?: string
          modalities?: NonNullable<Json>
          price_display_enabled?: boolean
          pricing_options?: NonNullable<Json>
          slug?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      expo_push_tokens: {
        Row: {
          enabled: boolean
          expo_push_token: string
          platform: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          expo_push_token: string
          platform: string
          updated_at?: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          expo_push_token?: string
          platform?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      express_deliveries: {
        Row: {
          additional_fee: number
          assigned_driver_id: string | null
          base_price: number
          completed_at: string | null
          created_at: string
          delivery_address: string
          delivery_reference: string
          delivery_status: string
          delivery_type: string
          destination_zone_id: string | null
          discount_amount: number
          discount_percent: number
          id: string
          notes: string
          operational_note: string
          origin_zone_id: string | null
          package_description: string
          package_quantity: number
          package_size: string
          package_type: string
          package_weight: string
          payment_method: string
          payment_status: string
          picked_up_at: string | null
          pickup_address: string
          pickup_reference: string
          recipient_name: string
          recipient_phone: string
          recipient_received_by: string
          requester_user_id: string | null
          reservation_id: string | null
          sale_id: string | null
          seller_id: string | null
          sender_name: string
          sender_phone: string
          total_price: number
          tracking_code: string
          updated_at: string
          zone_fee: number
        }
        ComputedFields: never
        Insert: {
          additional_fee?: number
          assigned_driver_id?: string | null
          base_price?: number
          completed_at?: string | null
          created_at?: string
          delivery_address: string
          delivery_reference?: string
          delivery_status?: string
          delivery_type: string
          destination_zone_id?: string | null
          discount_amount?: number
          discount_percent?: number
          id?: string
          notes?: string
          operational_note?: string
          origin_zone_id?: string | null
          package_description?: string
          package_quantity?: number
          package_size?: string
          package_type?: string
          package_weight?: string
          payment_method?: string
          payment_status?: string
          picked_up_at?: string | null
          pickup_address: string
          pickup_reference?: string
          recipient_name: string
          recipient_phone: string
          recipient_received_by?: string
          requester_user_id?: string | null
          reservation_id?: string | null
          sale_id?: string | null
          seller_id?: string | null
          sender_name: string
          sender_phone: string
          total_price?: number
          tracking_code: string
          updated_at?: string
          zone_fee?: number
        }
        Update: {
          additional_fee?: number
          assigned_driver_id?: string | null
          base_price?: number
          completed_at?: string | null
          created_at?: string
          delivery_address?: string
          delivery_reference?: string
          delivery_status?: string
          delivery_type?: string
          destination_zone_id?: string | null
          discount_amount?: number
          discount_percent?: number
          id?: string
          notes?: string
          operational_note?: string
          origin_zone_id?: string | null
          package_description?: string
          package_quantity?: number
          package_size?: string
          package_type?: string
          package_weight?: string
          payment_method?: string
          payment_status?: string
          picked_up_at?: string | null
          pickup_address?: string
          pickup_reference?: string
          recipient_name?: string
          recipient_phone?: string
          recipient_received_by?: string
          requester_user_id?: string | null
          reservation_id?: string | null
          sale_id?: string | null
          seller_id?: string | null
          sender_name?: string
          sender_phone?: string
          total_price?: number
          tracking_code?: string
          updated_at?: string
          zone_fee?: number
        }
        Relationships: [
          {
            foreignKeyName: "express_deliveries_assigned_driver_id_fkey"
            columns: ["assigned_driver_id"]
            isOneToOne: false
            referencedRelation: "express_drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "express_deliveries_destination_zone_id_fkey"
            columns: ["destination_zone_id"]
            isOneToOne: false
            referencedRelation: "express_zones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "express_deliveries_origin_zone_id_fkey"
            columns: ["origin_zone_id"]
            isOneToOne: false
            referencedRelation: "express_zones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "express_deliveries_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "express_deliveries_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "express_deliveries_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      express_delivery_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          delivery_id: string
          id: string
          new_status: string
          note: string
          old_status: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          delivery_id: string
          id?: string
          new_status: string
          note?: string
          old_status?: string | null
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          delivery_id?: string
          id?: string
          new_status?: string
          note?: string
          old_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "express_delivery_status_history_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "express_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      express_drivers: {
        Row: {
          created_at: string
          full_name: string
          id: string
          municipality: string
          phone: string
          province: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string
          id?: string
          municipality?: string
          phone?: string
          province?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          municipality?: string
          phone?: string
          province?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      express_settings: {
        Row: {
          additional_fee: number
          base_price: number | null
          currency: string
          id: boolean
          marketplace_discount_percent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          additional_fee?: number
          base_price?: number | null
          currency?: string
          id?: boolean
          marketplace_discount_percent?: number
          updated_at?: string
        }
        Update: {
          additional_fee?: number
          base_price?: number | null
          currency?: string
          id?: boolean
          marketplace_discount_percent?: number
          updated_at?: string
        }
        Relationships: []
      }
      express_zones: {
        Row: {
          active: boolean
          created_at: string
          delivery_fee: number
          description: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          delivery_fee?: number
          description?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          delivery_fee?: number
          description?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      food_delivery_requests: {
        Row: {
          created_at: string
          delivery_address: string
          food_order_id: string
          id: string
          notes: string
          pickup_address: string
          recipient_name: string
          recipient_phone: string
          requested_by: string | null
          restaurant_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_address: string
          food_order_id: string
          id?: string
          notes?: string
          pickup_address: string
          recipient_name: string
          recipient_phone: string
          requested_by?: string | null
          restaurant_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          delivery_address?: string
          food_order_id?: string
          id?: string
          notes?: string
          pickup_address?: string
          recipient_name?: string
          recipient_phone?: string
          requested_by?: string | null
          restaurant_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_delivery_requests_food_order_id_fkey"
            columns: ["food_order_id"]
            isOneToOne: true
            referencedRelation: "food_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_delivery_requests_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "food_restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      food_menu_items: {
        Row: {
          available: boolean
          category: string
          created_at: string
          description: string
          id: string
          image_path: string | null
          price_kz: number
          restaurant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          category: string
          created_at?: string
          description?: string
          id?: string
          image_path?: string | null
          price_kz: number
          restaurant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          available?: boolean
          category?: string
          created_at?: string
          description?: string
          id?: string
          image_path?: string | null
          price_kz?: number
          restaurant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_menu_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "food_restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      food_order_events: {
        Row: {
          created_at: string
          id: string
          message: string
          order_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          order_id: string
          status: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          order_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "food_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      food_order_items: {
        Row: {
          id: string
          menu_item_id: string | null
          order_id: string
          quantity: number
          title: string
          unit_price_kz: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          menu_item_id?: string | null
          order_id: string
          quantity: number
          title: string
          unit_price_kz: number
        }
        Update: {
          id?: string
          menu_item_id?: string | null
          order_id?: string
          quantity?: number
          title?: string
          unit_price_kz?: number
        }
        Relationships: [
          {
            foreignKeyName: "food_order_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "food_menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "food_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      food_orders: {
        Row: {
          commission_kz: number
          commission_rate: number
          commission_status: string
          created_at: string
          customer_id: string
          customer_name: string
          customer_phone: string
          delivery_address: string | null
          fulfillment: string
          id: string
          notes: string
          payment_method: string
          payment_status: string
          restaurant_id: string
          status: string
          total_kz: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_kz?: number
          commission_rate?: number
          commission_status?: string
          created_at?: string
          customer_id: string
          customer_name: string
          customer_phone: string
          delivery_address?: string | null
          fulfillment: string
          id?: string
          notes?: string
          payment_method?: string
          payment_status?: string
          restaurant_id: string
          status?: string
          total_kz: number
          updated_at?: string
        }
        Update: {
          commission_kz?: number
          commission_rate?: number
          commission_status?: string
          created_at?: string
          customer_id?: string
          customer_name?: string
          customer_phone?: string
          delivery_address?: string | null
          fulfillment?: string
          id?: string
          notes?: string
          payment_method?: string
          payment_status?: string
          restaurant_id?: string
          status?: string
          total_kz?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "food_restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      food_restaurants: {
        Row: {
          address: string
          created_at: string
          description: string
          id: string
          is_open: boolean
          logo_path: string | null
          municipality: string
          name: string
          owner_id: string
          payment_instructions: string
          payment_methods: string[]
          phone: string
          province: string | null
          status: string
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          description?: string
          id?: string
          is_open?: boolean
          logo_path?: string | null
          municipality?: string
          name: string
          owner_id: string
          payment_instructions?: string
          payment_methods?: string[]
          phone: string
          province?: string | null
          status?: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string
          created_at?: string
          description?: string
          id?: string
          is_open?: boolean
          logo_path?: string | null
          municipality?: string
          name?: string
          owner_id?: string
          payment_instructions?: string
          payment_methods?: string[]
          phone?: string
          province?: string | null
          status?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      homepage_ads: {
        Row: {
          active: boolean
          created_at: string
          id: string
          position: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          position?: number
          storage_path: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          position?: number
          storage_path?: string
        }
        Relationships: []
      }
      mototaxi_driver_locations: {
        Row: {
          accuracy_m: number | null
          driver_id: string
          heading_deg: number | null
          id: number
          latitude: number
          longitude: number
          recorded_at: string
          ride_request_id: string | null
          speed_mps: number | null
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          driver_id: string
          heading_deg?: number | null
          id?: never
          latitude: number
          longitude: number
          recorded_at?: string
          ride_request_id?: string | null
          speed_mps?: number | null
        }
        Update: {
          accuracy_m?: number | null
          driver_id?: string
          heading_deg?: number | null
          id?: never
          latitude?: number
          longitude?: number
          recorded_at?: string
          ride_request_id?: string | null
          speed_mps?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mototaxi_driver_locations_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "mototaxi_available_drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mototaxi_driver_locations_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "mototaxi_drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mototaxi_driver_locations_ride_request_id_fkey"
            columns: ["ride_request_id"]
            isOneToOne: false
            referencedRelation: "mototaxi_ride_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      mototaxi_drivers: {
        Row: {
          accepted_payment_methods: string[]
          approval_status: string
          bi_back_photo_path: string | null
          bi_front_photo_path: string | null
          bi_number: string | null
          bi_status: string
          created_at: string
          documents_status: string
          full_name: string
          id: string
          is_available: boolean
          lat: number | null
          license_photo_path: string | null
          lng: number | null
          location_updated_at: string | null
          municipality: string
          phone: string
          photo_path: string | null
          photo_url: string | null
          province: string | null
          rating: number
          test_drive_notes: string | null
          test_drive_status: string
          trips_count: number
          updated_at: string
          user_id: string
          vehicle_color: string
          vehicle_make: string
          vehicle_model: string
          vehicle_photo_path: string | null
          vehicle_plate: string
          vehicle_type: string
        }
        ComputedFields: never
        Insert: {
          accepted_payment_methods?: string[]
          approval_status?: string
          bi_back_photo_path?: string | null
          bi_front_photo_path?: string | null
          bi_number?: string | null
          bi_status?: string
          created_at?: string
          documents_status?: string
          full_name?: string
          id?: string
          is_available?: boolean
          lat?: number | null
          license_photo_path?: string | null
          lng?: number | null
          location_updated_at?: string | null
          municipality?: string
          phone?: string
          photo_path?: string | null
          photo_url?: string | null
          province?: string | null
          rating?: number
          test_drive_notes?: string | null
          test_drive_status?: string
          trips_count?: number
          updated_at?: string
          user_id: string
          vehicle_color?: string
          vehicle_make?: string
          vehicle_model?: string
          vehicle_photo_path?: string | null
          vehicle_plate?: string
          vehicle_type?: string
        }
        Update: {
          accepted_payment_methods?: string[]
          approval_status?: string
          bi_back_photo_path?: string | null
          bi_front_photo_path?: string | null
          bi_number?: string | null
          bi_status?: string
          created_at?: string
          documents_status?: string
          full_name?: string
          id?: string
          is_available?: boolean
          lat?: number | null
          license_photo_path?: string | null
          lng?: number | null
          location_updated_at?: string | null
          municipality?: string
          phone?: string
          photo_path?: string | null
          photo_url?: string | null
          province?: string | null
          rating?: number
          test_drive_notes?: string | null
          test_drive_status?: string
          trips_count?: number
          updated_at?: string
          user_id?: string
          vehicle_color?: string
          vehicle_make?: string
          vehicle_model?: string
          vehicle_photo_path?: string | null
          vehicle_plate?: string
          vehicle_type?: string
        }
        Relationships: []
      }
      mototaxi_emergency_alerts: {
        Row: {
          actor_name: string
          actor_phone: string
          actor_role: string
          actor_user_id: string
          admin_status: string
          created_at: string
          id: string
          latitude: number | null
          location_accuracy_m: number | null
          location_source: string
          longitude: number | null
          note: string | null
          ride_request_id: string
          whatsapp_error: string | null
          whatsapp_message_id: string | null
          whatsapp_status: string
        }
        ComputedFields: never
        Insert: {
          actor_name: string
          actor_phone?: string
          actor_role: string
          actor_user_id: string
          admin_status?: string
          created_at?: string
          id?: string
          latitude?: number | null
          location_accuracy_m?: number | null
          location_source?: string
          longitude?: number | null
          note?: string | null
          ride_request_id: string
          whatsapp_error?: string | null
          whatsapp_message_id?: string | null
          whatsapp_status?: string
        }
        Update: {
          actor_name?: string
          actor_phone?: string
          actor_role?: string
          actor_user_id?: string
          admin_status?: string
          created_at?: string
          id?: string
          latitude?: number | null
          location_accuracy_m?: number | null
          location_source?: string
          longitude?: number | null
          note?: string | null
          ride_request_id?: string
          whatsapp_error?: string | null
          whatsapp_message_id?: string | null
          whatsapp_status?: string
        }
        Relationships: []
      }
      mototaxi_passengers: {
        Row: {
          bi_number: string
          bi_status: string
          created_at: string
          full_name: string
          id: string
          municipality: string | null
          phone: string
          photo_path: string | null
          province: string | null
          terms_accepted_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bi_number: string
          bi_status?: string
          created_at?: string
          full_name: string
          id?: string
          municipality?: string | null
          phone: string
          photo_path?: string | null
          province?: string | null
          terms_accepted_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bi_number?: string
          bi_status?: string
          created_at?: string
          full_name?: string
          id?: string
          municipality?: string | null
          phone?: string
          photo_path?: string | null
          province?: string | null
          terms_accepted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mototaxi_ride_requests: {
        Row: {
          accepted_at: string | null
          arrived_at: string | null
          commission_amount_kz: number
          commission_paid_at: string | null
          commission_payment_date: string | null
          commission_payment_proof_path: string | null
          commission_payment_reference: string | null
          commission_payment_submitted_at: string | null
          commission_rate_pct: number
          commission_status: string
          completed_at: string | null
          created_at: string
          destination_description: string
          destination_lat: number | null
          destination_lng: number | null
          driver_id: string
          driver_proposed_fare_kz: number | null
          estimated_distance_m: number | null
          expires_at: string
          fare_estimate_kz: number | null
          id: string
          passenger_name: string
          passenger_phone: string
          passenger_token: string
          passenger_user_id: string | null
          payment_method: string | null
          pickup_description: string
          pickup_lat: number | null
          pickup_lng: number | null
          price_mode: string
          responded_at: string | null
          started_at: string | null
          status: string
          trip_events: NonNullable<Json>
          vehicle_type: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          arrived_at?: string | null
          commission_amount_kz?: number
          commission_paid_at?: string | null
          commission_payment_date?: string | null
          commission_payment_proof_path?: string | null
          commission_payment_reference?: string | null
          commission_payment_submitted_at?: string | null
          commission_rate_pct?: number
          commission_status?: string
          completed_at?: string | null
          created_at?: string
          destination_description?: string
          destination_lat?: number | null
          destination_lng?: number | null
          driver_id: string
          driver_proposed_fare_kz?: number | null
          estimated_distance_m?: number | null
          expires_at?: string
          fare_estimate_kz?: number | null
          id?: string
          passenger_name: string
          passenger_phone: string
          passenger_token: string
          passenger_user_id?: string | null
          payment_method?: string | null
          pickup_description?: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          price_mode?: string
          responded_at?: string | null
          started_at?: string | null
          status?: string
          trip_events?: NonNullable<Json>
          vehicle_type?: string
        }
        Update: {
          accepted_at?: string | null
          arrived_at?: string | null
          commission_amount_kz?: number
          commission_paid_at?: string | null
          commission_payment_date?: string | null
          commission_payment_proof_path?: string | null
          commission_payment_reference?: string | null
          commission_payment_submitted_at?: string | null
          commission_rate_pct?: number
          commission_status?: string
          completed_at?: string | null
          created_at?: string
          destination_description?: string
          destination_lat?: number | null
          destination_lng?: number | null
          driver_id?: string
          driver_proposed_fare_kz?: number | null
          estimated_distance_m?: number | null
          expires_at?: string
          fare_estimate_kz?: number | null
          id?: string
          passenger_name?: string
          passenger_phone?: string
          passenger_token?: string
          passenger_user_id?: string | null
          payment_method?: string | null
          pickup_description?: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          price_mode?: string
          responded_at?: string | null
          started_at?: string | null
          status?: string
          trip_events?: NonNullable<Json>
          vehicle_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "mototaxi_ride_requests_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "mototaxi_available_drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mototaxi_ride_requests_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "mototaxi_drivers"
            referencedColumns: ["id"]
          },
        ]
      }
      mototaxi_ride_reviews: {
        Row: {
          comment: string | null
          created_at: string
          driver_id: string
          id: string
          rating: number
          ride_request_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          driver_id: string
          id?: string
          rating: number
          ride_request_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          driver_id?: string
          id?: string
          rating?: number
          ride_request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mototaxi_ride_reviews_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "mototaxi_available_drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mototaxi_ride_reviews_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "mototaxi_drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mototaxi_ride_reviews_ride_request_id_fkey"
            columns: ["ride_request_id"]
            isOneToOne: true
            referencedRelation: "mototaxi_ride_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      mototaxi_trip_duration_alerts: {
        Row: {
          admin_status: string
          created_at: string
          elapsed_minutes: number
          id: string
          ride_request_id: string
          started_at: string
          threshold_minutes: number
        }
        ComputedFields: never
        Insert: {
          admin_status?: string
          created_at?: string
          elapsed_minutes: number
          id?: string
          ride_request_id: string
          started_at: string
          threshold_minutes: number
        }
        Update: {
          admin_status?: string
          created_at?: string
          elapsed_minutes?: number
          id?: string
          ride_request_id?: string
          started_at?: string
          threshold_minutes?: number
        }
        Relationships: []
      }
      municipalities: {
        Row: {
          active: boolean
          country: string
          created_at: string
          id: string
          name: string
          province: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          country?: string
          created_at?: string
          id?: string
          name: string
          province?: string
        }
        Update: {
          active?: boolean
          country?: string
          created_at?: string
          id?: string
          name?: string
          province?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          message: string
          metadata: NonNullable<Json>
          read: boolean
          recipient: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          metadata?: NonNullable<Json>
          read?: boolean
          recipient?: string
          type: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          read?: boolean
          recipient?: string
          type?: string
        }
        Relationships: []
      }
      partner_codes: {
        Row: {
          active: boolean
          avatar_url: string | null
          code: string
          created_at: string
          expires_at: string
          id: string
          owner_name: string
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          avatar_url?: string | null
          code: string
          created_at?: string
          expires_at?: string
          id?: string
          owner_name?: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          avatar_url?: string | null
          code?: string
          created_at?: string
          expires_at?: string
          id?: string
          owner_name?: string
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      partner_payment_records: {
        Row: {
          amount_kz: number
          created_at: string
          id: string
          note: string
          paid_at: string
          paid_by: string | null
          partner_id: string
        }
        ComputedFields: never
        Insert: {
          amount_kz: number
          created_at?: string
          id?: string
          note?: string
          paid_at?: string
          paid_by?: string | null
          partner_id: string
        }
        Update: {
          amount_kz?: number
          created_at?: string
          id?: string
          note?: string
          paid_at?: string
          paid_by?: string | null
          partner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_payment_records_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partner_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_referrals: {
        Row: {
          category: string
          created_at: string
          id: string
          partner_id: string
          referred_name: string
          referred_user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          partner_id: string
          referred_name?: string
          referred_user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          partner_id?: string
          referred_name?: string
          referred_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_referrals_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partner_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_rewards: {
        Row: {
          created_at: string
          id: string
          paid_at: string | null
          partner_id: string
          partner_reward_kz: number
          platform_commission_kz: number
          platform_share_kz: number
          referred_user_id: string
          source_id: string
          source_type: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          paid_at?: string | null
          partner_id: string
          partner_reward_kz?: number
          platform_commission_kz?: number
          platform_share_kz?: number
          referred_user_id: string
          source_id: string
          source_type: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          paid_at?: string | null
          partner_id?: string
          partner_reward_kz?: number
          platform_commission_kz?: number
          platform_share_kz?: number
          referred_user_id?: string
          source_id?: string
          source_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_rewards_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partner_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          active: boolean
          code: string
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          name: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          code?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      product_images: {
        Row: {
          created_at: string
          id: string
          position: number
          product_id: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          position?: number
          product_id: string
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          position?: number
          product_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_reservations: {
        Row: {
          affiliate_code_snapshot: string | null
          affiliate_commission_percent_snapshot: number
          affiliate_id: string | null
          buyer_address: string
          buyer_alternate_phone: string | null
          buyer_name: string
          buyer_phone: string
          buyer_user_id: string | null
          created_at: string
          delivery_fee_snapshot: number
          delivery_included_snapshot: boolean
          expires_at: string
          express_delivery_note: string
          id: string
          payment_confirmed_at: string | null
          payment_confirmed_by: string | null
          payment_method: string
          payment_rejection_reason: string | null
          payment_status: string
          product_id: string
          public_landmarks: string
          requested_quantity: number
          resolved_at: string | null
          seller_id: string
          status: string
          status_history: NonNullable<Json>
          tracking_code: string
          unit_price_snapshot: number
          variant_id: string | null
          variant_label_snapshot: string | null
          variant_name_snapshot: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_code_snapshot?: string | null
          affiliate_commission_percent_snapshot?: number
          affiliate_id?: string | null
          buyer_address: string
          buyer_alternate_phone?: string | null
          buyer_name: string
          buyer_phone: string
          buyer_user_id?: string | null
          created_at?: string
          delivery_fee_snapshot?: number
          delivery_included_snapshot?: boolean
          expires_at: string
          express_delivery_note?: string
          id?: string
          payment_confirmed_at?: string | null
          payment_confirmed_by?: string | null
          payment_method: string
          payment_rejection_reason?: string | null
          payment_status?: string
          product_id: string
          public_landmarks?: string
          requested_quantity?: number
          resolved_at?: string | null
          seller_id: string
          status?: string
          status_history?: NonNullable<Json>
          tracking_code: string
          unit_price_snapshot?: number
          variant_id?: string | null
          variant_label_snapshot?: string | null
          variant_name_snapshot?: string | null
        }
        Update: {
          affiliate_code_snapshot?: string | null
          affiliate_commission_percent_snapshot?: number
          affiliate_id?: string | null
          buyer_address?: string
          buyer_alternate_phone?: string | null
          buyer_name?: string
          buyer_phone?: string
          buyer_user_id?: string | null
          created_at?: string
          delivery_fee_snapshot?: number
          delivery_included_snapshot?: boolean
          expires_at?: string
          express_delivery_note?: string
          id?: string
          payment_confirmed_at?: string | null
          payment_confirmed_by?: string | null
          payment_method?: string
          payment_rejection_reason?: string | null
          payment_status?: string
          product_id?: string
          public_landmarks?: string
          requested_quantity?: number
          resolved_at?: string | null
          seller_id?: string
          status?: string
          status_history?: NonNullable<Json>
          tracking_code?: string
          unit_price_snapshot?: number
          variant_id?: string | null
          variant_label_snapshot?: string | null
          variant_name_snapshot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_reservations_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_reservations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_reservations_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_reservations_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          active: boolean
          created_at: string
          id: string
          image_url: string
          label: string
          position: number
          price: number
          product_id: string
          quantity: number
          sold_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          image_url: string
          label: string
          position?: number
          price: number
          product_id: string
          quantity?: number
          sold_count?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          image_url?: string
          label?: string
          position?: number
          price?: number
          product_id?: string
          quantity?: number
          sold_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          affiliate_commission_percent: number
          affiliate_enabled: boolean
          category_id: string | null
          condition: string
          contact_email: string
          contact_phone: string
          created_at: string
          delivery_fee: number
          delivery_location: string
          delivery_scope: string
          description: string
          id: string
          is_demo: boolean
          location: string
          min_order_quantity: number
          name: string
          original_price: number | null
          payment_options: string[]
          price: number
          quantity: number
          rejection_reason: string | null
          seller_id: string
          sold_count: number
          status: string
          updated_at: string
          variants: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          affiliate_commission_percent?: number
          affiliate_enabled?: boolean
          category_id?: string | null
          condition?: string
          contact_email?: string
          contact_phone?: string
          created_at?: string
          delivery_fee?: number
          delivery_location?: string
          delivery_scope?: string
          description?: string
          id?: string
          is_demo?: boolean
          location?: string
          min_order_quantity?: number
          name: string
          original_price?: number | null
          payment_options?: string[]
          price?: number
          quantity?: number
          rejection_reason?: string | null
          seller_id: string
          sold_count?: number
          status?: string
          updated_at?: string
          variants?: NonNullable<Json>
        }
        Update: {
          affiliate_commission_percent?: number
          affiliate_enabled?: boolean
          category_id?: string | null
          condition?: string
          contact_email?: string
          contact_phone?: string
          created_at?: string
          delivery_fee?: number
          delivery_location?: string
          delivery_scope?: string
          description?: string
          id?: string
          is_demo?: boolean
          location?: string
          min_order_quantity?: number
          name?: string
          original_price?: number | null
          payment_options?: string[]
          price?: number
          quantity?: number
          rejection_reason?: string | null
          seller_id?: string
          sold_count?: number
          status?: string
          updated_at?: string
          variants?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          address: string
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          municipality: string
          phone: string
          province: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          municipality?: string
          phone?: string
          province?: string | null
        }
        Update: {
          address?: string
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          municipality?: string
          phone?: string
          province?: string | null
        }
        Relationships: []
      }
      province_availability: {
        Row: {
          enabled: boolean
          province: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          province: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          province?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          enabled: boolean
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          enabled?: boolean
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          enabled?: boolean
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      safety_card_events: {
        Row: {
          actor_id: string | null
          card_id: string
          created_at: string
          event: string
          id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          card_id: string
          created_at?: string
          event: string
          id?: string
        }
        Update: {
          actor_id?: string | null
          card_id?: string
          created_at?: string
          event?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "safety_card_events_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "safety_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      safety_card_keys: {
        Row: {
          id: boolean
          secret: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          secret?: string
        }
        Update: {
          id?: boolean
          secret?: string
        }
        Relationships: []
      }
      safety_cards: {
        Row: {
          category: string
          created_by: string | null
          expires_at: string
          holder_id: string
          holder_source: string
          id: string
          issued_at: string
          public_code: string
          replaced_by: string | null
          status: string
          token_hash: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_by?: string | null
          expires_at?: string
          holder_id: string
          holder_source?: string
          id?: string
          issued_at?: string
          public_code: string
          replaced_by?: string | null
          status?: string
          token_hash: string
          user_id?: string | null
        }
        Update: {
          category?: string
          created_by?: string | null
          expires_at?: string
          holder_id?: string
          holder_source?: string
          id?: string
          issued_at?: string
          public_code?: string
          replaced_by?: string | null
          status?: string
          token_hash?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "safety_cards_replaced_by_fkey"
            columns: ["replaced_by"]
            isOneToOne: false
            referencedRelation: "safety_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      safety_manual_holders: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          bi_number: string
          category: string
          created_at: string
          created_by: string
          documents_verified_at: string | null
          documents_verified_by: string | null
          full_name: string
          id: string
          identity_verified_at: string
          identity_verified_by: string
          municipality: string
          phone: string | null
          province: string
          status: string
          updated_at: string
          vehicle_color: string | null
          vehicle_make: string | null
          vehicle_model: string | null
          vehicle_plate: string | null
          vehicle_type: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          bi_number: string
          category: string
          created_at?: string
          created_by: string
          documents_verified_at?: string | null
          documents_verified_by?: string | null
          full_name: string
          id?: string
          identity_verified_at?: string
          identity_verified_by: string
          municipality: string
          phone?: string | null
          province: string
          status?: string
          updated_at?: string
          vehicle_color?: string | null
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_plate?: string | null
          vehicle_type?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          bi_number?: string
          category?: string
          created_at?: string
          created_by?: string
          documents_verified_at?: string | null
          documents_verified_by?: string | null
          full_name?: string
          id?: string
          identity_verified_at?: string
          identity_verified_by?: string
          municipality?: string
          phone?: string | null
          province?: string
          status?: string
          updated_at?: string
          vehicle_color?: string | null
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_plate?: string | null
          vehicle_type?: string | null
        }
        Relationships: []
      }
      sales: {
        Row: {
          amount: number
          buyer_address: string | null
          buyer_alternate_phone: string | null
          buyer_name: string | null
          buyer_phone: string | null
          created_at: string
          delivery_fee_amount: number
          id: string
          payment_method: string | null
          product_id: string
          public_landmarks: string | null
          quantity: number
          reservation_id: string | null
          seller_id: string
          sold_at: string
          status: string
          variant_id: string | null
          variant_label_snapshot: string | null
          variant_name_snapshot: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          buyer_address?: string | null
          buyer_alternate_phone?: string | null
          buyer_name?: string | null
          buyer_phone?: string | null
          created_at?: string
          delivery_fee_amount?: number
          id?: string
          payment_method?: string | null
          product_id: string
          public_landmarks?: string | null
          quantity?: number
          reservation_id?: string | null
          seller_id: string
          sold_at?: string
          status?: string
          variant_id?: string | null
          variant_label_snapshot?: string | null
          variant_name_snapshot?: string | null
        }
        Update: {
          amount?: number
          buyer_address?: string | null
          buyer_alternate_phone?: string | null
          buyer_name?: string | null
          buyer_phone?: string | null
          created_at?: string
          delivery_fee_amount?: number
          id?: string
          payment_method?: string | null
          product_id?: string
          public_landmarks?: string | null
          quantity?: number
          reservation_id?: string | null
          seller_id?: string
          sold_at?: string
          status?: string
          variant_id?: string | null
          variant_label_snapshot?: string | null
          variant_name_snapshot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_payment_methods: {
        Row: {
          created_at: string
          id: string
          method: string
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          method: string
          seller_id: string
        }
        Update: {
          created_at?: string
          id?: string
          method?: string
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_payment_methods_method_fkey"
            columns: ["method"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "seller_payment_methods_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      sellers: {
        Row: {
          account_status: string
          address: string
          block_reason: string | null
          can_publish: boolean
          created_at: string
          full_name: string
          id: string
          logo_url: string | null
          municipality: string
          payment_details: NonNullable<Json>
          payment_methods: string[]
          phone: string
          province: string | null
          store_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_status?: string
          address?: string
          block_reason?: string | null
          can_publish?: boolean
          created_at?: string
          full_name?: string
          id?: string
          logo_url?: string | null
          municipality?: string
          payment_details?: NonNullable<Json>
          payment_methods?: string[]
          phone?: string
          province?: string | null
          store_name?: string | null
          user_id: string
        }
        Update: {
          account_status?: string
          address?: string
          block_reason?: string | null
          can_publish?: boolean
          created_at?: string
          full_name?: string
          id?: string
          logo_url?: string | null
          municipality?: string
          payment_details?: NonNullable<Json>
          payment_methods?: string[]
          phone?: string
          province?: string | null
          store_name?: string | null
          user_id?: string
        }
        Relationships: []
      }
      service_categories: {
        Row: {
          active: boolean
          created_at: string
          description: string
          id: string
          image_url: string
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      services: {
        Row: {
          availability_note: string
          category: string
          contact_email: string
          contact_phone: string
          created_at: string
          description: string
          id: string
          is_available: boolean
          municipality: string
          portfolio_urls: string[]
          price_from: number | null
          pricing_details: string
          province: string | null
          rejection_reason: string | null
          seller_id: string
          service_area: string
          status: string
          title: string
          travel_mode: string
          updated_at: string
          working_days: string[]
          working_hours: string
        }
        ComputedFields: never
        Insert: {
          availability_note?: string
          category?: string
          contact_email?: string
          contact_phone?: string
          created_at?: string
          description?: string
          id?: string
          is_available?: boolean
          municipality?: string
          portfolio_urls?: string[]
          price_from?: number | null
          pricing_details?: string
          province?: string | null
          rejection_reason?: string | null
          seller_id: string
          service_area?: string
          status?: string
          title: string
          travel_mode?: string
          updated_at?: string
          working_days?: string[]
          working_hours?: string
        }
        Update: {
          availability_note?: string
          category?: string
          contact_email?: string
          contact_phone?: string
          created_at?: string
          description?: string
          id?: string
          is_available?: boolean
          municipality?: string
          portfolio_urls?: string[]
          price_from?: number | null
          pricing_details?: string
          province?: string | null
          rejection_reason?: string | null
          seller_id?: string
          service_area?: string
          status?: string
          title?: string
          travel_mode?: string
          updated_at?: string
          working_days?: string[]
          working_hours?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          admin_email: string
          contact_email: string
          delivery_note: string
          id: boolean
          instagram_url: string
          logo_url: string | null
          updated_at: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          admin_email?: string
          contact_email?: string
          delivery_note?: string
          id?: boolean
          instagram_url?: string
          logo_url?: string | null
          updated_at?: string
          whatsapp?: string
        }
        Update: {
          admin_email?: string
          contact_email?: string
          delivery_note?: string
          id?: boolean
          instagram_url?: string
          logo_url?: string | null
          updated_at?: string
          whatsapp?: string
        }
        Relationships: []
      }
      stripe_checkout_sessions: {
        Row: {
          amount_total: number
          buyer_address: string
          buyer_name: string
          buyer_phone: string
          created_at: string
          currency: string
          id: string
          paid_at: string | null
          product_id: string
          public_landmarks: string
          quantity: number
          reservation_id: string | null
          seller_id: string
          status: string
          stripe_session_id: string
          unit_price_kz: number
        }
        ComputedFields: never
        Insert: {
          amount_total: number
          buyer_address?: string
          buyer_name: string
          buyer_phone?: string
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          product_id: string
          public_landmarks?: string
          quantity?: number
          reservation_id?: string | null
          seller_id: string
          status?: string
          stripe_session_id: string
          unit_price_kz: number
        }
        Update: {
          amount_total?: number
          buyer_address?: string
          buyer_name?: string
          buyer_phone?: string
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          product_id?: string
          public_landmarks?: string
          quantity?: number
          reservation_id?: string | null
          seller_id?: string
          status?: string
          stripe_session_id?: string
          unit_price_kz?: number
        }
        Relationships: [
          {
            foreignKeyName: "stripe_checkout_sessions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stripe_checkout_sessions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stripe_checkout_sessions_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_buyer_order_notifications: {
        Row: {
          consent_at: string
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          reservation_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consent_at?: string
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          reservation_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          consent_at?: string
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          reservation_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_buyer_order_notifications_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_customer_messages: {
        Row: {
          buyer_name: string
          consent_at: string
          created_at: string
          delivered_at: string | null
          error_message: string | null
          failed_at: string | null
          id: string
          message_id: string | null
          order_code: string
          provider_errors: Json | null
          read_at: string | null
          recipient: string
          reservation_id: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_name: string
          consent_at: string
          created_at?: string
          delivered_at?: string | null
          error_message?: string | null
          failed_at?: string | null
          id?: string
          message_id?: string | null
          order_code: string
          provider_errors?: Json | null
          read_at?: string | null
          recipient: string
          reservation_id: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          buyer_name?: string
          consent_at?: string
          created_at?: string
          delivered_at?: string | null
          error_message?: string | null
          failed_at?: string | null
          id?: string
          message_id?: string | null
          order_code?: string
          provider_errors?: Json | null
          read_at?: string | null
          recipient?: string
          reservation_id?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_customer_messages_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_order_notifications: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          reservation_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          reservation_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          reservation_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_order_notifications_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "product_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          delivery_id: string
          event: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
          retry_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          event: string
          id?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          retry_at?: string
        }
        Update: {
          delivery_id?: string
          event?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          retry_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      company_services_catalog: {
        Row: {
          active: boolean | null
          category_id: string | null
          category_name: string | null
          custom_quote_required: boolean | null
          description: string | null
          id: string | null
          image_url: string | null
          modalities: Json | null
          price_display_enabled: boolean | null
          pricing_options: Json | null
          sort_order: number | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "company_services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      mototaxi_available_drivers: {
        Row: {
          full_name: string | null
          id: string | null
          lat: number | null
          lng: number | null
          location_updated_at: string | null
          municipality: string | null
          photo_url: string | null
          rating: number | null
          trips_count: number | null
          vehicle_color: string | null
          vehicle_make: string | null
          vehicle_model: string | null
          vehicle_plate: string | null
        }
        ComputedFields: never
        Insert: {
          full_name?: string | null
          id?: string | null
          lat?: number | null
          lng?: number | null
          location_updated_at?: string | null
          municipality?: string | null
          photo_url?: string | null
          rating?: number | null
          trips_count?: number | null
          vehicle_color?: string | null
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_plate?: string | null
        }
        Update: {
          full_name?: string | null
          id?: string | null
          lat?: number | null
          lng?: number | null
          location_updated_at?: string | null
          municipality?: string | null
          photo_url?: string | null
          rating?: number | null
          trips_count?: number | null
          vehicle_color?: string | null
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_plate?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_mototaxi_ride_request: {
        Args: { p_request_id: string; p_user_id: string }
        Returns: Json
      }
      admin_safety_cards: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_save_manual_holder: {
        Args: {
          _approved?: boolean
          _bi_number: string
          _category: string
          _documents_confirmed?: boolean
          _full_name: string
          _identity_confirmed: boolean
          _municipality: string
          _phone: string
          _province: string
          _vehicle_color?: string
          _vehicle_make?: string
          _vehicle_model?: string
          _vehicle_plate?: string
          _vehicle_type?: string
        }
        Returns: string
      }
      admin_set_manual_holder_status: {
        Args: { _holder: string; _status: string }
        Returns: undefined
      }
      admin_update_express_delivery: {
        Args: {
          _delivery_id: string
          _driver_id: string
          _note: string
          _recipient_received_by: string
          _status: string
        }
        Returns: boolean
      }
      advance_food_order: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      claim_whatsapp_buyer_notification: {
        Args: { _reservation_id: string }
        Returns: boolean
      }
      claim_whatsapp_customer_messages: {
        Args: { _limit?: number }
        Returns: {
          buyer_name: string
          consent_at: string
          created_at: string
          delivered_at: string | null
          error_message: string | null
          failed_at: string | null
          id: string
          message_id: string | null
          order_code: string
          provider_errors: Json | null
          read_at: string | null
          recipient: string
          reservation_id: string
          sent_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "whatsapp_customer_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_whatsapp_order_notification: {
        Args: { _reservation_id: string }
        Returns: boolean
      }
      complete_whatsapp_buyer_notification: {
        Args: {
          _error_message?: string
          _message_id?: string
          _reservation_id: string
          _status: string
        }
        Returns: undefined
      }
      complete_whatsapp_order_notification: {
        Args: {
          _error_message?: string
          _message_id?: string
          _reservation_id: string
          _status: string
        }
        Returns: undefined
      }
      confirm_food_payment: { Args: { _id: string }; Returns: undefined }
      confirm_product_reservation: {
        Args: { _reservation_id: string; _seller_id: string }
        Returns: {
          commission_amount: number
          remaining_quantity: number
          sale_id: string
        }[]
      }
      create_external_express_delivery: {
        Args: {
          _delivery_address: string
          _delivery_reference: string
          _destination_zone_id: string
          _notes: string
          _origin_zone_id: string
          _package_description: string
          _package_quantity: number
          _package_size: string
          _package_type: string
          _package_weight: string
          _payment_method: string
          _pickup_address: string
          _pickup_reference: string
          _recipient_name: string
          _recipient_phone: string
          _sender_name: string
          _sender_phone: string
        }
        Returns: {
          delivery_id: string
          total_price: number
          tracking_code: string
        }[]
      }
      create_marketplace_express_delivery: {
        Args: {
          _destination_zone_id: string
          _notes: string
          _origin_zone_id: string
          _payment_method: string
          _pickup_address: string
          _pickup_reference: string
          _sale_id: string
        }
        Returns: {
          delivery_id: string
          discount_amount: number
          total_price: number
          tracking_code: string
        }[]
      }
      expire_product_reservations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      express_get_price: {
        Args: { _destination_zone_id: string }
        Returns: {
          additional_fee: number
          base_price: number
          total_before_discount: number
          zone_fee: number
        }[]
      }
      express_tracking: {
        Args: { _tracking_code: string }
        Returns: {
          created_at: string
          delivery_address: string
          delivery_status: string
          delivery_type: string
          history: Json
          pickup_address: string
          total_price: number
          tracking_code: string
          updated_at: string
        }[]
      }
      finalize_stripe_checkout: {
        Args: { _stripe_session_id: string }
        Returns: {
          reservation_id: string
          status: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      manage_safety_card: {
        Args: {
          _action: string
          _card?: string
          _category?: string
          _holder?: string
        }
        Returns: Json
      }
      my_safety_cards: { Args: Record<PropertyKey, never>; Returns: Json }
      normalize_buyer_contact_phone: {
        Args: { _phone: string; _required?: boolean }
        Returns: string
      }
      place_food_order: {
        Args: {
          _address: string
          _fulfillment: string
          _items: Json
          _name: string
          _notes: string
          _payment_method?: string
          _phone: string
          _restaurant_id: string
        }
        Returns: string
      }
      process_whatsapp_webhook_event: {
        Args: { _id: string }
        Returns: boolean
      }
      reconcile_whatsapp_customer_message: {
        Args: { _message_id: string }
        Returns: undefined
      }
      register_product_sale: {
        Args: {
          _amount: number
          _buyer_address: string
          _buyer_name: string
          _buyer_phone: string
          _payment_method: string
          _product_id: string
          _public_landmarks: string
          _quantity: number
          _seller_id: string
        }
        Returns: {
          commission_amount: number
          remaining_quantity: number
          sale_id: string
        }[]
      }
      register_product_variant_sale: {
        Args: {
          _amount: number
          _buyer_address: string
          _buyer_name: string
          _buyer_phone: string
          _payment_method: string
          _product_id: string
          _public_landmarks: string
          _quantity: number
          _seller_id: string
          _variant_id: string
        }
        Returns: {
          commission_amount: number
          remaining_quantity: number
          sale_id: string
        }[]
      }
      request_affiliate_payout:
        | {
            Args: { _amount: number; _client_request_key?: string }
            Returns: string
          }
        | { Args: { _user_id: string }; Returns: string }
      reserve_product: {
        Args: {
          _buyer_address: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _payment_method: string
          _product_id: string
          _public_landmarks: string
          _quantity: number
        }
        Returns: {
          delivery_fee: number
          delivery_included: boolean
          expires_at: string
          remaining_quantity: number
          reservation_id: string
          unit_price: number
        }[]
      }
      reserve_product_cart: {
        Args: {
          _buyer_address: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _items: Json
          _public_landmarks: string
        }
        Returns: Json
      }
      reserve_product_cart_variants_with_contacts: {
        Args: {
          _buyer_address: string
          _buyer_alternate_phone: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _items: Json
          _public_landmarks: string
        }
        Returns: Json
      }
      reserve_product_cart_with_affiliates: {
        Args: {
          _buyer_address: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _items: Json
          _public_landmarks: string
        }
        Returns: Json
      }
      reserve_product_cart_with_contacts: {
        Args: {
          _buyer_address: string
          _buyer_alternate_phone?: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _items: Json
          _public_landmarks: string
        }
        Returns: Json
      }
      reserve_product_cart_with_options: {
        Args: {
          _buyer_address: string
          _buyer_alternate_phone?: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _items: Json
          _public_landmarks: string
        }
        Returns: Json
      }
      reserve_product_variant_with_contacts: {
        Args: {
          _affiliate_code?: string
          _buyer_address: string
          _buyer_alternate_phone: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _payment_method: string
          _product_id: string
          _public_landmarks: string
          _quantity: number
          _variant_id: string
        }
        Returns: {
          delivery_fee: number
          delivery_included: boolean
          expires_at: string
          remaining_quantity: number
          reservation_id: string
          unit_price: number
        }[]
      }
      reserve_product_with_affiliate: {
        Args: {
          _affiliate_code?: string
          _buyer_address: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _payment_method: string
          _product_id: string
          _public_landmarks: string
          _quantity: number
        }
        Returns: {
          delivery_fee: number
          delivery_included: boolean
          expires_at: string
          remaining_quantity: number
          reservation_id: string
          unit_price: number
        }[]
      }
      reserve_product_with_contacts: {
        Args: {
          _affiliate_code?: string
          _buyer_address: string
          _buyer_alternate_phone?: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _payment_method: string
          _product_id: string
          _public_landmarks: string
          _quantity: number
        }
        Returns: {
          delivery_fee: number
          delivery_included: boolean
          expires_at: string
          remaining_quantity: number
          reservation_id: string
          unit_price: number
        }[]
      }
      reserve_product_with_option: {
        Args: {
          _affiliate_code?: string
          _buyer_address: string
          _buyer_alternate_phone?: string
          _buyer_municipality: string
          _buyer_name: string
          _buyer_phone: string
          _buyer_province: string
          _payment_method: string
          _product_id: string
          _public_landmarks: string
          _quantity: number
          _variant_id?: string
        }
        Returns: {
          delivery_fee: number
          delivery_included: boolean
          expires_at: string
          remaining_quantity: number
          reservation_id: string
          unit_price: number
        }[]
      }
      respond_mototaxi_fare_proposal: {
        Args: {
          p_accept: boolean
          p_passenger_token: string
          p_passenger_user_id: string
          p_request_id: string
        }
        Returns: Json
      }
      review_affiliate_payout:
        | {
            Args: {
              _admin_id: string
              _admin_note?: string
              _decision: string
              _request_id: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _admin_note?: string
              _decision: string
              _payment_date?: string
              _payment_observation?: string
              _payment_reference?: string
              _request_id: string
            }
            Returns: undefined
          }
      review_buyer_payment_proof: {
        Args: {
          _admin_user_id: string
          _approve: boolean
          _note?: string
          _proof_id: string
        }
        Returns: undefined
      }
      review_food_delivery_request: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      review_food_restaurant: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      safety_card_public: { Args: { _id: string }; Returns: Json }
      safety_card_token: { Args: { _id: string }; Returns: string }
      safety_holder: {
        Args: { _category: string; _holder: string }
        Returns: Json
      }
      safety_issue_internal: {
        Args: { _category: string; _holder: string; _renew?: boolean }
        Returns: string
      }
      safety_issue_manual: {
        Args: { _holder: string; _renew?: boolean }
        Returns: string
      }
      safety_manual_holder: { Args: { _holder: string }; Returns: Json }
      save_affiliate_program_settings: {
        Args: {
          _daily_limit: number
          _minimum: number
          _reward_months: number
          _reward_percent: number
        }
        Returns: undefined
      }
      save_food_restaurant:
        | {
            Args: {
              _address: string
              _description: string
              _is_open: boolean
              _logo_path: string
              _municipality: string
              _name: string
              _phone: string
              _website: string
            }
            Returns: string
          }
        | {
            Args: {
              _address: string
              _description: string
              _is_open: boolean
              _logo_path: string
              _municipality: string
              _name: string
              _payment_instructions: string
              _payment_methods: string[]
              _phone: string
              _website: string
            }
            Returns: string
          }
      save_seller_payment_methods: {
        Args: { _methods: string[]; _seller_id: string }
        Returns: string[]
      }
      set_affiliate_status: {
        Args: { _affiliate_id: string; _reason?: string; _status: string }
        Returns: undefined
      }
      set_mototaxi_driver_availability: {
        Args: { p_available: boolean; p_user_id: string }
        Returns: Json
      }
      valid_product_variants: { Args: { _variants: Json }; Returns: boolean }
      verify_safety_card: { Args: { _token: string }; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "seller"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "seller"],
    },
  },
} as const
