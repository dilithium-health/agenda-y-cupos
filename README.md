# Dilithium Health

Gestión de agenda y cupos para un centro médico ambulatorio.

Herramienta para que la secretaria de un centro médico vea la agenda, registre quién llegó y ofrezca cada cupo liberado a la persona que corresponde. La jefa del centro ve cuántos cupos se liberaron y cuántos se recuperaron.

Está pensada para el computador de recepción, de escritorio o portátil. En el celular funciona, pero no es su uso principal.

Cumple todo lo pedido: las cinco historias de usuario, las reglas R1 a R7, los criterios CA1 a CA5 y los cuatro «suma si» (panel de la jefa, recordatorios por riesgo, códigos de la Norma N°231 y URL desplegada). Lo que se agregó fuera del enunciado está marcado como extra.

## Cómo ejecutar

Requiere Node 20 o superior. Se recomienda 22 o más: ahí SQLite se instala ya compilado.

```bash
npm install
npm start          # http://localhost:4340
npm test           # pruebas automáticas
npm run formato    # deja el código con el formato del proyecto
npm run reiniciar  # borra la base y vuelve a los datos iniciales
```

La hora parte detenida en la fecha de referencia, 16-12-2026 a las 12:00, la que indica el paquete. Junto a la hora, arriba, **Avanzar** la hace correr (1 minuto cada 5 segundos) y **+30 min** salta media hora; las dos llegan hasta las 17:00, cuando termina la jornada. A esa hora aparece **Reiniciar**, que vuelve a las 12:00 con los datos del paquete; también sirve `npm run reiniciar`, y la demo pública vuelve sola. Solo cambia la hora: no inventa llegadas.

La demo pública es compartida: lo que hace una persona lo ven las demás. Tras 30 minutos sin uso vuelve a los datos del paquete. En un computador propio eso está apagado y nada se borra solo.

Es una aplicación web: no hay que instalar nada. Quien quiera tenerla con su propio ícono y ventana puede usar «Agregar al Dock» en Safari, «Instalar» en Chrome o «Agregar a inicio» en el celular.

## Cómo está hecho

| Parte | Archivo |
|---|---|
| Reglas R1 a R7, sin base de datos ni pantalla | `src/reglas.ts` |
| Tablas y protecciones de la base (SQLite) | `src/db.ts` |
| Acciones, cada una en una transacción | `src/servicio.ts` |
| Asistente: qué conviene hacer primero | `src/asistente.ts` |
| API | `src/api.ts` |
| Carga de los CSV | `src/importar.ts` |
| Demo pública: vuelve a los datos originales | `src/demo.ts`, `Dockerfile` |
| Protecciones web y topes de la demo | `src/seguridad.ts` |
| Pantallas, un archivo por tema | `web/*.js` |
| Estilos, un archivo por sección; los colores con nombre están en `base.css` | `web/estilos/` |
| Pruebas: reglas, API, asistente, pantallas y jornadas al azar | `test/` |

La pantalla usa el mismo `reglas.ts` que el servidor para explicar, pero quien decide es siempre el servidor.

### API

| Método y ruta | Qué hace |
|---|---|
| `GET /api/estado` | Todo lo que muestra la pantalla, en un solo pedido |
| `GET /api/agenda?fecha=&centro=&profesional=` | Citas con estado, riesgo y cambios posibles |
| `POST /api/citas/:id/estado` | Cambia el estado y, si corresponde, libera el cupo |
| `GET /api/cupos` | Cupos liberados y quién tomó cada uno |
| `POST /api/citas/:id/avance` | Lleva la cita hasta un estado pasando por los intermedios |
| `GET /api/cupos/:id/candidatos` | A quién ofrecer, en orden, y quién queda fuera con su motivo |
| `POST /api/cupos/:id/ofertas` | Registra aceptó, rechazó o no contestó |
| `POST /api/citas` | Extra: agenda una cita a mano |
| `POST /api/citas/:id/horario` | Extra: mueve una cita pendiente de día, hora o box |
| `PUT /api/pacientes/:pac/telefono` | Extra: guarda el celular |
| `POST /api/citas/:id/codigo`, `/api/inasistencias/anulacion`, `/api/espera/:id/correccion` | Extra: corrige un dato mal ingresado, con motivo |
| `POST /api/espera` | Extra: agrega a alguien a la lista de espera con la fecha de hoy |
| `GET /api/norma` | Códigos oficiales de la Norma N°231 que usan los datos, con su nombre |
| `GET /api/correcciones` | Registro de correcciones |
| `POST /api/avisos/envio` | Extra: envía ahora a las citas elegidas (simulado) |
| `PUT /api/avisos` | Extra: enciende el recordatorio y elige 2, 4 o 24 horas |
| `POST /api/ofertas/:id/anulacion` | Corrige un error sin borrar |
| `GET /api/sugerencias?centro=C1` | Qué propone el asistente, en orden |
| `GET /api/comparacion?periodo=semana&centro=C1` | Un período frente al anterior: `hoy`, `tres`, `semana`, `mes` o `ano` |
| `GET /api/ofertas` | Historial, más la oferta que espera respuesta en cada cupo (`Por responder`) |
| `GET /api/resumen?centro=C1` | Indicadores de la jefa, de un centro o de todos |
| `POST /api/reinicio` | Terminada la jornada, vuelve a las 12:00 con los datos del paquete |
| `POST /api/reloj` | Hace avanzar, detiene (`corre`) o adelanta 30 minutos (`adelanta`) la hora de la demo, hasta las 17:00 |
| `GET /api/cambios` | Aviso en vivo para que todas las pantallas vean lo mismo |

