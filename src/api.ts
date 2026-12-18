import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z, ZodError } from 'zod';
import type { DB } from './db';
import { PERIODOS } from './periodos';
import { HORAS_AVISO } from './reglas';
import { finDelDia, NoExiste, ReglaRota, Servicio } from './servicio';

// Un nombre, no código: lo que se escribe aquí lo ven las demás pantallas y sale en el archivo descargado.
const quien = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[\p{L}\d][\p{L}\d .'-]*$/u);
const CuerpoEstado = z.object({
  estado: z.enum(['confirmada', 'llego', 'atendida', 'cancelada', 'no_asistio']),
  quien,
});
const CuerpoOferta = z.object({
  pac: z.string().min(1).max(20),
  respuesta: z.enum(['Aceptó', 'Rechazó', 'No contestó']),
  quien,
});
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const fecha = z.iso.date();
const CuerpoHorario = z.object({ fecha: fecha.optional(), hora, profesional: z.string().min(1), quien });
const CuerpoCita = z.object({
  pac: z.string().regex(/^PAC-\d{3,6}$/),
  fecha,
  hora,
  duracion: z.number().int().min(10).max(240),
  profesional: z.string().min(1),
  quien,
});
const codigo = z.string().regex(/^PAC-\d{3,6}$/);
const motivo = z.enum(['Error al ingresar', 'Lo informó el paciente', 'Indicación clínica']);
const CuerpoEspera = z.object({
  prioridad: z.enum(['Alta', 'Media', 'Baja']),
  especialidad: z.string().min(1).max(60),
  desde: fecha,
  motivo,
  quien,
});
const CuerpoIngreso = z.object({
  pac: codigo,
  especialidad: z.string().min(1).max(60),
  prioridad: z.enum(['Alta', 'Media', 'Baja']),
  centro: z.string().min(1).max(20),
  quien,
});
/** Un número de la dirección: solo dígitos. `1e2` o `0x10` no son un número de cita. */
const num = (t: string) =>
  Number(
    z
      .string()
      .regex(/^[1-9]\d{0,14}$/)
      .parse(t),
  );

export function crearApi(db: DB, extra: { reiniciar?: () => void } = {}) {
  // Cada cambio avisa a todas las pantallas abiertas, para que dos secretarias vean lo mismo.
  const oyentes = new Set<() => void>();
  const servicio = new Servicio(db, () => oyentes.forEach(f => f()));
  const api = new Hono().basePath('/api');

  // Lo que más se pide. Se calcula una vez por cada cambio en la base o en la hora, y se reutiliza.
  // total_changes ve lo que escribe esta conexión; data_version, lo que escriba otro proceso sobre la misma base.
  const cambiosEnLaBase = db.prepare('SELECT total_changes()').pluck();
  const otrosProcesos = db.prepare('PRAGMA data_version').pluck();
  let guardado = { clave: '', json: '' };
  api.get('/estado', c => {
    const clave = `${servicio.ahora()}|${servicio.corre()}|${cambiosEnLaBase.get()}|${otrosProcesos.get()}`;
    if (guardado.clave !== clave) guardado = { clave, json: JSON.stringify(servicio.estado()) };
    return c.body(guardado.json, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });
  api.get('/agenda', c =>
    c.json(
      servicio.agenda({
        fecha: fecha.optional().parse(c.req.query('fecha')),
        centro: c.req.query('centro'),
        profesional: c.req.query('profesional'),
      }),
    ),
  );
  api.post('/citas/:id/estado', async c => {
    const b = CuerpoEstado.parse(await c.req.json());
    return c.json(servicio.cambiarEstado(num(c.req.param('id')), b.estado, b.quien));
  });
  api.post('/citas/:id/avance', async c => {
    const b = CuerpoEstado.parse(await c.req.json());
    return c.json(servicio.avanzar(num(c.req.param('id')), b.estado, b.quien));
  });
  api.post('/citas/:id/horario', async c => {
    const b = CuerpoHorario.parse(await c.req.json());
    return c.json(servicio.mover(num(c.req.param('id')), b.hora, b.profesional, b.quien, b.fecha));
  });
  api.post('/citas', async c => {
    const b = CuerpoCita.parse(await c.req.json());
    return c.json(
      servicio.agendar({ pac: b.pac, fecha: b.fecha, hora: b.hora, dur: b.duracion, prof: b.profesional }, b.quien),
      201,
    );
  });
  api.get('/cupos', c => c.json(servicio.cupos()));
  api.get('/cupos/:id/candidatos', c => c.json(servicio.candidatos(num(c.req.param('id')))));
  api.post('/cupos/:id/ofertas', async c => {
    const b = CuerpoOferta.parse(await c.req.json());
    return c.json(servicio.ofrecer(num(c.req.param('id')), b.pac, b.respuesta, b.quien), 201);
  });
  api.get('/ofertas', c => c.json([...servicio.ofertas(), ...servicio.enCurso()]));
  api.get('/ofertas/abiertas', c => c.json(servicio.ofertasAbiertas()));
  api.post('/ofertas/:id/anulacion', async c => {
    servicio.anular(num(c.req.param('id')), z.object({ quien }).parse(await c.req.json()).quien);
    return c.json({ ok: true }, 201);
  });
  api.put('/pacientes/:pac/telefono', async c => {
    const b = z.object({ telefono: z.string().max(20), quien }).parse(await c.req.json());
    return c.json({ telefono: servicio.ponerTelefono(codigo.parse(c.req.param('pac')), b.telefono, b.quien) });
  });
  api.post('/citas/:id/codigo', async c => {
    const b = z.object({ pac: codigo, motivo, quien }).parse(await c.req.json());
    return c.json(servicio.corregirCodigo(num(c.req.param('id')), b.pac, b.motivo, b.quien));
  });
  api.post('/inasistencias/anulacion', async c => {
    const b = z.object({ pac: codigo, fecha, motivo, quien }).parse(await c.req.json());
    servicio.anularInasistencia(b.pac, b.fecha, b.motivo, b.quien);
    return c.json({ ok: true }, 201);
  });
  api.post('/espera', async c => {
    const b = CuerpoIngreso.parse(await c.req.json());
    return c.json(
      servicio.esperar({ pac: b.pac, esp: b.especialidad, prio: b.prioridad, centro: b.centro }, b.quien),
      201,
    );
  });
  api.post('/espera/:id/correccion', async c => {
    const b = CuerpoEspera.parse(await c.req.json());
    servicio.corregirEspera(
      num(c.req.param('id')),
      { prio: b.prioridad, esp: b.especialidad, desde: b.desde },
      b.motivo,
      b.quien,
    );
    return c.json({ ok: true }, 201);
  });
  api.get('/norma', c => c.json(servicio.norma()));
  api.get('/correcciones', c => c.json(servicio.correcciones()));
  api.post('/avisos/envio', async c => {
    const b = z
      .object({ citas: z.array(z.number().int().positive()).min(1).max(500), quien })
      .parse(await c.req.json());
    return c.json(servicio.enviarAvisos(b.citas, b.quien), 201);
  });
  api.put('/avisos', async c => {
    const b = z.object({ activo: z.boolean(), horas: z.literal([...HORAS_AVISO]) }).parse(await c.req.json());
    servicio.configurarAvisos(b.activo, b.horas);
    servicio.avisarCitas();
    return c.json(servicio.avisos());
  });
  api.get('/sugerencias', c => c.json(servicio.sugerencias(z.string().min(1).parse(c.req.query('centro')))));
  api.get('/resumen', c => c.json(servicio.resumen(c.req.query('centro') ?? '')));
  api.get('/comparacion', c =>
    c.json(servicio.comparar(z.enum(PERIODOS).parse(c.req.query('periodo') ?? 'hoy'), c.req.query('centro') ?? '')),
  );
  api.post('/reloj', async c => {
    const b = z
      .union([z.object({ corre: z.boolean() }).strict(), z.object({ adelanta: z.literal(30) }).strict()])
      .parse(await c.req.json());
    const ahora = servicio.ahora();
    const terminada = ahora >= finDelDia(ahora);
    if ('adelanta' in b) {
      // Salta media hora sin esperar, sin pasar de las 17:00. El reloj sigue andando o detenido, como estaba.
      if (terminada) throw new ReglaRota('La jornada terminó: el reloj avanza hasta las 17:00');
      servicio.reloj(servicio.corre(), Math.min(ahora + b.adelanta, finDelDia(ahora)));
    } else {
      if (b.corre && terminada) throw new ReglaRota('La jornada terminó: el reloj avanza hasta las 17:00');
      servicio.reloj(b.corre);
    }
    return c.json({ ahora: servicio.ahora() });
  });
  // Terminada la jornada ya no queda nada por hacer: se puede volver a empezar, con los datos del paquete.
  api.post('/reinicio', c => {
    const ahora = servicio.ahora();
    if (!extra.reiniciar) throw new NoExiste('Aquí no se puede reiniciar');
    if (ahora < finDelDia(ahora)) throw new ReglaRota('Se puede reiniciar cuando termina la jornada, a las 17:00');
    extra.reiniciar();
    oyentes.forEach(f => f());
    return c.json({ ahora: servicio.ahora() }, 201);
  });
  // Solo un GET abre el canal: HEAD terminaría sin cerrarlo nunca.
  api.get('/cambios', c =>
    c.req.method !== 'GET'
      ? c.body(null, 204)
      : streamSSE(c, async s => {
          let avisar = () => {};
          const f = () => avisar();
          oyentes.add(f);
          s.onAbort(() => {
            oyentes.delete(f);
            avisar();
          });
          await s.writeSSE({ event: 'listo', data: '' });
          while (!s.aborted) {
            const hubo = await new Promise<boolean>(r => {
              const t = setTimeout(() => r(false), 20000);
              avisar = () => {
                clearTimeout(t);
                r(true);
              };
            });
            if (!s.aborted) await s.writeSSE({ event: hubo ? 'cambio' : 'vivo', data: '' });
          }
        }),
  );

  api.notFound(c => c.json({ error: 'Esa ruta no existe' }, 404));
  api.onError((e, c) => {
    if (e instanceof ReglaRota) return c.json({ error: e.message }, 409);
    if (e instanceof NoExiste) return c.json({ error: e.message }, 404);
    if (e instanceof ZodError || e instanceof SyntaxError)
      return c.json({ error: 'Faltan datos o no son válidos' }, 400);
    // Lo que rechaza la propia base (R1, R5, R6 o alguien dos veces en una lista) es una regla, no una falla del servidor.
    const codigo = (e as { code?: unknown }).code;
    if (typeof codigo === 'string' && codigo.startsWith('SQLITE_CONSTRAINT'))
      return c.json(
        {
          error:
            codigo === 'SQLITE_CONSTRAINT_TRIGGER'
              ? e.message
              : e.message.includes('espera.pac')
                ? 'Esa persona ya está en esa lista de espera'
                : 'La base de datos rechazó el cambio',
        },
        409,
      );
    console.error(e);
    return c.json({ error: 'Algo falló en el servidor' }, 500);
  });
  return { api, servicio, avisar: () => oyentes.forEach(f => f()) };
}
