# Grupos de WhatsApp: qué hace el asistente y por qué salió la gráfica tres veces

Caso visto el 1 de diciembre de 2026, alrededor de las 12:31 a 12:38, hora de Lima, en el grupo de asistencias.

Equipo: **ZGRU1026074 4G DONOFRIO HELADOS S.A. / PVEA COMAS**, teléfono de tienda 919893625, cotización 10020263499.

En seis minutos el grupo recibió **tres gráficas de 12 h iguales** y **una sola tabla**. Las tres gráficas llevan el mismo pie:

- «El evento continúa.»
- Retorno −10.8 °C, suministro −11.5 °C.
- «Se alejó 4.3 °C del rango.»
- «¿Ya llamaron al cliente? ¿Cuál es el estatus de la atención?»
- Etiquetas de Sandra, Mario, German, Angie, German Zgroup y Mario Matumay.

La tabla de datos de ese equipo sale una vez, a las 12:38. Arriba en la misma captura hay otra tabla, de las 23:36, que es **otro equipo** (ZGRU5248302 MAKRO HUANCAYO). No forma parte de esta repetición.

## Por qué la gráfica sale tres veces y la tabla una

El pie de esas tres imágenes es el texto de seguimiento (`textoContinuacion`). No es el relato del primer aviso. El reloj del asistente dice que ese texto, a la hora, va **sin imagen**, citado a la gráfica ya enviada. Una gráfica nueva solo toca a las 3 horas sin respuesta, o cuando se acaba el silencio de 3 horas después de una nota del grupo.

Lo que se ve no cumple ese reloj. Las tres burbujas dicen el mismo alejamiento de 4.3 °C. Ese número se calcula contra la distancia guardada en el aviso anterior. En cuanto el programa encola el seguimiento, guarda la distancia nueva. Una segunda decisión, seis minutos después, mediría desde −10.8 °C y diría «Sigue a la misma distancia», salvo que el retorno se hubiera movido otros 4.3 °C en ese rato. Las tres burbujas repiten 4.3 °C. Es **el mismo envío, entregado tres veces**, no tres lecturas nuevas.

El camino es este:

1. El ciclo de alertas decide `grafica` para ese caso y arma un trabajo: imagen de 12 h más el pie de «el evento continúa».
2. En el mismo paso encola un segundo trabajo, la tabla. La tabla no se reintenta sola: queda detrás, esperando su turno.
3. WhatsApp muestra la imagen y después la librería (`whatsapp-web.js`) rechaza la promesa. Pasa con las etiquetas del grupo: el cliente intenta el envío, el mensaje ya está en el chat y la llamada igual lanza error. El cliente reintenta una vez sin etiquetas. Si esa segunda llamada también falla, el error sube a la cola.
4. La cola de alertas, si el envío lanza, **vuelve a poner el mismo trabajo hasta tres veces** (`intentos < 3` en `drenarAlerta`). Mientras ese intento está colgado, la cola no saca el siguiente trabajo. Por eso la tabla no se cuela entre las gráficas.
5. El primer intento queda visible a las 12:31 y la llamada tarda en fallar. El segundo y el tercero salen juntos a las 12:37. Al tercero la llamada por fin responde bien. Recién ahí la tabla, que se encoló una sola vez y espera un minuto entre alertas del mismo grupo, sale a las 12:38.

Eso explica el recorte: tres gráficas idénticas y una tabla.

Hay un segundo riesgo, distinto, que también puede duplicar una gráfica. El ciclo de alertas corre cada 2 minutos y no tiene un candado. Si un ciclo todavía está evaluando cuando arranca el siguiente, los dos leen el reloj viejo (`ultimaGraficaAt` de hace 3 horas) y los dos encolan gráfica y tabla. Ese caso dejaría también tablas de más. En esta captura la tabla es una sola y el texto es idéntico, así que el peso está en el reintento del mismo trabajo, no en tres decisiones nuevas.

El reloj de 3 horas no es lo que disparó estas tres imágenes. Entre la primera y la tercera hay seis minutos.

## Qué hace el programa en un grupo

Cada 2 minutos el ciclo de alertas recorre los grupos activos y los equipos con alerta automática encendida. Un equipo puede estar en el grupo solo para consulta: ese no abre caso.

La sesión que escribe en los grupos es el número **51919860070**.

