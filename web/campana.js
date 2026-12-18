// Campana: lo urgente del centro, desde cualquier pantalla. El número cuenta lo nuevo y se borra al abrirla;
// la alerta sigue en la lista hasta que se resuelve.
// Entran los cupos a 2 horas o menos, los atrasos de 20 minutos o más y quien podría faltar en los próximos 30.
const urgentes = (centro = V.centro) => alertas(centro).filter(a => a.n === 3 || (a.tipo === 'riesgo' && a.n === 2));
const YA_VISTAS = new Set();
/** Las que aún no se han visto. Con la campana abierta se están viendo; si una se resuelve y vuelve, es nueva. */
function nuevas(l) {
  const hay = new Set(Object.keys(CENTROS).flatMap(c => urgentes(c).map(a => a.id)));
  for (const id of YA_VISTAS) if (!hay.has(id)) YA_VISTAS.delete(id);
  if (V.camp) l.forEach(a => YA_VISTAS.add(a.id));
  return l.filter(a => !YA_VISTAS.has(a.id)).length;
}
const TINTE = { cupos: 'cupo', atrasos: 'atraso', riesgo: 'riesgo' };
const PLAZO = { cupos: v => `Quedan ${v}`, atrasos: v => `${v} tarde`, riesgo: v => `Su hora es en ${v}` };
const filasCampana = (l = urgentes()) =>
  l
    .map(
      a =>
        `<li><i class="${TINTE[a.tipo]}" aria-hidden="true"></i>` +
        `<button class="va" id="cv-${a.id}" ${a.cita !== undefined ? `data-abrir="${a.cita}"` : a.accion[0]}><b>${a.t}</b>` +
        `<span>${PLAZO[a.tipo](a.v)}, ${a.sub.split(', ').pop()}</span></button>` +
        `<button class="hacer1" id="ca-${a.id}" ${a.accion[0]}>${a.accion[1]}</button></li>`,
    )
    .join('') || '<li class="nada">Nada urgente por ahora</li>';
const rotulo = n => (n ? plural(n, 'alerta urgente', 'alertas urgentes') : 'Sin alertas urgentes');
const globo = n => (n ? `<u>${n > 9 ? '9+' : n}</u>` : '');
function campana() {
  const l = urgentes();
  return (
    `<div class="avisa ${V.camp ? 'si' : ''}">` +
    `<button class="redondo" id="campana" data-campana aria-expanded="${!!V.camp}" aria-controls="urgente" aria-label="${rotulo(l.length)}">${ic(
      DIB.campana,
      19,
    )}<span id="globo">${globo(nuevas(l))}</span></button>` +
    `<section class="urgente" id="urgente" aria-label="Urgente" ${V.camp ? '' : 'inert'}><header>Urgente</header>` +
    `<ul id="z-urgente">${filasCampana(l)}</ul></section></div>`
  );
}
function abrirCampana(si) {
  V.camp = si;
  const e = q('.avisa');
  if (!e) return;
  e.classList.toggle('si', si);
  $('urgente').inert = !si;
  $('campana').setAttribute('aria-expanded', si);
  refrescarCampana();
}
/** Avanza con la hora sin redibujar la pantalla ni perder el foco. */
function refrescarCampana() {
  if (!$('campana')) return;
  const l = urgentes();
  const h = filasCampana(l);
  const z = $('z-urgente');
  const foco = document.activeElement?.id;
  $('campana').setAttribute('aria-label', rotulo(l.length));
  $('globo').innerHTML = globo(nuevas(l));
  if (z.dataset.h === h) return;
  const dentro = z.contains(document.activeElement);
  z.innerHTML = z.dataset.h = h;
  if (dentro) ($(foco) || $('campana')).focus({ preventScroll: true });
}
/** Se cierra al tocar fuera, al ver una cita o al ofrecer un cupo. */
function clicCampana(ev) {
  const b = ev.target.closest('button');
  if (b && 'campana' in b.dataset) {
    if (!V.camp) tintineo();
    return abrirCampana(!V.camp);
  }
  if (V.camp && (!ev.target.closest('.avisa') || b?.dataset.abrir || b?.dataset.cupoVer)) abrirCampana(false);
}
// Con teclado, al salir de la lista se cierra para no tapar la pantalla.
document.addEventListener('focusin', ev => {
  if (V.camp && !ev.target.closest('.avisa')) abrirCampana(false);
});
