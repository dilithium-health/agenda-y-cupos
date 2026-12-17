// Anillo: cápsulas de vidrio en perspectiva, como las horas del día. Una encendida: el cupo liberado.
let giro = 0, incl = 0, meta = 0, cuadro = 0, cruce = 0; // cruce: en qué momento se empezó a cruzar el anillo, o 0
const CRUCE = 640;
function anillo(cupos) {
  cancelAnimationFrame(cuadro); cruce = 0;
  const c = document.getElementById('anillo'); if (!c) return;
  const g = c.getContext('2d'), quieto = matchMedia('(prefers-reduced-motion: reduce)').matches, N = 60,
    encendidas = [14, 24, 4, 34, 54, 44].slice(0, cupos);
  const mezcla = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), rgb = (v, o = 1) => `rgba(${v},${o})`;
  const MOR = [112, 34, 128], AZU = [48, 127, 226], CLARO = [236, 233, 246], LUZ = [255, 112, 64];
  let antes = performance.now();
  const dibujar = t => {
    if (!c.isConnected) return;
    const W = c.clientWidth, H = c.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    if (!quieto) giro += Math.min(t - antes, 50) * .00003; antes = t;
    // Al ingresar, el anillo crece hasta pasar por los lados, como si se cruzara, y se desvanece al final.
    const c1 = cruce ? Math.min(Math.max((t - cruce) / CRUCE, 0), 1) : 0, zoom = 1 + 2.6 * c1 ** 2.4; g.globalAlpha = 1 - Math.max(0, (c1 - .4) / .6);
    incl += (meta - incl) * .05;
    const chico = W < 700, RX = chico ? W * .78 : Math.min(W * .43, 690), RY = Math.min(chico ? 1e4 : RX * .5, H * (chico ? .335 : .315)) + incl * 22,
      cx = W / 2, cy = H * (chico ? .515 : .535), base = chico ? 58 : Math.min(RX * .15, H * .105);
    const l = Array.from({ length: N },
      (_, i) => { const a = i / N * Math.PI * 2 + giro; return { i, x: Math.cos(a), z: Math.sin(a) }; }).sort((p, q) => p.z - q.z);
    for (const { i, x, z } of l) {
      const p = (z + 1) / 2, e = (.42 + p * .78) * zoom, w = base * .27 * e, h = base * (.8 + .42 * Math.sin(i * 1.7) * Math.sin(i * .53)) * e, X = cx +
        x * RX * zoom * (.9 + p * .1), Y = cy + z * RY * zoom, luz = encendidas.includes(i);
      const tono = luz ? LUZ : mezcla(mezcla(MOR, AZU, (x + 1) / 2), CLARO, (1 - p) * .72), o = luz ? 1 : .35 + p * .6;
      // Reflejo en el piso
      let f = g.createLinearGradient(0, Y, 0, Y + h * .7); f.addColorStop(0, rgb(tono, .2 * p)); f.addColorStop(1, rgb(tono, 0)); g.fillStyle = f;
        g.beginPath(); g.roundRect(X - w / 2, Y + 3 * e, w, h * .7, w / 2); g.fill();
      // Los halos se encienden por turnos: uno arriba mientras los demás descansan.
      if (luz) { const turno = encendidas.indexOf(i) / encendidas.length * Math.PI * 2,
        s = quieto ? .35 : .1 + .4 * Math.max(0, Math.sin(t / 1500 - turno)) ** 2, q = g.createRadialGradient(X, Y - h / 2, 0, X, Y - h / 2, h);
        q.addColorStop(0, rgb(LUZ, .5 * s)); q.addColorStop(1, rgb(LUZ, 0)); g.fillStyle = q;
        g.fillRect(X - h, Y - h * 1.5, h * 2, h * 2); }
      // Cuerpo con canto iluminado a la izquierda y sombra a la derecha
      f = g.createLinearGradient(X - w / 2, 0, X + w / 2, 0); f.addColorStop(0, rgb(mezcla(tono, [255, 255, 255], .5), o));
        f.addColorStop(.28, rgb(mezcla(tono, [255, 255, 255], .18), o)); f.addColorStop(.7, rgb(tono, o));
        f.addColorStop(1, rgb(mezcla(tono, [30, 8, 44], .3), o));
      g.fillStyle = f; g.beginPath(); g.roundRect(X - w / 2, Y - h, w, h, w / 2); g.fill();
      f = g.createLinearGradient(0, Y - h, 0, Y); f.addColorStop(0, 'rgba(255,255,255,.5)'); f.addColorStop(.35, 'rgba(255,255,255,0)');
        f.addColorStop(1, 'rgba(255,255,255,.16)'); g.fillStyle = f; g.beginPath(); g.roundRect(X - w / 2, Y - h, w, h, w / 2); g.fill();
    }
    if (!quieto) cuadro = requestAnimationFrame(dibujar);
  };
  dibujar(antes);
  if (quieto) new ResizeObserver(() => dibujar(0)).observe(c);
}
addEventListener('pointermove', e => { meta = e.clientY / innerHeight * 2 - 1; });
/** Salida del acceso: se cruza el anillo y recién entonces se entra. Sin animaciones, entra de inmediato. */
function cruzar(entrar) {
  const a = document.querySelector('.acceso');
  if (!a || matchMedia('(prefers-reduced-motion: reduce)').matches) return entrar();
  if (cruce) return;
  cruce = performance.now(); a.classList.add('sale');
  setTimeout(() => { if (!a.isConnected) return;
    document.getElementById('app').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }); entrar(); }, CRUCE);
}
