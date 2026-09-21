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
      activity_log: {
        Row: {
          action: string
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          metadata: NonNullable<Json>
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: never
          metadata?: NonNullable<Json>
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          metadata?: NonNullable<Json>
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_user_id_fkey"
            columns: ["user_id"]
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
          difference?: never
          expected_cash: number
          folio: string
          id?: string
          notes?: string | null
          opening_cash: number
          other_income?: number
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
          difference?: never
          expected_cash?: number
          folio?: string
          id?: string
          notes?: string | null
          opening_cash?: number
          other_income?: number
          transfer_sales?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_closings_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_prices: {
        Row: {
          created_at: string
          customer_id: string
          ends_at: string | null
          id: string
          is_active: boolean
          notes: string | null
          presentation_id: string
          price: number
          starts_at: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          customer_id: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          presentation_id: string
          price: number
          starts_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          customer_id?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          presentation_id?: string
          price?: number
          starts_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_prices_customer_id_fkey"
            columns: ["customer_id"]
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_prices_presentation_id_fkey"
            columns: ["presentation_id"]
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_prices_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_types: {
        Row: {
          created_at: string
          default_price_tier: Database["public"]["Enums"]["price_tier"]
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_price_tier?: Database["public"]["Enums"]["price_tier"]
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_price_tier?: Database["public"]["Enums"]["price_tier"]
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
          branch: string | null
          business_name: string | null
          created_at: string
          credit_days: number
          credit_limit: number
          customer_type_id: string
          email: string | null
          folio: string
          id: string
          is_active: boolean
          maps_url: string | null
          name: string
          notes: string | null
          phone: string | null
          rfc: string | null
          updated_at: string
          zone_id: string | null
        }
        Insert: {
          address?: string | null
          branch?: string | null
          business_name?: string | null
          created_at?: string
          credit_days?: number
          credit_limit?: number
          customer_type_id: string
          email?: string | null
          folio: string
          id?: string
          is_active?: boolean
          maps_url?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          rfc?: string | null
          updated_at?: string
          zone_id?: string | null
        }
        Update: {
          address?: string | null
          branch?: string | null
          business_name?: string | null
          created_at?: string
          credit_days?: number
          credit_limit?: number
          customer_type_id?: string
          email?: string | null
          folio?: string
          id?: string
          is_active?: boolean
          maps_url?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          rfc?: string | null
          updated_at?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_customer_type_id_fkey"
            columns: ["customer_type_id"]
            referencedRelation: "customer_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_zone_id_fkey"
            columns: ["zone_id"]
            referencedRelation: "zones"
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
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_voided_by_fkey"
            columns: ["voided_by"]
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
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incomes_category_id_fkey"
            columns: ["category_id"]
            referencedRelation: "income_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incomes_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incomes_voided_by_fkey"
            columns: ["voided_by"]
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
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inventory_movements_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          cash_closing_id: string | null
          created_at: string
          date: string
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
            referencedRelation: "cash_closings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_expense_id_fkey"
            columns: ["expense_id"]
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_income_id_fkey"
            columns: ["income_id"]
            referencedRelation: "incomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sale_id_fkey"
            columns: ["sale_id"]
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "payments_sale_id_fkey"
            columns: ["sale_id"]
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_voided_by_fkey"
            columns: ["voided_by"]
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
      product_presentations: {
        Row: {
          created_at: string
          factor: number
          general_price: number
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          product_id: string
          purchase_price: number
          updated_at: string
          wholesale_min_qty: number | null
          wholesale_price: number
        }
        Insert: {
          created_at?: string
          factor: number
          general_price?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          product_id: string
          purchase_price?: number
          updated_at?: string
          wholesale_min_qty?: number | null
          wholesale_price?: number
        }
        Update: {
          created_at?: string
          factor?: number
          general_price?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          product_id?: string
          purchase_price?: number
          updated_at?: string
          wholesale_min_qty?: number | null
          wholesale_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_presentations_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_presentations_product_id_fkey"
            columns: ["product_id"]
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
          is_active: boolean
          min_stock: number
          name: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          base_unit?: string
          created_at?: string
          folio: string
          id?: string
          is_active?: boolean
          min_stock?: number
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          base_unit?: string
          created_at?: string
          folio?: string
          id?: string
          is_active?: boolean
          min_stock?: number
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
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
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_role_id_fkey"
            columns: ["role_id"]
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
          subtotal?: never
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
          subtotal?: never
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_lines_presentation_id_fkey"
            columns: ["presentation_id"]
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_lines_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_lines_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "purchase_lines_purchase_id_fkey"
            columns: ["purchase_id"]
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
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_warehouse_id_fkey"
            columns: ["warehouse_id"]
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
          subtotal?: never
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
          subtotal?: never
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_lines_presentation_id_fkey"
            columns: ["presentation_id"]
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_lines_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_lines_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "quote_lines_quote_id_fkey"
            columns: ["quote_id"]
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
          delivery_references: string | null
          folio: string
          global_discount: number
          id: string
          location: string | null
          notes: string | null
          proposed_payment:
            | Database["public"]["Enums"]["sale_payment_method"]
            | null
          public_token: string
          sale_id: string | null
          status: Database["public"]["Enums"]["quote_status"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
          valid_until: string
        }
        Insert: {
          address?: string | null
          created_at?: string
          customer_id: string
          date?: string
          delivery_references?: string | null
          folio: string
          global_discount?: number
          id?: string
          location?: string | null
          notes?: string | null
          proposed_payment?:
            | Database["public"]["Enums"]["sale_payment_method"]
            | null
          public_token?: string
          sale_id?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          valid_until: string
        }
        Update: {
          address?: string | null
          created_at?: string
          customer_id?: string
          date?: string
          delivery_references?: string | null
          folio?: string
          global_discount?: number
          id?: string
          location?: string | null
          notes?: string | null
          proposed_payment?:
            | Database["public"]["Enums"]["sale_payment_method"]
            | null
          public_token?: string
          sale_id?: string | null
          status?: Database["public"]["Enums"]["quote_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotes_customer_id_fkey"
            columns: ["customer_id"]
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_sale_fk"
            columns: ["sale_id"]
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "quotes_sale_fk"
            columns: ["sale_id"]
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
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
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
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
          subtotal?: never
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
          subtotal?: never
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_lines_presentation_id_fkey"
            columns: ["presentation_id"]
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_lines_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_lines_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "sale_lines_sale_id_fkey"
            columns: ["sale_id"]
            referencedRelation: "receivables"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "sale_lines_sale_id_fkey"
            columns: ["sale_id"]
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
          created_at: string
          customer_id: string
          date: string
          due_date: string | null
          folio: string
          global_discount: number
          id: string
          notes: string | null
          paid_amount: number
          payment_method: Database["public"]["Enums"]["sale_payment_method"]
          payment_status: Database["public"]["Enums"]["sale_payment_status"]
          quote_id: string | null
          status: Database["public"]["Enums"]["sale_status"]
          subtotal: number
          total: number
          updated_at: string
          user_id: string | null
          warehouse_id: string
          zone_id: string | null
        }
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          customer_id: string
          date?: string
          due_date?: string | null
          folio: string
          global_discount?: number
          id?: string
          notes?: string | null
          paid_amount?: number
          payment_method: Database["public"]["Enums"]["sale_payment_method"]
          payment_status?: Database["public"]["Enums"]["sale_payment_status"]
          quote_id?: string | null
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          warehouse_id: string
          zone_id?: string | null
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          customer_id?: string
          date?: string
          due_date?: string | null
          folio?: string
          global_discount?: number
          id?: string
          notes?: string | null
          paid_amount?: number
          payment_method?: Database["public"]["Enums"]["sale_payment_method"]
          payment_status?: Database["public"]["Enums"]["sale_payment_status"]
          quote_id?: string | null
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          total?: number
          updated_at?: string
          user_id?: string | null
          warehouse_id?: string
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_cancelled_by_fkey"
            columns: ["cancelled_by"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_quote_id_fkey"
            columns: ["quote_id"]
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_warehouse_id_fkey"
            columns: ["warehouse_id"]
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_zone_id_fkey"
            columns: ["zone_id"]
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
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_purchase_id_fkey"
            columns: ["purchase_id"]
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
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
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_products_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "supplier_products_supplier_id_fkey"
            columns: ["supplier_id"]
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
          created_at: string
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["warehouse_kind"]
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["warehouse_kind"]
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["warehouse_kind"]
          name?: string
          updated_at?: string
        }
        Relationships: []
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
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_prices_status: {
        Row: {
          created_at: string | null
          customer_id: string | null
          ends_at: string | null
          id: string | null
          is_active: boolean | null
          notes: string | null
          presentation_id: string | null
          price: number | null
          starts_at: string | null
          status: string | null
        }
        Insert: {
          created_at?: string | null
          customer_id?: string | null
          ends_at?: string | null
          id?: string | null
          is_active?: boolean | null
          notes?: string | null
          presentation_id?: string | null
          price?: number | null
          starts_at?: string | null
          status?: never
        }
        Update: {
          created_at?: string | null
          customer_id?: string | null
          ends_at?: string | null
          id?: string | null
          is_active?: boolean | null
          notes?: string | null
          presentation_id?: string | null
          price?: number | null
          starts_at?: string | null
          status?: never
        }
        Relationships: [
          {
            foreignKeyName: "customer_prices_customer_id_fkey"
            columns: ["customer_id"]
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_prices_presentation_id_fkey"
            columns: ["presentation_id"]
            referencedRelation: "product_presentations"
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
          paid_amount: number | null
          sale_id: string | null
          status: string | null
          total: number | null
        }
        Insert: {
          balance?: never
          customer_id?: string | null
          date?: string | null
          days_late?: never
          due_date?: string | null
          folio?: string | null
          paid_amount?: number | null
          sale_id?: string | null
          status?: never
          total?: number | null
        }
        Update: {
          balance?: never
          customer_id?: string | null
          date?: string | null
          days_late?: never
          due_date?: string | null
          folio?: string | null
          paid_amount?: number | null
          sale_id?: string | null
          status?: never
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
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
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            referencedRelation: "stock_totals"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inventory_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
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
            referencedRelation: "product_presentations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_purchase_id_fkey"
            columns: ["purchase_id"]
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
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
      assert_manageable_level: { Args: { p_level: number }; Returns: undefined }
      assert_permission: { Args: { p_key: string }; Returns: undefined }
      assert_stock_for: {
        Args: { p_needs: Json; p_warehouse_id: string }
        Returns: undefined
      }
      business_today: { Args: Record<PropertyKey, never>; Returns: string }
      cancel_sale: {
        Args: {
          p_damaged?: boolean
          p_reason: string
          p_refund_method?: Database["public"]["Enums"]["money_method"]
          p_sale_id: string
        }
        Returns: Json
      }
      cash_closing_preview: { Args: Record<PropertyKey, never>; Returns: Json }
      cash_entry_fields: { Args: { payload: Json }; Returns: Json }
      cash_lock: { Args: Record<PropertyKey, never>; Returns: undefined }
      cash_movements: { Args: { p_closing_id?: string }; Returns: Json }
      cash_open_totals: {
        Args: Record<PropertyKey, never>
        Returns: {
          card_sales: number
          cash_expenses: number
          cash_sales: number
          other_income: number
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
      convert_quote_to_sale: {
        Args: { p_payment?: Json; p_quote_id: string; p_warehouse_id: string }
        Returns: Json
      }
      create_product: {
        Args: {
          p_base_unit: string
          p_min_stock: number
          p_name: string
          p_notes?: string
          p_presentations: Json
        }
        Returns: string
      }
      create_sale_internal: {
        Args: { p_header: Json; p_lines: Json }
        Returns: Json
      }
      current_role_level: { Args: Record<PropertyKey, never>; Returns: number }
      dashboard_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      get_public_quote: { Args: { p_token: string }; Returns: Json }
      global_search: { Args: { p_query: string }; Returns: Json }
      has_any_permission: { Args: { p_keys: string[] }; Returns: boolean }
      has_permission: { Args: { p_key: string }; Returns: boolean }
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean }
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
      mark_quote_sent: { Args: { p_id: string }; Returns: undefined }
      my_permissions: { Args: Record<PropertyKey, never>; Returns: string[] }
      next_folio: { Args: { p_prefix: string }; Returns: string }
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
      register_expense: { Args: { payload: Json }; Returns: Json }
      register_income: { Args: { payload: Json }; Returns: Json }
      register_payment: {
        Args: {
          p_amount: number
          p_method: Database["public"]["Enums"]["money_method"]
          p_notes?: string
          p_sale_id: string
        }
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
      report_receivables: { Args: Record<PropertyKey, never>; Returns: Json }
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
      sale_net_paid: { Args: { p_sale_id: string }; Returns: number }
      save_customer_price: {
        Args: {
          p_customer_id: string
          p_ends_at?: string
          p_id?: string
          p_notes?: string
          p_presentation_id: string
          p_price: number
          p_starts_at?: string
        }
        Returns: string
      }
      save_presentation: {
        Args: {
          p_factor: number
          p_general_price: number
          p_id?: string
          p_is_default?: boolean
          p_name: string
          p_product_id: string
          p_purchase_price: number
          p_wholesale_min_qty?: number
          p_wholesale_price: number
        }
        Returns: string
      }
      save_quote: { Args: { payload: Json }; Returns: Json }
      save_role: {
        Args: {
          p_id?: string
          p_level: number
          p_name: string
          p_permission_keys: string[]
        }
        Returns: string
      }
      set_customer_price_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      set_presentation_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      set_role_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      set_supplier_products: {
        Args: { p_product_ids: string[]; p_supplier_id: string }
        Returns: undefined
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
      void_cash_entry: {
        Args: { p_id: string; p_kind: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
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
      price_tier: "general" | "mayoreo"
      quote_status: "borrador" | "enviada" | "convertida" | "vencida"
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
      price_tier: ["general", "mayoreo"],
      quote_status: ["borrador", "enviada", "convertida", "vencida"],
      sale_payment_method: ["efectivo", "transferencia", "tarjeta", "credito"],
      sale_payment_status: ["pagado", "parcial", "pendiente"],
      sale_status: ["activa", "cancelada"],
      warehouse_kind: ["bodega", "vehiculo"],
    },
  },
} as const
