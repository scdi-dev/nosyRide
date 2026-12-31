/// <reference types="vite/client" />

declare const __SUPABASE_URL__: string;
declare const __SUPABASE_PUBLISHABLE_KEY__: string;

interface Window {
  __NOSYRIDE_CONFIG__?: {
    supabaseUrl?: string;
    supabasePublishableKey?: string;
  };
}
