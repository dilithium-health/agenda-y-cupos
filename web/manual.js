// Agendar y mover a mano. Solo propone horarios que cumplen las reglas; el servidor vuelve a revisar al guardar.
const horas = (c, cupos = E.cupos) => horariosLibres(c, PROFESIONALES, E.citas, cupos, AHORA);
const conLista = () => cuposConLista(E.cupos, E.espera, E.citas, E.ofertas);
const chips = (l, attr, todas) =>
  l.length
    ? `<div class="horas">${(todas ? l : l.slice(0, 12))
        .map(h => `<button ${attr(h)}><b>${h.hora}</b>Box ${h.box}</button>`)
        .join('')}</div>${
        !todas && l.length > 12 ? `<button class="lk fch" data-mas-horas>Ver ${l.length - 12} más</button>` : ''
      }`
    : '<p>No hay horarios libres ese día.</p>';
const elegir = (g, l, sel, et) =>
  `<div class="campo"><span>${et}</span>` +
  `<div class="seg ch" role="group" aria-label="${et}">${l
    .map(([k, t]) => `<button id="${g}-${k}" data-${g}="${k}" aria-pressed="${k === sel}">${t}</button>`)
    .join('')}</div></div>`;

const campoDia = (g, ctx, sel, et) =>
  `<div class="campo"><span>${et}</span><div class="dias3">${segDias(g, sel)}${botonCal(ctx)}</div>${pliegue(ctx, sel)}</div>`;

// Mover: aparece dentro de la cita elegida, en lugar de sus acciones.
function vMover(c) {
  const f = V.mueve.fecha;
  const l = horas({ ...c, fecha: f }).filter(h => !(f === c.fecha && h.hora === c.hora && h.prof === c.prof));
  return (
    `<div class="manual">${campoDia('mdia', 'mueve', f, 'Nuevo horario')}${chips(
      l,
      h => `data-mover="${c.id}" data-a="${h.hora}" data-prof="${h.prof}" data-fecha="${f}"`,
      V.mueve.todas,
    )}` + `<button class="lk fch" data-no-mover>Volver sin mover</button></div>`
  );
}

