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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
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
      mototaxi_drivers: {
        Row: {
          license_photo_path: string | null
          bi_front_photo_path: string | null
          bi_back_photo_path: string | null
          accepted_payment_methods: string[]
          approval_status: string
          bi_number: string | null
          bi_status: string
          created_at: string
          documents_status: string
          full_name: string
          id: string
          is_available: boolean
          lat: number | null
          lng: number | null
          location_updated_at: string | null
          municipality: string
          phone: string
          photo_path: string | null
          photo_url: string | null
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
          vehicle_type: string
          vehicle_plate: string
        }
        Insert: {
          license_photo_path?: string | null
          bi_front_photo_path?: string | null
          bi_back_photo_path?: string | null
          accepted_payment_methods?: string[]
          accepted_payment_methods?: string[]
          approval_status?: string
          bi_number?: string | null
          bi_status?: string
          created_at?: string
          documents_status?: string
          full_name?: string
          id?: string
          is_available?: boolean
          lat?: number | null
          lng?: number | null
          location_updated_at?: string | null
          municipality?: string
          phone?: string
          photo_path?: string | null
          photo_url?: string | null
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
          vehicle_type?: string
          vehicle_plate?: string
        }
        Update: {
          license_photo_path?: string | null
          bi_front_photo_path?: string | null
          bi_back_photo_path?: string | null
          approval_status?: string
          bi_number?: string | null
          bi_status?: string
          created_at?: string
          documents_status?: string
          full_name?: string
          id?: string
          is_available?: boolean
          lat?: number | null
          lng?: number | null
          location_updated_at?: string | null
          municipality?: string
          phone?: string
          photo_path?: string | null
          photo_url?: string | null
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
          vehicle_type?: string
          vehicle_plate?: string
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
          phone: string
          photo_path: string | null
          terms_accepted_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          bi_number: string
          bi_status?: string
          created_at?: string
          full_name: string
          id?: string
          phone: string
          photo_path?: string | null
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
          phone?: string
          photo_path?: string | null
          terms_accepted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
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
          price_mode: string
          id: string
          passenger_name: string
          passenger_phone: string
          passenger_token: string
          passenger_user_id: string | null
          payment_method: string | null
          pickup_description: string
          pickup_lat: number
          pickup_lng: number
          responded_at: string | null
          started_at: string | null
          status: string
          trip_events: Json
          vehicle_type: string
        }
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
          estimated_distance_m?: number | null
          expires_at?: string
          fare_estimate_kz?: number | null
          id?: string
          passenger_name: string
          passenger_phone: string
          passenger_token: string
          passenger_user_id?: string | null
          price_mode?: string
          driver_proposed_fare_kz?: number | null
          vehicle_type?: string
          payment_method?: string | null
          pickup_description?: string
          pickup_lat: number
          pickup_lng: number
          responded_at?: string | null
          started_at?: string | null
          status?: string
          trip_events?: Json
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
          estimated_distance_m?: number | null
          expires_at?: string
          fare_estimate_kz?: number | null
          id?: string
          passenger_name?: string
          passenger_phone?: string
          passenger_token?: string
          passenger_user_id?: string | null
          price_mode?: string
          driver_proposed_fare_kz?: number | null
          vehicle_type?: string
          payment_method?: string | null
          pickup_description?: string
          pickup_lat?: number
          pickup_lng?: number
          responded_at?: string | null
          started_at?: string | null
          status?: string
          trip_events?: Json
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
      municipalities: {
        Row: {
          active: boolean
          country: string
          created_at: string
          id: string
          name: string
          province: string
        }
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
          metadata: Json
          read: boolean
          recipient: string
          type: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          metadata?: Json
          read?: boolean
          recipient?: string
          type: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          metadata?: Json
          read?: boolean
          recipient?: string
          type?: string
        }
        Relationships: []
      }
      payment_methods: {
        Row: {
          active: boolean
          code: string
          name: string
          sort_order: number
        }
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
          buyer_address: string
          buyer_name: string
          buyer_phone: string
          created_at: string
          expires_at: string
          id: string
          payment_method: string
          product_id: string
          public_landmarks: string
          requested_quantity: number
          resolved_at: string | null
          seller_id: string
          status: string
        }
        Insert: {
          buyer_address: string
          buyer_name: string
          buyer_phone: string
          created_at?: string
          expires_at: string
          id?: string
          payment_method: string
          product_id: string
          public_landmarks?: string
          requested_quantity?: number
          resolved_at?: string | null
          seller_id: string
          status?: string
        }
        Update: {
          buyer_address?: string
          buyer_name?: string
          buyer_phone?: string
          created_at?: string
          expires_at?: string
          id?: string
          payment_method?: string
          product_id?: string
          public_landmarks?: string
          requested_quantity?: number
          resolved_at?: string | null
          seller_id?: string
          status?: string
        }
        Relationships: [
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
        ]
      }
      products: {
        Row: {
          category_id: string | null
          condition: string
          contact_email: string
          contact_phone: string
          created_at: string
          delivery_location: string
          description: string
          id: string
          is_demo: boolean
          location: string
          name: string
          price: number
          quantity: number
          rejection_reason: string | null
          seller_id: string
          sold_count: number
          status: string
          updated_at: string
        }
        Insert: {
          category_id?: string | null
          condition?: string
          contact_email?: string
          contact_phone?: string
          created_at?: string
          delivery_location?: string
          description?: string
          id?: string
          is_demo?: boolean
          location?: string
          name: string
          price?: number
          quantity?: number
          rejection_reason?: string | null
          seller_id: string
          sold_count?: number
          status?: string
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          condition?: string
          contact_email?: string
          contact_phone?: string
          created_at?: string
          delivery_location?: string
          description?: string
          id?: string
          is_demo?: boolean
          location?: string
          name?: string
          price?: number
          quantity?: number
          rejection_reason?: string | null
          seller_id?: string
          sold_count?: number
          status?: string
          updated_at?: string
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
        }
        Insert: {
          address?: string
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          municipality?: string
          phone?: string
        }
        Update: {
          address?: string
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          municipality?: string
          phone?: string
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
      sales: {
        Row: {
          amount: number
          buyer_address: string | null
          buyer_name: string | null
          buyer_phone: string | null
          created_at: string
          id: string
          payment_method: string | null
          product_id: string
          public_landmarks: string | null
          quantity: number
          seller_id: string
          sold_at: string
          status: string
        }
        Insert: {
          amount: number
          buyer_address?: string | null
          buyer_name?: string | null
          buyer_phone?: string | null
          created_at?: string
          id?: string
          payment_method?: string | null
          product_id: string
          public_landmarks?: string | null
          quantity?: number
          seller_id: string
          sold_at?: string
          status?: string
        }
        Update: {
          amount?: number
          buyer_address?: string | null
          buyer_name?: string | null
          buyer_phone?: string | null
          created_at?: string
          id?: string
          payment_method?: string | null
          product_id?: string
          public_landmarks?: string | null
          quantity?: number
          seller_id?: string
          sold_at?: string
          status?: string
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
            foreignKeyName: "sales_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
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
          payment_details: Json
          payment_methods: string[]
          phone: string
          store_name: string | null
          user_id: string
        }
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
          payment_details?: Json
          payment_methods?: string[]
          phone?: string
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
          payment_details?: Json
          payment_methods?: string[]
          phone?: string
          store_name?: string | null
          user_id?: string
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
          updated_at: string
          whatsapp: string
        }
        Insert: {
          admin_email?: string
          contact_email?: string
          delivery_note?: string
          id?: boolean
          instagram_url?: string
          updated_at?: string
          whatsapp?: string
        }
        Update: {
          admin_email?: string
          contact_email?: string
          delivery_note?: string
          id?: boolean
          instagram_url?: string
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
    }
    Views: {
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
      claim_whatsapp_order_notification: {
        Args: { _reservation_id: string }
        Returns: boolean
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
      confirm_product_reservation: {
        Args: { _reservation_id: string; _seller_id: string }
        Returns: {
          commission_amount: number
          remaining_quantity: number
          sale_id: string
        }[]
      }
      expire_product_reservations: { Args: never; Returns: number }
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
      reserve_product:
        | {
            Args: {
              _buyer_address: string
              _buyer_name: string
              _buyer_phone: string
              _payment_method: string
              _product_id: string
              _public_landmarks: string
            }
            Returns: Json
          }
        | {
            Args: {
              _buyer_address: string
              _buyer_name: string
              _buyer_phone: string
              _payment_method: string
              _product_id: string
              _public_landmarks: string
              _quantity: number
            }
            Returns: {
              expires_at: string
              remaining_quantity: number
              reservation_id: string
            }[]
          }
      save_seller_payment_methods: {
        Args: { _methods: string[]; _seller_id: string }
        Returns: string[]
      }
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