## Decisiones

- **Las ofertas no se pueden borrar ni editar.** Lo impide la propia base de datos. Un error se corrige con una anulación, que queda registrada con hora y responsable.
- **Un solo selector registra cualquier estado.** Muestra los seis y apaga los que R1 no permite, con el motivo. Si alguien llega sin haber confirmado, un clic registra los dos pasos (`POST /api/citas/:id/avance`); la ruta de un paso sigue siendo estricta.
- **Cancelar y "no asistió" piden confirmación**, porque R1 no permite volver atrás.
- **Dos secretarias a la vez:** quien responde indica a quién llamó. Si la lista cambió mientras tanto, la segunda respuesta se rechaza y se avisa a quién corresponde.
- **El box lo dice cada cita, no el profesional.** Varios profesionales pueden compartir un box en distintos horarios, y uno puede usar más de un box. Cada box es una sola tarjeta con sus turnos.
- **R6 considera toda la duración de la cita**, no solo la hora de inicio.
- **R7 incluye el día 90** y cuenta también las inasistencias del día. Dos faltas el mismo día son dos; si un día está en la agenda y en el historial, se toman como las mismas citas.
- **R1, R5 y R6 también viven en la base de datos**, por si algo escribe sin pasar por el servicio.
- **Un profesional no atiende en dos boxes a la vez** al agendar o mover a mano. El enunciado solo habla del box, así que los datos cargados no se rechazan por eso.
- **Al cargar los datos**, una cita cancelada no deja cupo si su box ya se volvió a ocupar, y una persona repetida en la misma lista queda una vez, en el lugar que más la favorece.
- **Un cupo liberado no se ocupa a mano mientras quede alguien en la lista a quien ofrecerlo.** Nadie se salta el orden, tampoco la jefatura: si hay una razón clínica, se corrige la prioridad, con motivo y registro. Cuando la lista se agotó, la hora se puede agendar a otra persona y cuenta como recuperada. Mover una cita nunca usa un cupo liberado.
- **Quien pide hora hoy puede entrar a la lista de espera,** con su prioridad y la fecha del día. R4 se lee así: «quien espera» es quien está en la lista, porque sin prioridad ni fecha de ingreso R3 no puede ordenarlo.
- **Quien espera no espera una hora, sino una especialidad en un centro.** Por eso, al agendarle a mano cualquier hora de esa especialidad y centro, sale de la lista, igual que si aceptara un cupo. Lo mismo si recibe una cita al corregir un código, o si su hora atrasada se mueve al futuro. El enunciado no lo define. Si el código estaba mal y se corrige, la persona recupera su lugar.
- **Mover una cita no libera un cupo**, porque R2 solo lo hace por cancelación.
- **"En consulta" es una deducción:** la persona llegó, ya es su hora y aún no se marca atendida. R1 no tiene un estado propio para eso.
- **"No asistió" solo se acepta desde la hora de la cita.** El enunciado no lo exige, pero R2 supone que la hora ya pasó.
- **"Llegó" y "atendida" se registran el día de la cita**, aunque la persona llegue antes de su hora. Antes la cerrarían para siempre (R1) y su hora ya no se recuperaría (R2).
- **Una persona está una sola vez en cada lista**, y también lo impide la base de datos. Si al corregir un código o anular una aceptación vuelve a una lista donde ya estaba, queda en el lugar que más la favorece, como al cargar los datos. Si entretanto ya tiene otra hora de esa especialidad, no vuelve.
- **Una fecha de ingreso corregida** no puede ser futura ni de hace más de cinco años. Así no se adelanta a alguien con una fecha absurda.
- **Los pacientes se identifican por su código.** El único dato de contacto es el celular, que se puede anotar en la ficha porque la secretaria trabaja llamando; parte vacío. No se piden nombre ni RUT.
- **Los datos se corrigen, no se sobrescriben en silencio.** Se guarda el valor anterior, el nuevo, el motivo y quién; la jefa lo ve. Del teléfono solo queda que cambió, sin copiar el número.
- **Anular una inasistencia no cambia el estado de la cita**, porque R1 no lo permite. Solo deja de contar para R7.
- **El recordatorio de WhatsApp es simulado.** El envío real está fuera de alcance. Lo automático no sale con menos de 60 minutos: si la persona cancelara, por R2 el cupo ya no se recuperaría. El texto no menciona la especialidad. Cada envío tiene su día y hora según la cita, nunca antes de las 6:30. El mensaje es fijo y toma los datos de cada cita: recepción no maneja plantillas. Se guarda el texto que recibió cada persona.
- **Jefatura tiene una sección por tema** (horas perdidas, cupos, asistencia, lista de espera y especialidades), todas con la misma forma: cifras, detalle y qué conviene hacer. Esos consejos son reglas fijas, no IA. Las cifras marcadas con una flecha se abren y muestran de qué citas o personas salen. Los cálculos están en `src/indicadores.ts` y `src/periodos.ts`, con sus pruebas.
- **Jefatura compara por día, 3 días, semana, mes y año** con un período anterior del mismo largo, cortado en el mismo día y hora. En los gráficos, el día o mes en curso va punteado: un día a medias no es una mejora.
- **Una diferencia se llama mejor o peor solo si es más que azar:** el doble de la raíz de los casos sumados y al menos 10 %. Si no, dice «Parecido». En Hoy y 3 días hay pocos casos, así que solo se informa el valor anterior. El mapa de calor usa siempre 3 meses y nombra un momento solo si supera 3 desviaciones.
- **El informe en PDF** es una hoja A4 por período que guarda el propio navegador, sin librerías. No incluye códigos de pacientes.
- **Jefatura no muestra nada que no esté en los datos.** El paquete no trae la agenda de días anteriores, así que por ahora muestra solo hoy: los períodos de 3 días, semana, mes y año están a la vista, pero apagados, y se activan solos cuando haya citas de días anteriores. La asistencia de los últimos 6 meses sí viene: se usa para R7, en la ficha y en las faltas por mes.
- **Horas perdidas** suma inasistencias, cancelaciones con menos de 60 minutos y cupos que nadie tomó, sobre lo agendado hasta ese momento. Un cupo recuperado cuenta una sola vez. La marca de 20 % y la de 6 semanas salen del enunciado.
- **El asistente ordena las tareas, nunca a las personas.** `src/asistente.ts` estima los minutos de consulta que salva cada gestión: duración × probabilidad de que cambie algo × urgencia del plazo. A quién le toca un cupo lo fija R3. Las probabilidades son supuestos declarados en el archivo, por ajustar con datos reales. Desde 30 minutos de atraso propone registrar la inasistencia; bajo el límite de R2 deja de pedir confirmaciones.
- **El asistente aplica reglas, no IA generativa.** El orden de la lista tiene que ser exacto y explicable.

