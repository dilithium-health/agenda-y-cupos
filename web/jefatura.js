// Jefatura. Cada sección del menú responde una sola pregunta y se lee igual: cuatro cifras, el detalle y qué conviene hacer.
// Los cálculos llegan del servidor (src/indicadores.ts); cada cifra con datos se abre y muestra de qué citas o personas sale.
// Regla de lectura: cada pantalla usa una sola unidad de tiempo, minutos u horas, y no hay porcentajes.
const PUNTO_PARTIDA = 20; // El enunciado: se pierde cerca de 1 de cada 5 horas de consulta.
const res = () => E.resumen[V.jc || ''];
const mio = x => !V.jc || x.centro === V.jc;
const num1 = n => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const suman = l => l.reduce((a, c) => a + c.dur, 0);
const dias = n => plural(n, 'día', 'días');
const centrosJefa = () =>
  V.vista === 'ofertas'
    ? ''
    : `<div class="seg" role="group" aria-label="Centro">${Object.entries({ '': 'Ambos', ...CENTROS })
        .map(([k, t]) => `<button id="jc-${k}" data-jc="${k}" aria-pressed="${k === (V.jc || '')}">${t}</button>`)
        .join('')}</div>`;

// Cada tema tiene su ícono, el mismo en el menú, en las cifras y en los consejos.
const TEMA = {
  jhoras: ['Horas', 'reloj'],
  jcupos: ['Cupos', 'cupos'],
  jasis: ['Asistencia', 'persona'],
  jespera: ['Espera', 'fila'],
};

// ── Piezas comunes ──
/** Cuatro cifras. Con `k` se abre su detalle; con `ir` lleva a su sección. `mal` marca lo que se pierde. */
const cifrasJ = l =>
  `<section class="f cuatro ${l.length === 3 ? 'tres' : ''}">${l
    .map(x => {
      const a = x.ir
        ? `id="ci-${x.id || x.ir}" data-ir="${x.ir}"`
        : x.k && x.hay
          ? `id="de-${x.k}" data-det="${x.k}"`
          : '';
      const e = a ? 'button' : 'div';
      return (
        `<${e} class="cif ${x.mal && x.v ? 'mal' : ''}" ${a}><span>` +
        `<i>${ic(DIB[x.i], 16)}</i>${x.t}${a ? ic('M10 7l5 5-5 5', 14) : ''}</span><strong>` +
        `<b ${typeof x.v === 'number' ? `data-n="${x.v}"` : ''}>${num1(x.v)}</b>${x.u ? ` <small>${x.u}</small>` : ''}</strong>${
          x.p.startsWith('<em') ? x.p : `<p>${x.p}</p>`
        }</${e}>`
      );
    })
    .join('')}</section>`;
const carta = (t, s, h) => `<section class="f cj"><header><b>${t}</b><span>${s}</span></header>${h}</section>`;
const barrasJ = (t, s, l) => {
  const m = Math.max(...l.map(x => x.n), 0.01);
  return carta(
    t,
    s,
    `<ul class="bj">${l
      .map(
        x =>
          `<li><span>${x.t}</span><div>${x.n ? `<u class="${x.c || ''}" style="width:${(x.n / m) * (x.v ? 56 : 82)}%"></u>` : ''}` +
          `<b>${x.v ?? num1(x.n)}</b></div></li>`,
      )
      .join('')}</ul>`,
  );
};
const columnas = (t, s, l, c = '') => {
  const m = Math.max(...l.map(x => x.n), 0.01);
  return carta(
    t,
    s,
    `<ul class="colj ${c}">${l
      .map(x => `<li><b>${x.n ? num1(x.n) : ''}</b><i style="height:${(x.n / m) * 136}px"></i><span>${x.t}</span></li>`)
      .join('')}</ul>`,
  );
};
/** Tabla: las columnas de `txt` son palabras; el resto, solo números, alineados a la derecha. */
const tablaJ = (t, s, cab, l, nada = 'Aún no hay datos.', txt = []) =>
  carta(
    t,
    s,
    l.length
      ? `<div class="tb"><table class="tj"><thead>` +
          `<tr>${cab.map((c, i) => `<th class="${i && !txt.includes(i) ? 'nu' : ''}">${c}</th>`).join('')}</tr></thead>` +
          `<tbody>${l
            .map(
              f =>
                `<tr>${f
                  .map(
                    (c, i) =>
                      `<td class="${i && !txt.includes(i) ? 'nu' : ''}${c === 0 || c === '0' ? ' cero' : ''}" ${i ? `data-t="${cab[i]}"` : ''}>${
                        i ? c : `<b>${c}</b>`
                      }</td>`,
                  )
                  .join('')}</tr>`,
            )
            .join('')}</tbody></table></div>`
      : `<p class="nadaj">${nada}</p>`,
  );
