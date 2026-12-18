// El arranque: el buscador, ir de una pantalla a otra y qué pasa con cada clic y cada tecla.
/** Busca pacientes por código, y profesionales por código o por área: "PRO-01", "cardio". */
const llano = t =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
function hallazgos(t) {
  const n = llano(t.trim()).replace(/^PAC-?/, '');
  if (!n) return ($('hallazgos').innerHTML = '');
  const docs = PROFESIONALES.filter(p =>
    /^\d+$/.test(n) ? num(p.id) === n : llano(p.id).startsWith(n) || (n.length > 2 && llano(p.esp).startsWith(n)),
  ).slice(0, 6);
  // Cada paciente con lo suyo: su ficha, sus citas y con quién se atiende. Primero quien calza desde el inicio del código.
  const pacs = [...new Set([...E.citas.filter(c => !cupoDe(c.id)).map(c => c.pac), ...E.espera.map(p => p.pac)])]
    .filter(p => num(p).includes(n))
    .sort((a, b) => num(b).startsWith(n) - num(a).startsWith(n) || a.localeCompare(b))
    .slice(0, 4);
  // Sus citas: primero las que vienen, después la más reciente.
  const citasDe = p => {
    const l = E.citas.filter(c => c.pac === p && !cupoDe(c.id)).sort((a, b) => momento(a) - momento(b));
    const vienen = l.filter(c => pendiente(c) || c.estado === 'llego');
    return [...vienen, ...l.filter(c => !vienen.includes(c)).reverse()].slice(0, 3);
  };
  const espera = p => E.espera.filter(x => x.pac === p).map(x => x.esp);
  $('hallazgos').innerHTML =
    `<div class="hallazgos">${docs
      .map(
        p =>
          `<button data-doc="${p.id}"><b>${p.id}</b><span>${p.esp}, box ${p.box}, ${CENTROS[p.centro]}</span></button>`,
      )
      .join('')}${pacs
      .map(
        p =>
          `<div class="hp"><button class="hp-p" data-ficha="${p}"><b>${p}</b><span>${espera(p).length ? `Espera ${espera(p).join(' y ')}` : 'Ver ficha'}</span></button>` +
          `${citasDe(p)
            .map(
              c =>
                `<button class="hp-c" data-hallar="${c.id}"><time>${cuando(c)}</time><span>${c.esp}, ${c.prof}</span>` +
                `<em>${ESTADOS[c.estado]}</em></button>`,
            )
            .join('')}</div>`,
      )
      .join('')}` +
    `${docs.length || pacs.length ? '' : '<p>No hay pacientes ni profesionales con ese dato.</p>'}</div>`;
}
function ir() {
  const h = location.hash.slice(1);
  const a = Object.hasOwn(VISTAS, h) ? h : 'inicio';
  const de = V.vista;
  if (VISTAS[a] && !esJefa(a)) V.ultima = a;
  Object.assign(V, {
    vista: a,
    equipo: false,
    camp: false,
    det: null,
    todas: false,
    box: null,
    sel: null,
    mueve: null,
    nueva: null,
    resumen: false,
    cal: null,
    edita: !!V.editaYa,
    editaYa: false,
    corr: null,
    av: null,
    listo: null,
  });
  pintar(a === 'inicio' ? '#entrar' : '#v-' + a);
  scrollTo(0, 0);
  if (esJefa(a) && a !== 'ofertas') {
    if (I()) animarJ();
    traerI();
  }
  if (de !== a && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    (q('.pagina') || $('app').firstElementChild).animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
}
// Se despliega dentro del menú: solo cambia la clase, para que el movimiento sea continuo.
function abrirEquipo(si) {
  V.equipo = si;
  const t = document.createElement('div');
  t.innerHTML = persona(false);
  q('.yo2').classList.toggle('abre', si);
  $('equipo').inert = !si;
  $('yo').setAttribute('aria-expanded', si);
  $('yo').querySelector('span').innerHTML = t.querySelector('#yo span').innerHTML;
}
const abrir = (box, sel) => {
  V.mueve = null;
  V.resumen = false;
  V.box = String(box);
  V.sel = sel ?? null;
  pintar('#t-hoja');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    q('.hoja').animate(
      [
        { transform: 'translateX(40px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  q('.hoja .abierta')?.scrollIntoView({ block: 'center' });
};
const cerrar = () => {
  if (V.det) {
    V.det = null;
    return pintar('#' + V.detDe);
  }
  if (V.resumen) {
    V.resumen = false;
    ORBE.leo = null;
    return pintar('#esfera');
  }
  V.cal = null;
  if (V.nueva) {
    V.nueva = null;
    return pintar(q('#nueva') ? '#nueva' : '#v-' + V.vista);
  }
  const b = V.box;
  V.box = V.sel = V.mueve = null;
  pintar(q('#b-' + b) ? '#b-' + b : '#v-' + V.vista);
};
addEventListener('hashchange', ir);
// La marca de foco es para quien usa teclado; con el mouse no aporta.
addEventListener('pointerdown', () => document.body.classList.add('raton'), true);
addEventListener(
  'keydown',
  ev => {
    if (['Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(ev.key))
      document.body.classList.remove('raton');
  },
  true,
);
document.addEventListener('click', ev => {
  if (V.cal?.ctx === 'vista' && !ev.target.closest('.ancla')) cerrarCal();
  if (clicMenu(ev)) return;
  clicCampana(ev);
  if (clicIsla(ev)) return;
  const b = ev.target.closest('button, [data-cerrar]');
  if (!ev.target.closest('.buscar') && $('hallazgos')) $('hallazgos').innerHTML = '';
  if (V.equipo && !ev.target.closest('.yo2')) abrirEquipo(false);
  if (!ev.target.closest('#otras')) abrirOtras(false);
  if (!b) return;
  const d = b.dataset;
  // Solo si cambia algo: tocar la opción que ya está puesta no suena.
  if (/^(sw|ce|jc)-/.test(b.id) && b.ariaPressed === 'false') {
    const l = [...b.parentElement.children];
    toque(l.indexOf(b) > l.findIndex(x => x.ariaPressed === 'true'));
  }
  if ('resumen' in d) {
    campanita();
    return abrirResumen();
  }
  if ('copiar' in d) return copiarResumen();
  if ('otras' in d) return abrirOtras(!q('.riel').classList.contains('ver-otras'));
  if (clicCal(b, d) || clicJefa(d, b)) return;
  if (clicManual(b, d) || clicFicha(b, d) || clicAvisos(b, d)) return;
  if (b.id === 'entrar')
    cruzar(() => {
      location.hash = d.ir;
    });
  else if (d.ir) {
    if (location.hash.slice(1) === d.ir) ir();
    else location.hash = d.ir === 'inicio' ? '' : d.ir;
  } else if (d.anular) anular(+d.anular);
  else if ('cerrar' in d) cerrar();
  else if ('seguir' in d) {
    V.listo = null;
    V.cupo = null;
    pintar('#persona');
  } else if ('todas' in d) {
    V.todas = true;
    pintar();
  } else if (d.centro) {
    // Cada centro tiene su equipo: al cambiar de centro, registra una de sus secretarias.
    if (EQUIPO.find(p => p.id === V.quien)?.centro !== d.centro) {
      const l = EQUIPO.filter(p => p.centro === d.centro);
      V.quien = localStorage.quien = (l.find(p => turno(p)[1]) || l[0]).id;
    }
    Object.assign(V, { centro: d.centro, todas: false, listo: null, asis: 0, prof: '', fbox: '', fesp: '', area: '' });
    pintar('#ce-' + d.centro);
  } else if (d.box) abrir(d.box);
  else if (d.cupoVer) {
    V.cupo = +d.cupoVer;
    V.nueva = null;
    if (V.vista === 'cupos') {
      V.listo = null;
      pintar('#cu' + V.cupo);
    } else location.hash = 'cupos';
  } else if (d.estado) {
    if (pide[d.estado] && !('ok' in d)) preguntar(b, +d.id, d.estado);
    else {
      cerrarMenu();
      cambiar(+d.id, d.estado);
    }
  } else if ('volver' in d) cerrarMenu(true);
  // 5. Terminada la jornada, se puede volver a empezar: también se pregunta antes.
  else if ('reinicio' in d)
    abrirMenu(
      b,
      'reinicio',
      pregunta(
        '¿Volver a las 12:00?',
        'Se cargan de nuevo los datos del paquete y se borra lo registrado en esta demo.',
        'Sí, reiniciar',
        'data-reinicio-ok',
      ),
    );
  else if ('reinicioOk' in d) {
    cerrarMenu();
    enviar('reinicio', {}).then(r => {
      if (!r) return;
      Object.assign(V, { listo: null, cupo: null, asis: 0, sel: null });
      pintar();
      avisar('Jornada reiniciada: 16-12, 12:00');
    });
  } else if (d.resp) responder(+d.cupo, d.resp);
  else if (d.doc) verDoc(d.doc);
  else if (d.hallar) {
    const c = cita(+d.hallar);
    Object.assign(V, { dia: c.fecha, centro: c.centro });
    if (!['hoy', 'panel', 'citas', 'pacientes'].includes(V.vista)) {
      V.vista = 'hoy';
      history.pushState(null, '', '#hoy');
    }
    abrir(c.box, c.id);
  } else if ('equipo' in d) {
    burbuja(!V.equipo);
    abrirEquipo(!V.equipo);
  } else if (d.quien) {
    const p = EQUIPO.find(p => p.id === d.quien);
    const otra = p.id !== V.quien;
    if (otra) toque(true);
    Object.assign(V, { equipo: false, quien: p.id });
    localStorage.quien = p.id;
    if (otra) {
      Object.assign(V, { centro: p.centro, prof: '', fbox: '', fesp: '', area: '', asis: 0, listo: null, cupo: null });
    }
    pintar('#yo');
    if (otra) avisar(`Ahora registra ${p.id}, ${CENTROS[p.centro]}`);
  } else if (d.cdia) {
    cerrarCal();
    verDia(d.cdia);
    $('cdia-' + d.cdia).focus({ preventScroll: true });
  } else if (d.esp) {
    V.esp = d.esp;
    pintar('#esp-' + d.esp);
  } else if (d.ficha) {
    V.pac = d.ficha;
    V.edita = 'editaYa' in d;
    V.corr = null;
    V.box = V.sel = null;
    if (V.vista === 'pacientes') {
      pintar('#t-ficha');
      if (innerWidth <= 820) $('z-ficha').scrollIntoView({ block: 'start' });
    } else {
      V.box = null;
      V.editaYa = V.edita;
      V.busca = num(d.ficha);
      location.hash = 'pacientes';
    }
  } else if (d.mover) reubicar(+d.mover, d.a, d.prof, d.fecha);
  else if (d.asis) {
    V.asis = +d.asis;
    refrescar();
    $('as-' + d.asis)?.focus();
  } else if (d.hora) {
    V.hora = +d.hora;
    $('z-dia').innerHTML = elDia(delDia());
    $('h-' + d.hora).focus();
  } else if (d.pest) {
    MON.pestana = d.pest;
    pintar('#pest-' + d.pest);
    const u = $('alertas');
    u.scrollTop = d.pest === 'historial' ? u.scrollHeight : 0;
  } else if ('pausa' in d) {
    enviar('reloj', { corre: !E.corre }).then(() => pintar('#pausa'));
  } else if ('mas30' in d) {
    enviar('reloj', { adelanta: 30 }).then(r => {
      if (!r) return;
      pintar('#mas30');
      // Una sola vez: la demo es compartida.
      if (!localStorage.avisoHora) {
        localStorage.avisoHora = '1';
        avisar('La hora cambia para todos los que están viendo la demo.');
      }
    });
  } else if ('bajar' in d) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csvOfertas()], { type: 'text/csv' }));
    a.download = 'registro-ofertas.csv';
    a.click();
    avisar(E.ofertas.length ? 'Registro descargado' : 'Registro descargado, aún sin ofertas');
  } else if ('buscar' in d) {
    scrollTo(0, 0);
    q('.fondo').scrollTop = 0;
    $('buscar').focus();
  } else if (d.abrir) {
    const c = cita(+d.abrir);
    V.dia = c.fecha;
    abrir(c.box, c.id);
  } else if (d.cita) {
    V.mueve = null;
    V.sel = V.sel === +d.cita ? null : +d.cita;
    pintar('#' + b.id);
  }
});
document.addEventListener(
  'toggle',
  ev => {
    if (ev.target.id?.startsWith('de-')) V.abre[ev.target.id.slice(3)] = ev.target.open;
  },
  true,
);
document.addEventListener('input', ev => {
  if (ev.target.id === 'filtro-pac') {
    V.busca = ev.target.value;
    $('z-personas').innerHTML = listaPersonas();
  }
  if (ev.target.id === 'buscar') hallazgos(ev.target.value);
});
document.addEventListener('keydown', ev => {
  if (teclaMenu(ev)) return;
  if (ev.key === 'Escape' && V.det) return cerrar();
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat || V.vista === 'inicio' || esJefa(V.vista)) return;
  if (ev.target.id === 'buscar') {
    if (ev.key === 'Enter') q('#hallazgos button')?.click();
    if (ev.key === 'Escape') {
      ev.target.value = '';
      hallazgos('');
      ev.target.blur();
    }
    return;
  }
  if (ev.target.matches?.('select, input') && !(V.nueva && ev.key === 'Escape')) return;
  if (ev.key === 'Escape' && V.cal) {
    const c = V.cal.ctx;
    cerrarCal();
    return $('bcal-' + c)?.focus();
  }
  if (ev.key === 'Escape' && q('.isla.estira')) return cerrarIslas();
  if (ev.key === 'Escape' && q('.ver-otras')) {
    abrirOtras(false);
    return $('otras').focus();
  }
  if (ev.key === 'Escape' && V.camp) {
    abrirCampana(false);
    return $('campana').focus();
  }
  if (ev.key === 'Escape' && V.equipo) {
    abrirEquipo(false);
    return $('yo').focus();
  }
  if (ev.key === 'Escape' && (V.box || V.nueva || V.resumen)) return cerrar();
  if (ev.key === '/' && !V.box && !V.nueva && !V.resumen) {
    ev.preventDefault();
    $('buscar').focus();
  } else if (/^[a-z]$/i.test(ev.key)) {
    // Con una hoja abierta, las teclas actúan solo en ella: nunca sobre lo que quedó detrás.
    (q('.hoja') || document).querySelector(`[data-tecla="${ev.key.toLowerCase()}"]`)?.click();
  }
});
cargar()
  .then(() => {
    const h = location.hash.slice(1);
    const y = EQUIPO.find(p => p.id === V.quien) || EQUIPO[0];
    Object.assign(V, {
      vista: Object.hasOwn(VISTAS, h) ? h : 'inicio',
      dia: HOY,
      quien: y.id,
      centro: CENTROS[y.centro] ? y.centro : Object.keys(CENTROS)[0],
    });
    pintar();
    escuchar();
  })
  .catch(() => {
    $('app').innerHTML =
      '<p style="padding:40px;text-align:center">No hay conexión con el servidor. Revisa que esté iniciado y recarga la página.</p>';
  });