## Extras, fuera del enunciado

Monitor (lo urgente fijo arriba, lo de hoy por hora y al final los cupos de otros días), campana con lo urgente desde cualquier pantalla, reubicar citas atrasadas, agendar y mover citas a mano, editar la ficha, recordatorio automático simulado, resumen del momento al tocar la esfera del asistente (con un sonido breve; también suenan, tenues, recuperar un cupo, abrir la campana y cambiar de centro, de área o de secretaria), recordatorios ordenados por riesgo y ficha del paciente.

## Qué quedó fuera

Inicio de sesión real, envío de llamadas o mensajes y conexión con la ficha clínica. Los nombres y turnos del equipo son inventados.

## Cómo lo llevaría a producción

Esta entrega prioriza que las reglas estén bien y se puedan comprobar. Para usarla con pacientes reales cambiaría esto, en este orden:

| Hoy | En producción | Por qué |
|---|---|---|
| Sin inicio de sesión | Cuentas con el sistema de identidad del centro, permisos por rol y registro de quién vio y cambió qué | Es lo primero: hoy el nombre de quien registra no está verificado |
| Códigos `PAC-001` | Datos personales cifrados, con acceso mínimo y trazado | Son datos de salud |
| Agenda propia, cargada desde el paquete | Conexión con la agenda y la ficha clínica existentes, por HL7 FHIR | El centro ya tiene esos sistemas: esta aplicación debe leerlos, no reemplazarlos |
| Recordatorios simulados | Envío real por WhatsApp o SMS, con confirmación de entrega y respuesta de la persona | Es lo que más reduce las inasistencias |
| SQLite, un archivo en un servidor | PostgreSQL con respaldos, réplica y recuperación ante fallas | Varios servidores y continuidad del servicio |
| Pantallas sin framework, que arman el HTML como texto | Componentes, con React u otro equivalente | Con pocas pantallas fue más simple y liviano; para que un equipo las mantenga por años conviene una estructura conocida |
| Un servidor, sin monitoreo | Varios, con monitoreo, alertas y despliegue automático tras las pruebas | Saber de una falla antes que la secretaria |

