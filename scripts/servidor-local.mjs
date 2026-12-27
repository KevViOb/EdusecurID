// Servidor de desarrollo sin netlify-cli: Vite para el frontend y las funciones de netlify/functions en /api/*.
// Uso: node --env-file=.env scripts/servidor-local.mjs   (luego abrir http://localhost:8888)
import { createServer } from 'vite';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PUERTO = 8888;

// Convierte la petición de Node en un Request estándar, llama la función y devuelve su Response
async function atenderApi(req, res, siguiente) {
  const url = new URL(req.url, `http://localhost:${PUERTO}`);
  const nombre = url.pathname.replace(/^\/api\//, '');
  const archivo = `netlify/functions/${nombre}.mjs`;
  if (!url.pathname.startsWith('/api/')) return siguiente();
  if (!/^[a-z-]+$/.test(nombre) || !existsSync(archivo)) {
    res.statusCode = 404;
    return res.end('{"error":{"codigo":"NO_EXISTE","mensaje":"Función inexistente"}}');
  }
  const trozos = [];
  for await (const trozo of req) trozos.push(trozo);
  const peticion = new Request(url, {
    method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(trozos),
  });
  const { default: manejador } = await import(pathToFileURL(archivo).href);
  const respuesta = await manejador(peticion, {});
  res.statusCode = respuesta.status;
  respuesta.headers.forEach((valor, clave) => res.setHeader(clave, valor));
  res.end(Buffer.from(await respuesta.arrayBuffer()));
}

const servidor = await createServer({
  server: { port: PUERTO, strictPort: true },
  plugins: [{ name: 'funciones-locales', configureServer(s) {
    s.middlewares.use((req, res, sig) => atenderApi(req, res, sig).catch(sig));
  } }],
});
await servidor.listen();
console.log(`EduSecurID local en http://localhost:${PUERTO}`);
