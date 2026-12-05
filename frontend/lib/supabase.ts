import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEMO_MODE, demoSignIn } from './demo';

// Initialize Supabase client (skipped in demo mode, where no keys are needed)
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY || '';

export const supabase: SupabaseClient | null = DEMO_MODE ? null : createClient(supabaseUrl, supabaseKey);

// Auth helper functions
export const authHelpers = {
  async signUp(email: string, password: string) {
    if (!supabase) return demoSignIn(email, true);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (data.session?.access_token) {
      // Store token in localStorage for hackathon
      localStorage.setItem('supabase_token', data.session.access_token);
    }

    return { data, error };
  },

  async signIn(email: string, password: string) {
    if (!supabase) return demoSignIn(email, false);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (data.session?.access_token) {
      // Store token in localStorage for hackathon
      localStorage.setItem('supabase_token', data.session.access_token);
    }

    return { data, error };
  },

  async signOut() {
    localStorage.removeItem('supabase_token');
    if (!supabase) return { error: null };
    const { error } = await supabase.auth.signOut();
    return { error };
  },

  getToken() {
    return localStorage.getItem('supabase_token');
  },
};
