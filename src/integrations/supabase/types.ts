export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      beta_admissions: {
        Row: {
          company_id: string | null;
          created_at: string;
          created_by: string | null;
          email: string;
          note: string | null;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          email: string;
          note?: string | null;
          used_at?: string | null;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string;
          note?: string | null;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "beta_admissions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      companies: {
        Row: {
          address: string | null;
          created_at: string;
          currency: string;
          default_quote_validity_days: number;
          default_tax: number | null;
          default_fodec_rate: number;
          doc_accent: string;
          doc_amount_in_words: boolean;
          doc_bank_name: string | null;
          doc_logo_path: string | null;
          doc_margin_bottom_mm: number;
          doc_margin_top_mm: number;
          doc_preprinted: boolean;
          doc_rc: string | null;
          doc_rib: string | null;
          doc_stamp_path: string | null;
          doc_template: string;
          email: string | null;
          fiscal_profile_confirmed_at: string | null;
          id: string;
          legal_name: string | null;
          name: string;
          owner_id: string | null;
          payment_terms: string | null;
          phone: string | null;
          tax_id: string | null;
          vat_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          created_at?: string;
          currency?: string;
          default_quote_validity_days?: number;
          default_tax?: number | null;
          default_fodec_rate?: number;
          doc_accent?: string;
          doc_amount_in_words?: boolean;
          doc_bank_name?: string | null;
          doc_logo_path?: string | null;
          doc_margin_bottom_mm?: number;
          doc_margin_top_mm?: number;
          doc_preprinted?: boolean;
          doc_rc?: string | null;
          doc_rib?: string | null;
          doc_stamp_path?: string | null;
          doc_template?: string;
          email?: string | null;
          fiscal_profile_confirmed_at?: string | null;
          id?: string;
          legal_name?: string | null;
          name: string;
          owner_id?: string | null;
          payment_terms?: string | null;
          phone?: string | null;
          tax_id?: string | null;
          vat_status?: string | null;
        };
        Update: {
          address?: string | null;
          created_at?: string;
          currency?: string;
          default_quote_validity_days?: number;
          default_tax?: number | null;
          default_fodec_rate?: number;
          doc_accent?: string;
          doc_amount_in_words?: boolean;
          doc_bank_name?: string | null;
          doc_logo_path?: string | null;
          doc_margin_bottom_mm?: number;
          doc_margin_top_mm?: number;
          doc_preprinted?: boolean;
          doc_rc?: string | null;
          doc_rib?: string | null;
          doc_stamp_path?: string | null;
          doc_template?: string;
          email?: string | null;
          fiscal_profile_confirmed_at?: string | null;
          id?: string;
          legal_name?: string | null;
          name?: string;
          owner_id?: string | null;
          payment_terms?: string | null;
          phone?: string | null;
          tax_id?: string | null;
          vat_status?: string | null;
        };
        Relationships: [];
      };
      company_subscriptions: {
        Row: {
          agreed_annual_price: number;
          agreed_monthly_price: number;
          billing_interval: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          company_id: string;
          complimentary: boolean;
          complimentary_reason: string | null;
          complimentary_until: string | null;
          created_at: string;
          currency: string;
          current_period_start: string | null;
          paid_grace_days: number;
          paid_through: string | null;
          plan_id: string;
          price_overridden: boolean;
          promotion_id: string | null;
          suspended_at: string | null;
          suspended_reason: string | null;
          trial_ends_at: string | null;
          trial_grace_days: number;
          trial_granted_to: string | null;
          trial_started_at: string | null;
          updated_at: string;
          subscription_snapshot: Json | null;
        };
        ComputedFields: "subscription_snapshot";
        Insert: {
          agreed_annual_price: number;
          agreed_monthly_price: number;
          billing_interval?: string | null;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          company_id: string;
          complimentary?: boolean;
          complimentary_reason?: string | null;
          complimentary_until?: string | null;
          created_at?: string;
          currency: string;
          current_period_start?: string | null;
          paid_grace_days: number;
          paid_through?: string | null;
          plan_id: string;
          price_overridden?: boolean;
          promotion_id?: string | null;
          suspended_at?: string | null;
          suspended_reason?: string | null;
          trial_ends_at?: string | null;
          trial_grace_days: number;
          trial_granted_to?: string | null;
          trial_started_at?: string | null;
          updated_at?: string;
        };
        Update: {
          agreed_annual_price?: number;
          agreed_monthly_price?: number;
          billing_interval?: string | null;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          company_id?: string;
          complimentary?: boolean;
          complimentary_reason?: string | null;
          complimentary_until?: string | null;
          created_at?: string;
          currency?: string;
          current_period_start?: string | null;
          paid_grace_days?: number;
          paid_through?: string | null;
          plan_id?: string;
          price_overridden?: boolean;
          promotion_id?: string | null;
          suspended_at?: string | null;
          suspended_reason?: string | null;
          trial_ends_at?: string | null;
          trial_grace_days?: number;
          trial_granted_to?: string | null;
          trial_started_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "company_subscriptions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "company_subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "subscription_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "company_subscriptions_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "subscription_promotions";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_refunds: {
        Row: {
          amount: number;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          client_request_id: string | null;
          company_id: string;
          completed_at: string | null;
          completed_by: string | null;
          completed_on: string | null;
          customer_id: string;
          id: string;
          method: string;
          notes: string | null;
          reason: string;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          root_quote_id: string;
          source_payment_id: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          client_request_id?: string | null;
          company_id: string;
          completed_at?: string | null;
          completed_by?: string | null;
          completed_on?: string | null;
          customer_id: string;
          id?: string;
          method: string;
          notes?: string | null;
          reason: string;
          recorded_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          root_quote_id: string;
          source_payment_id?: string | null;
          status?: string;
        };
        Update: {
          amount?: number;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          client_request_id?: string | null;
          company_id?: string;
          completed_at?: string | null;
          completed_by?: string | null;
          completed_on?: string | null;
          customer_id?: string;
          id?: string;
          method?: string;
          notes?: string | null;
          reason?: string;
          recorded_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          root_quote_id?: string;
          source_payment_id?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_refunds_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_refunds_customer_id_tenant_fkey";
            columns: ["customer_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "customer_refunds_root_quote_id_tenant_fkey";
            columns: ["root_quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "customer_refunds_source_payment_id_tenant_fkey";
            columns: ["source_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "customer_refunds_source_payment_id_tenant_fkey";
            columns: ["source_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "v_payment_effects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      customers: {
        Row: {
          address: string | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          billing_address: string | null;
          company_id: string;
          contact_person: string | null;
          created_at: string;
          customer_type: string | null;
          email: string | null;
          id: string;
          legal_name: string | null;
          name: string;
          notes: string | null;
          phone: string | null;
          phone_normalized: string | null;
          risk_level: Database["public"]["Enums"]["risk_level"];
          status: Database["public"]["Enums"]["customer_status"];
          tax_id: string | null;
          tax_id_normalized: string | null;
          updated_at: string;
          whatsapp: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          archive_reason?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          billing_address?: string | null;
          company_id: string;
          contact_person?: string | null;
          created_at?: string;
          customer_type?: string | null;
          email?: string | null;
          id?: string;
          legal_name?: string | null;
          name: string;
          notes?: string | null;
          phone?: string | null;
          phone_normalized?: never;
          risk_level?: Database["public"]["Enums"]["risk_level"];
          status?: Database["public"]["Enums"]["customer_status"];
          tax_id?: string | null;
          tax_id_normalized?: never;
          updated_at?: string;
          whatsapp?: string | null;
        };
        Update: {
          address?: string | null;
          archive_reason?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          billing_address?: string | null;
          company_id?: string;
          contact_person?: string | null;
          created_at?: string;
          customer_type?: string | null;
          email?: string | null;
          id?: string;
          legal_name?: string | null;
          name?: string;
          notes?: string | null;
          phone?: string | null;
          phone_normalized?: never;
          risk_level?: Database["public"]["Enums"]["risk_level"];
          status?: Database["public"]["Enums"]["customer_status"];
          tax_id?: string | null;
          tax_id_normalized?: never;
          updated_at?: string;
          whatsapp?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customers_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_note_lines: {
        Row: {
          already_delivered_quantity: number | null;
          created_at: string;
          delivery_note_id: string;
          description: string;
          height: number | null;
          id: string;
          ordered_quantity: number | null;
          product_type: string | null;
          quantity: number;
          sort_order: number;
          source_invoice_line_id: string | null;
          source_quote_line_id: string | null;
          unit: string | null;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          already_delivered_quantity?: number | null;
          created_at?: string;
          delivery_note_id: string;
          description: string;
          height?: number | null;
          id?: string;
          ordered_quantity?: number | null;
          product_type?: string | null;
          quantity?: number;
          sort_order?: number;
          source_invoice_line_id?: string | null;
          source_quote_line_id?: string | null;
          unit?: string | null;
          width?: number | null;
        };
        Update: {
          already_delivered_quantity?: number | null;
          created_at?: string;
          delivery_note_id?: string;
          description?: string;
          height?: number | null;
          id?: string;
          ordered_quantity?: number | null;
          product_type?: string | null;
          quantity?: number;
          sort_order?: number;
          source_invoice_line_id?: string | null;
          source_quote_line_id?: string | null;
          unit?: string | null;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_note_lines_delivery_note_id_fkey";
            columns: ["delivery_note_id"];
            isOneToOne: false;
            referencedRelation: "delivery_notes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_note_lines_source_quote_line_id_fkey";
            columns: ["source_quote_line_id"];
            isOneToOne: false;
            referencedRelation: "quote_lines";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_notes: {
        Row: {
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          delivered_at: string | null;
          delivered_by: string | null;
          delivery_address: string | null;
          delivery_date: string;
          delivery_number: string;
          id: string;
          invoice_id: string | null;
          layout_snapshot: Json | null;
          notes: string | null;
          quote_id: string | null;
          received_by: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          customer_id: string;
          delivered_at?: string | null;
          delivered_by?: string | null;
          delivery_address?: string | null;
          delivery_date?: string;
          delivery_number: string;
          id?: string;
          invoice_id?: string | null;
          layout_snapshot?: Json | null;
          notes?: string | null;
          quote_id?: string | null;
          received_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          customer_id?: string;
          delivered_at?: string | null;
          delivered_by?: string | null;
          delivery_address?: string | null;
          delivery_date?: string;
          delivery_number?: string;
          id?: string;
          invoice_id?: string | null;
          layout_snapshot?: Json | null;
          notes?: string | null;
          quote_id?: string | null;
          received_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_notes_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "delivery_notes_customer_id_fkey";
            columns: ["customer_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "delivery_notes_invoice_id_fkey";
            columns: ["invoice_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "delivery_notes_quote_id_fkey";
            columns: ["quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      document_events: {
        Row: {
          actor_id: string | null;
          company_id: string;
          created_at: string;
          document_id: string;
          document_type: string;
          event_type: string;
          id: string;
          metadata: NonNullable<Json>;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          company_id: string;
          created_at?: string;
          document_id: string;
          document_type: string;
          event_type: string;
          id?: string;
          metadata?: NonNullable<Json>;
          reason?: string | null;
        };
        Update: {
          actor_id?: string | null;
          company_id?: string;
          created_at?: string;
          document_id?: string;
          document_type?: string;
          event_type?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "document_events_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      document_number_counters: {
        Row: {
          company_id: string;
          created_at: string;
          document_type: string;
          id: string;
          last_number: number;
          offset_value: number;
          updated_at: string;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          document_type: string;
          id?: string;
          last_number?: number;
          offset_value: number;
          updated_at?: string;
          year: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          document_type?: string;
          id?: string;
          last_number?: number;
          offset_value?: number;
          updated_at?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: "document_number_counters_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      follow_ups: {
        Row: {
          channel: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          id: string;
          invoice_id: string | null;
          language: string | null;
          message: string | null;
          next_action_date: string | null;
          note: string | null;
          priority: Database["public"]["Enums"]["followup_priority"];
          promised_date: string | null;
          quote_id: string | null;
          sent_at: string | null;
          status: Database["public"]["Enums"]["followup_status"];
          tone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          channel?: string;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          customer_id: string;
          id?: string;
          invoice_id?: string | null;
          language?: string | null;
          message?: string | null;
          next_action_date?: string | null;
          note?: string | null;
          priority?: Database["public"]["Enums"]["followup_priority"];
          promised_date?: string | null;
          quote_id?: string | null;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["followup_status"];
          tone?: string | null;
          updated_at?: string;
        };
        Update: {
          channel?: string;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          customer_id?: string;
          id?: string;
          invoice_id?: string | null;
          language?: string | null;
          message?: string | null;
          next_action_date?: string | null;
          note?: string | null;
          priority?: Database["public"]["Enums"]["followup_priority"];
          promised_date?: string | null;
          quote_id?: string | null;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["followup_status"];
          tone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "follow_ups_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follow_ups_customer_id_fkey";
            columns: ["customer_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "follow_ups_invoice_id_fkey";
            columns: ["invoice_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "follow_ups_quote_id_fkey";
            columns: ["quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      invoice_advance_allocations: {
        Row: {
          amount: number;
          company_id: string;
          created_at: string;
          id: string;
          invoice_id: string;
          payment_id: string;
          release_reason: string | null;
          released_at: string | null;
          released_by: string | null;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          company_id: string;
          created_at?: string;
          id?: string;
          invoice_id: string;
          payment_id: string;
          release_reason?: string | null;
          released_at?: string | null;
          released_by?: string | null;
          source?: string;
        };
        Update: {
          amount?: number;
          company_id?: string;
          created_at?: string;
          id?: string;
          invoice_id?: string;
          payment_id?: string;
          release_reason?: string | null;
          released_at?: string | null;
          released_by?: string | null;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_advance_allocations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_advance_allocations_invoice_id_fkey";
            columns: ["invoice_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "invoice_advance_allocations_payment_id_fkey";
            columns: ["payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "invoice_advance_allocations_payment_id_fkey";
            columns: ["payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "v_payment_effects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      invoice_lines: {
        Row: {
          category: string | null;
          company_id: string;
          created_at: string;
          designation: string;
          dimensions: string | null;
          id: string;
          invoice_id: string;
          line_total: number;
          position: number;
          product_type: string | null;
          quantity: number;
          source_quote_line_id: string | null;
          unit: Database["public"]["Enums"]["pricing_unit"];
          unit_price: number;
        };
        ComputedFields: never;
        Insert: {
          category?: string | null;
          company_id: string;
          created_at?: string;
          designation: string;
          dimensions?: string | null;
          id?: string;
          invoice_id: string;
          line_total?: number;
          position?: number;
          product_type?: string | null;
          quantity?: number;
          source_quote_line_id?: string | null;
          unit?: Database["public"]["Enums"]["pricing_unit"];
          unit_price?: number;
        };
        Update: {
          category?: string | null;
          company_id?: string;
          created_at?: string;
          designation?: string;
          dimensions?: string | null;
          id?: string;
          invoice_id?: string;
          line_total?: number;
          position?: number;
          product_type?: string | null;
          quantity?: number;
          source_quote_line_id?: string | null;
          unit?: Database["public"]["Enums"]["pricing_unit"];
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_lines_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoice_lines_invoice_id_fkey";
            columns: ["invoice_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "invoice_lines_source_quote_line_id_fkey";
            columns: ["source_quote_line_id"];
            isOneToOne: false;
            referencedRelation: "quote_lines";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          balance: number;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          chantier_snapshot: Json | null;
          company_id: string;
          contract_revision_ids: string[] | null;
          created_at: string;
          customer_id: string;
          customer_snapshot: Json | null;
          document_type: string;
          due_date: string | null;
          early_invoicing_confirmed: boolean;
          id: string;
          invoice_number: string | null;
          issue_state: string;
          issued_at: string | null;
          issued_by: string | null;
          issuer_snapshot: Json | null;
          original_invoice_id: string | null;
          paid: number;
          quote_id: string | null;
          rounding_contract_version: string | null;
          rule_set_version: string | null;
          source_amendment_id: string | null;
          status: Database["public"]["Enums"]["invoice_status"];
          total: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          balance?: number;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          chantier_snapshot?: Json | null;
          company_id: string;
          contract_revision_ids?: string[] | null;
          created_at?: string;
          customer_id: string;
          customer_snapshot?: Json | null;
          document_type?: string;
          due_date?: string | null;
          early_invoicing_confirmed?: boolean;
          id?: string;
          invoice_number?: string | null;
          issue_state?: string;
          issued_at?: string | null;
          issued_by?: string | null;
          issuer_snapshot?: Json | null;
          original_invoice_id?: string | null;
          paid?: number;
          quote_id?: string | null;
          rounding_contract_version?: string | null;
          rule_set_version?: string | null;
          source_amendment_id?: string | null;
          status?: Database["public"]["Enums"]["invoice_status"];
          total?: number;
          updated_at?: string;
        };
        Update: {
          balance?: number;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          chantier_snapshot?: Json | null;
          company_id?: string;
          contract_revision_ids?: string[] | null;
          created_at?: string;
          customer_id?: string;
          customer_snapshot?: Json | null;
          document_type?: string;
          due_date?: string | null;
          early_invoicing_confirmed?: boolean;
          id?: string;
          invoice_number?: string | null;
          issue_state?: string;
          issued_at?: string | null;
          issued_by?: string | null;
          issuer_snapshot?: Json | null;
          original_invoice_id?: string | null;
          paid?: number;
          quote_id?: string | null;
          rounding_contract_version?: string | null;
          rule_set_version?: string | null;
          source_amendment_id?: string | null;
          status?: Database["public"]["Enums"]["invoice_status"];
          total?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_customer_id_fkey";
            columns: ["customer_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "invoices_original_invoice_id_fkey";
            columns: ["original_invoice_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "invoices_quote_id_fkey";
            columns: ["quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "invoices_source_amendment_id_fkey";
            columns: ["source_amendment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      member_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          company_id: string;
          created_at: string;
          email: string;
          id: string;
          invited_by: string | null;
          revoked_at: string | null;
          role: Database["public"]["Enums"]["app_role"];
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          company_id: string;
          created_at?: string;
          email: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          company_id?: string;
          created_at?: string;
          email?: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
        };
        Relationships: [
          {
            foreignKeyName: "member_invitations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_collection_reversals: {
        Row: {
          collected_at: string | null;
          company_id: string;
          id: string;
          payment_id: string;
          reason: string;
          reverted_at: string;
          reverted_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          collected_at?: string | null;
          company_id: string;
          id?: string;
          payment_id: string;
          reason: string;
          reverted_at?: string;
          reverted_by?: string | null;
        };
        Update: {
          collected_at?: string | null;
          company_id?: string;
          id?: string;
          payment_id?: string;
          reason?: string;
          reverted_at?: string;
          reverted_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_collection_reversals_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_collection_reversals_payment_id_fkey";
            columns: ["payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payment_collection_reversals_payment_id_fkey";
            columns: ["payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "v_payment_effects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      payment_corrections: {
        Row: {
          company_id: string;
          id: string;
          kind: string;
          payment_id: string;
          reason: string;
          recorded_at: string;
          recorded_by: string | null;
          replacement_payment_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          id?: string;
          kind: string;
          payment_id: string;
          reason: string;
          recorded_at?: string;
          recorded_by?: string | null;
          replacement_payment_id?: string | null;
        };
        Update: {
          company_id?: string;
          id?: string;
          kind?: string;
          payment_id?: string;
          reason?: string;
          recorded_at?: string;
          recorded_by?: string | null;
          replacement_payment_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_corrections_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_corrections_payment_id_fkey";
            columns: ["payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payment_corrections_payment_id_fkey";
            columns: ["payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "v_payment_effects";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payment_corrections_replacement_payment_id_fkey";
            columns: ["replacement_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payment_corrections_replacement_payment_id_fkey";
            columns: ["replacement_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "v_payment_effects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      payments: {
        Row: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
          payment_root_quote_id: string | null;
        };
        ComputedFields: "payment_root_quote_id";
        Insert: {
          amount: number;
          bank_name?: string | null;
          client_request_id?: string | null;
          collected_at?: string | null;
          company_id: string;
          created_at?: string;
          customer_id: string;
          expected_collection_date?: string | null;
          id?: string;
          invoice_id?: string | null;
          method: string;
          notes?: string | null;
          paid_at?: string;
          payment_type?: string;
          quote_id?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          rejected_at?: string | null;
          rejection_handled_at?: string | null;
          rejection_handled_by?: string | null;
          rejection_handling_note?: string | null;
          rejection_reason?: string | null;
          replacement_of_payment_id?: string | null;
          reversal_of_payment_id?: string | null;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          amount?: number;
          bank_name?: string | null;
          client_request_id?: string | null;
          collected_at?: string | null;
          company_id?: string;
          created_at?: string;
          customer_id?: string;
          expected_collection_date?: string | null;
          id?: string;
          invoice_id?: string | null;
          method?: string;
          notes?: string | null;
          paid_at?: string;
          payment_type?: string;
          quote_id?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          rejected_at?: string | null;
          rejection_handled_at?: string | null;
          rejection_handled_by?: string | null;
          rejection_handling_note?: string | null;
          rejection_reason?: string | null;
          replacement_of_payment_id?: string | null;
          reversal_of_payment_id?: string | null;
          status?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_customer_id_fkey";
            columns: ["customer_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_invoice_id_fkey";
            columns: ["invoice_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_quote_id_fkey";
            columns: ["quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_replacement_of_payment_id_fkey";
            columns: ["replacement_of_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_replacement_of_payment_id_fkey";
            columns: ["replacement_of_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "v_payment_effects";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_reversal_of_payment_id_fkey";
            columns: ["reversal_of_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_reversal_of_payment_id_fkey";
            columns: ["reversal_of_payment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "v_payment_effects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      platform_admins: {
        Row: {
          granted_at: string;
          granted_by: string | null;
          note: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          granted_at?: string;
          granted_by?: string | null;
          note?: string | null;
          user_id: string;
        };
        Update: {
          granted_at?: string;
          granted_by?: string | null;
          note?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      platform_audit_events: {
        Row: {
          action: string;
          actor_id: string | null;
          company_id: string | null;
          id: number;
          occurred_at: string;
          previous: Json | null;
          reason: string | null;
          result: Json | null;
          target_id: string | null;
          target_type: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          company_id?: string | null;
          id?: never;
          occurred_at?: string;
          previous?: Json | null;
          reason?: string | null;
          result?: Json | null;
          target_id?: string | null;
          target_type?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          company_id?: string | null;
          id?: never;
          occurred_at?: string;
          previous?: Json | null;
          reason?: string | null;
          result?: Json | null;
          target_id?: string | null;
          target_type?: string | null;
        };
        Relationships: [];
      };
      platform_company_notes: {
        Row: {
          author_id: string;
          body: string;
          company_id: string;
          created_at: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          body: string;
          company_id: string;
          created_at?: string;
          id?: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "platform_company_notes_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          base_price: number;
          company_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          is_active: boolean;
          name: string;
          product_type: string;
          unit: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          base_price?: number;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          product_type: string;
          unit: string;
          updated_at?: string;
        };
        Update: {
          base_price?: number;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          product_type?: string;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          company_id: string | null;
          created_at: string;
          email: string | null;
          full_name: string | null;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id: string;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_company_membership_fkey";
            columns: ["id", "company_id"];
            isOneToOne: false;
            referencedRelation: "user_roles";
            referencedColumns: ["user_id", "company_id"];
          },
        ];
      };
      quote_acceptances: {
        Row: {
          acceptance_date: string;
          accepting_person: string;
          backfilled: boolean;
          company_id: string;
          evidence_path: string | null;
          id: string;
          method: string;
          notes: string | null;
          quote_id: string;
          reconfirmation_method: string | null;
          reconfirmed_on: string | null;
          recorded_at: string;
          recorded_by: string | null;
          revision_id: string;
          root_quote_id: string;
          was_expired: boolean;
        };
        ComputedFields: never;
        Insert: {
          acceptance_date: string;
          accepting_person: string;
          backfilled?: boolean;
          company_id: string;
          evidence_path?: string | null;
          id?: string;
          method: string;
          notes?: string | null;
          quote_id: string;
          reconfirmation_method?: string | null;
          reconfirmed_on?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          revision_id: string;
          root_quote_id: string;
          was_expired?: boolean;
        };
        Update: {
          acceptance_date?: string;
          accepting_person?: string;
          backfilled?: boolean;
          company_id?: string;
          evidence_path?: string | null;
          id?: string;
          method?: string;
          notes?: string | null;
          quote_id?: string;
          reconfirmation_method?: string | null;
          reconfirmed_on?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          revision_id?: string;
          root_quote_id?: string;
          was_expired?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "quote_acceptances_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_acceptances_quote_id_fkey";
            columns: ["quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "quote_acceptances_revision_id_fkey";
            columns: ["revision_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quote_revisions";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "quote_acceptances_root_quote_id_fkey";
            columns: ["root_quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      quote_fulfilments: {
        Row: {
          business_date: string;
          company_id: string;
          evidence_path: string | null;
          id: string;
          kind: string;
          notes: string | null;
          recorded_at: string;
          recorded_by: string | null;
          root_quote_id: string;
          voided_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          business_date: string;
          company_id: string;
          evidence_path?: string | null;
          id?: string;
          kind: string;
          notes?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          root_quote_id: string;
          voided_at?: string | null;
        };
        Update: {
          business_date?: string;
          company_id?: string;
          evidence_path?: string | null;
          id?: string;
          kind?: string;
          notes?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          root_quote_id?: string;
          voided_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "quote_fulfilments_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_fulfilments_root_quote_id_fkey";
            columns: ["root_quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      quote_lines: {
        Row: {
          category: string | null;
          description: string | null;
          dimension_source: string;
          fodec_applicable: boolean;
          height: number | null;
          height_mm: number | null;
          id: string;
          length_mm: number | null;
          location_label: string | null;
          position: number;
          product_id: string | null;
          product_type: Database["public"]["Enums"]["product_type"];
          quantity: number;
          quote_id: string;
          source_line_id: string | null;
          total: number;
          unit: Database["public"]["Enums"]["pricing_unit"];
          unit_price: number;
          width: number | null;
          width_mm: number | null;
        };
        ComputedFields: never;
        Insert: {
          category?: string | null;
          description?: string | null;
          dimension_source: string;
          fodec_applicable?: boolean;
          height?: number | null;
          height_mm?: number | null;
          id?: string;
          length_mm?: number | null;
          location_label?: string | null;
          position?: number;
          product_id?: string | null;
          product_type?: Database["public"]["Enums"]["product_type"];
          quantity?: number;
          quote_id: string;
          source_line_id?: string | null;
          total?: number;
          unit?: Database["public"]["Enums"]["pricing_unit"];
          unit_price?: number;
          width?: number | null;
          width_mm?: number | null;
        };
        Update: {
          category?: string | null;
          description?: string | null;
          dimension_source?: string;
          fodec_applicable?: boolean;
          height?: number | null;
          height_mm?: number | null;
          id?: string;
          length_mm?: number | null;
          location_label?: string | null;
          position?: number;
          product_id?: string | null;
          product_type?: Database["public"]["Enums"]["product_type"];
          quantity?: number;
          quote_id?: string;
          source_line_id?: string | null;
          total?: number;
          unit?: Database["public"]["Enums"]["pricing_unit"];
          unit_price?: number;
          width?: number | null;
          width_mm?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "quote_lines_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_lines_quote_id_fkey";
            columns: ["quote_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_lines_source_line_id_fkey";
            columns: ["source_line_id"];
            isOneToOne: false;
            referencedRelation: "quote_lines";
            referencedColumns: ["id"];
          },
        ];
      };
      quote_revisions: {
        Row: {
          backfilled: boolean;
          communicated_method: string | null;
          communicated_on: string | null;
          company_id: string;
          created_by: string | null;
          delta_ttc: number | null;
          diff: Json | null;
          id: string;
          kind: string;
          layout_snapshot: Json | null;
          quote_id: string;
          recorded_at: string;
          revision_no: number;
          root_quote_id: string;
          rounding_contract_version: string | null;
          snapshot: NonNullable<Json>;
          status: string;
          status_changed_at: string | null;
          status_changed_by: string | null;
          status_reason: string | null;
          totals_ttc: number;
          valid_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          backfilled?: boolean;
          communicated_method?: string | null;
          communicated_on?: string | null;
          company_id: string;
          created_by?: string | null;
          delta_ttc?: number | null;
          diff?: Json | null;
          id?: string;
          kind?: string;
          layout_snapshot?: Json | null;
          quote_id: string;
          recorded_at?: string;
          revision_no: number;
          root_quote_id: string;
          rounding_contract_version?: string | null;
          snapshot: NonNullable<Json>;
          status: string;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          status_reason?: string | null;
          totals_ttc: number;
          valid_until?: string | null;
        };
        Update: {
          backfilled?: boolean;
          communicated_method?: string | null;
          communicated_on?: string | null;
          company_id?: string;
          created_by?: string | null;
          delta_ttc?: number | null;
          diff?: Json | null;
          id?: string;
          kind?: string;
          layout_snapshot?: Json | null;
          quote_id?: string;
          recorded_at?: string;
          revision_no?: number;
          root_quote_id?: string;
          rounding_contract_version?: string | null;
          snapshot?: NonNullable<Json>;
          status?: string;
          status_changed_at?: string | null;
          status_changed_by?: string | null;
          status_reason?: string | null;
          totals_ttc?: number;
          valid_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "quote_revisions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_revisions_quote_id_fkey";
            columns: ["quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "quote_revisions_root_quote_id_fkey";
            columns: ["root_quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      quotes: {
        Row: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          fodec_amount: number;
          fodec_base: number;
          fodec_rate: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_revision_id?: string | null;
          advance_due_date?: string | null;
          advance_request_amount?: number | null;
          advance_request_mode?: string;
          advance_request_value?: number | null;
          archive_reason?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          balance_due_date?: string | null;
          cancellation_date?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id: string;
          conditions?: string | null;
          created_at?: string;
          created_by?: string | null;
          current_contract_amount?: number | null;
          current_revision_id?: string | null;
          customer_id: string;
          customer_notes?: string | null;
          discount?: number;
          fodec_amount?: number;
          fodec_base?: number;
          fodec_rate?: number;
          id?: string;
          installation?: number;
          installation_address?: string | null;
          internal_notes?: string | null;
          internal_site_notes?: string | null;
          parent_quote_id?: string | null;
          planned_installation_date?: string | null;
          project_label?: string | null;
          project_name?: string | null;
          quote_number: string;
          quote_type?: string;
          retained_amount?: number | null;
          rounding_contract_version?: string | null;
          site_contact_name?: string | null;
          site_contact_phone?: string | null;
          status?: Database["public"]["Enums"]["quote_status"];
          subtotal?: number;
          tax_amount?: number;
          tax_base?: number | null;
          tax_rate: number;
          total?: number;
          transport?: number;
          updated_at?: string;
          valid_until?: string | null;
          work_status?: string;
        };
        Update: {
          accepted_revision_id?: string | null;
          advance_due_date?: string | null;
          advance_request_amount?: number | null;
          advance_request_mode?: string;
          advance_request_value?: number | null;
          archive_reason?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          balance_due_date?: string | null;
          cancellation_date?: string | null;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id?: string;
          conditions?: string | null;
          created_at?: string;
          created_by?: string | null;
          current_contract_amount?: number | null;
          current_revision_id?: string | null;
          customer_id?: string;
          customer_notes?: string | null;
          discount?: number;
          fodec_amount?: number;
          fodec_base?: number;
          fodec_rate?: number;
          id?: string;
          installation?: number;
          installation_address?: string | null;
          internal_notes?: string | null;
          internal_site_notes?: string | null;
          parent_quote_id?: string | null;
          planned_installation_date?: string | null;
          project_label?: string | null;
          project_name?: string | null;
          quote_number?: string;
          quote_type?: string;
          retained_amount?: number | null;
          rounding_contract_version?: string | null;
          site_contact_name?: string | null;
          site_contact_phone?: string | null;
          status?: Database["public"]["Enums"]["quote_status"];
          subtotal?: number;
          tax_amount?: number;
          tax_base?: number | null;
          tax_rate?: number;
          total?: number;
          transport?: number;
          updated_at?: string;
          valid_until?: string | null;
          work_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quotes_accepted_revision_id_fkey";
            columns: ["accepted_revision_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quote_revisions";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "quotes_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quotes_current_revision_id_fkey";
            columns: ["current_revision_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quote_revisions";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "quotes_customer_id_fkey";
            columns: ["customer_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "quotes_parent_quote_id_fkey";
            columns: ["parent_quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      subscription_payments: {
        Row: {
          amount: number;
          billing_interval: string;
          client_request_id: string | null;
          closed_at: string | null;
          closed_by: string | null;
          company_id: string;
          confirmed_at: string | null;
          confirmed_by: string | null;
          currency: string;
          id: string;
          method: string;
          note: string | null;
          paid_on: string | null;
          period_end: string | null;
          period_start: string | null;
          previous_paid_through: string | null;
          reference: string | null;
          requested_at: string;
          requested_by: string | null;
          status: string;
          status_reason: string | null;
          platform_payment_json: Json | null;
        };
        ComputedFields: "platform_payment_json";
        Insert: {
          amount: number;
          billing_interval: string;
          client_request_id?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          company_id: string;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          currency: string;
          id?: string;
          method: string;
          note?: string | null;
          paid_on?: string | null;
          period_end?: string | null;
          period_start?: string | null;
          previous_paid_through?: string | null;
          reference?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          status?: string;
          status_reason?: string | null;
        };
        Update: {
          amount?: number;
          billing_interval?: string;
          client_request_id?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          company_id?: string;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          currency?: string;
          id?: string;
          method?: string;
          note?: string | null;
          paid_on?: string | null;
          period_end?: string | null;
          period_start?: string | null;
          previous_paid_through?: string | null;
          reference?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          status?: string;
          status_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "subscription_payments_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      subscription_plans: {
        Row: {
          annual_price: number;
          available: boolean;
          code: string;
          created_at: string;
          currency: string;
          description: string | null;
          entitlements: NonNullable<Json>;
          id: string;
          monthly_price: number;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          annual_price: number;
          available?: boolean;
          code: string;
          created_at?: string;
          currency?: string;
          description?: string | null;
          entitlements?: NonNullable<Json>;
          id?: string;
          monthly_price: number;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          annual_price?: number;
          available?: boolean;
          code?: string;
          created_at?: string;
          currency?: string;
          description?: string | null;
          entitlements?: NonNullable<Json>;
          id?: string;
          monthly_price?: number;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      subscription_promotion_redemptions: {
        Row: {
          company_id: string;
          id: string;
          promotion_id: string;
          redeemed_at: string;
          redeemed_by: string | null;
          terms: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          id?: string;
          promotion_id: string;
          redeemed_at?: string;
          redeemed_by?: string | null;
          terms: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          id?: string;
          promotion_id?: string;
          redeemed_at?: string;
          redeemed_by?: string | null;
          terms?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "subscription_promotion_redemptions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscription_promotion_redemptions_promotion_id_fkey";
            columns: ["promotion_id"];
            isOneToOne: false;
            referencedRelation: "subscription_promotions";
            referencedColumns: ["id"];
          },
        ];
      };
      subscription_promotions: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          discount_amount: number | null;
          discount_percent: number | null;
          id: string;
          max_redemptions: number | null;
          name: string;
          plan_id: string | null;
          redemption_count: number;
          trial_bonus_days: number | null;
          updated_at: string;
          valid_from: string | null;
          valid_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          discount_amount?: number | null;
          discount_percent?: number | null;
          id?: string;
          max_redemptions?: number | null;
          name: string;
          plan_id?: string | null;
          redemption_count?: number;
          trial_bonus_days?: number | null;
          updated_at?: string;
          valid_from?: string | null;
          valid_until?: string | null;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          discount_amount?: number | null;
          discount_percent?: number | null;
          id?: string;
          max_redemptions?: number | null;
          name?: string;
          plan_id?: string | null;
          redemption_count?: number;
          trial_bonus_days?: number | null;
          updated_at?: string;
          valid_from?: string | null;
          valid_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "subscription_promotions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "subscription_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      subscription_settings: {
        Row: {
          currency: string;
          default_plan_id: string;
          id: boolean;
          paid_grace_days: number;
          payment_instructions: string | null;
          payment_methods: string[];
          price_tax_treatment: string | null;
          registration_mode: string;
          reminder_days: number[];
          support_email: string | null;
          support_phone: string | null;
          trial_days: number;
          trial_enabled: boolean;
          trial_grace_days: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          currency?: string;
          default_plan_id: string;
          id?: boolean;
          paid_grace_days?: number;
          payment_instructions?: string | null;
          payment_methods?: string[];
          price_tax_treatment?: string | null;
          registration_mode?: string;
          reminder_days?: number[];
          support_email?: string | null;
          support_phone?: string | null;
          trial_days?: number;
          trial_enabled?: boolean;
          trial_grace_days?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          currency?: string;
          default_plan_id?: string;
          id?: boolean;
          paid_grace_days?: number;
          payment_instructions?: string | null;
          payment_methods?: string[];
          price_tax_treatment?: string | null;
          registration_mode?: string;
          reminder_days?: number[];
          support_email?: string | null;
          support_phone?: string | null;
          trial_days?: number;
          trial_enabled?: boolean;
          trial_grace_days?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "subscription_settings_default_plan_id_fkey";
            columns: ["default_plan_id"];
            isOneToOne: false;
            referencedRelation: "subscription_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          company_id: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          company_id?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      v_payment_effects: {
        Row: {
          amount: number;
          collected_amount: number | null;
          collected_at: string | null;
          company_id: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          paid_at: string;
          payment_type: string;
          pending_amount: number | null;
          quote_id: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          collected_amount?: never;
          collected_at?: string | null;
          company_id?: string | null;
          customer_id?: string | null;
          expected_collection_date?: string | null;
          id?: string | null;
          invoice_id?: string | null;
          method?: string | null;
          paid_at?: string | null;
          payment_type?: string | null;
          pending_amount?: never;
          quote_id?: string | null;
          status?: string | null;
        };
        Update: {
          amount?: number | null;
          collected_amount?: never;
          collected_at?: string | null;
          company_id?: string | null;
          customer_id?: string | null;
          expected_collection_date?: string | null;
          id?: string | null;
          invoice_id?: string | null;
          method?: string | null;
          paid_at?: string | null;
          payment_type?: string | null;
          pending_amount?: never;
          quote_id?: string | null;
          status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_customer_id_fkey";
            columns: ["customer_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_invoice_id_fkey";
            columns: ["invoice_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payments_quote_id_fkey";
            columns: ["quote_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "quotes";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
    };
    Functions: {
      accept_member_invitation: { Args: Record<PropertyKey, never>; Returns: string };
      apply_subscription_payment: {
        Args: { p_actor: string; p_note: string; p_payment: string };
        Returns: {
          amount: number;
          billing_interval: string;
          client_request_id: string | null;
          closed_at: string | null;
          closed_by: string | null;
          company_id: string;
          confirmed_at: string | null;
          confirmed_by: string | null;
          currency: string;
          id: string;
          method: string;
          note: string | null;
          paid_on: string | null;
          period_end: string | null;
          period_start: string | null;
          previous_paid_through: string | null;
          reference: string | null;
          requested_at: string;
          requested_by: string | null;
          status: string;
          status_reason: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "subscription_payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      archive_customer: {
        Args: { p_customer_id: string; p_reason?: string };
        Returns: {
          address: string | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          billing_address: string | null;
          company_id: string;
          contact_person: string | null;
          created_at: string;
          customer_type: string | null;
          email: string | null;
          id: string;
          legal_name: string | null;
          name: string;
          notes: string | null;
          phone: string | null;
          phone_normalized: string | null;
          risk_level: Database["public"]["Enums"]["risk_level"];
          status: Database["public"]["Enums"]["customer_status"];
          tax_id: string | null;
          tax_id_normalized: string | null;
          updated_at: string;
          whatsapp: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "customers";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      archive_quote: {
        Args: { p_quote_id: string; p_reason?: string };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      assert_company_role: {
        Args: { p_roles: Database["public"]["Enums"]["app_role"][] };
        Returns: undefined;
      };
      assert_company_writable: { Args: { p_company: string }; Returns: undefined };
      assert_platform_admin: { Args: Record<PropertyKey, never>; Returns: string };
      assert_valid_tax_rate: { Args: { p_tax_rate: number }; Returns: undefined };
      calc_advance_request: {
        Args: { p_contract_version?: string; p_mode: string; p_total: number; p_value: number };
        Returns: number;
      };
      calc_line_total: {
        Args: {
          p_contract_version?: string;
          p_height_mm: number;
          p_length_mm: number;
          p_quantity: number;
          p_unit: string;
          p_unit_price: number;
          p_width_mm: number;
        };
        Returns: number;
      };
      calc_quote_totals: {
        Args: {
          p_contract_version?: string;
          p_discount: number;
          p_fodec_rate?: number;
          p_installation: number;
          p_lines: Json;
          p_tax_rate: number;
          p_transport: number;
        };
        Returns: Json;
      };
      cancel_delivery_note: {
        Args: { p_delivery_note_id: string; p_reason: string };
        Returns: {
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          delivered_at: string | null;
          delivered_by: string | null;
          delivery_address: string | null;
          delivery_date: string;
          delivery_number: string;
          id: string;
          invoice_id: string | null;
          layout_snapshot: Json | null;
          notes: string | null;
          quote_id: string | null;
          received_by: string | null;
          status: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "delivery_notes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      cancel_invoice: {
        Args: { p_invoice_id: string; p_reason?: string };
        Returns: {
          balance: number;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          chantier_snapshot: Json | null;
          company_id: string;
          contract_revision_ids: string[] | null;
          created_at: string;
          customer_id: string;
          customer_snapshot: Json | null;
          document_type: string;
          due_date: string | null;
          early_invoicing_confirmed: boolean;
          id: string;
          invoice_number: string | null;
          issue_state: string;
          issued_at: string | null;
          issued_by: string | null;
          issuer_snapshot: Json | null;
          original_invoice_id: string | null;
          paid: number;
          quote_id: string | null;
          rounding_contract_version: string | null;
          rule_set_version: string | null;
          source_amendment_id: string | null;
          status: Database["public"]["Enums"]["invoice_status"];
          total: number;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "invoices";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      cancel_job: {
        Args: {
          p_cancellation_date?: string;
          p_reason: string;
          p_retained_amount: number;
          p_root_quote_id: string;
        };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      cancel_refund: {
        Args: { p_reason: string; p_refund_id: string };
        Returns: {
          amount: number;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          client_request_id: string | null;
          company_id: string;
          completed_at: string | null;
          completed_by: string | null;
          completed_on: string | null;
          customer_id: string;
          id: string;
          method: string;
          notes: string | null;
          reason: string;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          root_quote_id: string;
          source_payment_id: string | null;
          status: string;
        };
        SetofOptions: {
          from: "*";
          to: "customer_refunds";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      cancel_subscription_payment_request: { Args: { p_payment_id: string }; Returns: undefined };
      check_fiscal_readiness: { Args: { p_customer_id: string }; Returns: string[] };
      company_asset_in_use: { Args: { p_path: string }; Returns: boolean };
      company_doc_snapshot: { Args: { p_company_id: string }; Returns: Json };
      complete_refund: {
        Args: { p_completed_on?: string; p_reference?: string; p_refund_id: string };
        Returns: {
          amount: number;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          client_request_id: string | null;
          company_id: string;
          completed_at: string | null;
          completed_by: string | null;
          completed_on: string | null;
          customer_id: string;
          id: string;
          method: string;
          notes: string | null;
          reason: string;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          root_quote_id: string;
          source_payment_id: string | null;
          status: string;
        };
        SetofOptions: {
          from: "*";
          to: "customer_refunds";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      confirm_customer_type: {
        Args: { p_customer_id: string; p_customer_type: string };
        Returns: {
          address: string | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          billing_address: string | null;
          company_id: string;
          contact_person: string | null;
          created_at: string;
          customer_type: string | null;
          email: string | null;
          id: string;
          legal_name: string | null;
          name: string;
          notes: string | null;
          phone: string | null;
          phone_normalized: string | null;
          risk_level: Database["public"]["Enums"]["risk_level"];
          status: Database["public"]["Enums"]["customer_status"];
          tax_id: string | null;
          tax_id_normalized: string | null;
          updated_at: string;
          whatsapp: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "customers";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      confirm_payment_collection: {
        Args: { p_collected_at?: string; p_payment_id: string };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_amendment: {
        Args: { p_root_quote_id: string };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_company_with_owner: {
        Args: { p_address?: string; p_email?: string; p_name: string; p_phone?: string };
        Returns: string;
      };
      create_customer: { Args: { p_allow_duplicate?: boolean; p_payload: Json }; Returns: Json };
      create_delivery_note_from_invoice: {
        Args: {
          p_delivery_address?: string;
          p_invoice_id: string;
          p_lines: Json;
          p_notes?: string;
        };
        Returns: string;
      };
      create_delivery_note_from_quote: {
        Args: { p_delivery_address?: string; p_lines: Json; p_notes?: string; p_quote_id: string };
        Returns: string;
      };
      create_delivery_note_from_quote_base: {
        Args: {
          p_delivery_address?: string;
          p_invoice_id: string;
          p_lines: Json;
          p_notes?: string;
          p_quote_id: string;
        };
        Returns: string;
      };
      create_follow_up: {
        Args: {
          p_channel?: string;
          p_company_id: string;
          p_customer_id: string;
          p_invoice_id?: string;
          p_language?: string;
          p_message?: string;
          p_next_action_date?: string;
          p_note?: string;
          p_priority?: string;
          p_promised_date?: string;
          p_quote_id?: string;
          p_status?: string;
          p_tone?: string;
        };
        Returns: {
          channel: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          id: string;
          invoice_id: string | null;
          language: string | null;
          message: string | null;
          next_action_date: string | null;
          note: string | null;
          priority: Database["public"]["Enums"]["followup_priority"];
          promised_date: string | null;
          quote_id: string | null;
          sent_at: string | null;
          status: Database["public"]["Enums"]["followup_status"];
          tone: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "follow_ups";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_invoice_from_quote: {
        Args: { p_due_date: string; p_quote_id: string };
        Returns: {
          balance: number;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          chantier_snapshot: Json | null;
          company_id: string;
          contract_revision_ids: string[] | null;
          created_at: string;
          customer_id: string;
          customer_snapshot: Json | null;
          document_type: string;
          due_date: string | null;
          early_invoicing_confirmed: boolean;
          id: string;
          invoice_number: string | null;
          issue_state: string;
          issued_at: string | null;
          issued_by: string | null;
          issuer_snapshot: Json | null;
          original_invoice_id: string | null;
          paid: number;
          quote_id: string | null;
          rounding_contract_version: string | null;
          rule_set_version: string | null;
          source_amendment_id: string | null;
          status: Database["public"]["Enums"]["invoice_status"];
          total: number;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "invoices";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_payment: {
        Args: {
          p_amount: number;
          p_bank_name?: string;
          p_expected_collection_date?: string;
          p_invoice_id: string;
          p_method?: string;
          p_notes?: string;
          p_paid_at: string;
          p_reference?: string;
          p_request_id?: string;
        };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_quote_with_lines: {
        Args: {
          p_company_id: string;
          p_conditions: string;
          p_created_by: string;
          p_customer_id: string;
          p_details?: Json;
          p_discount: number;
          p_installation: number;
          p_lines: Json;
          p_notes: string;
          p_parent_quote_id: string;
          p_project_name: string;
          p_quote_type: string;
          p_tax_rate: number;
          p_transport: number;
        };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      current_company_id: { Args: Record<PropertyKey, never>; Returns: string };
      current_company_writable: { Args: Record<PropertyKey, never>; Returns: boolean };
      current_member_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["app_role"];
      };
      current_scope_quote_id: { Args: { p_root_quote_id: string }; Returns: string };
      customer_duplicates: {
        Args: { p_exclude_id: string; p_phone: string; p_tax_id: string };
        Returns: Json;
      };
      customer_payload_text: { Args: { p_key: string; p_payload: Json }; Returns: string };
      customer_validated_fields: {
        Args: {
          p_existing: Omit<
            Database["public"]["Tables"]["customers"]["Row"],
            Database["public"]["Tables"]["customers"]["ComputedFields"]
          >;
          p_payload: Json;
        };
        Returns: {
          address: string | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          billing_address: string | null;
          company_id: string;
          contact_person: string | null;
          created_at: string;
          customer_type: string | null;
          email: string | null;
          id: string;
          legal_name: string | null;
          name: string;
          notes: string | null;
          phone: string | null;
          phone_normalized: string | null;
          risk_level: Database["public"]["Enums"]["risk_level"];
          status: Database["public"]["Enums"]["customer_status"];
          tax_id: string | null;
          tax_id_normalized: string | null;
          updated_at: string;
          whatsapp: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "customers";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      delete_follow_up: { Args: { p_followup_id: string }; Returns: undefined };
      delete_unused_customer: { Args: { p_customer_id: string }; Returns: string };
      get_company_members: { Args: Record<PropertyKey, never>; Returns: Json };
      get_invoice_delivery_candidates: {
        Args: { p_invoice_id: string };
        Returns: {
          already_delivered_quantity: number;
          confirmed_delivered_quantity: number;
          description: string;
          draft_reserved_quantity: number;
          height: number;
          ordered_quantity: number;
          product_type: string;
          remaining_available_quantity: number;
          remaining_quantity: number;
          reserved_quantity: number;
          sort_order: number;
          source_quote_line_id: string;
          unit: string;
          width: number;
        }[];
      };
      get_my_subscription: { Args: Record<PropertyKey, never>; Returns: Json };
      get_quote_delivery_candidates: {
        Args: { p_quote_id: string };
        Returns: {
          already_delivered_quantity: number;
          confirmed_delivered_quantity: number;
          description: string;
          draft_reserved_quantity: number;
          height: number;
          ordered_quantity: number;
          product_type: string;
          remaining_available_quantity: number;
          remaining_quantity: number;
          reserved_quantity: number;
          sort_order: number;
          source_quote_line_id: string;
          unit: string;
          width: number;
        }[];
      };
      initial_payment_status: { Args: { p_method: string }; Returns: string };
      insert_normalized_quote_lines: {
        Args: { p_lines: Json; p_quote_id: string };
        Returns: undefined;
      };
      insert_payment_instrument: {
        Args: {
          p_amount: number;
          p_bank_name: string;
          p_company_id: string;
          p_customer_id: string;
          p_expected_collection_date: string;
          p_invoice_id: string;
          p_method: string;
          p_notes: string;
          p_paid_at: string;
          p_payment_type: string;
          p_quote_id: string;
          p_reference: string;
          p_replacement_of?: string;
          p_request_id?: string;
        };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      invite_member: {
        Args: { p_email: string; p_role?: Database["public"]["Enums"]["app_role"] };
        Returns: string;
      };
      issue_invoice: {
        Args: { p_early_invoicing_confirmed?: boolean; p_invoice_id: string };
        Returns: {
          balance: number;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          chantier_snapshot: Json | null;
          company_id: string;
          contract_revision_ids: string[] | null;
          created_at: string;
          customer_id: string;
          customer_snapshot: Json | null;
          document_type: string;
          due_date: string | null;
          early_invoicing_confirmed: boolean;
          id: string;
          invoice_number: string | null;
          issue_state: string;
          issued_at: string | null;
          issued_by: string | null;
          issuer_snapshot: Json | null;
          original_invoice_id: string | null;
          paid: number;
          quote_id: string | null;
          rounding_contract_version: string | null;
          rule_set_version: string | null;
          source_amendment_id: string | null;
          status: Database["public"]["Enums"]["invoice_status"];
          total: number;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "invoices";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      job_refund_position: {
        Args: { p_root_quote_id: string };
        Returns: {
          basis: number;
          collected: number;
          pending: number;
          refundable: number;
          refunded: number;
        }[];
      };
      lock_company_payment: {
        Args: { p_payment_id: string };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      log_payment_event: {
        Args: {
          p_event: string;
          p_extra?: Json;
          p_payment: Omit<
            Database["public"]["Tables"]["payments"]["Row"],
            Database["public"]["Tables"]["payments"]["ComputedFields"]
          >;
        };
        Returns: undefined;
      };
      mark_delivery_note_delivered: {
        Args: { p_delivery_note_id: string; p_received_by: string };
        Returns: {
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          delivered_at: string | null;
          delivered_by: string | null;
          delivery_address: string | null;
          delivery_date: string;
          delivery_number: string;
          id: string;
          invoice_id: string | null;
          layout_snapshot: Json | null;
          notes: string | null;
          quote_id: string | null;
          received_by: string | null;
          status: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "delivery_notes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mark_rejected_payment_handled: {
        Args: { p_note?: string; p_payment_id: string };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      next_document_number: { Args: { p_document_type: string }; Returns: string };
      normalize_payment_method: { Args: { p_method: string }; Returns: string };
      normalize_phone: { Args: { p_phone: string }; Returns: string };
      normalize_quote_lines: { Args: { p_lines: Json }; Returns: Json };
      normalize_tax_id: { Args: { p_tax_id: string }; Returns: string };
      offer_quote_revision: {
        Args: { p_communicated_on: string; p_method: string; p_quote_id: string };
        Returns: {
          backfilled: boolean;
          communicated_method: string | null;
          communicated_on: string | null;
          company_id: string;
          created_by: string | null;
          delta_ttc: number | null;
          diff: Json | null;
          id: string;
          kind: string;
          layout_snapshot: Json | null;
          quote_id: string;
          recorded_at: string;
          revision_no: number;
          root_quote_id: string;
          rounding_contract_version: string | null;
          snapshot: NonNullable<Json>;
          status: string;
          status_changed_at: string | null;
          status_changed_by: string | null;
          status_reason: string | null;
          totals_ttc: number;
          valid_until: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "quote_revisions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      payment_root_quote_id: {
        Args: {
          p_payment: Omit<
            Database["public"]["Tables"]["payments"]["Row"],
            Database["public"]["Tables"]["payments"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      platform_add_admission: {
        Args: { p_email: string; p_note: string; p_reason: string };
        Returns: undefined;
      };
      platform_add_note: { Args: { p_body: string; p_company: string }; Returns: string };
      platform_audit: {
        Args: {
          p_action: string;
          p_company: string;
          p_previous: Json;
          p_reason: string;
          p_result: Json;
          p_target_id: string;
          p_target_type: string;
        };
        Returns: undefined;
      };
      platform_audit_log: { Args: { p_before?: number; p_limit?: number }; Returns: Json };
      platform_change_plan: {
        Args: { p_apply_plan_prices: boolean; p_company: string; p_plan: string; p_reason: string };
        Returns: Json;
      };
      platform_confirm_payment: { Args: { p_note?: string; p_payment: string }; Returns: Json };
      platform_dashboard: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_extend_trial: {
        Args: { p_company: string; p_reason: string; p_trial_ends_at: string };
        Returns: Json;
      };
      platform_get_config: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_grant_admin: { Args: { p_email: string; p_reason: string }; Returns: string };
      platform_list_admins: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_list_admissions: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_list_payments: { Args: { p_status?: string }; Returns: Json };
      platform_list_workshops: {
        Args: { p_search?: string; p_status?: string };
        Returns: {
          agreed_annual_price: number;
          agreed_monthly_price: number;
          billing_interval: string;
          cancelled: boolean;
          company_id: string;
          currency: string;
          email: string;
          members: number;
          name: string;
          owner_email: string;
          paid_through: string;
          pending_payment: boolean;
          phone: string;
          plan_name: string;
          registered_at: string;
          status: string;
          trial_ends_at: string;
        }[];
      };
      platform_lock_subscription: {
        Args: { p_company: string };
        Returns: {
          agreed_annual_price: number;
          agreed_monthly_price: number;
          billing_interval: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          company_id: string;
          complimentary: boolean;
          complimentary_reason: string | null;
          complimentary_until: string | null;
          created_at: string;
          currency: string;
          current_period_start: string | null;
          paid_grace_days: number;
          paid_through: string | null;
          plan_id: string;
          price_overridden: boolean;
          promotion_id: string | null;
          suspended_at: string | null;
          suspended_reason: string | null;
          trial_ends_at: string | null;
          trial_grace_days: number;
          trial_granted_to: string | null;
          trial_started_at: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "company_subscriptions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      platform_payment_json: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["subscription_payments"]["Row"],
            Database["public"]["Tables"]["subscription_payments"]["ComputedFields"]
          >;
        };
        Returns: Json;
      };
      platform_record_payment: {
        Args: {
          p_amount: number;
          p_company: string;
          p_interval: string;
          p_method: string;
          p_note: string;
          p_paid_on: string;
          p_reference: string;
          p_request_id: string;
        };
        Returns: Json;
      };
      platform_reject_payment: { Args: { p_payment: string; p_reason: string }; Returns: Json };
      platform_remove_admission: {
        Args: { p_email: string; p_reason: string };
        Returns: undefined;
      };
      platform_require_reason: { Args: { p_reason: string }; Returns: string };
      platform_reverse_payment: { Args: { p_payment: string; p_reason: string }; Returns: Json };
      platform_revoke_admin: { Args: { p_reason: string; p_user: string }; Returns: undefined };
      platform_save_plan: {
        Args: {
          p_annual_price: number;
          p_available: boolean;
          p_code: string;
          p_description: string;
          p_entitlements: Json;
          p_id: string;
          p_monthly_price: number;
          p_name: string;
          p_reason: string;
          p_sort_order: number;
        };
        Returns: string;
      };
      platform_save_promotion: {
        Args: {
          p_active: boolean;
          p_code: string;
          p_discount_amount: number;
          p_discount_percent: number;
          p_id: string;
          p_max_redemptions: number;
          p_name: string;
          p_plan_id: string;
          p_reason: string;
          p_trial_bonus_days: number;
          p_valid_from: string;
          p_valid_until: string;
        };
        Returns: string;
      };
      platform_set_cancellation: {
        Args: { p_cancelled: boolean; p_company: string; p_reason: string };
        Returns: Json;
      };
      platform_set_complimentary: {
        Args: { p_company: string; p_enabled: boolean; p_reason: string; p_until: string };
        Returns: Json;
      };
      platform_set_price: {
        Args: { p_annual: number; p_company: string; p_monthly: number; p_reason: string };
        Returns: Json;
      };
      platform_set_suspension: {
        Args: { p_company: string; p_reason: string; p_suspended: boolean };
        Returns: Json;
      };
      platform_update_settings: { Args: { p_reason: string; p_settings: Json }; Returns: Json };
      platform_whoami: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_workshop: { Args: { p_company: string }; Returns: Json };
      quote_line_total_from_jsonb: { Args: { p_line: Json }; Returns: number };
      quote_revision_snapshot: { Args: { p_quote_id: string }; Returns: Json };
      rebuild_invoice_lines: {
        Args: { p_invoice_id: string; p_scope_quote_id: string };
        Returns: undefined;
      };
      record_fulfilment: {
        Args: {
          p_business_date?: string;
          p_evidence_path?: string;
          p_kind: string;
          p_notes?: string;
          p_root_quote_id: string;
        };
        Returns: {
          business_date: string;
          company_id: string;
          evidence_path: string | null;
          id: string;
          kind: string;
          notes: string | null;
          recorded_at: string;
          recorded_by: string | null;
          root_quote_id: string;
          voided_at: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "quote_fulfilments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      record_quote_acceptance: {
        Args: {
          p_acceptance_date?: string;
          p_accepting_person?: string;
          p_evidence_path?: string;
          p_method?: string;
          p_notes?: string;
          p_reconfirmation_method?: string;
          p_reconfirmed_on?: string;
          p_revision_id: string;
        };
        Returns: {
          acceptance_date: string;
          accepting_person: string;
          backfilled: boolean;
          company_id: string;
          evidence_path: string | null;
          id: string;
          method: string;
          notes: string | null;
          quote_id: string;
          reconfirmation_method: string | null;
          reconfirmed_on: string | null;
          recorded_at: string;
          recorded_by: string | null;
          revision_id: string;
          root_quote_id: string;
          was_expired: boolean;
        };
        SetofOptions: {
          from: "*";
          to: "quote_acceptances";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      record_quote_deposit: {
        Args: {
          p_amount: number;
          p_bank_name?: string;
          p_expected_collection_date?: string;
          p_method: string;
          p_notes?: string;
          p_paid_at: string;
          p_quote_id: string;
          p_reference?: string;
          p_request_id?: string;
        };
        Returns: string;
      };
      record_quote_rejection: {
        Args: { p_reason?: string; p_revision_id: string };
        Returns: {
          backfilled: boolean;
          communicated_method: string | null;
          communicated_on: string | null;
          company_id: string;
          created_by: string | null;
          delta_ttc: number | null;
          diff: Json | null;
          id: string;
          kind: string;
          layout_snapshot: Json | null;
          quote_id: string;
          recorded_at: string;
          revision_no: number;
          root_quote_id: string;
          rounding_contract_version: string | null;
          snapshot: NonNullable<Json>;
          status: string;
          status_changed_at: string | null;
          status_changed_by: string | null;
          status_reason: string | null;
          totals_ttc: number;
          valid_until: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "quote_revisions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      record_refund: {
        Args: {
          p_amount: number;
          p_completed_on?: string;
          p_method: string;
          p_notes?: string;
          p_reference?: string;
          p_request_id?: string;
          p_root_quote_id: string;
        };
        Returns: {
          amount: number;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          client_request_id: string | null;
          company_id: string;
          completed_at: string | null;
          completed_by: string | null;
          completed_on: string | null;
          customer_id: string;
          id: string;
          method: string;
          notes: string | null;
          reason: string;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          root_quote_id: string;
          source_payment_id: string | null;
          status: string;
        };
        SetofOptions: {
          from: "*";
          to: "customer_refunds";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      redeem_subscription_promotion: { Args: { p_code: string }; Returns: Json };
      refund_position: {
        Args: { p_root_quote_id: string };
        Returns: {
          basis: number;
          collected: number;
          pending: number;
          refundable: number;
          refunded: number;
        }[];
      };
      reject_payment: {
        Args: { p_payment_id: string; p_reason?: string; p_rejected_at?: string };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      remove_member: { Args: { p_user_id: string }; Returns: string };
      replayed_payment: {
        Args: {
          p_amount: number;
          p_company_id: string;
          p_payment_type: string;
          p_request_id: string;
          p_target_id: string;
        };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      request_subscription_payment: {
        Args: {
          p_interval: string;
          p_method: string;
          p_paid_on?: string;
          p_reference?: string;
          p_request_id?: string;
        };
        Returns: Json;
      };
      restore_customer: { Args: { p_customer_id: string }; Returns: string };
      reverse_payment: {
        Args: { p_payment_id: string; p_reason: string; p_replacement?: Json };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      revert_payment_collection: {
        Args: { p_payment_id: string; p_reason: string };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      revoke_invitation: { Args: { p_invitation_id: string }; Returns: string };
      round_tnd: { Args: { p_contract_version?: string; p_value: number }; Returns: number };
      set_member_role: {
        Args: { p_role: Database["public"]["Enums"]["app_role"]; p_user_id: string };
        Returns: string;
      };
      set_quote_payment_deadlines: {
        Args: { p_advance_due_date: string; p_balance_due_date: string; p_quote_id: string };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      set_quote_work_status: {
        Args: { p_planned_installation_date?: string; p_quote_id: string; p_work_status: string };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      start_quote_revision: {
        Args: { p_quote_id: string };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      subscription_access: { Args: { p_status: string }; Returns: string };
      subscription_member_context: {
        Args: { p_manage: boolean };
        Returns: {
          agreed_annual_price: number;
          agreed_monthly_price: number;
          billing_interval: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          company_id: string;
          complimentary: boolean;
          complimentary_reason: string | null;
          complimentary_until: string | null;
          created_at: string;
          currency: string;
          current_period_start: string | null;
          paid_grace_days: number;
          paid_through: string | null;
          plan_id: string;
          price_overridden: boolean;
          promotion_id: string | null;
          suspended_at: string | null;
          suspended_reason: string | null;
          trial_ends_at: string | null;
          trial_grace_days: number;
          trial_granted_to: string | null;
          trial_started_at: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "company_subscriptions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      subscription_snapshot: {
        Args: {
          s: Omit<
            Database["public"]["Tables"]["company_subscriptions"]["Row"],
            Database["public"]["Tables"]["company_subscriptions"]["ComputedFields"]
          >;
        };
        Returns: Json;
      };
      subscription_status_at: {
        Args: {
          p_at: string;
          s: Omit<
            Database["public"]["Tables"]["company_subscriptions"]["Row"],
            Database["public"]["Tables"]["company_subscriptions"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      sync_invoice_totals: { Args: { p_invoice_id: string }; Returns: undefined };
      update_company_profile: { Args: { p_payload: Json }; Returns: string };
      update_customer: {
        Args: { p_allow_duplicate?: boolean; p_customer_id: string; p_payload: Json };
        Returns: Json;
      };
      update_document_settings: { Args: { p_payload: Json }; Returns: string };
      update_follow_up: {
        Args: {
          p_followup_id: string;
          p_message?: string;
          p_next_action_date?: string;
          p_note?: string;
          p_priority?: string;
          p_promised_date?: string;
          p_sent_at?: string;
          p_status?: string;
        };
        Returns: {
          channel: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          customer_id: string;
          id: string;
          invoice_id: string | null;
          language: string | null;
          message: string | null;
          next_action_date: string | null;
          note: string | null;
          priority: Database["public"]["Enums"]["followup_priority"];
          promised_date: string | null;
          quote_id: string | null;
          sent_at: string | null;
          status: Database["public"]["Enums"]["followup_status"];
          tone: string | null;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "follow_ups";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      update_payment: {
        Args: {
          p_amount: number;
          p_method?: string;
          p_notes?: string;
          p_paid_at: string;
          p_payment_id: string;
        };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      update_quote_with_lines: {
        Args: {
          p_conditions: string;
          p_customer_id: string;
          p_details?: Json;
          p_discount: number;
          p_installation: number;
          p_lines: Json;
          p_notes: string;
          p_project_name: string;
          p_quote_id: string;
          p_tax_rate: number;
          p_transport: number;
        };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      validate_quote_status_transition: {
        Args: {
          p_new_status: Database["public"]["Enums"]["quote_status"];
          p_old_status: Database["public"]["Enums"]["quote_status"];
        };
        Returns: boolean;
      };
      void_payment: {
        Args: { p_payment_id: string; p_reason?: string };
        Returns: {
          amount: number;
          bank_name: string | null;
          client_request_id: string | null;
          collected_at: string | null;
          company_id: string;
          created_at: string;
          customer_id: string;
          expected_collection_date: string | null;
          id: string;
          invoice_id: string | null;
          method: string;
          notes: string | null;
          paid_at: string;
          payment_type: string;
          quote_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          rejected_at: string | null;
          rejection_handled_at: string | null;
          rejection_handled_by: string | null;
          rejection_handling_note: string | null;
          rejection_reason: string | null;
          replacement_of_payment_id: string | null;
          reversal_of_payment_id: string | null;
          status: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "payments";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      withdraw_amendment: {
        Args: { p_amendment_id: string; p_reason?: string };
        Returns: {
          accepted_revision_id: string | null;
          advance_due_date: string | null;
          advance_request_amount: number | null;
          advance_request_mode: string;
          advance_request_value: number | null;
          archive_reason: string | null;
          archived_at: string | null;
          archived_by: string | null;
          balance_due_date: string | null;
          cancellation_date: string | null;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          conditions: string | null;
          created_at: string;
          created_by: string | null;
          current_contract_amount: number | null;
          current_revision_id: string | null;
          customer_id: string;
          customer_notes: string | null;
          discount: number;
          id: string;
          installation: number;
          installation_address: string | null;
          internal_notes: string | null;
          internal_site_notes: string | null;
          parent_quote_id: string | null;
          planned_installation_date: string | null;
          project_label: string | null;
          project_name: string | null;
          quote_number: string;
          quote_type: string;
          retained_amount: number | null;
          rounding_contract_version: string | null;
          site_contact_name: string | null;
          site_contact_phone: string | null;
          status: Database["public"]["Enums"]["quote_status"];
          subtotal: number;
          tax_amount: number;
          tax_base: number | null;
          tax_rate: number;
          total: number;
          transport: number;
          updated_at: string;
          valid_until: string | null;
          work_status: string;
        };
        SetofOptions: {
          from: "*";
          to: "quotes";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
    };
    Enums: {
      app_role: "owner" | "admin" | "sales";
      customer_status: "lead" | "active" | "inactive";
      followup_priority: "high" | "medium" | "low";
      followup_status: "new" | "waiting" | "promise" | "partial" | "escalated" | "closed";
      invoice_status: "unpaid" | "partial" | "paid" | "overdue";
      pricing_unit: "m2" | "ml" | "piece" | "forfait";
      product_type:
        | "fenetres"
        | "portes"
        | "baies_vitrees"
        | "volet_roulant"
        | "garde_corps"
        | "brise_soleil"
        | "mur_rideau"
        | "autre";
      quote_status: "draft" | "sent" | "follow_up" | "accepted" | "rejected";
      risk_level: "low" | "medium" | "high";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["owner", "admin", "sales"],
      customer_status: ["lead", "active", "inactive"],
      followup_priority: ["high", "medium", "low"],
      followup_status: ["new", "waiting", "promise", "partial", "escalated", "closed"],
      invoice_status: ["unpaid", "partial", "paid", "overdue"],
      pricing_unit: ["m2", "ml", "piece", "forfait"],
      product_type: [
        "fenetres",
        "portes",
        "baies_vitrees",
        "volet_roulant",
        "garde_corps",
        "brise_soleil",
        "mur_rideau",
        "autre",
      ],
      quote_status: ["draft", "sent", "follow_up", "accepted", "rejected"],
      risk_level: ["low", "medium", "high"],
    },
  },
} as const;
