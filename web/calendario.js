// Calendario mensual. En Citas y Boxes es un menú bajo el ícono; en los formularios se despliega en su lugar. Sirve para mirar un día (vista), agendar (nueva) o mover (mueve).
const mesMas = (m, n) => {
  const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const TOPE = 12; // meses hacia adelante
/** Los días cercanos con agenda y, si es otro, el elegido. */
const diasCerca = sel => {
  const l = DIAS.filter(d => d.f >= HOY).slice(0, 3);
  return l.some(d => d.f === sel) ? l : [...l, diaDe(sel)];
};
const botonCal = ctx =>
  `<button class="bcal" id="bcal-${ctx}" data-abrecal="${ctx}" aria-expanded="${V.cal?.ctx === ctx}" aria-controls="cal-${ctx}" aria-label="Elegir otra fecha" title="Elegir otra fecha">${ic(
    'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8 3v5M16 3v5M4 11h16',
    16,
  )}</button>`;
const menuCal = () => `<div class="ancla">${botonCal('vista')}${pliegue('vista', V.dia)}</div>`;
const pliegue = (ctx, sel) => {
  const si = V.cal?.ctx === ctx;
  return (
    `<div class="pliegue ${si ? 'estira' : ''}" id="cal-${ctx}" data-sel="${sel}" ${si ? '' : 'inert'}>` +
    `<div>${si ? meses(sel) : ''}</div></div>`
  );
};

const bloqueado = (f, k) => (f < HOY && !(k && V.cal.ctx === 'vista')) || ((cerrado(f) || muyLejos(f, AHORA)) && !k);
const contar = () => {
  const r = {};
  for (const c of E.citas) if (c.centro === V.centro && c.estado !== 'cancelada') r[c.fecha] = (r[c.fecha] || 0) + 1;
  return r;
};
function mesHtml(m, sel, cuenta) {
  const n = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
  const hueco = (new Date(m + '-01T00:00:00Z').getUTCDay() + 6) % 7;
  const dias = Array.from({ length: n }, (_, i) => {
    const f = `${m}-${String(i + 1).padStart(2, 0)}`;
    const k = cuenta[f] || 0;
    const no = bloqueado(f, k);
    return (
      `<button data-dcal="${f}" ${no ? 'disabled' : ''} class="${
        f === HOY ? 'hoy' : ''
      }" aria-pressed="${f === sel}" aria-label="${diaDe(f).l}${k ? `, ${plural(k, 'cita', 'citas')}` : ''}">${i + 1}` +
      `<i style="--k:${Math.min(1, k / 40)}" class="${k ? 'con' : ''}"></i></button>`
    );
  }).join('');
  return (
    `<div class="mesc"><b>${mayus(fechaDe(m + '-01', { month: 'long' }))}${m.slice(0, 4) === HOY.slice(0, 4) ? '' : ' ' + m.slice(0, 4)}</b>` +
    `<div>${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('')}${'<u></u>'.repeat(hueco)}${dias}</div></div>`
  );
}
function meses(sel) {
  const cuenta = contar();
  const m = V.cal.mes;
  const base = HOY.slice(0, 7);
  return (
    `<div class="cale"><button class="pasa" data-calmes="-1" aria-label="Mes anterior" ${
      m <= base ? 'disabled' : ''
    }>${ic('M14 7l-5 5 5 5', 18)}</button>${mesHtml(m, sel, cuenta)}` +
    `<button class="pasa" data-calmes="1" aria-label="Mes siguiente" ${
      m >= mesMas(base, TOPE) ? 'disabled' : ''
    }>${ic('M10 7l5 5-5 5', 18)}</button>${
      sel === HOY && m === base ? '' : `<button class="lk fch ahoy" data-dcal="${HOY}">Ir a hoy</button>`
    }</div>`
  );
}
function abrirCal(ctx) {
  const p = $('cal-' + ctx);
  if (V.cal?.ctx === ctx) return cerrarCal();
  cerrarCal();
  V.cal = { ctx, mes: p.dataset.sel.slice(0, 7) };
  p.firstElementChild.innerHTML = meses(p.dataset.sel);
  p.inert = false;
  $('bcal-' + ctx).setAttribute('aria-expanded', 'true');
  p.offsetHeight;
  p.classList.add('estira');
}
function cerrarCal() {
  if (!V.cal) return;
  const p = $('cal-' + V.cal.ctx);
  const b = $('bcal-' + V.cal.ctx);
  V.cal = null;
  if (p) {
    p.classList.remove('estira');
    p.inert = true;
  }
  b?.setAttribute('aria-expanded', 'false');
}
/** Cambia el día sin redibujar la página: el calendario se recoge mientras entra la agenda nueva. */
function verDia(f) {
  V.dia = f;
  V.todas = false;
  q('.titular').outerHTML = cabecera();
  $('seg-dias').outerHTML = segDias('cdia', f);
  const z = V.vista === 'citas' ? $('z-citas') : q('.boxes');
  z.innerHTML = z.dataset.h = V.vista === 'citas' ? filasCitas() : boxesDelDia();
  $('cal-vista').dataset.sel = f;
  if (!quieto.matches)
    z.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 340, easing: 'cubic-bezier(.32,.72,0,1)' },
    );
}
const segDias = (g, sel) =>
  `<div class="seg ch" id="seg-dias${g === 'cdia' ? '' : '-' + g}" role="group" aria-label="Día">${diasCerca(sel)
    .map(d => `<button id="${g}-${d.f}" data-${g}="${d.f}" aria-pressed="${d.f === sel}">${d.c}</button>`)
    .join('')}</div>`;
function clicCal(b, d) {
  if (d.abrecal) abrirCal(d.abrecal);
  else if (d.calmes) {
    const p = $('cal-' + V.cal.ctx);
    const n = +d.calmes;
    V.cal.mes = mesMas(V.cal.mes, n);
    p.firstElementChild.innerHTML = meses(p.dataset.sel);
    if (!quieto.matches)
      p.querySelectorAll('.mesc').forEach(m =>
        m.animate(
          [
            { opacity: 0, transform: `translateX(${n * 18}px)` },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 300, easing: 'cubic-bezier(.32,.72,0,1)' },
        ),
      );
    (p.querySelector(`[data-calmes="${n}"]:not(:disabled)`) || p.querySelector('[data-calmes]:not(:disabled)'))?.focus({
      preventScroll: true,
    });
  } else if (d.dcal) {
    const ctx = V.cal.ctx;
    cerrarCal();
    if (ctx === 'vista') {
      verDia(d.dcal);
      $('bcal-vista').focus({ preventScroll: true });
    } else {
      if (ctx === 'nueva') Object.assign(V.nueva, { fecha: d.dcal, h: null, todas: false });
      else Object.assign(V.mueve, { fecha: d.dcal, todas: false });
      setTimeout(
        () => (ctx === 'nueva' ? V.nueva && repintarNueva('bcal-nueva') : V.mueve && pintar('#bcal-mueve')),
        quieto.matches ? 0 : 300,
      );
    }
  } else return false;
  return true;
}
