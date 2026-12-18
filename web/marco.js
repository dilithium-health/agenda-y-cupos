// El marco de la aplicación: la portada, el menú, quién registra, la hora y la cabecera de cada pantalla.
// ───────── Acceso ─────────
function vAcceso() {
  return (
    `<main class="acceso"><canvas id="anillo" aria-hidden="true"></canvas>` +
    `<section>${titulos()}<h1 class="solo-voz">Dilithium Health</h1>` +
    `<button class="entrar" id="entrar" data-ir="panel">Ingresar</button></section><footer>` +
    `<span>Prototipo con datos ficticios</span></footer></main>`
  );
}

// ───────── Secretaría ─────────
const MENU = {
  sec: {
    Hoy: { panel: ['Panel', 'casa'], citas: ['Citas', 'lista'], hoy: ['Boxes', 'boxes'] },
    Cupos: { cupos: ['Ofrecer', 'cupos'], espera: ['Lista de espera', 'fila'], registro: ['Registro', 'registro'] },
    Personas: { pacientes: ['Pacientes', 'persona'], recordar: ['Recordatorios', 'mensaje'] },
  },
  jef: {
    Centro: { jefa: ['Resumen', 'barras'] },
    Indicadores: {
      jhoras: ['Horas', 'reloj'],
      jcupos: ['Cupos', 'cupos'],
      jasis: ['Asistencia', 'persona'],
      jespera: ['Lista de espera', 'fila'],
    },
    Detalle: { jesp: ['Especialidades', 'boxes'], ofertas: ['Historial', 'registro'] },
  },
};
const ic = (d, n = 20) => icono(d, n, 24, 1.8);
const esJefa = v => Object.values(MENU.jef).some(o => Object.hasOwn(o, v)) || v === 'informe';
const DIB = {
  check: 'M5 12.500l4.500 4.500L19 7.500',
  cruz: 'M7 7l10 10M17 7L7 17',
  vuelta: 'M5 12a7.500 7.500 0 1 0 2.200-5.300L5 9M5 4.500V9h4.500',
  alerta: 'M12 4.500l8.500 15h-17zM12 10.500v4M12 17h.01',
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500v5l3.500 2',
  mensaje:
    'M6 5h12a2 2 0 0 1 2 2v7.500a2 2 0 0 1-2 2h-6.500L7.500 20v-3.500H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8.500 9.500h7M8.500 12.500h4',
  lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  fila: 'M5 5h14M5 10h10M5 15h7M5 20h4',
  persona: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 21c.7-4 3.600-6 7.500-6s6.800 2 7.500 6',
  casa: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  barras: 'M5 20V10M12 20V4M19 20v-7',
  bajar: 'M12 4v11M7 10.500l5 5 5-5M5 20h14',
  boxes: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  cupos: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8 3v5M16 3v5M12 11v6M9 14h6',
  campana: 'M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4',
  registro: 'M6 3h9l4 4v14H6zM9.500 12h6M9.500 16h6',
  lupa: 'M15.500 15.500L20 20M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13z',
};
// Equipo (inventado): cada oferta queda a nombre de quien está en turno.
const EQUIPO = [
  ['Secretaria 1', 0, '08:00', '14:00'],
  ['Secretaria 2', 0, '11:00', '17:00'],
  ['Secretaria 3', 1, '08:00', '14:00'],
  ['Secretaria 4', 1, '11:00', '17:00'],
].map(([id, n, de, a], i) => ({
  id,
  ini: 'S' + (i + 1),
  get centro() {
    return Object.keys(CENTROS)[n];
  },
  de,
  a,
}));
function turno(p) {
  const m = AHORA - dia(HOY) * 1440;
  return m < enMin(p.de)
    ? [`Entra a las ${p.de}`, '']
    : m >= enMin(p.a)
      ? ['Terminó su turno', '']
      : [`En turno hasta las ${p.a}`, 'on'];
}
function persona(j) {
  if (j)
    return '<div class="yo2"><div class="tarj fijo"><i>JC</i><span><b>Jefa del centro</b>Ambos centros</span></div></div>';
  const y = EQUIPO.find(p => p.id === V.quien);
  const hechas = E.ofertas.filter(o => o.quien === y.id && !o.anulada);
  const rec = hechas.filter(o => o.resp === 'Aceptó').length;
  const hoy = hechas.length
    ? `${plural(hechas.length, 'llamada', 'llamadas')}, ${plural(rec, 'cupo', 'cupos')}`
    : 'Sin llamadas hoy';
  const cara = p => `<i class="${turno(p)[1]}">${p.ini}</i>`;
  return (
    `<div class="yo2 ${V.equipo ? 'abre' : ''}"><div class="equipo" id="equipo" ${V.equipo ? '' : 'inert'}>` +
    `<div>${EQUIPO.filter(p => p !== y && p.centro === y.centro)
      .map(
        p =>
          `<button id="eq-${p.ini}" data-quien="${p.id}">${cara(p)}<span>` +
          `<b>${p.id}</b>${turno(p)[1] ? CENTROS[p.centro] : turno(p)[0]}</span></button>`,
      )
      .join('')}</div></div>` +
    `<button class="tarj" id="yo" data-equipo aria-expanded="${!!V.equipo}" aria-controls="equipo" aria-label="${y.id}, cambiar de secretaria">${cara(y)}` +
    `<span><b>${y.id}</b>${V.equipo ? hoy : CENTROS[y.centro]}</span>${ic('M7 14l5-5 5 5', 16)}</button></div>`
  );
}
// En celular la barra muestra lo de cada hora; el resto está en Más.
const OTRAS = ['espera', 'registro', 'pacientes', 'recordar', 'jespera', 'jesp', 'ofertas'];
function abrirOtras(si) {
  const r = q('.riel');
  if (!r || !$('otras')) return;
  r.classList.toggle('ver-otras', si);
  $('hoja-otras').inert = !si;
  $('otras').setAttribute('aria-expanded', si);
}
// Conexión con el servidor. El estado vive en <body>, así no se pierde al redibujar.
const LED =
  '<span class="led" title="Conexión con el servidor"><i></i><span class="con">En línea</span><span class="sin">Sin conexión</span></span>';
