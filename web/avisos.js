// Recordatorios: las llamadas que hace la secretaria y los WhatsApp programados (simulados).
const avisoDe = c => E.avisos.enviados.find(a => a.cita === c.id && a.inicio === momento(c) && a.pac === c.pac);
const enDia = f => fechaDe(f, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const textoPara = c => textoAviso(c, CENTROS[c.centro]);
const sale = c => Math.max(AHORA, cuandoAvisar(c, E.avisos.horas));
const fechaMin = m => new Date(Math.floor(m / 1440) * 864e5).toISOString().slice(0, 10);
const diaHora = m => `${diaDe(fechaMin(m)).c}, ${hhmm(m)}`;
/** La situación del recordatorio de una cita: [orden, texto, color]. */
function situacion(c) {
  const a = avisoDe(c);
  if (a) return ['enviado', `Simulado, ${hhmm(a.momento)}`, 'llego'];
  if (falta(c) < 60) return ['tarde', 'Solo a mano', ''];
  return E.avisos.activo ? ['prog', 'Programado', 'confirmada'] : ['prog', 'En pausa', ''];
}
const estadoAviso = c => {
  const [k, t] = situacion(c);
  return k === 'prog'
    ? E.avisos.activo
      ? `WhatsApp ${diaHora(sale(c)).toLowerCase()}`
      : ''
    : k === 'enviado'
      ? `WhatsApp, ${hhmm(avisoDe(c).momento)}`
      : t;
};

const FPROG = {
  todos: ['Todos', () => true],
  prog: ['Programados', k => k === 'prog'],
  enviado: ['Ya salieron', k => k === 'enviado'],
};
function filasProg() {
  const l = E.citas
    .filter(c => c.centro === V.centro && ((pendiente(c) && falta(c) > 0) || avisoDe(c)))
    .map(c => ({ c, s: situacion(c), m: avisoDe(c)?.momento ?? sale(c) }))
    .filter(x => FPROG[V.fprog || 'todos'][1](x.s[0]))
    .sort((a, b) => a.m - b.m || momento(a.c) - momento(b.c));
  const n = V.todas ? l.length : 10;
  if (!l.length) return '<div class="sin"><p>No hay recordatorios en este grupo.</p></div>';
  const fila1 = ({ c, s, m }) => {
    const ab = V.av === c.id;
    const min = momento(c) - m;
    const antes = min < 60 ? `${min} min` : `${String(Math.round(min / 6) / 10).replace('.', ',')} h`;
    const ok = elegible(c);
    return (
      `<tr class="${ab ? 'abierta' : ''}"><td><label class="marca">` +
      `<input type="checkbox" data-elige="${c.id}" ${ok ? '' : 'disabled'} ${
        ok && ELEGIDAS.has(c.id) ? 'checked' : ''
      } aria-label="Elegir a ${c.pac}"></label><button class="lk" id="av-${c.id}" data-av="${c.id}" aria-expanded="${ab}">${c.pac}</button></td>` +
      `<td>${c.esp}</td><td>${diaDe(c.fecha).c}, ${c.hora}</td><td>` +
      `<b>${s[0] === 'tarde' ? '–' : diaHora(m)}</b>${
        ['prog', 'enviado'].includes(s[0]) ? `<span>${antes} antes</span>` : ''
      }</td><td>` +
      `<em class="pl ${s[2]}">${s[1]}</em></td></tr>${ab ? `<tr class="det"><td colspan="5">${detalleAviso(c)}</td></tr>` : ''}`
    );
  };
  return (
    `<table><thead><tr><th><label class="marca">` +
    `<input type="checkbox" id="elige-todas" aria-label="Elegir a todos los de esta lista"></label>Paciente</th><th>Especialidad</th><th>Su cita</th>` +
    `<th>Sale</th><th>Estado</th></tr></thead>` +
    `<tbody>${l.slice(0, n).map(fila1).join('')}</tbody></table>${
      l.length > n ? `<button class="mas" data-todas>Ver los ${l.length} recordatorios</button>` : ''
    }`
  );
}
// Envío a mano: se marcan personas y aparece la barra con el botón.
const ELEGIDAS = new Set();
const elegible = c => pendiente(c) && falta(c) > 0 && !avisoDe(c);
const listaProg = () =>
  E.citas.filter(
    c =>
      c.centro === V.centro &&
      ((pendiente(c) && falta(c) > 0) || avisoDe(c)) &&
      FPROG[V.fprog || 'todos'][1](situacion(c)[0]),
  );
/** Deja la barra y la casilla general de acuerdo con lo marcado. */
function ponerBarra() {
  const e = $('barra-w');
  if (!e) return;
  for (const id of ELEGIDAS) {
    const c = cita(id);
    if (!c || !elegible(c) || c.centro !== V.centro) ELEGIDAS.delete(id);
  }
  const n = ELEGIDAS.size;
  const t = $('elige-todas');
  const l = listaProg().filter(elegible);
  const k = l.filter(c => ELEGIDAS.has(c.id)).length;
  if (t) {
    t.checked = !!k && k === l.length;
    t.indeterminate = k > 0 && k < l.length;
    t.disabled = !l.length;
  }
  e.classList.toggle('ver', n > 0);
  e.inert = !n;
  if (n) {
    $('barra-n').textContent = plural(n, 'elegido', 'elegidos');
    const b = $('enviar-w');
    delete b.dataset.ok;
    b.textContent = `Enviar ahora a ${n}`;
  }
}
document.addEventListener('change', ev => {
  const d = ev.target.dataset;
  if (d.elige) ELEGIDAS[ev.target.checked ? 'add' : 'delete'](+d.elige);
  else if (ev.target.id === 'elige-todas') {
    for (const c of listaProg().filter(elegible)) ELEGIDAS[ev.target.checked ? 'add' : 'delete'](c.id);
    qq('[data-elige]:not(:disabled)').forEach(x => (x.checked = ELEGIDAS.has(+x.dataset.elige)));
  } else return;
  ponerBarra();
});
async function enviarElegidos(b) {
  if (!('ok' in b.dataset)) {
    b.dataset.ok = '';
    b.textContent = `Confirmar envío a ${ELEGIDAS.size}`;
    return;
  }
  b.disabled = true;
  const r = await enviar('avisos/envio', { citas: [...ELEGIDAS], quien: V.quien }, 'POST', true);
  b.disabled = false;
  if (!r) return ponerBarra();
  ELEGIDAS.clear();
  pintar('#aviso');
  avisar(
    `${plural(r.enviados.length, 'recordatorio registrado', 'recordatorios registrados')}, en modo simulado${
      r.saltados.length
        ? `. ${r.saltados[0].pac}: ${r.saltados[0].motivo}${r.saltados.length > 1 ? `, y ${r.saltados.length - 1} más` : ''}`
        : ''
    }`,
  );
}
/** Al tocar a una persona se lee lo que recibió o recibirá. */
function detalleAviso(c) {
  const a = avisoDe(c);
  return (
    `<div class="lee"><span>${a ? `Mensaje de las ${hhmm(a.momento)}, simulado` : 'Lo que recibirá'}</span>` +
    `<blockquote>${esc(a?.texto || textoPara(c))}</blockquote><button class="lk fch" data-ficha="${c.pac}">Ver ficha</button></div>`
  );
}
function vWhatsapp() {
  const { activo, horas } = E.avisos;
  return (
    `<section class="f auto"><header><div><b>WhatsApp automático</b>` +
    `<p>${activo ? 'Encendido. Modo simulado: no se envía ningún mensaje real.' : 'Apagado. Nada saldrá hasta que lo enciendas.'}</p></div>` +
    `<button class="llave" id="aviso" role="switch" aria-checked="${activo}" aria-label="WhatsApp automático" data-aviso-activo>` +
    `<i></i></button></header>` +
    `<div class="linea-h"><span>Avisar a cada paciente</span>${segm(
      'ahoras',
      [
        ['2', '2 horas'],
        ['4', '4 horas'],
        ['24', '24 horas'],
      ],
      String(horas),
      'Cuánto antes de su cita',
    )}<span>antes de su cita</span></div></section>` +
    `<div class="herr">${isla(
      'fprog',
      Object.entries(FPROG).map(([k, [t]]) => [k, t]),
      V.fprog || 'todos',
      'Estado del recordatorio',
    )}</div>` +
    `<section class="f tb prog" id="z-prog">${filasProg()}</section>` +
    `<div class="barra-w" id="barra-w" role="region" aria-label="Envío a los elegidos" inert><span id="barra-n"></span>` +
    `<button class="lk3" data-elige-nada>Quitar selección</button><button class="boton si" id="enviar-w" data-enviar-w>Enviar ahora</button></div>`
  );
}
const vLlamadas = () => {
  const l = porRecordar();
  const n = V.todas ? l.length : 8;
  return `<ul class="llamar">${
    l
      .slice(0, n)
      .map(
        c =>
          `<li><div><b>${c.pac}</b><span class="${riesgo(c) ? 'am' : ''}">${riesgo(c) ? `Faltó ${faltas(c.pac)} veces` : c.esp}</span></div>` +
          `<div class="tel">` +
          `<button class="lk" data-ficha="${c.pac}">${fono(c.pac) || 'Ver ficha'}</button><span>${estadoAviso(c)}</span></div>` +
          `<span>${diaDe(c.fecha).c}, ${c.hora}</span><div class="hacer">` +
          `<button class="mini" data-id="${c.id}" data-estado="cancelada" aria-label="${c.pac} canceló">Canceló</button>` +
          `<button class="mini si" data-id="${c.id}" data-estado="confirmada" aria-label="${c.pac} confirmó">Confirmó</button></div></li>`,
      )
      .join('') || '<li class="vacio">No quedan citas por confirmar.</li>'
  }</ul>${l.length > n ? `<button class="mas" data-todas>Ver ${l.length - n} más</button>` : ''}`;
};
function vRecordar() {
  const w = V.rec === 'wsp';
  return (
    `<main class="pagina medio">${cabecera()}` +
    `<div class="herr">${segm(
      'rec',
      [
        ['llamar', 'Por llamar'],
        ['wsp', 'WhatsApp'],
      ],
      w ? 'wsp' : 'llamar',
      'Tipo de recordatorio',
    )}</div>${w ? vWhatsapp() : vLlamadas()}</main>`
  );
}
async function guardarAvisos(cambio, foco, t) {
  const { activo, horas } = E.avisos;
  const r = await enviar('avisos', { activo, horas, ...cambio }, 'PUT', true);
  if (!r) return;
  pintar(foco);
  if (t) avisar(t);
}
function clicAvisos(b, d) {
  if ('enviarW' in d) enviarElegidos(b);
  else if ('eligeNada' in d) {
    ELEGIDAS.clear();
    qq('[data-elige]').forEach(x => (x.checked = false));
    ponerBarra();
  } else if (d.av) {
    V.av = V.av === +d.av ? null : +d.av;
    pintar('#av-' + d.av);
    q('.det')?.scrollIntoView({ block: 'nearest', behavior: quieto.matches ? 'auto' : 'smooth' });
  } else if (d.rec) {
    V.rec = d.rec;
    V.todas = false;
    V.av = null;
    pintar('#rec-' + d.rec);
  } else if ('avisoActivo' in d)
    guardarAvisos(
      { activo: !E.avisos.activo },
      '#aviso',
      E.avisos.activo ? 'WhatsApp automático apagado' : 'WhatsApp automático encendido, en modo simulado',
    );
  else if (d.ahoras) guardarAvisos({ horas: +d.ahoras }, '#ahoras-' + d.ahoras);
  else return false;
  return true;
}
