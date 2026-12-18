import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { abrir } from '../src/db';
import { crearApi } from '../src/api';
import { importar, leerCsv, nombresCortos } from '../src/importar';
import { dia, enMin, type Estado } from '../src/reglas';

// Los casos oficiales, leídos de ejemplos_aceptacion.json: aquí no hay valores esperados escritos a mano.
const RUTA = 'datos/paquete';
const oficial = JSON.parse(readFileSync(`${RUTA}/ejemplos_aceptacion.json`, 'utf8'));
const minuto = (t: string) => dia(t.slice(0, 10)) * 1440 + enMin(t.slice(11));
function cargar(hora = '2026-12-16 12:00') {
  const db = abrir(':memory:');
  importar(db, RUTA, '2026-12-16 12:00');
  const { api, servicio } = crearApi(db);
  servicio.reloj(false, minuto(hora));
  const id = (codigo: string) => (db.prepare('SELECT id FROM citas WHERE codigo = ?').get(codigo) as { id: number }).id;
  const pedir = async (metodo: string, ruta: string, cuerpo?: unknown) => {
    const r = await api.request('/api' + ruta, {
      method: metodo,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      headers: { 'Content-Type': 'application/json' },
    });
    return { status: r.status, json: (await r.json()) as any };
  };
  const cancelar = (cita: number) => pedir('POST', `/citas/${cita}/estado`, { estado: 'cancelada', quien: 'S1' });
  return { db, servicio, id, pedir, cancelar };
}
/** El cupo de CA1 con solo las personas del caso en espera. */
async function casoUno() {
  const e = cargar();
  const { cupo, lista_espera } = oficial.CA1;
  e.db.exec('UPDATE espera SET activa = 0');
  for (const p of lista_espera)
    e.db
      .prepare('INSERT INTO espera (pac, esp, prio, desde, centro) VALUES (?, ?, ?, ?, ?)')
      .run(p.paciente_id, cupo.especialidad, p.prioridad, p.fecha_ingreso, cupo.centro_id);
  const cita = e.servicio
    .citas()
    .find(c => c.esp === cupo.especialidad && c.centro === cupo.centro_id && `${c.fecha} ${c.hora}` === cupo.inicio)!;
  return { ...e, k: (await e.cancelar(cita.id)).json.cupo as number };
}