// Agendar: código, qué necesita y cuándo.
/** "52", "052" y "PAC-0052" son la misma persona, salvo que ya exista un código escrito justo así. */
const codigo = t => {
  const n = String(t)
    .trim()
    .toUpperCase()
    .replace(/^PAC-?/, '');
  if (!/^\d{1,6}$/.test(n)) return '';
  return personas0().has('PAC-' + n) ? 'PAC-' + n : 'PAC-' + n.replace(/^0+(?=\d)/, '').padStart(3, '0');
};
function abrirNueva(esp, lista = false, pac = '') {
  V.cal = null;
  V.nueva = {
    pac,
    lista,
    prio: '',
    esp: esp || especialidades()[0],
    dur: 30,
    fecha: V.dia >= HOY && !cerrado(V.dia) ? V.dia : HOY,
    h: null,
    todas: false,
  };
  V.box = V.sel = null;
  V.resumen = false;
  pintar('#n-pac');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    q('.hoja').animate(
      [
        { transform: 'translateX(40px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
}
function quienEs(p) {
  if (!p) return V.nueva.pac.trim() ? 'Escribe solo los números del código.' : 'Solo el código, sin nombre ni RUT.';
  const c = E.citas.find(c => c.pac === p && pendiente(c) && falta(c) >= 0);
  const e = E.espera.find(x => x.pac === p && x.centro === V.centro && x.esp === V.nueva.esp);
  if (e)
    return `${p} ya espera ${e.esp}, en el lugar ${enEspera(e.esp, V.centro).indexOf(e) + 1}. Al agendar, sale de la lista.`;
  if (c) return `${p} tiene cita ${c.fecha === HOY ? 'hoy' : 'el ' + diaDe(c.fecha).c} a las ${c.hora}, ${c.esp}.`;
  return faltas(p) >= FALTAS_RIESGO
    ? `${p}, riesgo de inasistencia.`
    : personas0().has(p)
      ? p
      : `${p}, primera vez en la agenda.`;
}
const personas0 = () => new Set([...E.citas.map(c => c.pac), ...E.espera.map(p => p.pac), ...Object.keys(FALTAS)]);
/** Las horas canceladas a tiempo no se agendan a mano (R4): se dice cuáles son y dónde se ofrecen. */
function avisoReservados(l) {
  const h = [...new Set(l.map(k => k.hora))];
  const t = h.length > 1 ? h.slice(0, -1).join(', ') + ' y ' + h.at(-1) : h[0];
  return (
    `<p class="pista">${l.length > 1 ? `Hay ${l.length} cupos por ofrecer` : 'Hay 1 cupo por ofrecer'}, a las ${t}. ${l.length > 1 ? 'Son' : 'Es'} para la lista de espera.</p>` +
    `<button class="lk fch" data-cupo-ver="${l[0].id}">Ofrecer a la lista de espera</button>`
  );
}
/** Anotar en la lista: la fecha es la de hoy y la prioridad se elige siempre, nunca viene puesta. */
function cuerpoLista() {
  const n = V.nueva;
  const pac = codigo(n.pac);
  const ya = enEspera(n.esp, V.centro);
  const nuevo = { pac, prio: n.prio, desde: HOY };
  const esta = pac && ya.some(p => p.pac === pac);
  const c =
    pac &&
    E.citas.find(c => c.pac === pac && c.esp === n.esp && c.centro === V.centro && pendiente(c) && falta(c) >= 0);
  const lugar = ya.filter(p => ordenEspera(p, nuevo) < 0).length + 1;
  const listo = pac && n.prio && !esta && !c;
  return (
    `<p class="pista" aria-live="polite">${esc(
      !pac
        ? quienEs(pac)
        : esta
          ? `${pac} ya está en esta lista.`
          : c
            ? `${pac} ya tiene cita de ${n.esp}, ${c.fecha === HOY ? `hoy a las ${c.hora}` : cuando(c)}.`
            : personas0().has(pac)
              ? pac
              : `${pac}, primera vez aquí.`,
    )}</p>` +
    elegir(
      'nesp',
      especialidades().map(e => [e, e]),
      n.esp,
      'Especialidad',
    ) +
    elegir(
      'nprio',
      ['Alta', 'Media', 'Baja'].map(p => [p, p]),
      n.prio,
      'Prioridad clínica',
    ) +
    `<p class="pista">${listo ? `Entra hoy, en el lugar ${lugar} de ${ya.length + 1}.` : 'Entra con la fecha de hoy. A igual prioridad, va primero quien ingresó antes.'}</p>` +
    `<button class="boton si" id="anotar" data-anotar ${listo ? '' : 'disabled'}>${listo ? `Agregar a ${pac}` : 'Agregar'}</button>`
  );
}
async function anotar() {
  const n = V.nueva;
  const pac = codigo(n.pac);
  const r = await enviar(
    'espera',
    { pac, especialidad: n.esp, prioridad: n.prio, centro: V.centro, quien: V.quien },
    'POST',
    true,
  );
  if (!r) return;
  V.nueva = null;
  V.esp = r.esp;
  if (V.vista === 'espera') pintar('#anotar-l');
  else location.hash = 'espera';
  avisar(`${pac} quedó en la lista, en el lugar ${enEspera(r.esp, r.centro).findIndex(p => p.id === r.id) + 1}`);
}
function cuerpoNueva() {
  if (V.nueva.lista) return cuerpoLista();
  const n = V.nueva;
  const pac = codigo(n.pac);
  const l = horas({ id: -1, pac, fecha: n.fecha, dur: n.dur, esp: n.esp, centro: V.centro }, conLista());
  const reservados = conLista()
    .filter(k => !vencido(k) && k.centro === V.centro && k.esp === n.esp && k.fecha === n.fecha)
    .sort((a, b) => momento(a) - momento(b));
  if (n.h && !l.some(h => h.hora + '|' + h.prof === n.h)) n.h = null;
  return (
    `<p class="pista" aria-live="polite">${esc(quienEs(pac))}</p>${elegir(
      'nesp',
      especialidades().map(e => [e, e]),
      n.esp,
      'Especialidad',
    )}${elegir(
      'ndur',
      [
        ['30', '30 min'],
        ['60', '60 min'],
      ],
      String(n.dur),
      'Duración',
    )}${campoDia('ndia', 'nueva', n.fecha, 'Día')}` +
    `<div class="campo"><span>Horas disponibles</span>${chips(
      l,
      h =>
        `id="nh-${h.hora.replace(':', '')}-${h.prof}" data-nh="${h.hora}|${h.prof}" aria-pressed="${n.h === h.hora + '|' + h.prof}"`,
      n.todas,
    )}</div>` +
    (reservados.length ? `<div>${avisoReservados(reservados)}</div>` : '') +
    `<button class="boton si" id="agendar" data-agendar ${pac && n.h ? '' : 'disabled'}>${
      pac && n.h ? `Agendar a ${pac}, ${diaDe(n.fecha).c.toLowerCase()} a las ${n.h.slice(0, 5)}` : 'Agendar'
    }</button>` +
    '<button class="lk fch" data-a-lista>Ninguna le sirve, agregar a la lista de espera</button>'
  );
}
const vNueva = () =>
  `<div class="velo" data-cerrar></div><section class="hoja" role="dialog" aria-modal="true" aria-labelledby="t-hoja">` +
  `<header><div>` +
  `<h2 id="t-hoja" tabindex="-1">${V.nueva.lista ? 'Agregar a la lista de espera' : 'Agendar cita'}</h2><p>${CENTROS[V.centro]}</p></div>` +
  `<button class="cerrar" data-cerrar aria-label="Cerrar">${icono('M5 5l10 10M15 5L5 15', 20, 20, 1.8)}</button></header><div class="manual form">` +
  `<div class="campo"><label for="n-pac">Paciente</label>` +
  `<input id="n-pac" inputmode="numeric" placeholder="Código, por ejemplo 052" autocomplete="off" maxlength="10" value="${esc(V.nueva.pac)}"></div>` +
  `<div id="z-nueva">${cuerpoNueva()}</div></div></section>`;
const repintarNueva = foco => {
  $('z-nueva').innerHTML = cuerpoNueva();
  if (foco) $(foco)?.focus({ preventScroll: true });
};
async function agendar() {
  const n = V.nueva;
  const pac = codigo(n.pac);
  const [hora, profesional] = n.h.split('|');
  const r = await enviar('citas', { pac, fecha: n.fecha, hora, duracion: n.dur, profesional, quien: V.quien });
  if (!r) return;
  Object.assign(V, { nueva: null, dia: r.fecha, box: String(r.box), sel: r.id, asis: 0 });
  pintar('#f' + r.id);
  q('.hoja .abierta')?.scrollIntoView({ block: 'center' });
  avisar(`${pac} quedó ${r.fecha === HOY ? 'hoy' : 'el ' + diaDe(r.fecha).c} a las ${r.hora}, box ${r.box}`);
}
document.addEventListener('input', ev => {
  if (ev.target.id === 'n-pac') {
    V.nueva.pac = ev.target.value;
    repintarNueva();
  }
});
/** Atiende los botones de este archivo. Devuelve si el clic era suyo. */
function clicManual(b, d) {
  const n = V.nueva;
  if ('nueva' in d) {
    if (d.dia) V.dia = d.dia;
    abrirNueva(d.nueva);
  } else if ('enLista' in d) abrirNueva(d.enLista, true);
  else if ('aLista' in d) abrirNueva(n.esp, true, n.pac);
  else if (d.nprio) {
    n.prio = d.nprio;
    repintarNueva(b.id);
  } else if ('anotar' in d) anotar();
  else if ('mueve' in d) {
    V.cal = null;
    V.mueve = { id: +d.mueve, fecha: V.dia < HOY ? HOY : V.dia, todas: false };
    pintar('#f' + d.mueve);
    q('.hoja .abierta')?.scrollIntoView({ block: 'nearest' });
  } else if ('noMover' in d) {
    const id = V.mueve.id;
    V.mueve = null;
    pintar('#f' + id);
  } else if (d.mdia) {
    V.cal = null;
    V.mueve.fecha = d.mdia;
    pintar('#' + b.id);
  } else if ('masHoras' in d) {
    (n || V.mueve).todas = true;
    if (n) repintarNueva();
    else pintar('#f' + V.mueve.id);
  } else if (d.nesp) {
    n.esp = d.nesp;
    repintarNueva(b.id);
  } else if (d.ndur) {
    n.dur = +d.ndur;
    repintarNueva(b.id);
  } else if (d.ndia) {
    V.cal = null;
    n.fecha = d.ndia;
    repintarNueva(b.id);
  } else if (d.nh) {
    n.h = d.nh;
    repintarNueva(b.id);
  } else if ('agendar' in d) agendar();
  else return false;
  return true;
}