### Cuándo nace un caso

Se mira el equipo en este orden:

1. Cobertura inestable: más de 2 horas en wait, offline o sin trama reciente. El umbral del grupo, si es mayor, manda. No se dice que la temperatura esté bien.
2. Apagado, con el estado de potencia efectivo. Un falso apagado de StarCool (suministro y retorno a 4 °C del set) se trata como encendido. En Thermoking y Túnel, una fase por encima de 0.1 A también se trata como encendido.
3. Fuera de rango: el retorno válido está fuera de la banda. La banda es la del equipo si tiene mínimo y máximo propios; si no, la del set (±4, ±6, ±8 o ±10 según el set). Un retorno por encima de 120 °C o por debajo de −45 °C no se juzga. Un deshielo de hasta 2 horas se descuenta y no abre el caso.
4. Si no hay ninguna de esas tres, no hay alerta. Si había un caso abierto y el equipo ya volvió, se cierra.

El primer aviso espera, además:

- la ventana del grupo (por defecto 05:00 a 22:00, hora de Lima);
- el umbral del grupo (fuera de rango y apagado parten de 2 horas; cobertura, el máximo entre el grupo y 2 horas);
- que ese episodio no tenga ya un envío abierto;
- la cola entre equipos: 4 minutos entre imágenes y como máximo 15 imágenes por hora en todos los grupos.

Al cumplirse, el grupo recibe **un mensaje con la gráfica de 12 h** (etiquetas en el pie) y **otro con la tabla**. Se abre el incidente automático y se guardan las personas etiquetadas, el retorno, el suministro, el set, la distancia al borde y el id del mensaje de la gráfica, cuando WhatsApp lo devuelve.

### El reloj de un caso ya abierto

Cada grupo tiene su propio reloj para el mismo equipo. La atención en un grupo no calla al otro.

| Momento | Qué sale al grupo |
|---|---|
| Primer aviso, al cumplir el umbral | Gráfica de 12 h, tabla y etiquetas. Se abre el incidente. |
| Cada hora, si nadie habló del equipo | Texto, sin imagen, citado a la gráfica. Dice que el evento continúa, el retorno, el suministro, cuánto se acercó o se alejó, y pregunta si ya llamaron y cuál es el estatus. Vuelve a etiquetar a las mismas personas. |
| Si el retorno se acerca al rango | No se escribe. Se esperan 30 minutos, hasta tres veces. La tercera solo si está a 3 °C o menos del borde y más cerca que en la espera anterior. |
| Si en una espera la distancia deja de bajar | Se corta la espera y sale el texto que estaba pendiente. Alejarse no adelanta la gráfica. |
| Sin tres retornos válidos en 40 minutos | No se inventa una pendiente favorable. Se cumple la hora y sale el texto. |
| A las 3 horas sin respuesta, o al acabar el silencio | Gráfica nueva y tabla nueva. Si además empeoró, el pie dice que la situación es crítica. |
| Alguien nombra a un solo equipo abierto | Se anota en el incidente. Silencio de 3 horas en ese grupo. El bot no contesta solo por anotar. |
| El texto coincide con dos equipos abiertos | Se pregunta cuál, etiquetando a quien escribió. No se calla ninguno. |
| «Cliente no responde» junto al nombre del equipo | Es atención, no cierre. El incidente sigue abierto. |
| Vuelve a rango, hay cobertura o enciende, y ya se había avisado | Un aviso de vuelta: duración y estado actual (conexión, set, retorno, suministro). Gráfica con una marca azul en el momento de la recuperación. Si alguien había respondido, se agradece. Si nadie escribió, solo se informa. |
| La vuelta cae fuera de la ventana | No se manda y no se cierra ese envío. Se manda en la primera pasada dentro de la ventana. |
| Una espera de 30 minutos cae fuera de la ventana | No se suelta como gráfica atrasada. Se vuelve a medir en la primera pasada dentro de la ventana. |

Apagado y cobertura usan el mismo reloj de 1 hora en texto y 3 horas en gráfica. No tienen la espera de 30 minutos por temperatura.

La cola separa imágenes y textos. Las imágenes van primero, con 4 minutos entre ellas y tope de 15 por hora. Los textos tienen 20 segundos entre ellos y tope de 20 por hora, y no gastan el cupo de las imágenes. Un caso nuevo no se queda atrás de los recordatorios.