describe('Casos oficiales del paquete', () => {
  it('CA1: el orden es el esperado', async () => {
    const { pedir, k } = await casoUno();
    expect((await pedir('GET', `/cupos/${k}/candidatos`)).json.aptos.map((p: any) => p.pac)).toEqual(
      oficial.CA1.esperado_orden,
    );
  });
  it('CA2: pasa a la siguiente y quedan registradas las ofertas esperadas', async () => {
    const { pedir, k } = await casoUno();
    const { ofertas, esperado_siguiente, esperado_ofertas_registradas } = oficial.CA2;
    let siguiente;
    for (const o of ofertas)
      siguiente = (
        await pedir('POST', `/cupos/${k}/ofertas`, {
          pac: o.paciente_id,
          quien: 'S1',
          respuesta: { rechaza: 'Rechazó', acepta: 'Aceptó', no_contesta: 'No contestó' }[o.respuesta as string],
        })
      ).json.siguiente;
    expect(siguiente).toBe(esperado_siguiente);
    expect((await pedir('GET', '/ofertas')).json.filter((o: any) => o.cupo === k)).toHaveLength(
      esperado_ofertas_registradas,
    );
    // Y están escritas en la base, no calculadas: una fila por cada persona a quien se le abrió la oferta.
    const abiertas = (await pedir('GET', '/ofertas/abiertas')).json.filter((o: any) => o.cupo === k);
    expect(abiertas.map((o: any) => o.pac)).toEqual([...ofertas.map((o: any) => o.paciente_id), esperado_siguiente]);
    expect(abiertas).toHaveLength(esperado_ofertas_registradas);
  });
  it('CA3: cancelar tarde no libera el cupo', async () => {
    const { cita_inicio, cancelada_en, esperado_cupo_liberado } = oficial.CA3;
    const e = cargar(cancelada_en);
    const cita = e.servicio.citas().find(c => `${c.fecha} ${c.hora}` === cita_inicio && c.estado !== 'cancelada')!;
    const r = await e.cancelar(cita.id);
    expect(r.json.cita.estado).toBe('cancelada');
    expect(r.json.cupo !== null).toBe(esperado_cupo_liberado);
  });
  it('CA4: el cambio se rechaza', async () => {
    const e = cargar();
    const { estado_actual, intento, esperado } = oficial.CA4;
    const c = e.servicio.citas().find(c => c.estado === (estado_actual as Estado))!;
    expect((await e.pedir('POST', `/citas/${c.id}/estado`, { estado: intento, quien: 'S1' })).status === 409).toBe(
      esperado === 'rechazado',
    );
    expect(e.servicio.cita(c.id).estado).toBe(estado_actual);
  });
  it('CA5: la marca de riesgo sale en la agenda, con el historial del paquete', async () => {
    const e = cargar();
    const c5 = oficial.CA5;
    expect(e.servicio.inasistencias()[c5.paciente_id]).toEqual(c5.inasistencias_en_historial);
    const suyas = (await e.pedir('GET', `/agenda?fecha=${c5.fecha_referencia}`)).json.filter(
      (c: any) => c.pac === c5.paciente_id,
    );
    expect(suyas.map((c: any) => c.riesgo)).toEqual([c5.esperado_riesgo_inasistencia]);
  });
  it.each(Object.entries(oficial.ejemplos_adicionales_con_los_archivos as Record<string, any>))(
    'ejemplo adicional: %s',
    async (_, x) => {
      const limite = minuto(x.si_se_cancela_antes_de);
      for (const [t, libera] of [
        [limite - 1, true],
        [limite, true],
        [limite + 1, false],
      ] as const) {
        const e = cargar();
        e.servicio.reloj(false, t);
        const { cupo } = (await e.cancelar(e.id(x.cita_id))).json;
        expect(cupo !== null).toBe(libera);
        if (!libera) continue;
        const { aptos, fuera } = (await e.pedir('GET', `/cupos/${cupo}/candidatos`)).json;
        expect(aptos[0].pac).toBe(x.esperado_primero);
        if (x.esperado_segundo) expect(aptos[1].pac).toBe(x.esperado_segundo);
        for (const pac of (x.nota as string).match(/^PAC-\d+/) ?? [])
          expect(fuera.map((p: any) => p.pac)).toContain(pac);
      }
    },
  );
});

