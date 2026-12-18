import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { abrir } from '../src/db';
import { importar } from '../src/importar';

// El servidor de verdad, lanzado desde otra carpeta, con los topes de la demo pública y escuchando solo en este computador.
const RAIZ = resolve(import.meta.dirname, '..');
let proceso: ChildProcess | undefined;
let puerto = 0;
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'servidor-'));
  const { CABECERA_IP: _, ...env } = process.env;
  proceso = spawn(process.execPath, [join(RAIZ, 'node_modules/tsx/dist/cli.mjs'), join(RAIZ, 'src/server.ts')], {
    cwd: dir,
    env: { ...env, PORT: '0', HOST: '127.0.0.1', BASE: join(dir, 'a.db'), VOLVER_AL_INICIO: '30' },
  });
  puerto = await new Promise<number>((listo, falla) => {
    proceso!.stdout!.on('data', d => {
      const m = /localhost:(\d+)/.exec(String(d));
      if (m) listo(Number(m[1]));
    });
    proceso!.once('exit', c => falla(new Error('El servidor terminó con ' + c)));
  });
}, 30_000);
afterAll(() => {
  proceso?.kill();
});

/** Un pedido con las cabeceras exactas que se indiquen, incluido Host. */
const pedir = (metodo: string, ruta: string, cabeceras: Record<string, string> = {}, cuerpo?: string) =>
  new Promise<{ status: number; headers: Record<string, unknown>; texto: string }>((listo, falla) => {
    const r = request(
      {
        host: '127.0.0.1',
        port: puerto,
        method: metodo,
        path: ruta,
        headers: { host: `localhost:${puerto}`, ...cabeceras },
      },
      res => {
        let texto = '';
        res.on('data', d => {
          texto += d;
        });
        res.on('end', () => listo({ status: res.statusCode!, headers: res.headers, texto }));
      },
    );
    r.on('error', falla);
    r.end(cuerpo);
  });
const JSON_ = { 'content-type': 'application/json' };

describe('El servidor publicado', () => {
  it('arranca desde otra carpeta y sirve la pantalla, las reglas y los datos', async () => {
    for (const r of ['/', '/reglas.js', '/api/estado']) expect((await pedir('GET', r)).status).toBe(200);
  });
  it('una ruta de la API que no existe responde en JSON y con las protecciones', async () => {
    const r = await pedir('GET', '/api/nada');
    expect(r.status).toBe(404);
    expect(JSON.parse(r.texto)).toEqual({ error: 'Esa ruta no existe' });
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
  });
  it('lo de la API no queda en el disco del navegador', async () => {
    expect((await pedir('GET', '/api/estado')).headers['cache-control']).toBe('no-store');
    expect((await pedir('GET', '/')).headers['cache-control']).toBe('no-cache');
  });
  it('escuchando solo en este computador, rechaza otra dirección aunque el origen coincida', async () => {
    const r = await pedir(
      'POST',
      '/api/reloj',
      { ...JSON_, host: 'malo.example', origin: 'http://malo.example' },
      '{"corre":false}',
    );
    expect(r.status).toBe(403);
  });
  it('el canal en vivo no pierde lugares: ni con HEAD, ni con pedidos encadenados en una conexión que se corta', async () => {
    for (let i = 0; i < 25; i++) expect((await pedir('HEAD', '/api/cambios')).status).toBe(204);
    const uno = `GET /api/cambios HTTP/1.1\r\nHost: localhost:${puerto}\r\n\r\n`;
    await new Promise<void>(listo => {
      const s = connect(puerto, '127.0.0.1', () => s.write(uno.repeat(20)));
      s.once('data', () => {
        s.destroy();
        setTimeout(listo, 300);
      });
    });
    const abiertos = await Promise.all(
      Array.from(
        { length: 20 },
        () =>
          new Promise<[Socket, string]>(listo => {
            const s = connect(puerto, '127.0.0.1', () => s.write(uno));
            s.once('data', d => listo([s, String(d).slice(9, 12)]));
          }),
      ),
    );
    expect(abiertos.map(x => x[1])).toEqual(Array(20).fill('200'));
    abiertos.forEach(x => x[0].destroy());
  });
  it('un cuerpo enorme se rechaza, venga con su largo o por partes', async () => {
    const grande = 'x'.repeat(70_000);
    expect((await pedir('POST', '/api/reloj', { ...JSON_, 'content-length': '70000' }, grande)).status).toBe(413);
    expect((await pedir('POST', '/api/reloj', { ...JSON_, 'transfer-encoding': 'chunked' }, grande)).status).toBe(413);
  });
  it('sin CABECERA_IP, inventar la cabecera X-Real-IP no salta el tope por dirección', async () => {
    const r: number[] = [];
    for (let i = 0; i < 185; i++)
      r.push((await pedir('POST', '/api/reloj', { ...JSON_, 'x-real-ip': `10.0.${i}.1` }, '{"corre":false}')).status);
    expect(r).toContain(429);
  });
});

describe('Al volver a encenderlo', () => {
  it('con la hora andando y horas apagado, queda detenido a las 17:00', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'servidor-'));
    const ruta = join(dir, 'a.db');
    const db = abrir(ruta);
    importar(db, 'datos/paquete', '2026-12-16 12:00');
    const poner = db.prepare('UPDATE ajustes SET valor = ? WHERE clave = ?');
    poner.run('1', 'corre');
    poner.run(String(Date.now() - 9 * 3600_000), 'real');
    db.close();
    const { CABECERA_IP: _, ...env } = process.env;
    const p = spawn(process.execPath, [join(RAIZ, 'node_modules/tsx/dist/cli.mjs'), join(RAIZ, 'src/server.ts')], {
      cwd: dir,
      env: { ...env, PORT: '0', HOST: '127.0.0.1', BASE: ruta, VOLVER_AL_INICIO: '0' },
    });
    try {
      const n = await new Promise<string>(listo =>
        p.stdout.on('data', d => {
          const m = /localhost:(\d+)/.exec(String(d));
          if (m) listo(m[1]!);
        }),
      );
      await new Promise(r => setTimeout(r, 1500));
      const x = (await (await fetch(`http://127.0.0.1:${n}/api/estado`)).json()) as { ahora: number; corre: boolean };
      expect([x.ahora % 1440, x.corre]).toEqual([17 * 60, false]);
    } finally {
      p.kill();
    }
  }, 30_000);
});
