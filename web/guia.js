// Ayudas de la primera vez. Cada una aparece sola, una vez y en su lugar: la hora al abrir el Panel,
// el asistente al tocar su esfera y Citas al entrar ahí. No están puestas al llegar: aparecen un momento después,
// cuando la persona ya vio la pantalla. Explica en una frase, al lado, y nunca estorba:
// no tapa la pantalla ni recibe más clics que el suyo, y todo sigue funcionando debajo.
const AYUDAS = {
  hora: {
    donde: () => q('.ahora'),
    t: 'La hora de la demo',
    x: 'Parte el 16-12 a las 12:00, como indica el paquete. Avanzar la hace correr y +30 min salta media hora: así ves cómo cambian las alertas.',
  },
  // Al tocar la esfera se abre su resumen, como siempre; la nota queda abajo, al lado.
  asistente: {
    donde: () => q('.resu'),
    lado: true,
    t: 'El asistente',
    x: 'Dice qué conviene hacer ahora y por qué: ofrecer un cupo, confirmar una cita o registrar una inasistencia. Son reglas fijas. Tú decides.',
  },
  citas: {
    donde: () => q('.pl.elige') || $('z-citas'),
    t: 'Citas',
    x: 'La agenda del día por box. Toca el estado de una cita para registrar que llegó, que no asistió o que canceló.',
  },
};
const GUIA = { cual: null, porSalir: null, reloj: 0 };
const ESPERA_AYUDA = 1400;
const vistas = () => {
  try {
    return JSON.parse(localStorage.ayudas || '{}');
  } catch {
    return {};
  }
};
/** Deja una ayuda por aparecer dentro de un momento, si aún no se ha visto. Volver a pedirla no reinicia la espera. */
function ayuda(cual, espera = ESPERA_AYUDA) {
  if (!AYUDAS[cual] || GUIA.cual || GUIA.porSalir === cual || vistas()[cual]) return false;
  clearTimeout(GUIA.reloj);
  GUIA.porSalir = cual;
  GUIA.reloj = setTimeout(() => {
    GUIA.porSalir = null;
    mostrarAyuda(cual);
  }, espera);
  return true;
}
/** Muestra la ayuda. Nunca impide usar la aplicación: si lo que explica ya no está o algo falla, no aparece. */
function mostrarAyuda(cual) {
  try {
    const p = AYUDAS[cual];
    const e = p?.donde();
    if (!p || !e || GUIA.cual || vistas()[cual]) return false;
    localStorage.ayudas = JSON.stringify({ ...vistas(), [cual]: 1 });
    GUIA.cual = cual;
    const g = document.createElement('div');
    g.id = 'guia';
    document.body.append(g);
    g.innerHTML =
      `<div class="guia-luz ${p.lado ? 'sin' : ''}"></div><div class="guia-nube" role="dialog" aria-modal="false" aria-labelledby="guia-t">` +
      `<i class="guia-orbe" aria-hidden="true"><i class="nucleo"></i><i class="orbita o1"></i><i class="orbita o2"></i></i><div class="guia-txt"><b id="guia-t">${p.t}</b><p>${p.x}</p>` +
      `<button class="guia-sig" data-guia id="guia-sig">Entendido</button></div></div>`;
    colocarGuia();
    $('guia-sig')?.focus({ preventScroll: true });
    return true;
  } catch {
    cerrarGuia();
    return false;
  }
}
function cerrarGuia() {
  clearTimeout(GUIA.reloj);
  GUIA.porSalir = null;
  GUIA.cual = null;
  // Se desvanece antes de irse; ya no recibe clics mientras tanto.
  const g = $('guia');
  if (!g) return;
  g.id = '';
  g.classList.add('sale');
  g.querySelector('.guia-nube')?.style.setProperty('pointer-events', 'none');
  setTimeout(() => g.remove(), 140);
}
/** Enmarca lo señalado y deja la nube debajo, encima o al lado, donde quepa. */
function colocarGuia() {
  const g = $('guia');
  const e = AYUDAS[GUIA.cual]?.donde();
  if (!g) return;
  if (!e) return cerrarGuia();
  const r = e.getBoundingClientRect();
  const m = 6;
  const luz = g.querySelector('.guia-luz');
  const nube = g.querySelector('.guia-nube');
  Object.assign(luz.style, {
    left: r.left - m + 'px',
    top: r.top - m + 'px',
    width: r.width + 2 * m + 'px',
    height: r.height + 2 * m + 'px',
  });
  const a = nube.offsetWidth || 340;
  const h = nube.offsetHeight || 150;
  const abajo = r.bottom + 14 + h < innerHeight;
  const arriba = r.top - h - 14 >= 12;
  if (AYUDAS[GUIA.cual].lado && r.left - a - 14 >= 12) {
    nube.style.left = r.left - a - 14 + 'px';
    nube.style.top = r.bottom - h - 6 + 'px';
    return;
  }
  if (!abajo && !arriba) {
    nube.style.left = (r.left - a - 14 >= 12 ? r.left - a - 14 : Math.min(r.right + 14, innerWidth - a - 12)) + 'px';
    nube.style.top = Math.max(12, Math.min(r.top, innerHeight - h - 12)) + 'px';
    return;
  }
  nube.style.left = Math.max(12, Math.min(r.left, innerWidth - a - 12)) + 'px';
  nube.style.top = (abajo ? r.bottom + 14 : r.top - h - 14) + 'px';
}
// La esfera hace lo de siempre; la primera vez, además, se presenta el asistente junto a su resumen.
document.addEventListener(
  'click',
  ev => {
    if (ev.target.closest?.('[data-guia]')) return cerrarGuia();
    // Si la persona ya usa lo que la nota explica, la nota se aparta sola: nunca tapa lo que se despliega.
    if (GUIA.cual && AYUDAS[GUIA.cual].donde()?.contains(ev.target)) cerrarGuia();
    if (ev.target.closest?.('#esfera') && !vistas().asistente) {
      cerrarGuia();
      ayuda('asistente', 700);
    }
  },
  true,
);
// La nota se va con Entendido, con Esc, al cambiar de pantalla o cuando lo que explica ya no está. Esc sigue haciendo lo suyo.
document.addEventListener(
  'keydown',
  ev => {
    if (GUIA.cual && ev.key === 'Escape') cerrarGuia();
  },
  true,
);
addEventListener('hashchange', cerrarGuia);
addEventListener('resize', colocarGuia);
document.addEventListener('scroll', colocarGuia, true);
