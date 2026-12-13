import { createClient } from '@supabase/supabase-js';
import { deleteSecret, getSecret, saveSecret } from './secureStorage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const secureSessionStorage = {
  getItem: (key) => getSecret(`supabase:${key}`),
  setItem: (key, value) => saveSecret(`supabase:${key}`, value),
  removeItem: (key) => deleteSecret(`supabase:${key}`)
};

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        storage: secureSessionStorage
      }
    })
  : null;

if (supabase) supabase.auth.startAutoRefresh();
