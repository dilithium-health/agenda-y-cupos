import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { buildSync } from 'esbuild';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { fileURLToPath } from 'node:url';
import { crearApi } from './api';
import { abrir, rehacer } from './db';
import { vueltaAlInicio } from './demo';
import { importar } from './importar';
import { cabeceraIp, cabeceras, conexion, esLocal, limites, mismoSitio, TOPES } from './seguridad';
import { finDelDia } from './servicio';

/** Rutas desde la carpeta del proyecto: no dependen de dónde se lance el servidor. */
const aqui = (r: string) => fileURLToPath(new URL('../' + r, import.meta.url));
const RUTA = process.env.BASE ?? aqui('cupos.db'),
  DATOS = process.env.DATOS ?? aqui('datos/paquete'),
  REFERENCIA = process.env.REFERENCIA ?? '2026-12-16 12:00',
  PUERTO = Number(process.env.PORT ?? 4340),
  ANFITRION = process.env.HOST ?? '127.0.0.1',
  // Solo en la demo pública: minutos sin uso para volver a los datos originales. Sin esta variable, nunca se borra nada.
  VOLVER = Number(process.env.VOLVER_AL_INICIO ?? 0),
  // Solo detrás de un proxy que la escriba siempre (en Railway, x-real-ip). Sin ella, los topes usan la dirección de la conexión.
  CABECERA_IP = process.env.CABECERA_IP;
const db = abrir(RUTA);
if (!db.prepare('SELECT 1 FROM centros').get()) importar(db, DATOS, REFERENCIA);
const cargar = () => {
  rehacer(db, () => importar(db, DATOS, REFERENCIA));
  servicio.ponerAlDia();
};
const { api, servicio, avisar } = crearApi(db, { reiniciar: cargar });
servicio.ponerAlDia();

// La pantalla usa las mismas reglas que el servidor: un solo código, sin copias.
const reglas = buildSync({
  entryPoints: [aqui('src/pantalla.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Reglas',
}).outputFiles[0]!.text;
const app = new Hono();
// Escuchando solo en este computador, únicamente se responde a direcciones locales. 0.0.0.0 es solo para la demo publicada.
app.use(cabeceras);
app.use(mismoSitio(esLocal(ANFITRION)));
app.use(
  '/api/*',
  bodyLimit({ maxSize: 64 * 1024, onError: c => c.json({ error: 'Faltan datos o no son válidos' }, 413) }),
);
if (VOLVER > 0) app.use('/api/*', limites(TOPES, Date.now, CABECERA_IP ? cabeceraIp(CABECERA_IP) : conexion));
const demo =
  VOLVER > 0
    ? vueltaAlInicio(VOLVER, () => {
        cargar();
        avisar();
      })
    : null;
if (demo) app.use('/api/*', demo.anotar);
app.route('/', api);
app.get('/reglas.js', c => c.body(reglas, 200, { 'Content-Type': 'text/javascript; charset=utf-8' }));
app.use('/*', serveStatic({ root: aqui('web') }));
app.notFound(c =>
  c.req.path.startsWith('/api/') ? c.json({ error: 'Esa ruta no existe' }, 404) : c.text('No existe', 404),
);

// Cada paso por separado: si uno falla, queda anotado y los demás siguen. El servidor no se cae por eso.
const sinCaer = (f: () => void) => {
  try {
    f();
  } catch (e) {
    console.error(e);
  }
};
// El reloj solo avanza la hora y se detiene a las 17:00. No registra llegadas ni cambia ninguna cita.
let ultimo = servicio.ahora();
setInterval(() => {
  sinCaer(() => demo?.revisar());
  sinCaer(() => servicio.avisarCitas());
  sinCaer(() => {
    const ahora = servicio.ahora();
    if (servicio.corre() && ahora >= finDelDia(ahora)) servicio.reloj(false, ahora);
    if (ahora === ultimo) return;
    ultimo = ahora;
    avisar();
  });
}, 1000);

serve({ fetch: app.fetch, port: PUERTO, hostname: ANFITRION }, i =>
  console.log(`Dilithium Health en http://localhost:${i.port}`),
);