function dona(t, s, l, pie) {
  const n = l.reduce((a, x) => a + x.n, 0);
  const C = 2 * Math.PI * 52;
  let va = 0;
  const arcos = l
    .filter(x => x.n)
    .map(x => {
      const largo = (x.n / n) * C;
      const corte = x.n === n ? 0 : 2.5;
      const h = `<circle class="${x.c}" cx="64" cy="64" r="52" stroke-dasharray="${Math.max(1, largo - corte)} ${C}" stroke-dashoffset="${-va}"/>`;
      va += largo;
      return h;
    })
    .join('');
  return carta(
    t,
    s,
    `<div class="dona"><svg viewBox="0 0 128 128" aria-hidden="true"><circle class="fondo0" cx="64" cy="64" r="52"/>` +
      `<g transform="rotate(-90 64 64)">${arcos}</g><text x="64" y="68">${num1(n)}</text><text class="pie" x="64" y="83">${pie}</text></svg>` +
      `<ul>${l.map(x => `<li><i class="${x.c}"></i><span>${x.t}</span><b>${num1(x.n)}</b></li>`).join('')}</ul></div>`,
  );
}
/** Todas las secciones se reparten igual: dos tarjetas y los consejos a la derecha. `dos` ocupa el ancho de ambas; `todo`, el de la página. */
const pagina = (cifras, cartas, una) =>
  `<main class="pagina jefat t-${V.vista}">${cabecera()}${filtroJ()}${cifras}<div class="resj ${una ? 'una' : ''}">${cartas}</div></main>`;
const ancho = (c, h) => h.replace('class="f cj', `class="f cj ${c}`);

