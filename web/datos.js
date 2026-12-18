// Conexión con la API. La pantalla nunca decide: pide la acción y vuelve a leer lo guardado.
const {
  ESTADOS,
  CAMBIOS,
  VENTANA_RIESGO,
  FALTAS_RIESGO,
  enMin,
  dia,
  momento,
  ocupa,
  seCruzan,
  puedeCambiar,
  camino,
  antesDeSuDia,
  antesDeSuHora,
  desdeCuando,
  muyLejos,
  JORNADA,
  liberaCupo,
  boxOcupado,
  faltasRecientes,
  ordenEspera,
  filaPara,
  horariosLibres,
  cuposConLista,
  cerrado,
  cuandoAvisar,
  textoAviso,
  sugerir,
} = Reglas;
let HOY = '';
let AHORA = 0;
let DIAS = [];
let CENTROS = {};
let PROFESIONALES = [];
let FALTAS = {};
let FONOS = {};
const E = {
  enCurso: [],
  citas: [],
  espera: [],
  ofertas: [],
  cupos: [],
  eventos: [],
  resumen: null,
  corre: false,
  correcciones: [],
  avisos: { activo: false, horas: 2, enviados: [] },
};
const hhmm = m => {
  const x = ((m % 1440) + 1440) % 1440;
  return String((x / 60) | 0).padStart(2, 0) + ':' + String(x % 60).padStart(2, 0);
};
const FORMATOS = {};
const fechaDe = (f, o) =>
  (FORMATOS[JSON.stringify(o)] ??= new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', ...o })).format(
    new Date(f + 'T00:00:00Z'),
  );
const mayus = t => t[0].toUpperCase() + t.slice(1);

/** Nombre corto y largo de un día cualquiera. Si es de otro mes, el corto lo dice. */
const unDia = f => ({
  f,
  c:
    f === HOY
      ? 'Hoy'
      : mayus(fechaDe(f, { weekday: 'short' }).replace('.', '')) +
        ' ' +
        +f.slice(8) +
        (f.slice(0, 7) === HOY.slice(0, 7) ? '' : ' ' + fechaDe(f, { month: 'short' }).replace('.', '')),
  l:
    mayus(fechaDe(f, { weekday: 'long' })) +
    ' ' +
    fechaDe(f, { day: 'numeric', month: 'long', ...(f.slice(0, 4) !== HOY.slice(0, 4) && { year: 'numeric' }) }),
});
function aplicar(x) {
  AHORA = x.ahora;
  HOY = new Date(Math.floor(AHORA / 1440) * 864e5).toISOString().slice(0, 10);
  // Sin prototipo: un código de los datos nunca se confunde con una propiedad interna de JavaScript.
  const mapa = o => Object.assign(Object.create(null), o);
  CENTROS = mapa(Object.fromEntries(x.centros.map(c => [c.id, c.nombre])));
  PROFESIONALES = x.profesionales;
  FALTAS = mapa(x.faltas);
  FONOS = mapa(x.telefonos);
  DIAS = [...new Set([HOY, ...x.citas.map(c => c.fecha)])].sort().map(unDia);
  // `fue` dice el día además de la hora: "Hoy 10:15" o "Mar 15, 16:40".
  const conHora = o => {
    if (!o) return o;
    const f = new Date(Math.floor(o.momento / 1440) * 864e5).toISOString().slice(0, 10);
    const hora = hhmm(o.momento);
    return { ...o, hora, fecha: f, fue: f === HOY ? 'Hoy ' + hora : `${unDia(f).c}, ${hora}` };
  };
  Object.assign(E, {
    citas: x.citas,
    espera: x.espera,
    cupos: x.cupos,
    resumen: x.resumen,
    corre: x.corre,
    avisos: x.avisos,
    correcciones: x.correcciones.map(conHora),
    eventos: x.eventos.map(conHora),
    norma: x.norma,
    asistencias: x.asistencias,
    enCurso: x.enCurso.map(conHora),
    ofertas: x.ofertas.map(o => ({ ...conHora(o), anulada: conHora(o.anulada) })),
  });
}
/** ¿Hay días anteriores registrados? Sin ellos, Jefatura muestra solo hoy: no se compara con lo que no existe. */
const conPasado = () => E.citas.some(c => c.fecha < HOY);
let firma = '';
let pedido = null;
/** Lee el estado. Devuelve si cambió algo más que la hora. */
async function cargar(sola = false) {
  const r = await fetch('/api/estado' + (sola ? '?sondeo=1' : ''));
  if (!r.ok) throw new Error('sin datos');
  const { ahora, ...resto } = await r.json();
  const nueva = JSON.stringify(resto);
  const cambio = nueva !== firma;
  firma = nueva;
  aplicar({ ahora, ...resto });
  return cambio;
}
/** Pide una acción. Si una regla la impide, muestra el motivo y la pantalla queda al día. `conserva` no redibuja, para no perder lo escrito. */
async function enviar(ruta, cuerpo, metodo = 'POST', conserva = false) {
  try {
    const r = await fetch('/api/' + ruta, {
      method: metodo,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const j = await r.json();
    await cargar();
    if (r.ok) return j;
    if (!conserva) pintar();
    avisar(j.error);
  } catch {
    avisar('Sin conexión con el servidor. No se guardó.');
  }
  return null;
}
// Otra secretaria cambió algo, o avanzó el reloj.
// El navegador permite unas 6 conexiones por sitio y esta queda abierta: solo la usa la pestaña que se está mirando.
function escuchar() {
  let f = null;
  let corte = null;
  let sondeo = null;
  const poner = () => {
    pedido ??= setTimeout(async () => {
      pedido = null;
      try {
        alCambiar(await cargar());
      } catch {}
    }, 60);
  };
  const enLinea = () => {
    clearTimeout(corte);
    corte = null;
    $('red').classList.remove('ver');
    document.body.classList.remove('sin-red');
  };
  // Sin conexión, la pantalla lo dice: datos viejos que parecen nuevos son peor que no tener datos.
  const sinRed = () => {
    $('red').innerHTML = `<i></i><b>Sin conexión</b> Datos de las ${hhmm(AHORA)}`;
    $('red').classList.add('ver');
    document.body.classList.add('sin-red');
  };
  const abrirCanal = () => {
    if (f || document.hidden) return;
    f = new EventSource('/api/cambios');
    f.onerror = () => {
      // El servidor no dio el canal (por ejemplo, hay demasiadas pantallas abiertas): se consulta cada 5 s y se vuelve a pedir. 2 es CLOSED.
      if (f?.readyState === 2) {
        f.close();
        f = null;
        sondeo ??= setTimeout(() => {
          sondeo = null;
          cargar(true)
            .then(c => {
              enLinea();
              alCambiar(c);
            }, sinRed)
            .finally(abrirCanal);
        }, 5000);
        return;
      }
      corte ??= setTimeout(sinRed, 2500);
    };
    f.addEventListener('listo', () => {
      enLinea();
      poner();
    });
    f.addEventListener('cambio', poner);
  };
  const cerrarCanal = () => {
    clearTimeout(corte);
    corte = null;
    clearTimeout(sondeo);
    sondeo = null;
    f?.close();
    f = null;
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? cerrarCanal() : abrirCanal()));
  addEventListener('pagehide', cerrarCanal);
  addEventListener('pageshow', abrirCanal);
  abrirCanal();
}
