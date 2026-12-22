/**
 * Supabase generated types skeleton.
 * Run `npx supabase gen types typescript` to regenerate from your project.
 * This file is a typed placeholder until then.
 */
export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export interface Database {
  public: {
    Tables: {
      crm_records: {
        Row: { collection: 'students' | 'leads' | 'country_guide' | 'settings'; id: string; payload: Json; updated_at: string };
        Insert: { collection: 'students' | 'leads' | 'country_guide' | 'settings'; id: string; payload: Json; updated_at?: string };
        Update: { collection?: 'students' | 'leads' | 'country_guide' | 'settings'; id?: string; payload?: Json; updated_at?: string };
        Relationships: [];
      };
      crm_profiles: {
        Row: { id: string; email: string; full_name: string; role: 'partner' | 'staff'; active: boolean; created_at: string };
        Insert: { id: string; email: string; full_name?: string; role?: 'partner' | 'staff'; active?: boolean; created_at?: string };
        Update: { id?: string; email?: string; full_name?: string; role?: 'partner' | 'staff'; active?: boolean; created_at?: string };
        Relationships: [];
      };
      users: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      students: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      payments: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      applications: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      activity: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      leads: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      lead_calls: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      settings: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
      destination_prices: { Row: Record<string, unknown>; Insert: Record<string, unknown>; Update: Record<string, unknown>; Relationships: [] };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}