Lo que no cambiaría: las reglas en un solo archivo que usan el servidor y las pantallas, las protecciones de R1, R5 y R6 dentro de la base, el registro que no se edita ni se borra, y las pruebas. Las reglas no dependen de la base ni de las pantallas, así que ninguno de estos cambios obliga a reescribirlas.

## Seguridad

- **Otro sitio web no puede registrar nada** desde el mismo navegador: los cambios exigen el mismo origen y JSON. Si el servidor escucha solo en el computador, responde únicamente a direcciones locales; `HOST=0.0.0.0` es solo para la demo publicada.
- **La pantalla solo carga archivos propios** (CSP estricta) y no se puede incrustar en otra página. Lo que escribe una persona se muestra como texto y, en el archivo descargado, no actúa como fórmula. Los datos cargados no pueden traer marcas de HTML ni fechas imposibles: la carga los rechaza entera.
- **Lo que responde la API no queda guardado** en el disco del navegador, porque puede traer teléfonos.
- **La demo pública tiene topes** por dirección y en total. La dirección es la de la conexión; detrás de un proxy, solo la cabecera que se declare en `CABECERA_IP` (en Railway, `X-Real-IP`, que su proxy siempre reescribe). La demo vuelve a los datos del paquete a los 30 minutos sin uso, a las 6 horas o a los 3.000 cambios aceptados. Si el aviso en vivo no está disponible, la pantalla consulta cada 5 segundos.
- **El estado se calcula una vez por cada cambio** y se reutiliza, así que pedirlo muchas veces no frena al resto. El contenedor corre sin permisos de administrador y con la imagen base fija.
- **Límite conocido:** no hay inicio de sesión, así que el nombre de quien registra no está verificado. Cualquiera puede cambiar la demo compartida. Con pacientes reales sería lo primero por agregar.

Está en `src/seguridad.ts`, con sus pruebas en `test/seguridad.test.ts`. La auditoría se hizo con agentes de IA: cinco atacaron la aplicación por frentes distintos y tres verificadores independientes revisaron cada uno de los 31 hallazgos; después, seis agentes atacaron la versión corregida y otros tres hicieron la revisión final. Todo lo confirmado está corregido, con pruebas en `test/endurecimiento.test.ts` y `test/servidor.test.ts`, y no quedan fallas críticas, altas ni medias conocidas.

## Cómo se prueban las reglas

Además de los criterios de aceptación, `test/azar.test.ts` simula jornadas completas con acciones al azar y compara cada resultado con un verificador que no usa `src/reglas.ts`. También lanza cuatro procesos que responden a la vez por los mismos cupos. `JORNADAS=1500 npm test` hace una corrida más larga.

## Datos y supuestos

El paquete está sin cambios en `datos/paquete`. Sus casos de aceptación, incluidos los dos ejemplos adicionales, se leen de `ejemplos_aceptacion.json` y corren en `test/paquete.test.ts`.

- **Códigos de la Norma Técnica N°231:** cada especialidad guarda su código oficial, y la carga falla si no existe en la lista del paquete. También se guardan tipo de consulta, tipo de identificador, DEIS, región y comuna. En pantalla se usa el nombre que trae la agenda; el oficial se ve en Especialidades (por ejemplo, «Salud mental» es el código 48, Psiquiatría Adulto).
- **Centro de cada cita:** `agenda.csv` no lo trae. Según el LEEME, toda la agenda es de CEN-01. CEN-02 solo tiene lista de espera, y así se ve.
- **Canceladas que ya vienen en la agenda:** el archivo no dice cuándo se cancelaron. Se asumen conocidas a la hora de referencia, así que las cinco, todas de los días siguientes, parten como cupos por ofrecer.
- **Teléfonos:** no vienen en el paquete y no se inventan. Se pueden anotar en la ficha; si hay, se muestran al ofrecer un cupo. El recordatorio es simulado, así que no los necesita.
- **Nombres de centro:** en pantalla se muestran cortos, Providencia y Ñuñoa.
- **Horario para agendar y mover a mano:** se asume de 08:30 a 17:00, con pausa de 13:00 a 14:00, de lunes a viernes y sin los feriados de fecha fija. Lo exige el servidor, siempre con una hora futura; la pantalla solo propone esas horas. Los feriados que cambian cada año no están.

