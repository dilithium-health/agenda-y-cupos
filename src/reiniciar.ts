import { rmSync } from 'node:fs';
// Borra la base de demostración completa. Al volver a iniciar, se cargan de nuevo los datos.
const ruta = process.env.BASE ?? 'cupos.db';
for (const f of [ruta, ruta + '-wal', ruta + '-shm']) rmSync(f, { force: true });
console.log('Base borrada. Ejecuta: npm start');
