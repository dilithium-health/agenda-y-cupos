import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { buildSync } from 'esbuild';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { crearApi } from './api';
import { abrir, rehacer } from './db';
import { vueltaAlInicio } from './demo';
import { importar } from './importar';
import { dia } from './reglas';
import { aFecha } from './servicio';

const RUTA = process.env.BASE ?? 'cupos.db', DATOS = process.env.DATOS ?? 'datos/paquete', REFERENCIA = process.env.REFERENCIA ?? '2026-12-16 12:00',
  PUERTO = Number(process.env.PORT ?? 4340),
  // Solo en la demo pública: minutos sin uso para volver a los datos originales. Sin esta variable, nunca se borra nada.
  VOLVER = Number(process.env.VOLVER_AL_INICIO ?? 0);
const db = abrir(RUTA);
if (!db.prepare('SELECT 1 FROM centros').get()) importar(db, DATOS, REFERENCIA);
const { api, servicio, avisar } = crearApi(db);

// La pantalla usa las mismas reglas que el servidor: un solo código, sin copias.
const reglas = buildSync({ entryPoints: ['src/pantalla.ts'], bundle: true, write: false, format: 'iife', globalName: 'Reglas' }).outputFiles[0]!.text;
const app = new Hono();
app.use(async (c, sigue) => { await sigue(); c.header('X-Content-Type-Options', 'nosniff'); c.header('Cache-Control', 'no-cache');
  c.header('X-Robots-Tag', 'noindex, nofollow'); c.header('Referrer-Policy', 'no-referrer'); });
app.use('/api/*', bodyLimit({ maxSize: 64 * 1024, onError: c => c.json({ error: 'Faltan datos o no son válidos' }, 413) }));
const demo = VOLVER > 0 ? vueltaAlInicio(VOLVER, () => { rehacer(db, () => importar(db, DATOS, REFERENCIA)); avisar(); }) : null;
if (demo) app.use('/api/*', demo.anotar);
app.route('/', api);
app.get('/reglas.js', c => c.body(reglas, 200, { 'Content-Type': 'text/javascript; charset=utf-8' }));
app.use('/*', serveStatic({ root: './web' }));

// El reloj solo avanza la hora, hasta las 17:00. No registra llegadas ni cambia ninguna cita.
const finDelDia = (m: number) => dia(aFecha(m)) * 1440 + 17 * 60;
let ultimo = servicio.ahora();
setInterval(() => {
  demo?.revisar();
  servicio.avisarCitas();
  const ahora = servicio.ahora(); if (ahora === ultimo) return;
  if (ahora >= finDelDia(ultimo)) servicio.reloj(false, finDelDia(ultimo));
  ultimo = servicio.ahora(); avisar();
}, 1000);

serve({ fetch: app.fetch, port: PUERTO, hostname: process.env.HOST ?? '127.0.0.1' }, i =>
  console.log(`Dilithium Health en http://localhost:${i.port}`));