## Bibliotecas y materiales de terceros

| Qué | Para qué | Licencia |
|---|---|---|
| Hono y `@hono/node-server` | Servidor y API | MIT |
| better-sqlite3 | Base de datos SQLite | MIT |
| Zod | Validar lo que llega a la API | MIT |
| esbuild | Llevar `reglas.ts` a la pantalla | MIT |
| tsx | Ejecutar TypeScript | MIT |
| Vitest, TypeScript y tipos de Node y SQLite | Pruebas y revisión de tipos | MIT; TypeScript, Apache 2.0 |
| Letras Geist e Italiana | Textos y palabras del acceso | SIL Open Font 1.1, copia en `web/fuentes` |

Las versiones exactas están en `package-lock.json`. Los datos son del paquete del desafío. Los sonidos los genera el navegador, sin grabaciones.

## Uso de IA

Usé Claude Code (Anthropic) para diseñar, programar, probar y documentar. El código lo escribió la IA; yo decidí qué construir, revisé cada pantalla usándola y pedí los cambios. No edité el código a mano. La aplicación no usa IA al funcionar: el asistente son reglas fijas.

### Qué corregí

| Qué propuso o hizo la IA | Qué pedí y por qué |
|---|---|
| Un calendario grande y un panel con muchas tarjetas | Cambiarlo por boxes y una tarea a la vez. Mostraba mucho y no decía qué hacer. |
| Historial inventado para comparar meses, teléfonos ficticios y llegadas simuladas | Sacarlos. Jefatura solo muestra lo que está en los datos. |
| Cupos liberados y ofertas solo en secciones aparte | Llevarlos al Resumen: es lo que pide la historia de la jefa. |
| Al agendar, los cupos cancelados no aparecían, y al mostrarlos se confundían con las horas libres | Mostrar solo las horas que se pueden dar y decir aparte cuáles son de la lista de espera. |
| Quien llamaba pidiendo hora no tenía cómo entrar a la lista | Permitir agregarlo, con su prioridad y la fecha del día. |

También descarté una idea mía: que la jefatura pudiera saltarse la lista. Rompe R3 y R4; si hay una razón clínica, se corrige la prioridad y queda registrado.

### Cómo lo validé

- **Casos oficiales:** los resultados esperados se leen de `ejemplos_aceptacion.json`; no están copiados en las pruebas.
- **Verificador aparte:** jornadas al azar comparadas con las reglas escritas de nuevo, desde el enunciado y en SQL, sin usar `src/reglas.ts`.
- **Sabotajes:** errores puestos a propósito en las siete reglas, para comprobar que las pruebas los detectan.
- **Varios procesos a la vez** respondiendo por los mismos cupos.
- **Cifras de Jefatura** recalculadas directo desde los CSV.
- **Ataques con agentes:** cinco agentes atacaron la aplicación por frentes distintos (reglas, navegador, saturación, código y publicación), y cada hallazgo lo revisaron tres agentes más por separado: uno lo reproducía, otro intentaba refutarlo y otro medía su impacto.

### Qué fallas aparecieron

Las primeras pruebas pasaban y aun así había errores. Todos los que siguen están corregidos, y cada uno quedó con su prueba. La revisión encontró, entre otros:

- Dos inasistencias el mismo día contaban como una (R7).
- Una oferta se podía reemplazar en la base sin dejar rastro (R5).
- Anular una aceptación ya movida a otro día reabría un cupo sobre un box ocupado (R6).
- Con un formulario abierto, una tecla podía responder la oferta de la pantalla de atrás.
- Encadenando una corrección y una anulación, una persona podía quedar dos veces en la misma lista y tomar dos cupos.
- CA2 se podía leer de dos formas. Se cubrieron ambas antes de tener el paquete, y el archivo oficial confirmó la más literal.

### Límites

Las pruebas también las escribió la IA. El verificador aparte y los sabotajes reducen ese riesgo, pero no lo eliminan. Nadie de recepción ha usado la herramienta todavía. El detalle está en `BITACORA_IA.md`.
