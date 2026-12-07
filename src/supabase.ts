import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

export function isSupabaseConfigured(): boolean {
  return (
    Boolean(supabaseUrl) &&
    Boolean(supabaseAnonKey) &&
    !supabaseUrl.includes("placeholder") &&
    !supabaseUrl.includes("seu-projeto.supabase.co")
  );
}

if (!isSupabaseConfigured()) {
  console.warn(
    "Aviso: Supabase não está configurado no arquivo .env. O histórico de relatórios e auditorias não serão persistidos.",
  );
}

// Fallbacks de placeholder evitam que o SDK lance erro síncrono na inicialização caso .env esteja ausente.
export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-key",
);
