// Cliente de Supabase con la llave publicable: el navegador solo lee lo que RLS le permite
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const llavePublicable = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !llavePublicable) {
  console.error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY (ver .env.example).');
}

export const supabase = createClient(url ?? 'http://localhost', llavePublicable ?? 'falta-llave', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'edusecurid-sesion' },
});