// ── Qué conviene hacer: reglas fijas sobre lo registrado. La jefa decide ──
function consejos(r) {
  const l = [];
  const k = r.cupos.abiertos.map(cupoId).sort((a, b) => momento(a) - momento(b))[0];
  const a = r.asistencia;
  const sig = a.sinConfirmar
    .map(cita)
    .filter(c => c.fecha > HOY)
    .sort((x, y) => momento(x) - momento(y))[0];
  if (k)
    l.push({
      en: 'jcupos',
      t: `Ofrecer el cupo de ${k.esp}`,
      d: `${cuando(k)[0].toUpperCase() + cuando(k).slice(1)}. Si nadie lo toma, esa hora se pierde.`,
      k: 'abiertos',
      b: 'Ver cupo',
    });
  if (r.cupos.perdidos.length)
    l.push({
      en: 'jcupos jhoras',
      t: 'Empezar a llamar antes',
      d: `<strong>${plural(r.cupos.perdidos.length, 'cupo llegó', 'cupos llegaron')}</strong> a su hora sin que nadie lo tomara.`,
      k: 'sinTomar',
      b: 'Ver cupos',
    });
  if (a.riesgo.length)
    l.push({
      en: 'jasis jhoras',
      t: 'Llamar a quienes podrían faltar',
      d: `<strong>${plural(a.riesgo.length, 'cita próxima es', 'citas próximas son')}</strong> de personas que ya faltaron 2 o más veces.`,
      k: 'riesgo',
      b: 'Ver citas',
    });
  if (r.horas.sinAviso.ids.length)
    l.push({
      en: 'jhoras',
      t: 'Recordar con más tiempo',
      d: `<strong>${plural(
        r.horas.sinAviso.ids.length,
        'persona canceló',
        'personas cancelaron',
      )}</strong> con menos de 1 hora, y ese cupo ya no se ofrece.`,
      k: 'sinAviso',
      b: 'Ver citas',
    });
  if (r.espera.largas)
    l.push({
      en: 'jespera',
      t: 'Revisar las esperas más largas',
      d: `<strong>${plural(r.espera.largas, 'persona lleva', 'personas llevan')}</strong> más de 6 semanas.`,
      k: 'largas',
      b: 'Ver personas',
    });
  if (sig) {
    const n = a.sinConfirmar.map(cita).filter(c => c.fecha === sig.fecha).length;
    l.push({
      en: 'jasis',
      t: `Confirmar las citas del ${fechaDe(sig.fecha, { weekday: 'long' })}`,
      d: `<strong>${plural(n, 'sigue', 'siguen')}</strong> sin confirmar. Si alguien cancela hoy, el cupo alcanza a ofrecerse.`,
      k: 'sinConfirmar',
      b: 'Ver sin confirmar',
    });
  }
  if (!E.avisos.activo)
    l.push({
      en: 'jasis jhoras',
      t: 'Encender el recordatorio',
      d: 'El aviso automático por WhatsApp está apagado. Se enciende en Recordatorios.',
    });
  const e = [...r.porEspecialidad]
    .filter(x => x.espera.personas)
    .sort((x, y) => y.espera.promedio - x.espera.promedio)[0];
  if (e)
    l.push({
      en: 'jespera',
      t: `Evaluar más horas en ${e.esp}`,
      d: `Es donde más se espera: <strong>${dias(e.espera.promedio)}</strong> en promedio.`,
    });
  return l;
}
function hacer(r) {
  const l = consejos(r)
    .filter(x => V.vista === 'jefa' || x.en.split(' ').includes(V.vista))
    .slice(0, V.vista === 'jefa' ? 4 : 3);
  return (
    `<aside class="f cj haz"><header><b>Qué conviene hacer</b>` +
    `<span>Según lo registrado hasta ahora</span></header>${
      l.length
        ? `<ol>${l
            .map(x => {
              const t = x.en.split(' ')[0];
              return (
                `<li class="t-${t}"><small>${ic(DIB[TEMA[t][1]], 13)}${TEMA[t][0]}</small><b>${x.t}</b>` +
                `<p>${x.d}</p>${x.k ? `<button class="lk" id="ha-${x.k}" data-det="${x.k}">${x.b}</button>` : ''}</li>`
              );
            })
            .join('')}</ol>`
        : '<p class="nadaj">Nada pendiente por ahora.</p>'
    }</aside>`
  );
}

// ── Secciones ──
const CAUSAS = { noAsistio: 'No llegaron', sinAviso: 'Cancelaron muy tarde', sinTomar: 'Nadie tomó el cupo' };
const motivos = x => {
  const [f, t, n] = partes([x.minFalto, x.minTarde, x.minPerdido]);
  return dona(
    'Por qué se pierde',
    `${unidadLarga()}, según el motivo`,
    [
      { t: CAUSAS.noAsistio, n: f, c: 'm1' },
      { t: CAUSAS.sinAviso, n: t, c: 'm2' },
      { t: CAUSAS.sinTomar, n, c: 'm3' },
    ],
    enHoras() ? 'horas' : 'minutos',
  );
};
/** Tiempo perdido hoy, según la hora de la cita. Reemplaza a la curva cuando aún no hay días anteriores. */
const perdidoPorHora = () => {
  const r = res();
  const ids = new Set([
    ...r.horas.noAsistio.ids,
    ...r.horas.sinAviso.ids,
    ...r.cupos.perdidos.map(k => cupoId(k).cita),
  ]);
  const hs = [...new Set(E.citas.filter(c => c.fecha === HOY && mio(c)).map(c => c.hora.slice(0, 2)))].sort();
  return columnas(
    'Tiempo perdido por hora',
    `${unidadLarga()} de consulta, hoy`,
    hs.map(h => ({
      t: `${+h}:00`,
      n: T(suman(E.citas.filter(c => ids.has(c.id) && c.fecha === HOY && c.hora.startsWith(h)))),
    })),
    'mal',
  );
};
const porEspecialidad = (t, s, n, de) =>
  barrasJ(
    t,
    s,
    I()
      .porEsp.filter(de)
      .map(x => ({ t: x.k, n: n(x), v: `${n(x)} de ${de(x)}`, c: 'mal' }))
      .sort((a, b) => b.n - a.n),
  );
