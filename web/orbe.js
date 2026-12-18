// Orbe del asistente: respira y mezcla su luz sin girar ni desplazarse, para acompañar sin marear.
// Alrededor, cada punto fijo es una cita de hoy, en orden de hora desde arriba; se enciende la que nombra el asistente.
const ORBE = { t: 0, antes: 0, cuadro: 0, onda: 9, tinte: null, meta: [123, 75, 208], puntos: [], foco: -1 };
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const VUELTA = 2 * Math.PI;
// Manchas de luz: color, centro, cuánto se apartan de él, segundos por ciclo en cada eje y tamaño. La última toma el color de la sugerencia.
const LUCES = [
  [[126, 92, 232], -0.34, 0.38, 0.2, 17, 23, 1.15],
  [[92, 150, 250], 0.46, 0.3, 0.24, 21, 16, 1.05],
  [[226, 138, 222], -0.42, -0.3, 0.22, 19, 26, 0.95],
  [[168, 214, 255], 0.34, -0.46, 0.18, 24, 18, 0.85],
  [null, 0.04, 0.1, 0.26, 15, 20, 0.74],
];

function enfocar(id, color) {
  const l = E.citas
    .filter(
      c => (c.centro === V.centro && c.fecha === HOY && c.estado !== 'cancelada') || (c.id === id && c.fecha === HOY),
    )
    .sort((a, b) => momento(a) - momento(b) || a.id - b.id);
  const llave = (id ?? '') + (color || '');
  ORBE.puntos = l.map(c => c.estado === 'atendida');
  ORBE.foco = l.findIndex(c => c.id === id);
  ORBE.meta = (color || '123,75,208').split(',').map(Number);
  if (ORBE.llave !== undefined && llave !== ORBE.llave && !quieto.matches) ORBE.onda = 0;
  ORBE.llave = llave;
  pedir();
}
const pedir = () => {
  if (!ORBE.cuadro) ORBE.cuadro = requestAnimationFrame(dibujarOrbe);
};
function dibujarOrbe(ahora) {
  ORBE.cuadro = 0;
  const cv = $('holo2') || $('holo');
  if (!cv) {
    ORBE.antes = 0;
    return;
  }
  const fija = quieto.matches;
  const dt = Math.min(0.05, ORBE.antes ? (ahora - ORBE.antes) / 1000 : 0.016);
  ORBE.antes = fija ? 0 : ahora;
  if (!fija) {
    ORBE.t += dt;
    ORBE.onda += dt;
  }
  const k = fija || !ORBE.tinte ? 1 : 1 - Math.exp(-dt * 1.6);
  const tinte = (ORBE.tinte = (ORBE.tinte || ORBE.meta).map((v, i) => v + (ORBE.meta[i] - v) * k));
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  const e = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(W * e) || cv.height !== Math.round(H * e)) {
    cv.width = Math.round(W * e);
    cv.height = Math.round(H * e);
  }
  const g = cv.getContext('2d');
  const t = ORBE.t;
  const cx = W / 2;
  const cy = H * 0.5;
  const L = Math.min(H, W);
  const R = L * 0.315;
  const aire = Math.sin((t * VUELTA) / 7);
  const r = R * (1 + 0.022 * aire);
  const rgba = (c, a) => `rgba(${c.map(Math.round)},${a})`;
  const luz = (x, y, radio, pasos) => {
    const l = g.createRadialGradient(x, y, 0, x, y, radio);
    pasos.forEach(([p, c]) => l.addColorStop(p, c));
    return l;
  };
  g.setTransform(e, 0, 0, e, 0, 0);
  g.clearRect(0, 0, W, H);
  // Resplandor: crece con la respiración.
  g.fillStyle = luz(cx, cy, R * 1.6, [
    [0.5, rgba(tinte, 0.16 + 0.05 * aire)],
    [0.72, rgba([140, 120, 240], 0.07)],
    [1, 'rgba(140,120,240,0)'],
  ]);
  g.fillRect(0, 0, W, H);
  // Al cambiar de sugerencia, una sola onda suave.
  if (ORBE.onda < 1.6) {
    const f = ORBE.onda / 1.6;
    g.strokeStyle = rgba(tinte, 0.45 * (1 - f) ** 2);
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cy, R * (1.02 + 0.5 * (1 - (1 - f) ** 3)), 0, VUELTA);
    g.stroke();
  }
  // Cuerpo: un borde apenas vivo.
  g.save();
  g.beginPath();
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * VUELTA;
    const q = r * (1 + 0.011 * Math.sin(3 * a + t * 0.42) + 0.009 * Math.sin(2 * a - t * 0.31));
    g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
  }
  g.closePath();
  g.clip();
  g.fillStyle = '#CDBDF6';
  g.fillRect(0, 0, W, H);
  const rosado = tinte.map((v, i) => v * 0.4 + [255, 176, 214][i] * 0.6); // el color se funde en rosado y no se ensucia contra el azul
  LUCES.forEach(([c, x, y, d, tx, ty, s], i) => {
    const px = cx + r * (x + d * Math.sin((t * VUELTA) / tx + i * 1.7));
    const py = cy + r * (y + d * Math.cos((t * VUELTA) / ty + i * 2.3));
    const col = c || tinte;
    g.fillStyle = luz(px, py, r * s, [
      [0, rgba(col, c ? 0.92 : 0.85)],
      [0.45, rgba(c || rosado, 0.5)],
      [1, rgba(c || rosado, 0)],
    ]);
    g.fillRect(0, 0, W, H);
  });
  // Vidrio: sombra en el contorno, luz arriba y un reflejo tenue abajo.
  g.fillStyle = luz(cx, cy - r * 0.12, r * 1.16, [
    [0.62, 'rgba(70,30,140,0)'],
    [1, 'rgba(70,30,140,.34)'],
  ]);
  g.fillRect(0, 0, W, H);
  g.fillStyle = luz(cx - r * 0.3, cy - r * 0.56, r * 0.78, [
    [0, 'rgba(255,255,255,.78)'],
    [0.4, 'rgba(255,255,255,.26)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  g.fillRect(0, 0, W, H);
  g.fillStyle = luz(cx + r * 0.2, cy + r * 1.02, r * 0.62, [
    [0, 'rgba(255,255,255,.5)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  g.fillRect(0, 0, W, H);
  g.restore();
  // Las citas de hoy, siempre en su lugar.
  const n = ORBE.puntos.length;
  const RA = L * 0.435;
  ORBE.puntos.forEach((lista, i) => {
    if (i === ORBE.foco) return;
    const a = (i / n) * VUELTA - VUELTA / 4;
    g.fillStyle = lista ? 'rgba(103,30,117,.62)' : 'rgba(103,30,117,.20)';
    g.beginPath();
    g.arc(cx + Math.cos(a) * RA, cy + Math.sin(a) * RA, 1.5, 0, VUELTA);
    g.fill();
  });
  if (ORBE.foco >= 0) {
    const a = (ORBE.foco / n) * VUELTA - VUELTA / 4;
    const x = cx + Math.cos(a) * RA;
    const y = cy + Math.sin(a) * RA;
    g.fillStyle = rgba(tinte, 0.18 + 0.06 * aire);
    g.beginPath();
    g.arc(x, y, 7.5, 0, VUELTA);
    g.fill();
    g.fillStyle = rgba(tinte, 1);
    g.beginPath();
    g.arc(x, y, 3.4, 0, VUELTA);
    g.fill();
  }
  if (!fija) pedir();
}
addEventListener('resize', pedir);