Cada decisión se anota en el incidente: hora de Lima, acción (`grafica`, `texto`, `espera` o `silencio`), motivo, retorno, suministro, set, borde, distancia, pendiente, esperas usadas y la próxima revisión.

### Consultas que no son alerta

Si alguien etiqueta al bot, el grupo puede pedir la gráfica de un equipo. Eso es una respuesta de chat, no el reloj del caso. También manda gráfica y, si el equipo está fuera de rango o apagado, la tabla. El superadmin puede forzar un aviso manual desde la pantalla de grupos: ese mensaje dice que es envío manual y lleva gráfica y tabla.

Un saludo suelto no lista el menú de equipos.

## Casos que el reloj ya considera

1. **Primer fuera de rango.** Set −20 °C, banda −28 a −12. A las 2 horas el retorno está en +5 °C. Sale la gráfica, la tabla y las etiquetas. Queda abierto.
2. **Se acerca.** Una hora después el retorno está en −2 °C. Hay pendiente hacia el rango. Primera espera de 30 minutos. No se escribe.
3. **Sigue acercándose y ya está cerca.** A los 30 minutos está en −11 °C, a 1 °C del borde. Segunda espera. Si luego está en −11.9 °C, tercera y última espera.
4. **La tercera espera no entra.** Sigue por encima de −12 °C. Sale el texto citado a la gráfica original, con retorno, suministro y la pregunta de la atención. No sale otra imagen.
5. **Entra durante la espera.** Cruza el borde. Sale el aviso de vuelta, no el recordatorio.
6. **Se aleja.** De +5 °C pasa a +7 °C y a +8 °C. A la hora no hay espera y no hay gráfica nueva. Sale el texto «Se alejó N °C del rango» y se vuelve a etiquetar. La gráfica renovada espera a las 3 horas. Si a esas 3 horas sigue empeorando, el pie dice que es crítica.
7. **Pocos datos.** Menos de tres retornos válidos en 40 minutos. No se finge que mejora. Sale el texto a la hora.
8. **Lectura imposible o deshielo.** Por encima de 120 °C o por debajo de −45 °C no mueve la pendiente. Un deshielo activo tampoco se lee como empeora. Un deshielo de hasta 2 horas no abre el primer aviso.
9. **Cambia el set.** Un cambio de más de 0.2 °C no se llama empeora. Se refresca la base y se mide de nuevo.
10. **Alguien nombra al equipo.** «plaza vea ayacuchi cliente no responde» alcanza para el equipo abierto cuyo lugar es Ayacucho, si no hay otro abierto parecido. Silencio de 3 horas. No se responde por haberlo anotado.
11. **Dos equipos parecidos.** Se pregunta el ZGRU. No se calla ninguno.
12. **Silencio cumplido.** Si sigue fuera y empeoró, gráfica crítica. Si sigue fuera y no empeoró, gráfica actualizada. Si ya volvió, aviso de vuelta y agradecimiento.
13. **Nadie escribió y volvió.** Aviso de vuelta, sin agradecer.
14. **Dos grupos, el mismo equipo.** Cada uno tiene su reloj, sus etiquetas y su silencio.
15. **Caso nuevo mientras hay casos viejos.** La gráfica del nuevo sale primero. A los viejos, si les toca la hora, les sale solo el texto.
16. **Ventana cerrada.** No se manda. La espera que venció fuera de la ventana se vuelve a decidir al abrir.
17. **Cobertura y apagado.** Mismo reloj de texto y gráfica, sin las esperas de 30 minutos.
18. **Sin gráfica de 12 h.** No se manda el aviso al grupo. Se avisa por correo interno que faltó la imagen.

## La causa que conviene en un grupo

Lo que se usa en operación de incidentes (PagerDuty, prácticas de fatiga de alertas, salas de WhatsApp) coincide en una sola idea: **un caso, un hilo, una imagen**. Repetir la misma gráfica no da información nueva y el grupo deja de leer.

La secuencia que encaja con este grupo de tiendas:

1. **Un aviso de apertura**, cuando el umbral se cumple de verdad. Una gráfica de 12 h y una tabla. El pie dice equipo, desde cuándo, retorno, suministro, set y a quién se etiqueta. Ese mensaje es el hilo del caso.
2. **Novedades como respuesta a ese mensaje**, no como otra imagen. A la hora: si sigue fuera, un texto con el dato de ahora y cuánto se movió. Si se está acercando, silencio de 30 minutos. Si alguien del grupo nombra al equipo, silencio de 3 horas.
3. **Otra imagen solo si el dibujo cambió o el caso se enfrió.** A las 3 horas sin respuesta, o al terminar el silencio, una gráfica nueva. La tabla nueva va con esa gráfica, no con cada reintento. Si empeoró, el pie lo dice.
4. **Un cierre.** Cuando vuelve a rango, hay cobertura o enciende: un mensaje, la duración y el estado actual. La marca azul en la gráfica de ese cierre basta. No hace falta repetir la tabla.
5. **Nada más mientras no cambie el caso.** Misma distancia, misma hora todavía no cumplida, mismo silencio vigente: el grupo no recibe nada.

Eso ya está escrito en el reloj. Lo que falló en este caso es la entrega: la cola trata un error de la librería como «no se envió» y manda otra vez la imagen que el grupo ya tiene.

## Funciones que cierran ese hueco

Estas piezas se apoyan en lo que el programa ya tiene. No hace falta otro canal.

1. **Un envío, una sola imagen.** El trabajo de la cola lleva una clave `grupo + equipo + tipo de caso + hora de la decisión`. Si esa clave ya se entregó, no se vuelve a encolar. El reintento no debe repetir la imagen: si WhatsApp ya mostró el mensaje, el error de las etiquetas se registra y se sigue. Hoy `drenarAlerta` reencola el trabajo completo hasta tres veces, y `client.js` además reintenta sin etiquetas. Las dos capas, juntas, producen las tres gráficas.
2. **Confirmar con el id del mensaje.** `alEnviar` ya guarda `mensajeId`. Hay que guardarlo también cuando la librería falla después de entregar, leyendo el mensaje propio que acaba de aparecer en el grupo (`message_create` con `fromMe`). Con ese id, el texto de la hora cita la gráfica y no manda otra.
3. **Candado del ciclo.** `evaluarAvisosGrupoWhatsapp` no debe correr dos veces a la vez. Si el ciclo de las 2 minutos todavía evalúa, el siguiente espera. Si no, dos lecturas del mismo reloj encolan dos gráficas.
4. **La tabla solo con una gráfica nueva.** El primer aviso y la renovación de 3 horas llevan tabla. Un reintento y el texto de la hora no. Hoy `publicarSeguimiento`, cuando el modo es gráfica, encola la tabla siempre. En este caso la tabla salió una vez porque el trabajo de la imagen se reintentó y el de la tabla no.
5. **El texto de la hora no puede convertirse en gráfica por un fallo de cita.** Si no hay `mensajeId`, el texto sale igual, con el nombre en negrita, sin imagen. Eso ya está previsto. Hay que asegurarse de que un error al citar no haga caer el envío en el reintento con imagen.
6. **Medir duplicados.** En el incidente, anotar cuántas veces se intentó el mismo trabajo y si WhatsApp ya tenía el mensaje. Sirve para ver si el grupo volvió a recibir la misma gráfica.

Con eso el grupo ve una gráfica al abrir el caso, textos citados a esa gráfica mientras no haya novedad de fondo, otra gráfica recién a las 3 horas o al acabar el silencio, y la tabla una vez por cada gráfica de verdad.

## Ya en el programa

La entrega usa una clave por grupo, equipo, caso, pieza y hora. Si esa clave ya está en el historial del grupo (`grupos_wa_chat.json`) o en la cola, no se vuelve a encolar. El historial guarda lo que salió y lo que escribieron, con el id de la gráfica, para citarla en el texto de la hora. Si WhatsApp muestra la imagen y la librería igual lanza error, el programa toma ese id y no manda otra. Un texto cuya cita falla se reintenta sin cita y sin imagen. El ciclo de avisos espera si el anterior todavía evalúa. La virtualización `server/lib/wa/secuenciaGrupo.virtual.mjs` recorre la apertura, las tres esperas, el texto citado, el alejamiento, la gráfica de las 3 horas, la vuelta, la ventana cerrada, el silencio, los pocos datos y un caso nuevo delante de un caso viejo, y comprueba que cada paso salga una sola vez.