/** Avanzar y +30 min, junto a la hora. A las 17:00 termina la jornada y se apagan. */
const controlesHora = () => {
  const fin = !E.corre && AHORA % 1440 >= JORNADA.hasta;
  return fin
    ? '<span class="fin-j">Jornada terminada</span><button class="pausa1" id="reinicio" data-reinicio>Reiniciar</button>'
    : `<button class="pausa1" id="pausa" data-pausa aria-pressed="${E.corre}">${E.corre ? 'Pausar' : 'Avanzar'}</button>` +
        `<button class="pausa1" id="mas30" data-mas30>+30 min</button>`;
};
const AYUDA_HORA =
  'Hora de la demo. Parte el 16-12-2026 a las 12:00, la fecha de referencia del paquete. Puedes adelantarla hasta las 17:00.';
const horaViva = () =>
  `<div class="ahora" title="${AYUDA_HORA}">${LED}<time><span>` +
  `<i>${mayus(fechaDe(HOY, { weekday: 'short' }).replace('.', ''))} </i>${+HOY.slice(8)} ${fechaDe(HOY, {
    month: 'short',
  }).replace('.', '')}</span>` +
  `<b data-reloj>${reloj()}</b></time><span class="ctl-h" id="ctl-h">${controlesHora()}</span></div>`;
