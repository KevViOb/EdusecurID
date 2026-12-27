// GET /api/admin-verificar-bitacora · Auditor: recalcula la cadena SHA-512 completa
import { crearManejador, responderJson } from '../lib/respuestas.mjs';
import { crearClienteAdmin } from '../lib/supabase-admin.mjs';
import { exigirRol } from '../lib/sesion.mjs';

export const config = { path: '/api/admin-verificar-bitacora' };

export default crearManejador('GET', async (req) => {
  const admin = crearClienteAdmin();
  await exigirRol(req, admin, 'auditor');
  const { data, error } = await admin.rpc('verificar_bitacora');
  if (error) throw new Error(`verificar_bitacora: ${error.message}`);
  return responderJson(200, { integra: data === null, primer_evento_roto: data });
});
