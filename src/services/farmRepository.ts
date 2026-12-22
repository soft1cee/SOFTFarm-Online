import { supabase } from './supabase';

import type { Animal, Order } from '../simulation/management';
export interface FarmSnapshot { version: 1; gold: number; level: number; exp: number; seeds: number; turnips: number; player: { x:number; y:number }; animals: Animal[]; queue: Order[]; plots: Array<{ col: number; row: number; tilled: boolean; wateredAt: number | null; plantedAt: number | null; cropId: string | null }> }
function usernameEmail(username: string): string {
  const normalized=username.trim().toLowerCase();
  if(!/^[a-z0-9_]{3,20}$/.test(normalized))throw new Error('Username ต้องมี 3–20 ตัว ใช้ a-z, 0-9 หรือ _ เท่านั้น');
  return `${normalized}@accounts.softfarm.invalid`;
}
export class FarmRepository {
  async signUp(username: string, password: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    if(password.length<8)throw new Error('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
    const { error } = await supabase.auth.signUp({ email:usernameEmail(username), password }); if (error) throw error;
  }
  async signIn(username: string, password: string): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.signInWithPassword({ email:usernameEmail(username), password }); if (error) throw error;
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