function menu() {
  const j = esJefa(V.vista);
  return (
    `<aside class="riel"><nav aria-label="Secciones">${Object.entries(MENU[j ? 'jef' : 'sec'])
      .map(
        ([g, o]) =>
          `<div><p>${g}</p>${Object.entries(o)
            .map(
              ([k, [t, i]]) =>
                `<button id="v-${k}" data-ir="${k}" ${k === V.vista ? 'aria-current="page"' : ''}>${ic(DIB[i], 18)}` +
                `<span>${t}</span></button>`,
            )
            .join('')}</div>`,
      )
      .join('')}` +
    `<button id="otras" data-otras aria-expanded="false" aria-controls="hoja-otras" class="${
      OTRAS.includes(V.vista) ? 'aqui' : ''
    }">${ic('M5 12h.01M12 12h.01M19 12h.01', 18)}<span>Más</span></button></nav>` +
    `<div class="otras" id="hoja-otras" inert>${Object.values(MENU[j ? 'jef' : 'sec'])
      .flatMap(o => Object.entries(o))
      .filter(([k]) => OTRAS.includes(k))
      .map(
        ([k, [t, i]]) =>
          `<button data-ir="${k}" ${k === V.vista ? 'aria-current="page"' : ''}>${ic(DIB[i], 18)}${t}</button>`,
      )
      .join('')}</div>${persona(j)}</aside>` +
    `<header class="sup"><div class="lado"><div class="seg area-s" role="group" aria-label="Área">` +
    `<button id="sw-sec" data-ir="${j ? V.ultima || 'panel' : V.vista}" aria-pressed="${!j}">Secretaría</button>` +
    `<button id="sw-jef" data-ir="jefa" aria-pressed="${j}">Jefatura</button></div>` +
    (j
      ? `</div>${horaViva()}<div class="lado der">${centrosJefa()}`
      : `<div class="buscar">${LUPA}<input id="buscar" type="search" placeholder="${
          innerWidth <= 640 ? 'Buscar' : 'Paciente o profesional'
        }" aria-label="Buscar paciente o profesional" autocomplete="off"><div id="hallazgos"></div></div></div>${horaViva()}` +
        `<div class="lado der">${centros()}${campana()}`) +
    `<button class="redondo salir2" id="salir" data-ir="inicio" aria-label="Salir" title="Salir">${ic(
      'M14 7l5 5-5 5M19 12H9M10 4H5v16h5',
      16,
    )}</button></div></header>`
  );
}
const TITULO = {
  panel: 'Hoy',
  hoy: 'Boxes',
  citas: 'Citas',
  espera: 'Lista de espera',
  pacientes: 'Pacientes',
  cupos: 'Ofrecer cupo',
  recordar: 'Recordatorios',
  registro: 'Registro de ofertas',
  jefa: 'Resumen',
  jhoras: 'Horas perdidas',
  jcupos: 'Cupos',
  jasis: 'Asistencia',
  jespera: 'Lista de espera',
  jesp: 'Especialidades',
  informe: 'Informe',
  ofertas: 'Historial de ofertas',
};
const centros = () =>
  `<div class="seg" role="group" aria-label="Centro">${Object.entries(CENTROS)
    .map(([k, t]) => `<button id="ce-${k}" data-centro="${k}" aria-pressed="${k === V.centro}">${t}</button>`)
    .join('')}</div>`;
const cabecera = () =>
  `<header class="titular">` +
  `<h1>${TITULO[V.vista]}</h1>${
    esJefa(V.vista)
      ? `<p>${V.vista === 'ofertas' ? 'Ambos centros' : periodoTxt()}</p>`
      : `<p>${['hoy', 'citas'].includes(V.vista) ? diaDe(V.dia).l : diaDe(HOY).l}${
          V.vista === 'citas' && V.prof
            ? (p =>
                `. ${p.esp}, ${p.id}, box ${[...new Set(vigentes(c => c.prof === p.id).map(c => c.box))].join(' y ') || p.box}`)(
                PROFESIONALES.find(p => p.id === V.prof),
              )
            : ''
        }</p>`
  }</header>`;
const seccion = t => `<header class="sec2"><h2>${t}</h2></header>`;
const tecla = (k, t, d, si) =>
  `<button class="boton ${si ? 'si' : ''}" ${d} data-tecla="${k.toLowerCase()}" title="Tecla ${k}">${t}</button>`;
const ACCION = {
  confirmada: ['Confirmar', 'C'],
  llego: ['Llegó', 'L'],
  atendida: ['Marcar atendida', 'T'],
  no_asistio: ['No asistió', 'F'],
  cancelada: ['Cancelar cita', 'X'],
};
// "No asistió" se ofrece solo cuando la hora ya pasó; "Llegó" y "Atendida", solo el día de la cita.
const acciones = c =>
  CAMBIOS[c.estado]
    .filter(e => !antesDeSuHora(c, e, AHORA) && !antesDeSuDia(c, e, AHORA))
    .sort(
      (a, b) =>
        ['confirmada', 'llego', 'atendida', 'no_asistio', 'cancelada'].indexOf(a) -
        ['confirmada', 'llego', 'atendida', 'no_asistio', 'cancelada'].indexOf(b),
    );
