import { createClient, type User } from '@supabase/supabase-js';
import type { Database } from '../types/database';

const url = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

export function isSupabaseConfigured(): boolean {
  return Boolean(url && key);
}

export const supabase = isSupabaseConfigured()
  ? createClient<Database>(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export type CRMCollection = 'students' | 'leads' | 'country_guide' | 'settings';
export type CRMProfile = {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: 'partner' | 'staff';
  active: boolean;
};

function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

export async function getCurrentAuthUser(): Promise<User | null> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session?.user || null;
}

export function subscribeToAuthChanges(callback: (user: User | null) => void): () => void {
  const client = requireSupabase();
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    callback(session?.user || null);
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithPassword(email: string, password: string): Promise<User> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.user) throw new Error('Supabase did not return an authenticated user.');
  return data.user;
}

export async function signOut(): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function loadCRMRecords(collectionName: CRMCollection): Promise<Record<string, any>> {
  const client = requireSupabase();
  const records: Record<string, any> = {};
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from('crm_records')
      .select('id, payload')
      .eq('collection', collectionName)
      .range(from, from + pageSize - 1);
    if (error) throw error;
    for (const row of data || []) {
      const payload = row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
        ? row.payload
        : {};
      records[row.id] = { ...payload, id: row.id };
    }
    if (!data || data.length < pageSize) break;
  }
  return records;
}

export async function saveCRMRecord(collectionName: CRMCollection, record: any): Promise<boolean> {
  if (!record?.id) return false;
  try {
    const client = requireSupabase();
    const { error } = await client.from('crm_records').upsert({
      collection: collectionName,
      id: String(record.id),
      payload: record,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'collection,id' });
    if (error) throw error;
    return true;
  } catch (error) {
    console.error(`Error saving ${collectionName} record to Supabase:`, error);
    return false;
  }
}

export async function deleteCRMRecord(collectionName: CRMCollection, id: string): Promise<boolean> {
  if (!id) return false;
  try {
    const client = requireSupabase();
    const { error } = await client
      .from('crm_records')
      .delete()
      .eq('collection', collectionName)
      .eq('id', id);
    if (error) throw error;
    return true;
  } catch (error) {
    console.error(`Error deleting ${collectionName} record from Supabase:`, error);
    return false;
  }
}

export async function loadCRMProfiles(): Promise<CRMProfile[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('crm_profiles')
    .select('id, email, full_name, role, active')
    .order('full_name');
  if (error) throw error;
  return (data || []).map((profile) => ({
    id: profile.id,
    email: profile.email,
    username: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    active: profile.active,
  }));
}

export async function updateCRMProfile(id: string, fields: Partial<Pick<CRMProfile, 'fullName' | 'role' | 'active'>>): Promise<boolean> {
  try {
    const client = requireSupabase();
    const updates: { full_name?: string; role?: 'partner' | 'staff'; active?: boolean } = {};
    if (fields.fullName !== undefined) updates.full_name = fields.fullName;
    if (fields.role !== undefined) updates.role = fields.role;
    if (fields.active !== undefined) updates.active = fields.active;
    const { error } = await client.from('crm_profiles').update(updates).eq('id', id);
    if (error) throw error;
    return true;
  } catch (error) {
    console.error('Error updating Supabase user profile:', error);
    return false;
  }
}

export function subscribeToCRMRecords(collectionName: CRMCollection, callback: (records: Record<string, any>) => void): () => void {
  const client = requireSupabase();
  const channel = client
    .channel(`crm-records-${collectionName}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'crm_records',
      filter: `collection=eq.${collectionName}`,
    }, () => {
      void loadCRMRecords(collectionName).then(callback).catch((error) => {
        console.error(`Error refreshing ${collectionName} from Supabase:`, error);
      });
    })
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error(`Supabase realtime subscription failed for ${collectionName}: ${status}`);
      }
    });
  return () => { void client.removeChannel(channel); };
}