/** El historial que trae el paquete: asistencia por mes de las personas conocidas, sin especialidad ni centro. */
const porMes = () => {
  const l = E.asistencias.meses;
  return !l.length
    ? ''
    : barrasJ(
        'Faltas por mes',
        'Historial de los últimos 6 meses, ambos centros',
        l.map(m => ({
          t: mayus(fechaDe(m.k + '-01', { month: 'long' })),
          n: m.falto,
          v: `${m.falto} de ${m.falto + m.asistio}`,
          c: 'mal',
        })),
      );
};
const esHoy = () => V.per === 'hoy';
/** Mientras llega el primer cálculo, la página ya tiene su forma. */
const conI = f => () =>
  I()
    ? f()
    : (fallo || traerI(true),
      `<main class="pagina jefat">${cabecera()}${filtroJ()}` +
        `<section class="f espera0" role="status">${
          fallo
            ? '<b>Los indicadores están tardando</b><p>Los datos están a salvo. Se vuelve a intentar cada 4 segundos.</p>'
            : '<p>Calculando…</p>'
        }</section></main>`);
/** Las ofertas más recientes: primero las que están por llamar y después las respondidas. El historial completo tiene su sección. */
const ultimasOfertas = () => {
  const porResponder = E.enCurso.filter(o => mio(cupoId(o.cupo)));
  const respondidas = E.ofertas.filter(o => mio(cupoId(o.cupo))).reverse();
  const l = [...porResponder, ...respondidas].slice(0, 5);
  const respuesta = o => (o.resp === 'Por llamar' ? 'Por llamar' : o.anulada ? `${o.resp} (anulada)` : o.resp);
  return tablaJ(
    'Últimas ofertas',
    'Registradas en el sistema',
    ['Persona', 'Cupo', 'Respuesta', 'Cuándo'],
    l.map(o => {
      const k = cupoId(o.cupo);
      return [o.pac, `${k.esp}, ${cuando(k)}`, respuesta(o), o.fue];
    }),
    'Aún no hay ofertas. Aparecen cuando se cancela una cita con 1 hora o más de anticipación.',
    [1, 2, 3],
  )
    .replace('<section class="f cj">', '<section class="f cj" id="ultimas-ofertas">')
    .replace(
      '</section>',
      l.length
        ? '<button class="lk" id="ver-ofertas" data-ir="ofertas">Ver historial completo</button></section>'
        : '</section>',
    );
};
// Sin días anteriores no hay con qué comparar: en vez de dejar la línea vacía, cada cifra dice qué cuenta.
const oDice = (comparacion, que) => (comparacion === '<em></em>' ? `<em>${que}</em>` : comparacion);
const vJefa = conI(() => {
  const r = res();
  const { total: a, previo: p } = I();
  return pagina(
    cifrasJ([
      {
        ir: 'jcupos',
        id: 'liberados',
        i: 'cupos',
        t: 'Cupos liberados',
        v: a.liberados,
        p: oDice(cambio(a.liberados, p.liberados, 0), 'Citas canceladas con 1 hora o más de aviso'),
      },
      {
        ir: 'jcupos',
        id: 'recuperados',
        i: 'vuelta',
        t: 'Cupos recuperados',
        v: a.recuperados,
        p: oDice(cambio(a.recuperados, p.recuperados, 1), 'Cupos liberados que alguien de la lista tomó'),
      },
      {
        ir: 'jhoras',
        i: 'reloj',
        mal: 1,
        t: 'Tiempo perdido',
        v: T(perdidoDe(a)),
        u: uT(),
        p: oDice(cambioT(perdidoDe, citasPerdidas, -1), 'Inasistencias, cancelaciones tardías y cupos sin tomar'),
      },
      {
        ir: 'jasis',
        i: 'persona',
        mal: 1,
        t: 'No llegaron',
        v: a.faltaron,
        u: a.faltaron === 1 ? 'cita' : 'citas',
        p: oDice(cambio(a.faltaron, p.faltaron, -1), 'Citas registradas como «no asistió»'),
      },
    ]),
    (conPasado()
      ? evolucion('Tiempo perdido', `${unidadLarga()} de consulta`, s => T(perdidoDe(s)))
      : perdidoPorHora()) +
      motivos(a) +
      hacer(r) +
      ultimasOfertas(),
  );
});
const vHoras = conI(() => {
  const r = res();
  const { total: a, previo: p, porEsp } = I();
  return pagina(
    cifrasJ([
      { i: 'reloj', mal: 1, t: 'Perdido', v: T(perdidoDe(a)), u: uT(), p: cambioT(perdidoDe, citasPerdidas, -1) },
      {
        i: 'vuelta',
        t: 'Recuperado',
        v: T(a.minRecuperado),
        u: uT(),
        p: cambioT(
          x => x.minRecuperado,
          x => x.recuperados,
          1,
        ),
      },
      {
        i: 'persona',
        mal: 1,
        t: 'Citas perdidas',
        v: citasPerdidas(a),
        p: cambio(citasPerdidas(a), citasPerdidas(p), -1),
      },
    ]),
    (conPasado()
      ? evolucion('Tiempo perdido', `${unidadLarga()} de consulta`, s => T(perdidoDe(s)))
      : perdidoPorHora()) +
      barrasJ(
        'Por especialidad',
        `${unidadLarga()} perdidas, de las agendadas`.replace(
          'Minutos perdidas, de las agendadas',
          'Minutos perdidos, de los agendados',
        ),
        conPerdida(porEsp)
          .map(x => ({ t: x.k, n: x.perd, v: `${x.perd} de ${T(x.agendado)}`, c: 'mal' }))
          .sort((a, b) => b.n - a.n),
      ) +
      hacer(r) +
      (conPasado() ? ancho('dos', mapa()) : '') +
      ancho(conPasado() ? 'todo' : 'dos', unaDeCada()),
  );
});
/** Con menos llamadas, la proporción entre respuestas no dice nada. */
const MIN_LLAMADAS = 20;
const vCuposJ = conI(() => {
  const r = res();
  const k = r.cupos;
  const q = r.respuestas;
  const { total: a, previo: p } = I();
  const queda = x => (x.tomado ? `Lo tomó ${x.tomado}` : momento(x) > AHORA ? 'Por ofrecer' : 'Se perdió');
  const hayRespuestas = q.acepto + q.rechazo + q.noContesto >= MIN_LLAMADAS;
  return pagina(
    cifrasJ([
      { i: 'cupos', t: 'Liberados', v: a.liberados, p: cambio(a.liberados, p.liberados, 0) },
      {
        k: 'recuperados',
        hay: esHoy() && k.recuperados.length,
        i: 'vuelta',
        t: 'Recuperados',
        v: a.recuperados,
        p: cambio(a.recuperados, p.recuperados, 1),
      },
      {
        k: 'sinTomar',
        hay: esHoy() && k.perdidos.length,
        i: 'cruz',
        mal: 1,
        t: 'Perdidos',
        v: a.perdidos,
        p: cambio(a.perdidos, p.perdidos, -1),
      },
      {
        k: 'abiertos',
        hay: k.abiertos.length,
        i: 'campana',
        t: 'Por ofrecer',
        v: k.abiertos.length,
        p: 'En este momento',
      },
    ]),
    ancho(
      hayRespuestas ? '' : 'dos',
      conPasado()
        ? evolucion('Cupos recuperados', 'Horas canceladas que alguien volvió a ocupar', s => s.recuperados)
        : porEspecialidad(
            'Cupos recuperados',
            'De los liberados, por especialidad',
            x => x.recuperados,
            x => x.liberados,
          ),
    ) +
      (hayRespuestas
        ? barrasJ('Qué responden al llamar', 'Llamadas registradas en el sistema', [
            { t: 'Aceptó', n: q.acepto },
            { t: 'Rechazó', n: q.rechazo },
            { t: 'No contestó', n: q.noContesto },
          ])
        : '') +
      hacer(r) +
      ancho(
        'todo',
        tablaJ(
          'Cupo por cupo',
          'Horas liberadas por cancelaciones, de la más lejana a la más próxima',
          ['Hora del cupo', 'Especialidad', 'Centro', 'Resultado', 'Llamadas'],
          E.cupos
            .filter(mio)
            .sort((a, b) => momento(b) - momento(a))
            .slice(0, 12)
            .map(x => [
              `${x.fecha === HOY ? 'Hoy' : diaDe(x.fecha).c} ${x.hora}`,
              x.esp,
              CENTROS[x.centro],
              queda(x),
              E.ofertas.filter(o => o.cupo === x.id && !o.anulada).length,
            ]),
          'Aún no se ha liberado ningún cupo.',
          [1, 2, 3],
        ),
      ),
    true,
  );
});
const vAsis = conI(() => {
  const r = res();
  const x = r.asistencia;
  const { total: a, previo: p, porEsp } = I();
  const ries = new Set(x.riesgo);
  const prox = E.citas.filter(c => mio(c) && pendiente(c) && falta(c) > 0);
  return pagina(
    cifrasJ([
      {
        k: 'noAsistio',
        hay: esHoy() && x.faltaron,
        i: 'cruz',
        mal: 1,
        t: 'No llegaron',
        v: a.faltaron,
        p: cambio(a.faltaron, p.faltaron, -1),
      },
      {
        k: 'sinConfirmar',
        hay: x.sinConfirmar.length,
        i: 'mensaje',
        t: 'Sin confirmar',
        v: x.sinConfirmar.length,
        p: 'Citas próximas',
      },
      { k: 'riesgo', hay: x.riesgo.length, i: 'alerta', t: 'Podrían faltar', v: x.riesgo.length, p: 'Citas próximas' },
    ]),
    (conPasado() ? evolucion('No llegaron', 'Cantidad de citas', s => s.faltaron) : porMes()) +
      ancho(
        conPasado() || E.asistencias.meses.length ? '' : 'dos',
        barrasJ(
          'Faltas por especialidad',
          'De las citas cuya hora ya se resolvió',
          porEsp
            .map(e => ({ t: e.k, n: e.faltaron, v: `${e.faltaron} de ${e.faltaron + e.llegaron}`, c: 'mal' }))
            .sort((a, b) => b.n - a.n),
        ),
      ) +
      hacer(r) +
      ancho(
        'dos',
        tablaJ(
          'Próximos días',
          'Cantidad de citas',
          ['Día', 'Total', 'Confirmadas', 'Sin confirmar', 'Podrían faltar'],
          [...new Set(prox.map(c => c.fecha))]
            .sort()
            .slice(0, 7)
            .map(f => {
              const l = prox.filter(c => c.fecha === f);
              const s = l.filter(c => c.estado === 'agendada').length;
              return [
                f === HOY ? 'Resto de hoy' : diaDe(f).l.replace(/ de .*/, ''),
                l.length,
                l.length - s,
                s,
                l.filter(c => ries.has(c.id)).length,
              ];
            }),
        ),
      ),
  );
});
const vEsperaJ = conI(() => {
  const r = res();
  const i = I();
  const l = E.espera.filter(mio);
  const d = l.map(p => diasEspera(p.desde));
  const tramo = (a, b) => d.filter(n => n >= a && n <= b).length;
  const max = x => Math.max(0, ...l.filter(p => p.esp === x).map(p => diasEspera(p.desde)));
  const pr = Object.fromEntries(r.porPrioridad.map(p => [p.prio, p]));
  const tramos = columnas(
    'Cuánto llevan esperando',
    'Personas, según sus semanas de espera',
    [
      ['Hasta 2', 0, 14],
      ['2 a 4', 15, 28],
      ['4 a 6', 29, 42],
      ['Más de 6', 43, 1e5],
    ].map(([t, a, b]) => ({ t, n: tramo(a, b) })),
    'anchas',
  );
  const prioridad = dona(
    'Por prioridad',
    'Personas en la lista',
    [
      { t: 'Alta', n: pr.Alta.personas, c: 'd1' },
      { t: 'Media', n: pr.Media.personas, c: 'd2' },
      { t: 'Baja', n: pr.Baja.personas, c: 'd3' },
    ],
    'personas',
  );
  return pagina(
    cifrasJ([
      {
        i: 'reloj',
        t: 'Espera promedio',
        v: i.espera,
        u: 'días',
        p: cambio(
          i.espera,
          i.esperaAntes,
          -1,
          [],
          Math.abs(i.espera - i.esperaAntes) >= 3 && Math.abs(i.espera - i.esperaAntes) >= 0.1 * i.esperaAntes,
        ),
      },
      {
        k: 'esperando',
        hay: l.length,
        i: 'persona',
        t: 'Esperando',
        v: l.length,
        u: l.length === 1 ? 'persona' : 'personas',
        p: 'En este momento',
      },
      {
        k: 'largas',
        hay: r.espera.largas,
        i: 'alerta',
        mal: 1,
        t: 'Más de 6 semanas',
        v: r.espera.largas,
        u: r.espera.largas === 1 ? 'persona' : 'personas',
        p: 'En este momento',
      },
    ]),
    tramos +
      prioridad +
      hacer(r) +
      ancho(
        'todo',
        tablaJ(
          'Por especialidad',
          'Primero donde más se espera',
          ['Especialidad', 'Personas', 'Días promedio', 'Días máximo'],
          [...r.porEspecialidad]
            .filter(x => x.espera.personas)
            .sort((a, b) => b.espera.promedio - a.espera.promedio)
            .map(x => [x.esp, x.espera.personas, x.espera.promedio, max(x.esp)]),
          'Nadie espera.',
        ),
      ),
    true,
  );
});
const vEspJ = conI(() => {
  const todas = conPerdida(I().porEsp);
  const x = todas.find(e => e.k === V.jesp);
  const filtro = filtroJ(
    `<div class="seg ch" role="group" aria-label="Especialidad">${['', ...todas.map(e => e.k)]
      .map(
        (e, i) => `<button id="je-${i}" data-je="${e}" aria-pressed="${e === (x?.k || '')}">${e || 'Todas'}</button>`,
      )
      .join('')}</div>`,
  );
  if (!x)
    return (
      `<main class="pagina jefat">${cabecera()}${filtro}` +
      `${tablaJ(
        'Comparación',
        'Elige una especialidad arriba para ver más',
        [
          'Especialidad',
          'Código N°231',
          `${unidadLarga()} de pérdida`,
          'Cupos liberados',
          'Cupos recuperados',
          'No llegaron',
          'En espera',
          'Días de espera',
        ],
        todas.map(e => [
          e.k,
          E.norma.especialidades[e.k]
            ? `<span title="${E.norma.especialidades[e.k].oficial}">${E.norma.especialidades[e.k].codigo}</span>`
            : '–',
          e.perd,
          e.liberados,
          e.recuperados,
          e.faltaron,
          e.personas,
          e.espera,
        ]),
      )}</main>`
    );
  const hoy = E.citas.filter(c => mio(c) && c.esp === x.k && c.fecha === HOY);
  return (
    `<main class="pagina jefat">${cabecera()}${filtro}${cifrasJ([
      { i: 'reloj', mal: 1, t: 'Tiempo perdido', v: x.perd, u: uT(), p: `De ${T(x.agendado)} ${uT()} en agenda` },
      { i: 'cupos', t: 'Cupos recuperados', v: x.recuperados, p: `De ${x.liberados} liberados` },
      {
        i: 'persona',
        mal: 1,
        t: 'No llegaron',
        v: x.faltaron,
        u: x.faltaron === 1 ? 'cita' : 'citas',
        p: `De ${x.faltaron + x.llegaron} citas`,
      },
      { i: 'fila', t: 'Espera promedio', v: x.espera, u: 'días', p: plural(x.personas, 'persona', 'personas') },
    ])}` +
    `<div class="parj">${motivos(x)}${tablaJ(
      'Sus boxes hoy',
      'Cantidad de citas',
      ['Box', 'Profesional', 'Citas', 'Atendidas', 'No llegaron'],
      PROFESIONALES.filter(p => mio(p) && p.esp === x.k).map(p => {
        const l = hoy.filter(c => c.prof === p.id);
        return [
          `Box ${p.box}${V.jc ? '' : ', ' + CENTROS[p.centro].replace('Centro ', '')}`,
          p.id,
          l.filter(c => c.estado !== 'cancelada').length,
          l.filter(c => c.estado === 'atendida').length,
          l.filter(c => c.estado === 'no_asistio').length,
        ];
      }),
      '',
      [1],
    )}</div></main>`
  );
});