describe('Carga del paquete', () => {
  it('entra completo: citas, espera, historial, centros y canceladas a tiempo como cupos', () => {
    const { db, servicio: s } = cargar();
    const filas = (f: string) => readFileSync(`${RUTA}/${f}.csv`, 'utf8').trim().split(/\r?\n/).length - 1;
    expect(s.citas()).toHaveLength(filas('agenda'));
    expect(s.espera()).toHaveLength(filas('lista_espera'));
    expect(db.prepare('SELECT COUNT(*) AS n FROM historial').get()).toEqual({ n: filas('historial_asistencia') });
    expect(s.cupos().map(k => k.cita)).toEqual(
      s
        .citas()
        .filter(c => c.estado === 'cancelada')
        .map(c => c.id),
    );
    expect(s.cupos()).toHaveLength(5);
    expect(new Set(s.citas().map(c => c.centro))).toEqual(new Set(['CEN-01']));
    expect(new Set(s.citas().map(c => c.box)).size).toBe(8);
  });
  it('los códigos de la Norma N°231 quedan con su nombre oficial', async () => {
    const { db, servicio: s, pedir } = cargar();
    const n = (await pedir('GET', '/norma')).json;
    expect(
      Object.entries(n.especialidades)
        .map(([k, x]: any) => `${x.codigo} ${k}: ${x.oficial}`)
        .sort(),
    ).toEqual([
      '12 Dermatología: Dermatología',
      '18 Gastroenterología: Gastroenterología Adulto',
      '3 Cardiología: Cardiología',
      '30 Medicina interna: Medicina Interna',
      '48 Salud mental: Psiquiatría Adulto',
      '53 Traumatología: Traumatología y Ortopedia',
    ]);
    expect(n.consultas['1'].oficial).toBe('Primera consulta');
    expect(n.identificadores).toEqual({ 7: { codigo: '7', oficial: 'Número de Historia Clínica' } });
    expect(n.centros['CEN-02']).toMatchObject({
      deis: '999002',
      nombreRegion: 'Metropolitana de Santiago',
      nombreComuna: 'Ñuñoa',
    });
    expect(s.agenda({}).every(c => c.espCodigo && n.consultas[c.tipoConsulta!])).toBe(true);
    expect(db.prepare("SELECT COUNT(*) AS n FROM espera WHERE tipo_id <> '7'").get()).toEqual({ n: 0 });
  });
  it('se usa todo el historial: asistió, faltó y canceló', () => {
    const { meses, personas } = cargar().servicio.asistencias();
    const suma = (l: { asistio: number; falto: number; cancelo: number }[]) =>
      l.reduce((a, m) => [a[0]! + m.asistio, a[1]! + m.falto, a[2]! + m.cancelo], [0, 0, 0]);
    expect(suma(meses)).toEqual([308, 51, 37]);
    expect(suma(Object.values(personas))).toEqual([308, 51, 37]);
  });
  it('cada cifra de Jefatura sale de los archivos: se cuenta aparte, directo de los CSV', () => {
    const leer = (f: string) => leerCsv(readFileSync(`${RUTA}/${f}.csv`, 'utf8'));
    const agenda = leer('agenda');
    const lista = leer('lista_espera');
    const { servicio: s } = cargar();
    const c = s.comparar('hoy');
    const r = s.resumen();
    const de = (l: Record<string, string>[], e: string) => l.filter(x => x.estado === e).length;
    const revisar = (
      t: {
        faltaron: number;
        llegaron: number;
        minFalto: number;
        liberados: number;
        recuperados: number;
        minTarde: number;
        minPerdido: number;
      },
      a: typeof agenda,
    ) => {
      const hoy = a.filter(x => x.fecha_hora!.startsWith('2026-12-16'));
      expect([t.faltaron, t.llegaron, t.minFalto, t.liberados, t.recuperados, t.minTarde, t.minPerdido]).toEqual([
        de(hoy, 'no_asistio'),
        de(hoy, 'atendida'),
        30 * de(hoy, 'no_asistio'),
        de(a, 'cancelada'),
        0,
        0,
        0,
      ]);
    };
    revisar(c.total, agenda);
    for (const e of c.porEsp)
      revisar(
        e,
        agenda.filter(x => x.especialidad === e.k),
      );
    const dias = lista.map(x => dia('2026-12-16') - dia(x.fecha_ingreso!));
    expect(c.espera).toBe(Math.round(dias.reduce((a, n) => a + n, 0) / dias.length));
    expect(r.espera.largas).toBe(dias.filter(n => n > 42).length);
    expect(r.asistencia.sinConfirmar).toHaveLength(de(agenda, 'agendada'));
    expect([c.ejemplo, c.hayAntes, s.ofertas().length]).toEqual([false, false, 0]);
  });
  it('acorta los nombres de centro que comparten inicio', () => {
    expect(
      nombresCortos(['Centro Médico Aurora Providencia (ficticio)', 'Centro Médico Aurora Ñuñoa (ficticio)']),
    ).toEqual(['Providencia', 'Ñuñoa']);
    expect(nombresCortos(['Centro Norte', 'Centro Sur'])).toEqual(['Norte', 'Sur']);
    expect(nombresCortos(['Único (x)'])).toEqual(['Único']);
  });
});
