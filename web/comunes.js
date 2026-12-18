// Lo que usan todas las pantallas: atajos, el estado de lo que se está viendo y cómo se nombran fechas, horas y personas.
// Las decisiones viven en reglas.js; aquí solo se muestran y se piden.
const $ = id => document.getElementById(id);
const q = s => document.querySelector(s);
const qq = s => [...document.querySelectorAll(s)];
const V = {
  vista: 'inicio',
  per: Object.hasOwn(PERIODO, localStorage.periodo) ? localStorage.periodo : 'semana',
  dia: '',
  centro: '',
  box: null,
  sel: null,
  cupo: null,
  asis: 0,
  hora: null,
  fcita: 'todas',
  prof: '',
  esp: null,
  pac: null,
  busca: '',
  listo: null,
  todas: false,
  abre: {},
  quien: localStorage.quien || 'Secretaria 1',
};
let tAviso;

const cita = id => E.citas.find(c => c.id === id);
const cupoId = id => E.cupos.find(k => k.id === id);
const cupoDe = id => E.cupos.find(k => k.cita === id);
const vencido = k => !k.tomado && momento(k) <= AHORA;
const abiertos = centro => E.cupos.filter(k => !k.tomado && !vencido(k) && (!centro || k.centro === centro));
const fila = k => filaPara(k, E.espera, E.citas, E.ofertas, E.cupos);
const pendiente = c => ['agendada', 'confirmada'].includes(c.estado);
const tarde = c => pendiente(c) && momento(c) < AHORA;
const faltas = pac => faltasRecientes(FALTAS[pac] || [], HOY);
const riesgo = c => faltas(c.pac) >= FALTAS_RIESGO;
const falta = c => momento(c) - AHORA;
const diasEspera = f => dia(HOY) - dia(f);
const diaDe = f => DIAS.find(d => d.f === f) || unDia(f);
const cuando = c => (c.fecha === HOY ? '' : diaDe(c.fecha).c + ', ') + c.hora;
const enCuanto = c => {
  const m = falta(c);
  return c.fecha !== HOY ? diaDe(c.fecha).c : m < 120 ? `en ${m} min` : `en ${Math.floor(m / 60)} h`;
};
const reloj = () => hhmm(AHORA);
const num = p => p.replace('PAC-', '');
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const esc = t => String(t).replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
const icono = (d, n = 24, v = 34, g = 2) =>
  `<svg width="${n}" height="${n}" viewBox="0 0 ${v} ${v}" fill="none" stroke="currentColor" stroke-width="${g}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="${d}"/></svg>`;
const LUPA = icono('M12.500 12.500L17 17M8.500 14a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11z', 18, 20, 1.7);

/** Una celda del archivo: entre comillas, y sin que la planilla la tome por una fórmula. */
const celda = x =>
  `"${String(x)
    .replace(/^[=+\-@\t\r]/, "'$&")
    .replaceAll('"', '""')}"`;

/** El registro completo, también lo anulado, con cuándo y quién. */
const csvOfertas = () =>
  [
    // prettier-ignore
    ['cupo', 'fecha', 'paciente', 'respuesta', 'registrada el', 'hora', 'registro', 'anulada el', 'hora de anulación', 'anuló'],
    ...E.ofertas.map(o => {
      const k = cupoId(o.cupo);
      const x = o.anulada;
      return [
        `${k.esp} ${k.hora}`,
        k.fecha,
        o.pac,
        o.resp,
        o.fecha,
        o.hora,
        o.quien,
        ...(x ? [x.fecha, x.hora, x.quien] : ['', '', '']),
      ];
    }),
  ]
    .map(f => f.map(celda).join(';'))
    .join('\n');
