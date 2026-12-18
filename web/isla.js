// Filtros. Con pocas opciones, una cápsula que se estira; con más de 6, una lista que baja desde el mismo botón.
const FILTROS = {};
const MUCHAS = 6;
/** Cada opción: [valor, texto del botón, nombre en la lista, especialidad]. */
const filtro = (g, l, sel, et) => {
  FILTROS[g] = { l, sel, et };
  const [, t] = l.find(([k]) => k === sel) || l[0];
  return (
    `<button class="filtro ${sel && sel !== l[0][0] ? 'puesto' : ''}" data-isla="${g}" id="es-f-${g}" data-filtro="${g}" aria-haspopup="menu" aria-expanded="false"` +
    ` aria-label="${et}: ${t}">${t}${ic('M8 9.500l4-4 4 4M8 14.500l4 4 4-4', 13)}</button>`
  );
};
function opcionesFiltro(g) {
  const { l, sel } = FILTROS[g];
  return `<div class="filtros">${l
    .map(
      ([k, t, nombre = t, esp = ''], i) =>
        `${i === 1 && g !== 'cupos' ? '<hr>' : ''}<button role="menuitemradio" aria-checked="${k === sel}" data-opcion="${k}"` +
        ` class="${k === sel ? 'es' : ''}">${ic('M5 12.500l4.500 4.500L19 7.500', 13)}<span>${nombre}</span><small>${esp}</small>` +
        `${esp || especialidades().includes(k) ? `<i class="tono" style="--e:${tonoDe(esp || k)}"></i>` : '<i></i>'}</button>`,
    )
    .join('')}</div>`;
}
function elegirOpcion(g, k) {
  if (g === 'cupos') {
    cerrarMenu();
    V.cupo = +k;
    V.listo = null;
    return pintar('#persona');
  }
  const { l, et } = FILTROS[g];
  cerrarMenu();
  aplicarFiltro(g, k);
  const b = q(`[data-isla=${g}]`);
  if (b) b.outerHTML = filtro(g, l, k, et);
  $('es-f-' + g)?.focus({ preventScroll: true });
}
// Cápsula que se estira: cerrada muestra solo lo elegido; al tocarla salen las demás opciones desde adentro y, al elegir, se recoge.
const isla = (g, l, sel, et) =>
  l.length > MUCHAS
    ? filtro(g, l, sel, et)
    : `<div class="isla" data-isla="${g}" role="group" aria-label="${et}">${l
        .map(
          ([k, t], i) =>
            `<button id="${g}-${k}" data-valor="${k}" aria-pressed="${k === sel}" ${
              k === sel ? 'aria-expanded="false"' : 'tabindex="-1" aria-hidden="true"'
            } style="--i:${i}"><span>${t}</span></button>`,
        )
        .join('')}` + `<i aria-hidden="true">${ic('M10 7l5 5-5 5', 14)}</i></div>`;
function moverIsla(e, abre) {
  e.classList.toggle('estira', abre);
  for (const b of e.querySelectorAll('button')) {
    const es = b.getAttribute('aria-pressed') === 'true';
    b.tabIndex = abre || es ? 0 : -1;
    if (abre || es) b.removeAttribute('aria-hidden');
    else b.setAttribute('aria-hidden', 'true');
    if (es) b.setAttribute('aria-expanded', abre);
    else b.removeAttribute('aria-expanded');
  }
}
const cerrarIslas = menos => qq('.isla.estira').forEach(e => e !== menos && moverIsla(e, false));
const AL_ELEGIR = {
  fcita: k => (V.fcita = k),
  fesp: k => (V.fesp = k),
  fprof: k => {
    V.prof = k;
    cuadrarFiltros('fprof');
  },
  fbox: k => {
    V.fbox = k;
    cuadrarFiltros('fbox');
  },
  farea: k => (V.area = k),
  fprog: k => {
    V.fprog = k;
    V.av = null;
  },
};
/** Aplica el filtro y redibuja solo la lista, que entra fila por fila. */
function aplicarFiltro(g, k) {
  AL_ELEGIR[g](k);
  V.todas = false;
  q('.titular').outerHTML = cabecera();
  const z = $('z-citas') || $('z-prog') || q('.boxes');
  z.innerHTML = z.dataset.h = z.id === 'z-prog' ? filasProg() : z.id === 'z-citas' ? filasCitas() : boxesDelDia();
  if (!quieto.matches)
    z.querySelectorAll('tbody tr, .box').forEach(
      (f, i) =>
        i < 14 &&
        f.animate(
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 320, delay: i * 18, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'backwards' },
        ),
    );
}
/** Devuelve si el clic era de una cápsula. Solo cambia la tabla: la cápsula no se redibuja, para que el movimiento sea continuo. */
function clicIsla(ev) {
  const e = ev.target.closest('.isla');
  cerrarIslas(e);
  if (!e) return false;
  if (!e.classList.contains('estira')) {
    moverIsla(e, true);
    return true;
  }
  const b = ev.target.closest('button');
  const antes = e.querySelector('[aria-pressed=true]');
  if (b && b !== antes) {
    antes.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-pressed', 'true');
    aplicarFiltro(e.dataset.isla, b.dataset.valor);
  }
  if ($('z-prog')) ponerBarra();
  moverIsla(e, false);
  return true;
}
