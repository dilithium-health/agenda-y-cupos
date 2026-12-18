// Estado de una cita: un solo lugar para registrar que confirmó, llegó, se atendió, no asistió o canceló.
// El menú muestra siempre los seis, en el mismo orden. Lo que R1 no permite queda apagado y dice por qué.
const MENU_E = ['agendada', 'confirmada', 'llego', 'atendida', 'no_asistio', 'cancelada'];
const VERBO = {
  agendada: 'Agendada',
  confirmada: 'Confirmó',
  llego: 'Llegó',
  atendida: 'Atendida',
  no_asistio: 'No asistió',
  cancelada: 'Canceló',
};
const horaDe = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Por qué no se puede elegir un estado. Vacío si se puede. */
function impide(c, e) {
  if (!camino(c.estado, e).length) return ['no_asistio', 'cancelada'].includes(e) ? 'Ya llegó' : 'Ya pasó';
  if (antesDeSuDia(c, e, AHORA) || (e === 'no_asistio' && c.fecha > HOY)) return `Desde el ${diaDe(c.fecha).c}`;
  // "No asistió" desde la hora de la cita; "atendida", desde media hora antes.
  return antesDeSuHora(c, e, AHORA) ? `Desde las ${horaDe(desdeCuando(c, e) % 1440)}` : '';
}
/** La etiqueta, solo para leer. */
const pill = c =>
  libre(c) ? '<em class="pl libre">Cupo libre</em>' : `<em class="pl ${c.estado}">${ESTADOS[c.estado]}</em>`;
/** La etiqueta de la lista. Si la cita sigue abierta, es un botón que despliega el menú. */
function selectorEstado(c) {
  const t = tarde(c) ? `<small class="am">${enHm(AHORA - momento(c))} tarde</small>` : '';
  if (libre(c) || !CAMBIOS[c.estado].length) return pill(c);
  return (
    `<button class="pl elige ${c.estado}" id="es-${c.id}" data-menu-e="${c.id}" aria-haspopup="menu" aria-expanded="false"` +
    ` aria-label="${c.pac}, ${ESTADOS[c.estado].toLowerCase()}. Cambiar estado">${ESTADOS[c.estado]}${ic('M7 10l5 5 5-5', 14)}</button>${t}`
  );
}
function opcionesMenu(c) {
  const op = e => {
    const no = e === c.estado ? 'Actual' : impide(c, e);
    return (
      `${e === 'no_asistio' ? '<hr>' : ''}` +
      `<button role="menuitem" class="e-${e} ${e === c.estado ? 'es' : ''}" data-id="${c.id}" data-estado="${e}"` +
      ` ${no ? 'aria-disabled="true"' : ''}>${nodo(e)}<span>${VERBO[e]}</span>${no ? `<small>${no}</small>` : ''}</button>`
    );
  };
  return `<p>${c.pac}<small>${c.hora}, ${c.esp}</small></p>${MENU_E.map(op).join('')}`;
}
function abrirMenu(b, id, html = opcionesMenu(cita(id))) {
  cerrarMenu();
  const m = $('menu-e');
  const r = b.getBoundingClientRect();
  V.menu = id;
  m.innerHTML = html;
  m.hidden = false;
  const alto = m.offsetHeight;
  const ancho = m.offsetWidth;
  const sube = r.bottom + 8 + alto > innerHeight - 8 && r.top > alto;
  m.style.left = Math.max(10, Math.min(r.left, innerWidth - ancho - 10)) + 'px';
  m.style.top = Math.max(10, Math.min(sube ? r.top - alto - 8 : r.bottom + 8, innerHeight - alto - 10)) + 'px';
  m.classList.toggle('sube', sube);
  b.setAttribute('aria-expanded', 'true');
  m.querySelector('button:not([aria-disabled])')?.focus({ preventScroll: true });
}
function cerrarMenu(foco) {
  if (!V.menu) return;
  const b = $('es-' + V.menu);
  V.menu = null;
  $('menu-e').hidden = true;
  $('menu-e').innerHTML = '';
  b?.setAttribute('aria-expanded', 'false');
  if (foco) b?.focus({ preventScroll: true });
}
/** Devuelve si el clic ya quedó atendido aquí. */
function clicMenu(ev) {
  const b = ev.target.closest('button');
  if (b?.dataset.menuE) {
    if (V.menu === +b.dataset.menuE) cerrarMenu(true);
    else abrirMenu(b, +b.dataset.menuE);
    return true;
  }
  if (b?.dataset.filtro) {
    const g = b.dataset.filtro;
    const id = 'f-' + g;
    if (V.menu === id) cerrarMenu(true);
    else {
      cerrarIslas();
      abrirMenu(b, id, opcionesFiltro(g));
    }
    return true;
  }
  if (b && 'opcion' in b.dataset && V.menu) {
    elegirOpcion(V.menu.slice(2), b.dataset.opcion);
    return true;
  }
  if (!V.menu) return false;
  if (!ev.target.closest('#menu-e')) {
    cerrarMenu();
    return false;
  }
  return !b || b.getAttribute('aria-disabled') === 'true';
}
function teclaMenu(ev) {
  if (!V.menu) return false;
  if (ev.key === 'Escape') {
    cerrarMenu(true);
    return true;
  }
  const l = [...$('menu-e').querySelectorAll('button:not([aria-disabled])')];
  const i = l.indexOf(document.activeElement);
  const paso = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
  if (paso) {
    ev.preventDefault();
    l[(i + paso + l.length) % l.length]?.focus();
  }
  if (ev.key === 'Tab') cerrarMenu(true);
  return true;
}
document.addEventListener(
  'scroll',
  ev => {
    if (V.menu && !ev.target.closest?.('.alertas')) cerrarMenu();
  },
  true,
);