// ── El detalle de una cifra ──
const DETALLE = {
  noAsistio: ['No llegaron', 'Su hora pasó y no se presentaron.'],
  sinAviso: ['Cancelaron muy tarde', 'Con menos de 1 hora de aviso, el cupo ya no se ofrece.'],
  sinTomar: ['Nadie tomó el cupo', 'Se liberó a tiempo, pero llegó la hora y quedó vacío.'],
  recuperados: ['Cupos recuperados', 'Horas canceladas que alguien volvió a ocupar.'],
  abiertos: ['Cupos por ofrecer', 'Todavía se pueden recuperar.'],
  sinConfirmar: ['Citas sin confirmar', 'Primero las más cercanas.'],
  riesgo: ['Podrían faltar', 'No llegaron 2 o más veces en los últimos 90 días.'],
  esperando: ['Esperando', 'Por prioridad y, si es igual, primero quien ingresó antes.'],
  largas: ['Más de 6 semanas', 'Primero quien más espera.'],
};
function filasDetalle(k) {
  const r = res();
  const nom = x => (V.jc ? '' : `, ${CENTROS[x.centro]}`);
  const fl = (a, b, c, d) => `<li><time>${a}</time><div><b>${b}</b><span>${c}</span></div><em>${d}</em></li>`;
  if (k === 'esperando' || k === 'largas')
    return E.espera
      .filter(p => mio(p) && (k === 'esperando' || diasEspera(p.desde) > 42))
      .sort(k === 'largas' ? (a, b) => a.desde.localeCompare(b.desde) : ordenEspera)
      .map(p => fl(dias(diasEspera(p.desde)), p.pac, p.esp + nom(p), p.prio));
  const deCupo = ['recuperados', 'abiertos', 'sinTomar'].includes(k);
  const l = deCupo
    ? (k === 'sinTomar' ? r.cupos.perdidos : r.cupos[k]).map(cupoId)
    : (r.horas[k]?.ids || r.asistencia[k]).map(cita);
  return l
    .sort((a, b) => momento(a) - momento(b))
    .map(x =>
      fl(
        `${x.fecha === HOY ? 'Hoy' : diaDe(x.fecha).c} ${x.hora}`,
        deCupo ? x.tomado || x.esp : x.pac,
        `${deCupo && !x.tomado ? 'B' : x.esp + ', b'}ox ${x.box}${nom(x)}`,
        '',
      ),
    );
}
const vDetalle = () => {
  const [t, s] = DETALLE[V.det];
  const l = filasDetalle(V.det);
  return (
    `<div class="velo" data-cerrar></div><section class="hoja detj" role="dialog" aria-modal="true" aria-labelledby="t-hoja"><header><div>` +
    `<h2 id="t-hoja" tabindex="-1">${t}</h2><p>${s}</p></div>` +
    `<button class="cerrar" data-cerrar aria-label="Cerrar">${icono('M5 5l10 10M15 5L5 15', 20, 20, 1.8)}</button></header>` +
    `<ul>${l.join('') || '<li class="vacio">Ya no queda nada aquí.</li>'}</ul></section>`
  );
};
function clicJefa(d, b) {
  if (d.det) {
    V.det = d.det;
    V.detDe = b.id;
    pintar('#t-hoja');
    if (!quieto.matches)
      q('.hoja').animate(
        [
          { transform: 'translateX(40px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
  } else if ('jc' in d) {
    V.jc = d.jc;
    pintar('#jc-' + d.jc);
    traerI(true);
  } else if (d.per) {
    V.per = localStorage.periodo = d.per;
    pintar('#pe-' + d.per);
    traerI(true);
  } else if ('je' in d) {
    V.jesp = d.je;
    pintar('#' + b.id);
  } else if ('pdf' in d) guardarPdf();
  else return false;
  return true;
}
