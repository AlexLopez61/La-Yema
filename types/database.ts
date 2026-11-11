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
      activity_log: {
        Row: {
          action: string
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          metadata: Json
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: never
          metadata?: Json
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          metadata?: Json
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_closings: {
        Row: {
          card_sales: number
          cash_expenses: number
          cash_sales: number
          closed_at: string
          counted_cash: number
          date: string
          difference: number | null
          expected_cash: number
          folio: string
          id: string
          notes: string | null
          opening_cash: number
          other_income: number
          route_cash: number
          transfer_sales: number
          user_id: string | null
        }
        Insert: {
          card_sales?: number
          cash_expenses?: number
          cash_sales?: number
          closed_at?: string
          counted_cash: number
          date: string
          difference?: number | null
          expected_cash: number
          folio: string
          id?: string
          notes?: string | null
          opening_cash: number
          other_income?: number
          route_cash?: number
          transfer_sales?: number
          user_id?: string | null
        }
        Update: {
          card_sales?: number
          cash_expenses?: number
          cash_sales?: number
          closed_at?: string
          counted_cash?: number
          date?: string
          difference?: number | null
          expected_cash?: number
          folio?: string
          id?: string
          notes?: string | null
          opening_cash?: number
          other_income?: number
          route_cash?: number
          transfer_sales?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_closings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_addresses: {
        Row: {
          address: string | null
          created_at: string
          customer_id: string
          delivery_references: string | null
          id: string
          is_active: boolean
          is_default: boolean
          label: string
          lat: number | null
          lng: number | null
          located_at: string | null
          located_by: string | null
          located_source: string | null
          location: string | null
          postal_code: string | null
          updated_at: string
          zone_id: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string
          customer_id: string
          delivery_references?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          label?: string
          lat?: number | null
          lng?: number | null
          located_at?: string | null
          located_by?: string | null
          located_source?: string | null
          location?: string | null
          postal_code?: string | null
          updated_at?: string
          zone_id?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          customer_id?: string
          delivery_references?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          label?: string
          lat?: number | null
          lng?: number | null
          located_at?: string | null
          located_by?: string | null
          located_source?: string | null
          location?: string | null
          postal_code?: string | null
          updated_at?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_addresses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_addresses_located_by_fkey"
            columns: ["located_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_addresses_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_prices: {
        Row: {
          created_at: string
          customer_id: string
          id: string
          presentation_id: string
          price: number
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          customer_id: string
          id?: string
          presentation_id: string
          price: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          customer_id?: string
          id?: string
          presentation_id?: string
          price?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_prices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_prices_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_prices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_types: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          always_invoice: boolean
          branch: string | null
          cfdi_use: string | null
          contact_name: string | null
          created_at: string
          credit_days: number
          credit_limit: number
          customer_type_id: string
          email: string | null
          folio: string
          id: string
          image_path: string | null
          is_active: boolean
          maps_url: string | null
          name: string
          notes: string | null
          phone: string | null
          postal_code: string | null
          rfc: string | null
          tax_name: string | null
          tax_postal_code: string | null
          tax_regime: string | null
          updated_at: string
          zone_id: string | null
        }
        Insert: {
          address?: string | null
          always_invoice?: boolean
          branch?: string | null
          cfdi_use?: string | null
          contact_name?: string | null
          created_at?: string
          credit_days?: number
          credit_limit?: number
          customer_type_id: string
          email?: string | null
          folio: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          maps_url?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          postal_code?: string | null
          rfc?: string | null
          tax_name?: string | null
          tax_postal_code?: string | null
          tax_regime?: string | null
          updated_at?: string
          zone_id?: string | null
        }
        Update: {
          address?: string | null
          always_invoice?: boolean
          branch?: string | null
          cfdi_use?: string | null
          contact_name?: string | null
          created_at?: string
          credit_days?: number
          credit_limit?: number
          customer_type_id?: string
          email?: string | null
          folio?: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          maps_url?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          postal_code?: string | null
          rfc?: string | null
          tax_name?: string | null
          tax_postal_code?: string | null
          tax_regime?: string | null
          updated_at?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_customer_type_id_fkey"
            columns: ["customer_type_id"]
            isOneToOne: false
            referencedRelation: "customer_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_events: {
        Row: {
          accuracy_m: number | null
          amount: number | null
          created_at: string
          details: Json
          id: string
          kind: string
          lat: number | null
          lng: number | null
          method: Database["public"]["Enums"]["money_method"] | null
          notes: string | null
          reason: string | null
          route_id: string | null
          sale_id: string
          user_id: string | null
        }
        Insert: {
          accuracy_m?: number | null
          amount?: number | null
          created_at?: string
          details?: Json
          id?: string
          kind: string
          lat?: number | null
          lng?: number | null
          method?: Database["public"]["Enums"]["money_method"] | null
          notes?: string | null
          reason?: string | null
          route_id?: string | null
          sale_id: string
          user_id?: string | null
        }
        Update: {
          accuracy_m?: number | null
          amount?: number | null
          created_at?: string
          details?: Json
          id?: string
          kind?: string
          lat?: number | null
          lng?: number | null
          method?: Database["public"]["Enums"]["money_method"] | null
          notes?: string | null
          reason?: string | null
          route_id?: string | null
          sale_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_events_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "delivery_routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_events_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "delivery_events_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "delivery_events_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_routes: {
        Row: {
          cash_collected: number | null
          cash_counted: number | null
          cash_difference: number | null
          cash_expected: number | null
          cash_spent: number | null
          cash_via_settlement: boolean
          created_at: string
          date: string
          driver_id: string | null
          finished_at: string | null
          float_amount: number
          float_closing_id: string | null
          float_given_at: string | null
          float_given_by: string | null
          id: string
          loaded_at: string | null
          settle_closing_id: string | null
          settled_at: string | null
          settled_by: string | null
          settlement_notes: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["delivery_route_status"]
          updated_at: string
          vehicle_id: string
        }
        Insert: {
          cash_collected?: number | null
          cash_counted?: number | null
          cash_difference?: number | null
          cash_expected?: number | null
          cash_spent?: number | null
          cash_via_settlement?: boolean
          created_at?: string
          date: string
          driver_id?: string | null
          finished_at?: string | null
          float_amount?: number
          float_closing_id?: string | null
          float_given_at?: string | null
          float_given_by?: string | null
          id?: string
          loaded_at?: string | null
          settle_closing_id?: string | null
          settled_at?: string | null
          settled_by?: string | null
          settlement_notes?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["delivery_route_status"]
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          cash_collected?: number | null
          cash_counted?: number | null
          cash_difference?: number | null
          cash_expected?: number | null
          cash_spent?: number | null
          cash_via_settlement?: boolean
          created_at?: string
          date?: string
          driver_id?: string | null
          finished_at?: string | null
          float_amount?: number
          float_closing_id?: string | null
          float_given_at?: string | null
          float_given_by?: string | null
          id?: string
          loaded_at?: string | null
          settle_closing_id?: string | null
          settled_at?: string | null
          settled_by?: string | null
          settlement_notes?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["delivery_route_status"]
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_routes_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_routes_float_closing_id_fkey"
            columns: ["float_closing_id"]
            isOneToOne: false
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_routes_float_given_by_fkey"
            columns: ["float_given_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_routes_settle_closing_id_fkey"
            columns: ["settle_closing_id"]
            isOneToOne: false
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_routes_settled_by_fkey"
            columns: ["settled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_routes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      driver_debt_entries: {
        Row: {
          amount: number
          cash_closing_id: string | null
          created_at: string
          created_by: string | null
          driver_id: string
          id: string
          kind: string
          method: string | null
          notes: string | null
          route_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount: number
          cash_closing_id?: string | null
          created_at?: string
          created_by?: string | null
          driver_id: string
          id?: string
          kind: string
          method?: string | null
          notes?: string | null
          route_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          cash_closing_id?: string | null
          created_at?: string
          created_by?: string | null
          driver_id?: string
          id?: string
          kind?: string
          method?: string | null
          notes?: string | null
          route_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "driver_debt_entries_cash_closing_id_fkey"
            columns: ["cash_closing_id"]
            isOneToOne: false
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_debt_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_debt_entries_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_debt_entries_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "delivery_routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_debt_entries_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          is_system: boolean
          name: string
          updated_at: string
        }
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          cash_closing_id: string | null
          category_id: string
          concept: string
          created_at: string
          date: string
          id: string
          method: Database["public"]["Enums"]["money_method"] | null
          notes: string | null
          receipt_path: string | null
          ref_id: string | null
          ref_type: string | null
          supplier_id: string | null
          user_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount: number
          cash_closing_id?: string | null
          category_id: string
          concept: string
          created_at?: string
          date?: string
          id?: string
          method?: Database["public"]["Enums"]["money_method"] | null
          notes?: string | null
          receipt_path?: string | null
          ref_id?: string | null
          ref_type?: string | null
          supplier_id?: string | null
          user_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          cash_closing_id?: string | null
          category_id?: string
          concept?: string
          created_at?: string
          date?: string
          id?: string
          method?: Database["public"]["Enums"]["money_method"] | null
          notes?: string | null
          receipt_path?: string | null
          ref_id?: string | null
          ref_type?: string | null
          supplier_id?: string | null
          user_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_cash_closing_id_fkey"
            columns: ["cash_closing_id"]
            isOneToOne: false
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      folio_counters: {
        Row: {
          last_value: number
          prefix: string
          updated_at: string
        }
        Insert: {
          last_value?: number
          prefix: string
          updated_at?: string
        }
        Update: {
          last_value?: number
          prefix?: string
          updated_at?: string
        }
        Relationships: []
      }
      income_categories: {
        Row: {
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          is_system: boolean
          name: string
          updated_at: string
        }
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      incomes: {
        Row: {
          amount: number
          cash_closing_id: string | null
          category_id: string
          concept: string
          created_at: string
          date: string
          id: string
          method: Database["public"]["Enums"]["money_method"]
          notes: string | null
          ref_id: string | null
          ref_type: string | null
          reference: string | null
          user_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount: number
          cash_closing_id?: string | null
          category_id: string
          concept: string
          created_at?: string
          date?: string
          id?: string
          method: Database["public"]["Enums"]["money_method"]
          notes?: string | null
          ref_id?: string | null
          ref_type?: string | null
          reference?: string | null
          user_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          cash_closing_id?: string | null
          category_id?: string
          concept?: string
          created_at?: string
          date?: string
          id?: string
          method?: Database["public"]["Enums"]["money_method"]
          notes?: string | null
          ref_id?: string | null
          ref_type?: string | null
          reference?: string | null
          user_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incomes_cash_closing_id_fkey"
            columns: ["cash_closing_id"]
            isOneToOne: false
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incomes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "income_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incomes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incomes_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["inventory_movement_kind"]
          notes: string | null
          product_id: string
          qty_base: number
          reason: string | null
          ref_id: string | null
          ref_type: string | null
          user_id: string | null
          warehouse_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["inventory_movement_kind"]
          notes?: string | null
          product_id: string
          qty_base: number
          reason?: string | null
          ref_id?: string | null
          ref_type?: string | null
          user_id?: string | null
          warehouse_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["inventory_movement_kind"]
          notes?: string | null
          product_id?: string
          qty_base?: number
          reason?: string | null
          ref_id?: string | null
          ref_type?: string | null
          user_id?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inventory_movements_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_sales: {
        Row: {
          amount: number
          invoice_id: string
          sale_id: string
        }
        Insert: {
          amount: number
          invoice_id: string
          sale_id: string
        }
        Update: {
          amount?: number
          invoice_id?: string
          sale_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_sales_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_sales_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "invoice_sales_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "invoice_sales_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          cancel_notes: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cfdi_use: string | null
          created_at: string
          customer_id: string
          fiscal_uuid: string
          id: string
          issued_on: string
          notes: string | null
          number: string | null
          payment_form: string | null
          payment_method: string | null
          pdf_path: string | null
          receiver_name: string | null
          receiver_rfc: string | null
          series: string | null
          status: string
          total: number
          updated_at: string
          user_id: string | null
          xml_path: string | null
        }
        Insert: {
          cancel_notes?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cfdi_use?: string | null
          created_at?: string
          customer_id: string
          fiscal_uuid: string
          id?: string
          issued_on: string
          notes?: string | null
          number?: string | null
          payment_form?: string | null
          payment_method?: string | null
          pdf_path?: string | null
          receiver_name?: string | null
          receiver_rfc?: string | null
          series?: string | null
          status?: string
          total: number
          updated_at?: string
          user_id?: string | null
          xml_path?: string | null
        }
        Update: {
          cancel_notes?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cfdi_use?: string | null
          created_at?: string
          customer_id?: string
          fiscal_uuid?: string
          id?: string
          issued_on?: string
          notes?: string | null
          number?: string | null
          payment_form?: string | null
          payment_method?: string | null
          pdf_path?: string | null
          receiver_name?: string | null
          receiver_rfc?: string | null
          series?: string | null
          status?: string
          total?: number
          updated_at?: string
          user_id?: string | null
          xml_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          cost: number
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          unit: string
          updated_at: string
        }
        Insert: {
          cost?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          cost?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          cash_closing_id: string | null
          created_at: string
          date: string
          delivery_route_id: string | null
          expense_id: string | null
          id: string
          income_id: string | null
          kind: Database["public"]["Enums"]["payment_kind"]
          method: Database["public"]["Enums"]["money_method"]
          notes: string | null
          sale_id: string
          user_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount: number
          cash_closing_id?: string | null
          created_at?: string
          date?: string
          delivery_route_id?: string | null
          expense_id?: string | null
          id?: string
          income_id?: string | null
          kind: Database["public"]["Enums"]["payment_kind"]
          method: Database["public"]["Enums"]["money_method"]
          notes?: string | null
          sale_id: string
          user_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          cash_closing_id?: string | null
          created_at?: string
          date?: string
          delivery_route_id?: string | null
          expense_id?: string | null
          id?: string
          income_id?: string | null
          kind?: Database["public"]["Enums"]["payment_kind"]
          method?: Database["public"]["Enums"]["money_method"]
          notes?: string | null
          sale_id?: string
          user_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_cash_closing_id_fkey"
            columns: ["cash_closing_id"]
            isOneToOne: false
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_delivery_route_id_fkey"
            columns: ["delivery_route_id"]
            isOneToOne: false
            referencedRelation: "delivery_routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_income_id_fkey"
            columns: ["income_id"]
            isOneToOne: false
            referencedRelation: "incomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "payments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "payments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          action: string
          description: string | null
          key: string
          label: string
          module: string
          sort_order: number
        }
        Insert: {
          action: string
          description?: string | null
          key: string
          label: string
          module: string
          sort_order?: number
        }
        Update: {
          action?: string
          description?: string | null
          key?: string
          label?: string
          module?: string
          sort_order?: number
        }
        Relationships: []
      }
      presentation_cost_changes: {
        Row: {
          created_at: string
          id: string
          new_cost: number
          old_cost: number
          pending: boolean
          presentation_id: string
          source: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          new_cost: number
          old_cost: number
          pending?: boolean
          presentation_id: string
          source: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          new_cost?: number
          old_cost?: number
          pending?: boolean
          presentation_id?: string
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "presentation_cost_changes_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "presentation_cost_changes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      presentation_materials: {
        Row: {
          created_at: string
          material_id: string
          presentation_id: string
          qty: number
        }
        Insert: {
          created_at?: string
          material_id: string
          presentation_id: string
          qty: number
        }
        Update: {
          created_at?: string
          material_id?: string
          presentation_id?: string
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "presentation_materials_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "presentation_materials_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
        ]
      }
      product_presentations: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          factor: number
          general_price: number
          id: string
          image_path: string | null
          is_active: boolean
          is_default: boolean
          markup_pct: number | null
          name: string
          product_id: string
          purchase_price: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          factor: number
          general_price?: number
          id?: string
          image_path?: string | null
          is_active?: boolean
          is_default?: boolean
          markup_pct?: number | null
          name: string
          product_id: string
          purchase_price?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          factor?: number
          general_price?: number
          id?: string
          image_path?: string | null
          is_active?: boolean
          is_default?: boolean
          markup_pct?: number | null
          name?: string
          product_id?: string
          purchase_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_presentations_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_presentations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_presentations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
        ]
      }
      products: {
        Row: {
          base_unit: string
          created_at: string
          folio: string
          id: string
          image_path: string | null
          is_active: boolean
          min_stock: number
          name: string
          notes: string | null
          unit_cost: number
          updated_at: string
        }
        Insert: {
          base_unit?: string
          created_at?: string
          folio: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          min_stock?: number
          name: string
          notes?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Update: {
          base_unit?: string
          created_at?: string
          folio?: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          min_stock?: number
          name?: string
          notes?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          default_warehouse_id: string | null
          email: string
          full_name: string
          id: string
          is_active: boolean
          role_id: string
          updated_at: string
        }
        Insert: {
          avatar_path?: string | null
          created_at?: string
          default_warehouse_id?: string | null
          email: string
          full_name: string
          id: string
          is_active?: boolean
          role_id: string
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          default_warehouse_id?: string | null
          email?: string
          full_name?: string
          id?: string
          is_active?: boolean
          role_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_default_warehouse_fk"
            columns: ["default_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_lines: {
        Row: {
          factor: number
          id: string
          presentation_id: string
          product_id: string
          purchase_id: string
          qty: number
          sort_order: number
          subtotal: number | null
          unit_price: number
        }
        Insert: {
          factor: number
          id?: string
          presentation_id: string
          product_id: string
          purchase_id: string
          qty: number
          sort_order?: number
          subtotal?: number | null
          unit_price: number
        }
        Update: {
          factor?: number
          id?: string
          presentation_id?: string
          product_id?: string
          purchase_id?: string
          qty?: number
          sort_order?: number
          subtotal?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_lines_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "purchase_lines_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          created_at: string
          date: string
          folio: string
          id: string
          notes: string | null
          payment_method: Database["public"]["Enums"]["money_method"]
          subtotal: number
          supplier_id: string
          total: number
          user_id: string | null
          warehouse_id: string
        }
        Insert: {
          created_at?: string
          date?: string
          folio: string
          id?: string
          notes?: string | null
          payment_method: Database["public"]["Enums"]["money_method"]
          subtotal?: number
          supplier_id: string
          total?: number
          user_id?: string | null
          warehouse_id: string
        }
        Update: {
          created_at?: string
          date?: string
          folio?: string
          id?: string
          notes?: string | null
          payment_method?: Database["public"]["Enums"]["money_method"]
          subtotal?: number
          supplier_id?: string
          total?: number
          user_id?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_lines: {
        Row: {
          id: string
          line_discount_pct: number
          presentation_id: string
          price_source: Database["public"]["Enums"]["price_source"]
          product_id: string
          qty: number
          quote_id: string
          sort_order: number
          subtotal: number | null
          unit_price: number
        }
        Insert: {
          id?: string
          line_discount_pct?: number
          presentation_id: string
          price_source: Database["public"]["Enums"]["price_source"]
          product_id: string
          qty: number
          quote_id: string
          sort_order?: number
          subtotal?: number | null
          unit_price: number
        }
        Update: {
          id?: string
          line_discount_pct?: number
          presentation_id?: string
          price_source?: Database["public"]["Enums"]["price_source"]
          product_id?: string
          qty?: number
          quote_id?: string
          sort_order?: number
          subtotal?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_lines_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "quote_lines_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          address: string | null
          created_at: string
          customer_id: string
          date: string
          delivery_address_id: string | null
          delivery_date: string | null
          delivery_kind: Database["public"]["Enums"]["delivery_kind"] | null
          delivery_references: string | null
          delivery_zone_id: string | null
          folio: string
          global_discount: number
          id: string
          location: string | null
          lost_at: string | null
          lost_by: string | null
          lost_notes: string | null
          lost_reason: string | null
          notes: string | null
          ordered_at: string | null
          ordered_by: string | null
          ordered_notes: string | null
          ordered_source: string | null
          proposed_payment:
            | Database["public"]["Enums"]["sale_payment_method"]
            | null
          public_token: string
          requires_invoice: boolean
          sale_id: string | null
          status: Database["public"]["Enums"]["quote_status"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
          valid_until: string
          vehicle_id: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string
          customer_id: string
          date?: string
          delivery_address_id?: string | null
          delivery_date?: string | null
          delivery_kind?: Database["public"]["Enums"]["delivery_kind"] | null
          delivery_references?: string | null
          delivery_zone_id?: string | null
          folio: string
          global_discount?: number
          id?: string
          location?: string | null
          lost_at?: string | null
          lost_by?: string | null
          lost_notes?: string | null
          lost_reason?: string | null
          notes?: string | null
          ordered_at?: string | null
          ordered_by?: string | null
          ordered_notes?: string | null
          ordered_source?: string | null
          proposed_payment?:
            | Database["public"]["Enums"]["sale_payment_method"]
            | null
          public_token?: string
          requires_invoice?: boolean
          sale_id?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          valid_until: string
          vehicle_id?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          customer_id?: string
          date?: string
          delivery_address_id?: string | null
          delivery_date?: string | null
          delivery_kind?: Database["public"]["Enums"]["delivery_kind"] | null
          delivery_references?: string | null
          delivery_zone_id?: string | null
          folio?: string
          global_discount?: number
          id?: string
          location?: string | null
          lost_at?: string | null
          lost_by?: string | null
          lost_notes?: string | null
          lost_reason?: string | null
          notes?: string | null
          ordered_at?: string | null
          ordered_by?: string | null
          ordered_notes?: string | null
          ordered_source?: string | null
          proposed_payment?:
            | Database["public"]["Enums"]["sale_payment_method"]
            | null
          public_token?: string
          requires_invoice?: boolean
          sale_id?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          valid_until?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_delivery_address_id_fkey"
            columns: ["delivery_address_id"]
            isOneToOne: false
            referencedRelation: "customer_addresses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_delivery_zone_id_fkey"
            columns: ["delivery_zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_lost_by_fkey"
            columns: ["lost_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_ordered_by_fkey"
            columns: ["ordered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_sale_fk"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "quotes_sale_fk"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "quotes_sale_fk"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string
          permission_key: string
          role_id: string
        }
        Insert: {
          created_at?: string
          permission_key: string
          role_id: string
        }
        Update: {
          created_at?: string
          permission_key?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          is_system: boolean
          level: number
          name: string
          updated_at: string
        }
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          level: number
          name: string
          updated_at?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          level?: number
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      sale_installments: {
        Row: {
          amount: number
          created_at: string
          due_date: string
          id: string
          sale_id: string
          seq: number
        }
        Insert: {
          amount: number
          created_at?: string
          due_date: string
          id?: string
          sale_id: string
          seq: number
        }
        Update: {
          amount?: number
          created_at?: string
          due_date?: string
          id?: string
          sale_id?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_installments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "sale_installments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "sale_installments_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_lines: {
        Row: {
          factor: number
          id: string
          line_discount_pct: number
          presentation_id: string
          price_source: Database["public"]["Enums"]["price_source"]
          product_id: string
          qty: number
          sale_id: string
          sort_order: number
          subtotal: number | null
          unit_price: number
        }
        Insert: {
          factor: number
          id?: string
          line_discount_pct?: number
          presentation_id: string
          price_source: Database["public"]["Enums"]["price_source"]
          product_id: string
          qty: number
          sale_id: string
          sort_order?: number
          subtotal?: number | null
          unit_price: number
        }
        Update: {
          factor?: number
          id?: string
          line_discount_pct?: number
          presentation_id?: string
          price_source?: Database["public"]["Enums"]["price_source"]
          product_id?: string
          qty?: number
          sale_id?: string
          sort_order?: number
          subtotal?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_lines_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "sale_lines_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "sale_lines_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "sale_lines_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          counts_stock: boolean
          created_at: string
          customer_id: string
          date: string
          delivered_at: string | null
          delivered_by: string | null
          delivery_address: string | null
          delivery_address_id: string | null
          delivery_date: string | null
          delivery_failed_reason: string | null
          delivery_kind: Database["public"]["Enums"]["delivery_kind"]
          delivery_location: string | null
          delivery_notes: string | null
          delivery_photo_path: string | null
          delivery_received_by: string | null
          delivery_references: string | null
          delivery_signature_path: string | null
          delivery_status: Database["public"]["Enums"]["delivery_status"]
          delivery_status_at: string | null
          delivery_stop_order: number | null
          due_date: string | null
          folio: string
          global_discount: number
          id: string
          invoice_id: string | null
          notes: string | null
          paid_amount: number
          payment_method: Database["public"]["Enums"]["sale_payment_method"]
          payment_status: Database["public"]["Enums"]["sale_payment_status"]
          pending_payment: boolean
          quote_id: string | null
          requires_invoice: boolean
          status: Database["public"]["Enums"]["sale_status"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
          vehicle_id: string | null
          warehouse_id: string
          zone_id: string | null
        }
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          counts_stock?: boolean
          created_at?: string
          customer_id: string
          date?: string
          delivered_at?: string | null
          delivered_by?: string | null
          delivery_address?: string | null
          delivery_address_id?: string | null
          delivery_date?: string | null
          delivery_failed_reason?: string | null
          delivery_kind?: Database["public"]["Enums"]["delivery_kind"]
          delivery_location?: string | null
          delivery_notes?: string | null
          delivery_photo_path?: string | null
          delivery_received_by?: string | null
          delivery_references?: string | null
          delivery_signature_path?: string | null
          delivery_status?: Database["public"]["Enums"]["delivery_status"]
          delivery_status_at?: string | null
          delivery_stop_order?: number | null
          due_date?: string | null
          folio: string
          global_discount?: number
          id?: string
          invoice_id?: string | null
          notes?: string | null
          paid_amount?: number
          payment_method: Database["public"]["Enums"]["sale_payment_method"]
          payment_status?: Database["public"]["Enums"]["sale_payment_status"]
          pending_payment?: boolean
          quote_id?: string | null
          requires_invoice?: boolean
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          vehicle_id?: string | null
          warehouse_id: string
          zone_id?: string | null
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          counts_stock?: boolean
          created_at?: string
          customer_id?: string
          date?: string
          delivered_at?: string | null
          delivered_by?: string | null
          delivery_address?: string | null
          delivery_address_id?: string | null
          delivery_date?: string | null
          delivery_failed_reason?: string | null
          delivery_kind?: Database["public"]["Enums"]["delivery_kind"]
          delivery_location?: string | null
          delivery_notes?: string | null
          delivery_photo_path?: string | null
          delivery_received_by?: string | null
          delivery_references?: string | null
          delivery_signature_path?: string | null
          delivery_status?: Database["public"]["Enums"]["delivery_status"]
          delivery_status_at?: string | null
          delivery_stop_order?: number | null
          due_date?: string | null
          folio?: string
          global_discount?: number
          id?: string
          invoice_id?: string | null
          notes?: string | null
          paid_amount?: number
          payment_method?: Database["public"]["Enums"]["sale_payment_method"]
          payment_status?: Database["public"]["Enums"]["sale_payment_status"]
          pending_payment?: boolean
          quote_id?: string | null
          requires_invoice?: boolean
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          vehicle_id?: string | null
          warehouse_id?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_delivered_by_fkey"
            columns: ["delivered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_delivery_address_id_fkey"
            columns: ["delivery_address_id"]
            isOneToOne: false
            referencedRelation: "customer_addresses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "zones"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_price_history: {
        Row: {
          created_at: string
          date: string
          id: string
          presentation_id: string
          price: number
          purchase_id: string | null
          supplier_id: string
        }
        Insert: {
          created_at?: string
          date: string
          id?: string
          presentation_id: string
          price: number
          purchase_id?: string | null
          supplier_id: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          presentation_id?: string
          price?: number
          purchase_id?: string | null
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_price_history_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_products: {
        Row: {
          created_at: string
          product_id: string
          supplier_id: string
        }
        Insert: {
          created_at?: string
          product_id: string
          supplier_id: string
        }
        Update: {
          created_at?: string
          product_id?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "supplier_products_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          company: string | null
          created_at: string
          email: string | null
          folio: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          folio: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          folio?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      warehouses: {
        Row: {
          brand: string | null
          color: string | null
          created_at: string
          driver_id: string | null
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["warehouse_kind"]
          model: string | null
          name: string
          notes: string | null
          photo_path: string | null
          plates: string | null
          updated_at: string
          year: number | null
        }
        Insert: {
          brand?: string | null
          color?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["warehouse_kind"]
          model?: string | null
          name: string
          notes?: string | null
          photo_path?: string | null
          plates?: string | null
          updated_at?: string
          year?: number | null
        }
        Update: {
          brand?: string | null
          color?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["warehouse_kind"]
          model?: string | null
          name?: string
          notes?: string | null
          photo_path?: string | null
          plates?: string | null
          updated_at?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      zones: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      customer_balances: {
        Row: {
          balance: number | null
          customer_id: string | null
          overdue_balance: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_attention: {
        Row: {
          invoice_id: string | null
          sale_cancelled: boolean | null
          total_changed: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_sales_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          balance: number | null
          created_at: string | null
          created_by: string | null
          created_by_name: string | null
          customer_contact: string | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          date: string | null
          days_late: number | null
          delivered_at: string | null
          delivery_date: string | null
          delivery_kind: string | null
          delivery_status: string | null
          id: string | null
          invoice_id: string | null
          invoice_status: string | null
          lost_reason: string | null
          next_due_date: string | null
          ordered_at: string | null
          ordered_source: string | null
          overdue_amount: number | null
          paid_amount: number | null
          payment_method: string | null
          pending_payment: boolean | null
          quote_date: string | null
          quote_folio: string | null
          quote_id: string | null
          quote_status: string | null
          requires_invoice: boolean | null
          sale_folio: string | null
          sale_id: string | null
          sale_status: string | null
          stage: string | null
          total: number | null
          updated_at: string | null
          valid_until: string | null
          vehicle_name: string | null
          zone_id: string | null
          zone_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      receivables: {
        Row: {
          balance: number | null
          customer_id: string | null
          date: string | null
          days_late: number | null
          due_date: string | null
          folio: string | null
          installments_count: number | null
          installments_done: number | null
          next_due_amount: number | null
          next_due_date: string | null
          overdue_amount: number | null
          paid_amount: number | null
          pending_payment: boolean | null
          sale_id: string | null
          status: string | null
          total: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_balances: {
        Row: {
          product_id: string | null
          qty: number | null
          warehouse_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inventory_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_totals: {
        Row: {
          is_low: boolean | null
          product_id: string | null
          qty: number | null
        }
        Relationships: []
      }
      supplier_last_prices: {
        Row: {
          date: string | null
          presentation_id: string | null
          price: number | null
          purchase_id: string | null
          supplier_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_price_history_presentation_id_fkey"
            columns: ["presentation_id"]
            isOneToOne: false
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_public_quote: {
        Args: { p_notes?: string; p_token: string }
        Returns: Json
      }
      adjust_prices: { Args: { payload: Json }; Returns: Json }
      adjust_stock: {
        Args: {
          p_notes?: string
          p_product_id: string
          p_qty_base: number
          p_reason: string
          p_warehouse_id: string
        }
        Returns: string
      }
      admin_set_user_active: {
        Args: { p_active: boolean; p_user_id: string }
        Returns: undefined
      }
      admin_update_user: {
        Args: {
          p_default_warehouse_id?: string
          p_full_name: string
          p_role_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      apply_sale_delivery: {
        Args: { p_header: Json; p_new?: boolean; p_sale_id: string }
        Returns: undefined
      }
      archive_customer_address: { Args: { p_id: string }; Returns: undefined }
      assert_manageable_level: { Args: { p_level: number }; Returns: undefined }
      assert_permission: { Args: { p_key: string }; Returns: undefined }
      assert_route_actor: {
        Args: { p_date: string; p_vehicle: string }
        Returns: undefined
      }
      assert_stock_for: {
        Args: { p_needs: Json; p_warehouse_id: string }
        Returns: undefined
      }
      assign_deliveries: {
        Args: { p_date?: string; p_sale_ids: string[]; p_vehicle: string }
        Returns: Json
      }
      assign_route_driver: {
        Args: { p_date: string; p_driver: string; p_vehicle: string }
        Returns: undefined
      }
      business_today: { Args: never; Returns: string }
      can_edit_profile_photo: { Args: { p_user_id: string }; Returns: boolean }
      cancel_invoice: {
        Args: { p_invoice_id: string; p_notes?: string; p_reason: string }
        Returns: Json
      }
      cancel_sale: {
        Args: {
          p_damaged?: boolean
          p_reason: string
          p_refund_method?: Database["public"]["Enums"]["money_method"]
          p_sale_id: string
        }
        Returns: Json
      }
      cash_closing_preview: { Args: never; Returns: Json }
      cash_entry_fields: { Args: { payload: Json }; Returns: Json }
      cash_lock: { Args: never; Returns: undefined }
      cash_movements: { Args: { p_closing_id?: string }; Returns: Json }
      cash_on_route: { Args: never; Returns: Json }
      cash_open_totals: {
        Args: never
        Returns: {
          card_sales: number
          cash_expenses: number
          cash_sales: number
          debt_payments: number
          other_income: number
          route_differences: number
          route_floats: number
          transfer_sales: number
        }[]
      }
      close_cash_day: {
        Args: {
          p_counted_cash: number
          p_date: string
          p_notes?: string
          p_opening_cash: number
        }
        Returns: Json
      }
      collect_delivery_payment: {
        Args: {
          p_amount: number
          p_method: Database["public"]["Enums"]["money_method"]
          p_notes?: string
          p_sale_id: string
          payload?: Json
        }
        Returns: Json
      }
      complete_delivery: {
        Args: { p_sale_id: string; payload?: Json }
        Returns: Json
      }
      confirm_note: { Args: { payload: Json }; Returns: Json }
      convert_quote_to_sale: {
        Args: { p_payment?: Json; p_quote_id: string; p_warehouse_id: string }
        Returns: Json
      }
      create_product: {
        Args: {
          p_base_unit: string
          p_image_path?: string
          p_min_stock: number
          p_name: string
          p_notes?: string
          p_presentations: Json
          p_unit_cost?: number
        }
        Returns: string
      }
      create_sale_internal: {
        Args: { p_header: Json; p_lines: Json }
        Returns: Json
      }
      current_role_level: { Args: never; Returns: number }
      customer_delivery_points: { Args: { p_customer?: string }; Returns: Json }
      customer_map_metrics: {
        Args: { p_from?: string; p_to?: string }
        Returns: Json
      }
      customer_overdue: {
        Args: { p_customer_id: string; p_except_sale?: string }
        Returns: {
          amount: number
          days: number
        }[]
      }
      dashboard_summary: { Args: never; Returns: Json }
      delete_presentation: { Args: { p_id: string }; Returns: Json }
      delivery_board: { Args: { p_date: string }; Returns: Json }
      delivery_orders: { Args: never; Returns: Json }
      delivery_receipt: { Args: { p_sale_id: string }; Returns: Json }
      delivery_sale_for_update: {
        Args: { p_sale_id: string }
        Returns: {
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          counts_stock: boolean
          created_at: string
          customer_id: string
          date: string
          delivered_at: string | null
          delivered_by: string | null
          delivery_address: string | null
          delivery_address_id: string | null
          delivery_date: string | null
          delivery_failed_reason: string | null
          delivery_kind: Database["public"]["Enums"]["delivery_kind"]
          delivery_location: string | null
          delivery_notes: string | null
          delivery_photo_path: string | null
          delivery_received_by: string | null
          delivery_references: string | null
          delivery_signature_path: string | null
          delivery_status: Database["public"]["Enums"]["delivery_status"]
          delivery_status_at: string | null
          delivery_stop_order: number | null
          due_date: string | null
          folio: string
          global_discount: number
          id: string
          invoice_id: string | null
          notes: string | null
          paid_amount: number
          payment_method: Database["public"]["Enums"]["sale_payment_method"]
          payment_status: Database["public"]["Enums"]["sale_payment_status"]
          pending_payment: boolean
          quote_id: string | null
          requires_invoice: boolean
          status: Database["public"]["Enums"]["sale_status"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
          vehicle_id: string | null
          warehouse_id: string
          zone_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delivery_settings: { Args: never; Returns: Json }
      driver_debt_balance: { Args: { p_driver: string }; Returns: number }
      ensure_delivery_route: {
        Args: { p_date: string; p_vehicle: string }
        Returns: {
          cash_collected: number | null
          cash_counted: number | null
          cash_difference: number | null
          cash_expected: number | null
          cash_spent: number | null
          cash_via_settlement: boolean
          created_at: string
          date: string
          driver_id: string | null
          finished_at: string | null
          float_amount: number
          float_closing_id: string | null
          float_given_at: string | null
          float_given_by: string | null
          id: string
          loaded_at: string | null
          settle_closing_id: string | null
          settled_at: string | null
          settled_by: string | null
          settlement_notes: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["delivery_route_status"]
          updated_at: string
          vehicle_id: string
        }
        SetofOptions: {
          from: "*"
          to: "delivery_routes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      expense_on_route: {
        Args: { p_ref_id: string; p_ref_type: string }
        Returns: boolean
      }
      finish_delivery_route: {
        Args: { p_date: string; p_vehicle: string }
        Returns: undefined
      }
      get_public_quote: { Args: { p_token: string }; Returns: Json }
      global_search: { Args: { p_query: string }; Returns: Json }
      has_any_permission: { Args: { p_keys: string[] }; Returns: boolean }
      has_permission: { Args: { p_key: string }; Returns: boolean }
      income_on_route: { Args: { p_income: string }; Returns: boolean }
      inventory_enabled: { Args: never; Returns: boolean }
      is_active_user: { Args: never; Returns: boolean }
      jsonb_number_in: {
        Args: { p_max: number; p_min: number; p_value: Json }
        Returns: number
      }
      lock_stock: {
        Args: { p_product_id: string; p_warehouse_id: string }
        Returns: number
      }
      log_activity: {
        Args: {
          p_action: string
          p_entity: string
          p_entity_id?: string
          p_metadata?: Json
        }
        Returns: undefined
      }
      log_delivery_event: {
        Args: {
          p_amount?: number
          p_details?: Json
          p_kind: string
          p_method?: Database["public"]["Enums"]["money_method"]
          p_payload: Json
          p_route_id: string
          p_sale_id: string
        }
        Returns: undefined
      }
      mark_quote_lost: {
        Args: { p_id: string; p_notes?: string; p_reason: string }
        Returns: undefined
      }
      mark_quote_sent: { Args: { p_id: string }; Returns: undefined }
      my_permissions: { Args: never; Returns: string[] }
      next_folio: { Args: { p_prefix: string }; Returns: string }
      normalize_schedule: {
        Args: { p_sale_date: string; p_schedule: Json; p_total: number }
        Returns: Json
      }
      order_timeline: {
        Args: { p_quote_id?: string; p_sale_id?: string }
        Returns: Json
      }
      parse_map_point: { Args: { p_text: string }; Returns: Json }
      phone_digits: { Args: { p_phone: string }; Returns: string }
      portal_catalog: { Args: { p_customer_id?: string }; Returns: Json }
      portal_create_customer: { Args: { payload: Json }; Returns: Json }
      portal_customer: { Args: { p_customer_id: string }; Returns: Json }
      portal_customers: { Args: never; Returns: Json }
      portal_mark_quote_lost: {
        Args: { p_id: string; p_notes?: string; p_reason: string }
        Returns: undefined
      }
      portal_mark_quote_sent: { Args: { p_id: string }; Returns: undefined }
      portal_order: { Args: { p_id: string }; Returns: Json }
      portal_orders: { Args: { p_from: string; p_to: string }; Returns: Json }
      portal_save_quote: { Args: { payload: Json }; Returns: Json }
      presentation_materials_cost: {
        Args: { p_presentation_id: string }
        Returns: number
      }
      presentation_usage: { Args: { p_id: string }; Returns: Json }
      price_document_lines: {
        Args: { p_customer_id: string; p_lines: Json; p_old_lines?: Json }
        Returns: Json
      }
      quote_effective_status: {
        Args: {
          p_status: Database["public"]["Enums"]["quote_status"]
          p_valid_until: string
        }
        Returns: Database["public"]["Enums"]["quote_status"]
      }
      receive_purchase: { Args: { payload: Json }; Returns: Json }
      register_driver_debt_payment: {
        Args: {
          p_amount: number
          p_driver: string
          p_method: string
          p_notes?: string
        }
        Returns: Json
      }
      register_expense: { Args: { payload: Json }; Returns: Json }
      register_income: { Args: { payload: Json }; Returns: Json }
      register_invoice: { Args: { payload: Json }; Returns: Json }
      register_payment: {
        Args: {
          p_amount: number
          p_method: Database["public"]["Enums"]["money_method"]
          p_notes?: string
          p_sale_id: string
        }
        Returns: Json
      }
      register_payment_core: {
        Args: {
          p_amount: number
          p_method: Database["public"]["Enums"]["money_method"]
          p_notes: string
          p_route_id: string
          p_sale_id: string
        }
        Returns: Json
      }
      register_route_expense: {
        Args: { p_date: string; p_vehicle: string; payload: Json }
        Returns: Json
      }
      register_sale: { Args: { payload: Json }; Returns: Json }
      register_shrinkage: {
        Args: {
          p_notes?: string
          p_product_id: string
          p_qty_base: number
          p_reason?: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      reopen_quote: { Args: { p_id: string }; Returns: undefined }
      report_cash_closings: {
        Args: { p_from: string; p_to: string }
        Returns: {
          card_sales: number
          cash_expenses: number
          cash_sales: number
          closed_by: string
          counted_cash: number
          date: string
          difference: number
          expected_cash: number
          folio: string
          id: string
          opening_cash: number
          other_income: number
          route_cash: number
          transfer_sales: number
        }[]
      }
      report_income_expense: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      report_purchases: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      report_receivables: { Args: never; Returns: Json }
      report_sales_by_customer_type: {
        Args: { p_from: string; p_to: string }
        Returns: {
          customer_type: string
          customer_type_id: string
          customers: number
          sales: number
          total: number
        }[]
      }
      report_sales_by_zone: {
        Args: { p_from: string; p_to: string }
        Returns: {
          customers: number
          sales: number
          total: number
          zone: string
          zone_id: string
        }[]
      }
      report_sales_summary: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      report_top_customers: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: {
          balance: number
          customer_id: string
          folio: string
          name: string
          sales: number
          total: number
          zone: string
        }[]
      }
      report_top_products: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: {
          base_unit: string
          product: string
          product_id: string
          qty_base: number
          sales: number
          total: number
        }[]
      }
      reschedule_delivery: {
        Args: {
          p_date: string
          p_reason?: string
          p_sale_id: string
          p_vehicle_id?: string
        }
        Returns: Json
      }
      reschedule_sale: {
        Args: { p_reason: string; p_sale_id: string; p_schedule: Json }
        Returns: Json
      }
      resolve_price: {
        Args: {
          p_customer_id: string
          p_presentation_id: string
          p_qty: number
        }
        Returns: {
          price: number
          source: Database["public"]["Enums"]["price_source"]
        }[]
      }
      resolve_prices: {
        Args: { p_customer_id: string; p_lines: Json }
        Returns: Json
      }
      return_sale_money: {
        Args: {
          p_amount: number
          p_method: Database["public"]["Enums"]["money_method"]
          p_reason: string
          p_sale_id: string
        }
        Returns: Json
      }
      route_cash_parts: {
        Args: { p_route: string }
        Returns: {
          collected: number
          float_amount: number
          spent: number
        }[]
      }
      route_driver: {
        Args: { p_date: string; p_vehicle: string }
        Returns: string
      }
      route_holds_cash: { Args: { p_route: string }; Returns: boolean }
      route_settlements: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      sale_net_paid: { Args: { p_sale_id: string }; Returns: number }
      save_customer_address: { Args: { payload: Json }; Returns: Json }
      save_customer_prices: {
        Args: { p_customer_id: string; p_prices: Json }
        Returns: number
      }
      save_customer_tax_data: {
        Args: { p_customer_id: string; payload: Json }
        Returns: Json
      }
      save_delivery_settings: { Args: { payload: Json }; Returns: Json }
      save_inventory_settings: { Args: { p_enabled: boolean }; Returns: Json }
      save_material: { Args: { payload: Json }; Returns: string }
      save_presentation: {
        Args: {
          p_factor: number
          p_general_price: number
          p_id?: string
          p_image_path?: string
          p_is_default?: boolean
          p_markup_pct?: number
          p_materials?: Json
          p_name: string
          p_product_id: string
          p_set_image?: boolean
        }
        Returns: string
      }
      save_quote: { Args: { payload: Json }; Returns: Json }
      save_quote_internal: {
        Args: { p_log?: boolean; payload: Json }
        Returns: Json
      }
      save_role: {
        Args: {
          p_id?: string
          p_level: number
          p_name: string
          p_permission_keys: string[]
        }
        Returns: string
      }
      save_vehicle: { Args: { payload: Json }; Returns: string }
      set_delivery_status: {
        Args: { p_sale_id: string; p_status: string; payload?: Json }
        Returns: Json
      }
      set_invoice_file: {
        Args: { p_invoice_id: string; p_kind: string; p_path: string }
        Returns: string
      }
      set_material_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      set_presentation_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      set_profile_photo: {
        Args: { p_path?: string; p_user_id: string }
        Returns: string
      }
      set_role_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      set_route_float: {
        Args: { p_amount: number; p_date: string; p_vehicle: string }
        Returns: Json
      }
      set_route_order: {
        Args: { p_date: string; p_sale_ids: string[]; p_vehicle: string }
        Returns: undefined
      }
      set_sale_delivered: {
        Args: { p_delivered?: boolean; p_sale_id: string }
        Returns: undefined
      }
      set_sale_requires_invoice: {
        Args: { p_required: boolean; p_sale_id: string }
        Returns: undefined
      }
      set_supplier_products: {
        Args: { p_product_ids: string[]; p_supplier_id: string }
        Returns: undefined
      }
      settle_delivery_route: {
        Args: {
          p_counted: number
          p_date: string
          p_notes?: string
          p_vehicle: string
        }
        Returns: Json
      }
      shrinkage_internal: {
        Args: {
          p_notes: string
          p_product_id: string
          p_qty: number
          p_reason: string
          p_ref_id?: string
          p_ref_type?: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      start_delivery_route: {
        Args: { p_date: string; p_vehicle: string }
        Returns: undefined
      }
      transfer_stock: {
        Args: {
          p_from_warehouse_id: string
          p_notes?: string
          p_product_id: string
          p_qty_base: number
          p_to_warehouse_id: string
        }
        Returns: string
      }
      unit_label: { Args: { p_n: number; p_unit: string }; Returns: string }
      update_sale: { Args: { payload: Json }; Returns: Json }
      update_sale_delivery: {
        Args: { p_sale_id: string; payload: Json }
        Returns: undefined
      }
      void_cash_entry: {
        Args: { p_id: string; p_kind: string; p_reason: string }
        Returns: undefined
      }
      void_driver_debt_payment: {
        Args: { p_id: string; p_reason: string }
        Returns: undefined
      }
      void_route_expense: {
        Args: { p_expense: string; p_reason: string }
        Returns: undefined
      }
      write_installments: {
        Args: { p_sale_id: string; p_schedule: Json }
        Returns: undefined
      }
    }
    Enums: {
      delivery_kind: "mostrador" | "domicilio"
      delivery_route_status: "planeada" | "en_ruta" | "terminada"
      delivery_status:
        | "por_entregar"
        | "en_camino"
        | "entregada"
        | "no_entregada"
      inventory_movement_kind:
        | "compra"
        | "venta"
        | "ajuste"
        | "merma"
        | "traslado_salida"
        | "traslado_entrada"
        | "cancelacion"
      money_method: "efectivo" | "transferencia" | "tarjeta"
      payment_kind: "venta" | "abono" | "devolucion"
      price_source: "especial" | "mayoreo" | "general" | "manual"
      quote_status:
        | "borrador"
        | "enviada"
        | "convertida"
        | "vencida"
        | "perdida"
      sale_payment_method: "efectivo" | "transferencia" | "tarjeta" | "credito"
      sale_payment_status: "pagado" | "parcial" | "pendiente"
      sale_status: "activa" | "cancelada"
      warehouse_kind: "bodega" | "vehiculo"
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
      delivery_kind: ["mostrador", "domicilio"],
      delivery_route_status: ["planeada", "en_ruta", "terminada"],
      delivery_status: [
        "por_entregar",
        "en_camino",
        "entregada",
        "no_entregada",
      ],
      inventory_movement_kind: [
        "compra",
        "venta",
        "ajuste",
        "merma",
        "traslado_salida",
        "traslado_entrada",
        "cancelacion",
      ],
      money_method: ["efectivo", "transferencia", "tarjeta"],
      payment_kind: ["venta", "abono", "devolucion"],
      price_source: ["especial", "mayoreo", "general", "manual"],
      quote_status: ["borrador", "enviada", "convertida", "vencida", "perdida"],
      sale_payment_method: ["efectivo", "transferencia", "tarjeta", "credito"],
      sale_payment_status: ["pagado", "parcial", "pendiente"],
      sale_status: ["activa", "cancelada"],
      warehouse_kind: ["bodega", "vehiculo"],
    },
  },
} as const
