import { supabase } from './supabase';

export interface FarmSnapshot { version: 1; gold: number; level: number; exp: number; seeds: number; turnips: number; plots: Array<{ col: number; row: number; tilled: boolean; wateredAt: number | null; plantedAt: number | null; cropId: string | null }> }
export class FarmRepository {
  async signUp(email: string, password: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.signUp({ email, password }); if (error) throw error;
  }
  async signIn(email: string, password: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) throw error;
  }
  async signOut(): Promise<void> { if (!supabase) throw new Error('Supabase is not configured.'); const { error } = await supabase.auth.signOut(); if (error) throw error; }
  async save(snapshot: FarmSnapshot): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Sign in before saving your farm.');
    const { error } = await supabase.from('farms').upsert({ owner_id: user.id, snapshot, updated_at: new Date().toISOString() }, { onConflict: 'owner_id' });
    if (error) throw error;
  }
  async load(): Promise<FarmSnapshot | null> {
    if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Sign in before loading your farm.');
    const { data, error } = await supabase.from('farms').select('snapshot').eq('owner_id', user.id).maybeSingle();
    if (error) throw error;
    return (data?.snapshot as FarmSnapshot | undefined) ?? null;
  }
}
