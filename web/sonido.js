// Los sonidos de la aplicación, hechos por el navegador, sin archivos: la campanita del orbe, el timbal de un cupo recuperado,
// el toque de los interruptores de centro y de área, la burbuja de la lista de secretarias y el tintineo de las notificaciones.
// Suenan solo como respuesta a un clic propio, nunca solos ni como alarma.
let audio = null;
/** El navegador solo deja sonar si se abre durante el clic: si hay que esperar al servidor, se llama antes. */
function abrirAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  try {
    audio ??= new Audio();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    return audio;
  } catch {
    return null;
  }
}
/** Tres notas muy suaves que se abren una tras otra (quinta y novena), con un velo que las redondea. Menos de un segundo. */
function campanita() {
  if (!abrirAudio()) return;
  try {
    const t0 = audio.currentTime + 0.01;
    const velo = audio.createBiquadFilter();
    const salida = audio.createGain();
    velo.type = 'lowpass';
    velo.frequency.value = 3200;
    salida.gain.value = 0.07;
    velo.connect(salida).connect(audio.destination);
    for (const [hz, espera, fuerza] of [
      [587.33, 0, 1],
      [880, 0.07, 0.7],
      [1318.51, 0.15, 0.45],
    ]) {
      const t = t0 + espera;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(fuerza, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      o.connect(g).connect(velo);
      o.start(t);
      o.stop(t0 + 0.92);
    }
    setTimeout(() => salida.disconnect(), 1200);
  } catch {
    /* Sin audio disponible, el orbe funciona igual. */
  }
}
/** Bien hecho: un golpe de timbal, tenue y redondo, y cuatro campanas que se abren mientras suben los papelillos. */
function timbal(a = abrirAudio()) {
  if (!a) return;
  try {
    const t0 = a.currentTime + 0.01;
    const salida = a.createGain();
    const velo = a.createBiquadFilter();
    velo.type = 'lowpass';
    velo.frequency.value = 4200;
    salida.gain.value = 0.16;
    velo.connect(salida).connect(a.destination);
    const nota = (hz, t, fuerza, dura, ataque, baja = hz) => {
      const o = a.createOscillator();
      const g = a.createGain();
      o.frequency.setValueAtTime(hz, t);
      if (baja !== hz) o.frequency.exponentialRampToValueAtTime(baja, t + 0.11);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(fuerza, t + ataque);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
      o.connect(g).connect(velo);
      o.start(t);
      o.stop(t + dura + 0.02);
    };
    // El parche: cae de tono al golpear. Los armónicos hacen que también se oiga en el parlante de un notebook.
    nota(196, t0, 1, 0.75, 0.006, 146.83);
    nota(294, t0, 0.42, 0.5, 0.005, 220.25);
    nota(392, t0, 0.2, 0.32, 0.004, 293.66);
    // Campanas en re mayor, el mismo tono de la campanita.
    [
      [587.33, 0.13, 0.3],
      [739.99, 0.2, 0.26],
      [880, 0.27, 0.24],
      [1174.66, 0.34, 0.2],
    ].forEach(([hz, espera, f]) => {
      nota(hz, t0 + espera, f, 1.05, 0.012);
      nota(hz * 2.76, t0 + espera, f * 0.12, 0.35, 0.006);
    });
    setTimeout(() => salida.disconnect(), 1800);
  } catch {
    /* Sin audio disponible, la respuesta se registra igual. */
  }
}
/** Interruptor: dos toques sordos y secos, como con la yema del dedo. Suben al pasar a la derecha y bajan al volver. */
function toque(derecha, a = abrirAudio()) {
  if (!a) return;
  try {
    const t0 = a.currentTime + 0.005;
    const salida = a.createGain();
    const velo = a.createBiquadFilter();
    velo.type = 'lowpass';
    velo.frequency.value = 900;
    salida.gain.value = 0.028;
    velo.connect(salida).connect(a.destination);
    (derecha ? [330, 440] : [440, 330]).forEach((hz, i) => {
      const t = t0 + i * 0.045;
      const o = a.createOscillator();
      const g = a.createGain();
      // Entra en 8 ms, sin golpe, y se apaga enseguida, sin cola.
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(i ? 1 : 0.7, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g).connect(velo);
      o.start(t);
      o.stop(t + 0.08);
    });
    setTimeout(() => salida.disconnect(), 300);
  } catch {
    /* Sin audio disponible, el interruptor funciona igual. */
  }
}
/** Lista de secretarias: una burbuja muy tenue. El tono sube rápido, como al salir del agua; al cerrarse, baja. */
function burbuja(abre, a = abrirAudio()) {
  if (!a) return;
  try {
    const t = a.currentTime + 0.005;
    const o = a.createOscillator();
    const g = a.createGain();
    const [de, hasta] = abre ? [320, 780] : [560, 290];
    o.frequency.setValueAtTime(de, t);
    o.frequency.exponentialRampToValueAtTime(hasta, t + 0.07);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.028, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.11);
    o.onended = () => g.disconnect();
  } catch {
    /* Sin audio disponible, la lista funciona igual. */
  }
}
/** Notificaciones: una campana chica y lejana, con dos notas muy suaves, al abrir la lista. */
function tintineo(a = abrirAudio()) {
  if (!a) return;
  try {
    const t0 = a.currentTime + 0.005;
    const salida = a.createGain();
    salida.gain.value = 0.024;
    salida.connect(a.destination);
    for (const [hz, espera, fuerza, dura] of [
      [1174.66, 0, 0.8, 0.4],
      [1174.66 * 2.76, 0, 0.07, 0.12],
      [1760, 0.09, 0.6, 0.5],
    ]) {
      const t = t0 + espera;
      const o = a.createOscillator();
      const g = a.createGain();
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(fuerza, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
      o.connect(g).connect(salida);
      o.start(t);
      o.stop(t + dura + 0.01);
    }
    setTimeout(() => salida.disconnect(), 800);
  } catch {
    /* Sin audio disponible, la lista funciona igual. */
  }
}
