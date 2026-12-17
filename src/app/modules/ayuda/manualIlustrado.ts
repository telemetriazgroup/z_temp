export type PasoManual = {
  id: string;
  titulo: string;
  imagen: string;
  texto: string;
  acciones: string[];
  marcos: {
    top: number;
    left: number;
    width: number;
    height: number;
    etiqueta: string;
  }[];
};

export const PASOS_ES: PasoManual[] = [
  {
    id: 'login',
    titulo: 'Entrar a la plataforma',
    imagen: 'login.png',
    texto:
      'La pantalla de acceso es la de ZTRACK. Escriba el **usuario** y la **contraseña** que le entregó el administrador y pulse **Ingresar**. Esta guía sigue a una cuenta de monitoreo admin, con análisis de telemetría activo. Esa cuenta ve **solo los equipos que le asignaron**, no la flota completa.',
    acciones: [
      'Abra la plataforma e identifique el formulario de la derecha.',
      'Escriba usuario y contraseña.',
      'Pulse Ingresar. El menú de un monitoreo admin es Inicio, Listado, Generador de informes, Administración, Usuarios, Alarmas, Catálogo Alarmas, Correo y Ayuda.',
    ],
    marcos: [{ top: 28, left: 58, width: 34, height: 48, etiqueta: 'Usuario, contraseña e Ingresar' }],
  },
  {
    id: 'inicio',
    titulo: 'Inicio · las cinco tarjetas',
    imagen: 'inicio.png',
    texto:
      'Al entrar ve el Panel de control de su flota. **Online, Wait y Offline** hablan de la conexión. **En rango** y **Fuera de rango** hablan de la temperatura. Cada tarjeta abre el listado ya filtrado.',
    acciones: [
      'Online: el equipo está comunicando. No dice si la temperatura está bien.',
      'Wait: la última muestra ya no es reciente y todavía no se declara fuera de línea.',
      'Offline: no llega telemetría.',
      'En rango: el retorno está dentro de la banda del set. Un equipo apagado no entra aquí.',
      'Fuera de rango: atiéndala primero. Al pulsarla, el listado muestra solo esos equipos.',
    ],
    marcos: [{ top: 12.6, left: 15.1, width: 82.6, height: 8.2, etiqueta: 'Pulse una tarjeta para abrir el listado filtrado' }],
  },
  {
    id: 'inicio-semana',
    titulo: 'Inicio · semana, promedios y gráficos',
    imagen: 'inicio.png',
    texto:
      'Debajo de las tarjetas está el estatus de la semana (en esta captura, “Semana a vigilar”: online 44.5 % y en rango 55.9 %, ambos por debajo de la semana anterior). Más abajo, los promedios de día, semana y mes, y dos gráficos: conexión (online, wait, offline) y temperatura (en rango y fuera). Al pie, si hay alarmas o correos recientes, y los equipos que están conectados ahora, ya con su nombre.',
    acciones: [
      'Use el estatus de la semana para la reunión, no para la alarma del momento.',
      'El gráfico de temperatura separa en rango (verde) y fuera (rojo).',
      '“Ver listado” arriba a la derecha abre la tabla completa.',
    ],
    marcos: [
      { top: 22.1, left: 15.1, width: 82.6, height: 11.8, etiqueta: 'Estatus de la semana' },
      { top: 53, left: 15.1, width: 82.6, height: 25.6, etiqueta: 'Conexión y temperatura' },
    ],
  },
  {
    id: 'listado',
    titulo: 'Listado · en rango, fuera y sin lectura',
    imagen: 'listado.png',
    texto:
      'Cada fila lleva su nombre, con ZGRU, cliente, cotización y teléfono. La pastilla verde **NORMAL** es en rango. La roja **FUERA** es fuera de rango. Una fila sin Power ni temperaturas es una **lectura vacía, no un apagado**. La columna **3h** abre las últimas 3 horas de esa fila.',
    acciones: [
      'Estado filtra Online, Wait, Offline o Historial.',
      'Rango filtra En rango, Fuera de rango o Apagado.',
      'Código separa TUNEL, STARCOOL, STARCOOL2 y TERMOKING. En esta cuenta los 18 son STARCOOL2.',
      'Pulse la fila (**no el lápiz ni el icono de 3 h**) para abrir el detalle del equipo.',
      'El lápiz cambia el nombre visible. **No cambia el IMEI**.',
    ],
    marcos: [
      { top: 11.8, left: 18.1, width: 69.6, height: 7.2, etiqueta: 'Filtros de estado, rango y código' },
      { top: 23.3, left: 73.4, width: 6.8, height: 65.2, etiqueta: 'NORMAL o FUERA' },
    ],
  },
  {
    id: 'apagado',
    titulo: 'Listado · filtro Apagado',
    imagen: 'apagado.png',
    texto:
      '**Apagado es Power en OFF**, no “sin datos”. Una fila con guiones y sin estado de energía no entra en este filtro. Cuando un equipo esté apagado de verdad, aparece aquí con **Power OFF** y sin temperatura de trabajo.',
    acciones: [
      'En Rango, pulse Apagado.',
      'El total de la derecha dice cuántos quedaron visibles.',
      'Vuelva a Todos para ver otra vez la flota completa.',
    ],
    marcos: [{ top: 12.6, left: 82.7, width: 5.2, height: 3.2, etiqueta: 'Apagado' }],
  },
  {
    id: 'detalle',
    titulo: 'Detalle del equipo',
    imagen: 'detalle.png',
    texto:
      'Al pulsar una fila FUERA se abre el equipo. Este es ZGRU6102452 CARNES DEL VALLE S.A., IMEI 860389052204704, código STARCOOL2, estado WAIT, última actualización 26/11/2026 11:03. El set está en −20 °C y el retorno en 7.25 °C: por eso el listado lo marca FUERA. Suministro 6 °C, evaporador 6.5 °C, potencia 0 %. Las pestañas Equipo e Incidentes están arriba del nombre.',
    acciones: [
      'Confirme IMEI, código y la hora de la última actualización.',
      'Compare set, retorno y suministro. **El retorno es el que define en rango o fuera.**',
      'WAIT en la ficha es el mismo Wait del panel: señal vieja, todavía no offline.',
    ],
    marcos: [{ top: 31.1, left: 15.2, width: 82.5, height: 17.8, etiqueta: 'Telemetría principal' }],
  },
  {
    id: 'sectores',
    titulo: 'Cada sector del equipo',
    imagen: 'detalle.png',
    texto:
      '**Ver más datos** abre el resto de sectores del mismo equipo: condensador, CO₂, oxígeno, sensores de carga, consumo, alarmas y el estado de energía. **Ver menos** los oculta. Un sensor en 128 °C o un nivel Nulo es el valor que entregó el equipo: **no lo reemplace a mano**.',
    acciones: [
      'Pulse Ver más datos debajo de las seis tarjetas principales.',
      'Revise condensador, sensores y estado.',
      'La campana de Alarmas muestra el número de alarma del equipo, si trae uno.',
    ],
    marcos: [{ top: 54.6, left: 15.2, width: 82.5, height: 41, etiqueta: 'Sectores adicionales' }],
  },
  {
    id: 'grafica',
    titulo: 'Gráfica histórica',
    imagen: 'grafica.png',
    texto:
      'Más abajo está el historial oficial, en hora de Perú (GMT-5). Esta captura es el 26/11/2026, de 00:14 a 12:14, 70 registros del mismo IMEI. Suministro en verde, retorno en rojo, evaporador en gris y set en amarillo. El retorno baja desde unos 25 °C y se queda cerca de 7 °C, lejos del set −20 °C. La tabla de debajo es la misma consulta, del más reciente al más antiguo. CSV, Excel y PDF exportan esa ventana.',
    acciones: [
      'Ajuste fecha inicial y final y pulse Buscar, o use Últimas 12 h.',
      'En SERIES, a la derecha, encienda o apague suministro, retorno, evaporador y set.',
      'La columna 3h del listado abre solo la ventana corta. Esta gráfica es el historial de la fecha que eligió.',
    ],
    marcos: [{ top: 2, left: 2, width: 96, height: 40, etiqueta: 'Gráfica del día' }],
  },
  {
    id: 'analisis-ir',
    titulo: 'Análisis de telemetría · pedirlo',
    imagen: 'analisis-confirmar.png',
    texto:
      'Si la cuenta tiene análisis de telemetría, el panel aparece debajo de la tabla. **Analizar este mes** pide confirmación del rango normal, medido en el **aire de retorno**. Puede cambiar set point, límite inferior y límite superior antes de confirmar. **Cancelar no calcula nada.**',
    acciones: [
      'Baje hasta Análisis de telemetría.',
      'Revise set point, límite inferior y límite superior.',
      'Pulse Analizar este mes y después Analizar con este rango.',
    ],
    marcos: [{ top: 24, left: 27, width: 46, height: 46, etiqueta: 'Confirmar el rango y analizar' }],
  },
  {
    id: 'analisis',
    titulo: 'Análisis de telemetría · cómo leerlo',
    imagen: 'analisis.png',
    texto:
      'El análisis separa las horas **fuera de rango**, **apagado** y **defrost**. **Un defrost corto no se cuenta como fuera de rango.** Si el defrost pasa de 2 horas, sí se atiende como fuera de rango. **Filtrar sin DEFROST** deja solo lo que hay que atender. PDF, CSV y Excel bajan este resultado.',
    acciones: [
      'Mire primero las horas Fuera, Apagado y DEFROST de la semana.',
      'En Eventos, el rojo es fuera de rango y el azul es DEFROST.',
      'Actualizar vuelve a calcular el mes con el rango que está en pantalla.',
    ],
    marcos: [{ top: 27, left: 3, width: 94, height: 70, etiqueta: 'Semanas y eventos' }],
  },
  {
    id: 'informes',
    titulo: 'Generador de informes',
    imagen: 'informes.png',
    texto:
      'El informe de cadena de frío usa el historial oficial y **solo deja elegir equipos de esta cuenta**. Busque por nombre, IMEI o código. Si el equipo ya tiene nombre, el formulario lo usa. La banda de cumplimiento es **set ± tolerancia en el retorno**. **Defrost y arranque quedan fuera** de ese porcentaje.',
    acciones: [
      'Busque el equipo y púlselo en la lista.',
      'Si el equipo está sin asignar, escriba el nombre del informe. Si ya tiene nombre, el formulario lo toma.',
      'Fije desde, hasta, idioma y tolerancia.',
      'Generar informe arma el documento. No lo pulse hasta tener el nombre y las fechas.',
    ],
    marcos: [{ top: 13.8, left: 36.7, width: 40.5, height: 40, etiqueta: 'Equipo, nombre, fechas y tolerancia' }],
  },
  {
    id: 'alarmas',
    titulo: 'Alarmas',
    imagen: 'alarmas.png',
    texto:
      'Alarmas lista los eventos que el equipo reporta con numero_alarma distinto de 0, enlazados al catálogo MP4000. En esta cuenta, el 26/11/2026, no hay ninguna: 0 activas, 0 registradas, 0 atendidas, 0 por atender. Cuando un equipo reporte un código, la fila trae estado, IMEI, equipo, código, texto técnico, hora de detección y si ya se atendió. El botón Catálogo abre el significado de cada código.',
    acciones: [
      'Mire **Activas ahora** para lo que sigue sonando.',
      '**Por atender** son las que nadie marcó.',
      'Actualizar vuelve a leer la telemetría.',
    ],
    marcos: [{ top: 12.5, left: 15.1, width: 83.7, height: 11.8, etiqueta: 'Activas, registradas, atendidas y por atender' }],
  },
  {
    id: 'catalogo',
    titulo: 'Catálogo de alarmas',
    imagen: 'catalogo.png',
    texto:
      'El catálogo MP4000 traduce el código numérico al mensaje que ve el usuario. El código del equipo se busca en esta tabla. El lápiz edita el mensaje. **No borre una alarma que los equipos todavía reportan.**',
    acciones: [
      'Busque por código, mensaje o título.',
      'El mensaje al usuario es el texto simple. El título técnico es la ficha.',
      'Estado Activa significa que el código se puede enlazar.',
    ],
    marcos: [{ top: 16, left: 17, width: 76, height: 72, etiqueta: 'Código, mensaje y estado' }],
  },
  {
    id: 'usuarios',
    titulo: 'Crear un usuario · dónde',
    imagen: 'usuarios.png',
    texto:
      '**+ Nuevo usuario** abre el formulario. El lápiz edita y la papelera elimina. **Los equipos no se escriben en esta tabla:** se asignan en Administración. Esta pantalla es de monitoreo admin y **no incluye las funciones de superadmin**.',
    acciones: [
      'Entre a Usuarios.',
      'Pulse + Nuevo usuario.',
      'Para revisar una cuenta ya creada, use el lápiz.',
    ],
    marcos: [
      { top: 7, left: 90.4, width: 8.5, height: 3.4, etiqueta: 'Nuevo usuario' },
      { top: 22.2, left: 16.5, width: 81, height: 4.6, etiqueta: 'Cuenta guia.monitoreo' },
    ],
  },
  {
    id: 'nuevo-usuario',
    titulo: 'Crear un usuario · el formulario',
    imagen: 'nuevo-usuario.png',
    texto:
      'El formulario pide **usuario y contraseña**. El WhatsApp lleva prefijo **51**. Rol **Monitoreo** para quien vigila, **Administrador** para quien configura, **Solo Vista** para quien no cambia nada. **Análisis de telemetría** muestra el panel de defrost y horas fuera de rango. **Guardar** crea la cuenta. **Cancelar** no guarda nada. Los equipos se asignan después.',
    acciones: [
      'Escriba usuario, contraseña y el WhatsApp con 51.',
      'Elija rol Monitoreo y la categoría que corresponda.',
      'Marque Análisis de telemetría si debe ver defrost y horas fuera de rango.',
      'Guardar crea la cuenta. Los equipos se asignan después, en Administración.',
    ],
    marcos: [
      { top: 22, left: 37.2, width: 25.5, height: 28, etiqueta: 'Credenciales y WhatsApp' },
      { top: 68.8, left: 37.5, width: 25, height: 10, etiqueta: 'Análisis de telemetría' },
    ],
  },
  {
    id: 'asignar',
    titulo: 'Asignar los dispositivos',
    imagen: 'asignaciones.png',
    texto:
      'En **Administración → Asignaciones** un admin solo ve las cuentas que él creó. A la derecha se marcan los equipos. **El mismo IMEI en TUNEL, STARCOOL y THERMOKING son equipos distintos:** marque la fila del código que corresponde. **Guardar asignación** graba.',
    acciones: [
      'Busque al usuario en la columna izquierda y púlselo.',
      'A la derecha marque cada equipo. Mire el código (TUNEL, STARCOOL, STARCOOL2, TERMOKING) además del IMEI.',
      'Revise la fecha de acceso.',
      'Pulse Guardar asignación solo cuando la lista del centro sea la que quiere dejar.',
    ],
    marcos: [
      { top: 17, left: 15.1, width: 20.5, height: 14.6, etiqueta: '1. Elija la cuenta' },
      { top: 17, left: 36.2, width: 27.5, height: 15.6, etiqueta: '2. Lo que ya tiene' },
      { top: 17, left: 64.3, width: 34.5, height: 15.6, etiqueta: '3. Marque equipos y guarde' },
    ],
  },
  {
    id: 'correo',
    titulo: 'Correo · abrir un grupo',
    imagen: 'correo.png',
    texto:
      'Correo y alertas envía **solo a los equipos de esta cuenta**. Un admin puede tener hasta **2 grupos** y **3 correos** por grupo. **+ Nuevo grupo** abre el formulario. **No use Ejecutar ahora:** dispara el ciclo real de envío.',
    acciones: [
      'Entre a Correo.',
      'Pulse + Nuevo grupo.',
      'Equipos muestra la flota disponible. No envía nada.',
    ],
    marcos: [{ top: 16, left: 78, width: 16, height: 6, etiqueta: 'Nuevo grupo' }],
  },
  {
    id: 'correo-grupo',
    titulo: 'Correo · destinatarios, WhatsApp y equipos',
    imagen: 'correo-grupo.png',
    texto:
      'El nombre del grupo y el cliente salen en el saludo. Los destinatarios se confirman con **Agregar**, **máximo 3**. El recuadro de WhatsApp avisa por WhatsApp solo si el número ya está **probado o aprobado**. Cada equipo muestra **ONLINE, WAIT u OFFLINE**. Si el ID Reefer va vacío, se usa el nombre del listado. **Crear grupo** guarda. **Cancelar** descarta el formulario.',
    acciones: [
      'Escriba el nombre, el cliente y los correos. Pulse Agregar.',
      'Marque WhatsApp solo si esos números ya están aprobados.',
      'Pulse el + de cada equipo que debe entrar.',
      'Revise el ID Reefer y las horas marcadas.',
      'Crear grupo guarda. Cancelar descarta el formulario.',
    ],
    marcos: [
      { top: 8, left: 20, width: 58, height: 22, etiqueta: 'Nombre, correos y WhatsApp' },
      { top: 48, left: 20, width: 58, height: 38, etiqueta: 'Equipo, ID Reefer y horas' },
    ],
  },
];

export const PASOS_EN: PasoManual[] = [
  {
    id: 'login',
    titulo: 'Sign in to the platform',
    imagen: 'login.png',
    texto:
      'On the ZTRACK sign-in screen, enter the **username** and **password** your administrator gave you, then click **Sign in**. This guide uses a monitoring administrator account with telemetry analysis enabled. The account can see **only the devices assigned to it**, not the entire fleet.',
    acciones: [
      'Open the platform and find the form on the right.',
      'Enter your username and password.',
      'Click Sign in. The monitoring administrator menu includes Home, Fleet list, Report generator, Administration, Users, Alarms, Alarm catalog, Email, and Help / Support.',
    ],
    marcos: [{ top: 28, left: 58, width: 34, height: 48, etiqueta: 'Username, password, and Sign in' }],
  },
  {
    id: 'inicio',
    titulo: 'Dashboard · the five cards',
    imagen: 'inicio.png',
    texto:
      'After signing in, you will see your fleet dashboard. **ONLINE, WAIT, and OFFLINE** describe connectivity. **In range** and **Out of range** describe temperature. Each card opens the Fleet list with the corresponding filter applied.',
    acciones: [
      'ONLINE: the device is transmitting. This does not tell you whether the temperature is in range.',
      'WAIT: the last reading is no longer recent, but the device is not yet considered offline.',
      'OFFLINE: no telemetry is coming in.',
      'In range: the return air temperature is within the set point band. Devices that are powered off are not included.',
      'Out of range: check this first. Clicking the card shows only those devices in the Fleet list.',
    ],
    marcos: [{ top: 12.6, left: 15.1, width: 82.6, height: 8.2, etiqueta: 'Click a card to open the filtered Fleet list' }],
  },
  {
    id: 'inicio-semana',
    titulo: 'Dashboard · weekly status, averages, and charts',
    imagen: 'inicio.png',
    texto:
      'Below the cards is the weekly status (in this screenshot, “Week to watch”: 44.5% online and 55.9% in range, both below the previous week). Further down are daily, weekly, and monthly averages and two charts: connectivity (ONLINE, WAIT, OFFLINE) and temperature (In range and Out of range). At the bottom are any recent alarms or emails and the names of the devices that are currently connected.',
    acciones: [
      'Use the weekly status in review meetings, not to assess an alarm as it happens.',
      'The temperature chart shows In range in green and Out of range in red.',
      '“View list” in the upper right opens the full Fleet list.',
    ],
    marcos: [
      { top: 22.1, left: 15.1, width: 82.6, height: 11.8, etiqueta: 'Weekly status' },
      { top: 53, left: 15.1, width: 82.6, height: 25.6, etiqueta: 'Connectivity and temperature' },
    ],
  },
  {
    id: 'listado',
    titulo: 'Fleet list · in range, out of range, and missing readings',
    imagen: 'listado.png',
    texto:
      'Each row shows the device name, including the ZGRU ID, customer, quote, and phone number. The green **NORMAL** badge means in range. The red **OUT** badge means out of range. A row with no Power or temperature readings is **missing data, not powered off**. The **3h** column opens the last three hours of data for that device.',
    acciones: [
      'Filter by Status: ONLINE, WAIT, OFFLINE, or History.',
      'Filter by Range: In range, Out of range, or Power off.',
      'Filter by Code: TUNEL, STARCOOL, STARCOOL2, or TERMOKING. All 18 devices in this account are STARCOOL2.',
      'Click the row (**not the pencil or the 3 h icon**) to open the device details.',
      'The pencil changes the display name. **It does not change the IMEI**.',
    ],
    marcos: [
      { top: 11.8, left: 18.1, width: 69.6, height: 7.2, etiqueta: 'Status, Range, and Code filters' },
      { top: 23.3, left: 73.4, width: 6.8, height: 65.2, etiqueta: 'NORMAL or OUT' },
    ],
  },
  {
    id: 'apagado',
    titulo: 'Fleet list · Power off filter',
    imagen: 'apagado.png',
    texto:
      '**Power off means Power is OFF**, not “no data.” A row with dashes and no power status does not match this filter. A device that is actually powered off appears here with **Power OFF** and no operating temperature reading.',
    acciones: [
      'Under Range, select Power off.',
      'The total on the right shows how many devices match.',
      'Select All to see the full fleet again.',
    ],
    marcos: [{ top: 12.6, left: 82.7, width: 5.2, height: 3.2, etiqueta: 'Power off' }],
  },
  {
    id: 'detalle',
    titulo: 'Device details',
    imagen: 'detalle.png',
    texto:
      'Click an OUT row to open the device details. This example shows ZGRU6102452 CARNES DEL VALLE S.A., IMEI 860389052204704, code STARCOOL2, status WAIT, last updated on 26 November 2026 at 11:03. The set point is −20 °C and the return air is 7.25 °C, so the Fleet list marks it OUT. The supply air is 6 °C, the evaporator is 6.5 °C, and power is 0%. The Device and Incidents tabs are above the name.',
    acciones: [
      'Confirm the IMEI, code, and time of the last update.',
      'Compare set point, return air, and supply air. **Return air temperature determines whether the device is in or out of range.**',
      'WAIT in the details means the same as WAIT on the dashboard: the last reading is old, but the device is not yet offline.',
    ],
    marcos: [{ top: 31.1, left: 15.2, width: 82.5, height: 17.8, etiqueta: 'Main telemetry readings' }],
  },
  {
    id: 'sectores',
    titulo: 'Additional device readings',
    imagen: 'detalle.png',
    texto:
      '**Show more data** reveals the remaining readings for the same device: condenser, CO₂, oxygen, cargo sensors, power consumption, alarms, and power status. **Show less** hides them. A sensor reading of 128 °C or a null level is what the device reported: **do not replace it manually**.',
    acciones: [
      'Click Show more data below the six main cards.',
      'Review the condenser, sensors, and status.',
      'The Alarms bell shows the device’s alarm number if one was reported.',
    ],
    marcos: [{ top: 54.6, left: 15.2, width: 82.5, height: 41, etiqueta: 'Additional readings' }],
  },
  {
    id: 'grafica',
    titulo: 'History chart',
    imagen: 'grafica.png',
    texto:
      'Further down is the official history, shown in Peru time (GMT-5). This screenshot covers 26 November 2026 from 00:14 to 12:14 and shows 70 readings for the same IMEI. Supply air is green, return air is red, the evaporator is gray, and the set point is yellow. Return air drops from about 25 °C and levels off near 7 °C, well above the −20 °C set point. The table below shows the same results, newest first. CSV, Excel, and PDF exports cover that time window.',
    acciones: [
      'Set the start and end dates and click Search, or use Last 12 h.',
      'Under SERIES on the right, toggle supply air, return air, evaporator, and set point.',
      'The 3h column in the Fleet list opens only the short window. This chart shows the history for the dates you selected.',
    ],
    marcos: [{ top: 2, left: 2, width: 96, height: 40, etiqueta: 'Chart for the day' }],
  },
  {
    id: 'analisis-ir',
    titulo: 'Telemetry analysis · run the analysis',
    imagen: 'analisis-confirmar.png',
    texto:
      'If telemetry analysis is enabled for your account, the panel appears below the table. **Analyze this month** asks you to confirm the normal range, measured using **return air**. You can change the set point, lower limit, and upper limit before confirming. **Cancel closes the prompt without running the analysis.**',
    acciones: [
      'Scroll down to Telemetry analysis.',
      'Check the set point, lower limit, and upper limit.',
      'Click Analyze this month, then Analyze with this range.',
    ],
    marcos: [{ top: 24, left: 27, width: 46, height: 46, etiqueta: 'Confirm the range and run the analysis' }],
  },
  {
    id: 'analisis',
    titulo: 'Telemetry analysis · read the results',
    imagen: 'analisis.png',
    texto:
      'The analysis tracks hours in three categories: **Out of range**, **Power off**, and **defrost**. **A short defrost does not count as out of range.** If defrost lasts more than two hours, treat it as out of range. **Exclude DEFROST** shows only the events that need attention. Download the results as PDF, CSV, or Excel.',
    acciones: [
      'Start with the week’s Out of range, Power off, and DEFROST hours.',
      'Under Events, red means out of range and blue means DEFROST.',
      'Refresh recalculates the month using the range shown on screen.',
    ],
    marcos: [{ top: 27, left: 3, width: 94, height: 70, etiqueta: 'Weeks and events' }],
  },
  {
    id: 'informes',
    titulo: 'Report generator',
    imagen: 'informes.png',
    texto:
      'The cold-chain report uses the official history and **only lets you select devices assigned to this account**. Search by name, IMEI, or code. If the device already has a name, the form uses it. The compliance band is **set point ± tolerance, measured on return air**. **Defrost and startup are excluded** from the compliance percentage.',
    acciones: [
      'Search for the device and select it from the list.',
      'If the device is unassigned, enter the report name. If the device already has a name, the form uses it.',
      'Set the start date, end date, language, and tolerance.',
      'Generate report creates the document. Make sure the name and dates are set before clicking it.',
    ],
    marcos: [{ top: 13.8, left: 36.7, width: 40.5, height: 40, etiqueta: 'Device, name, dates, and tolerance' }],
  },
  {
    id: 'alarmas',
    titulo: 'Alarms',
    imagen: 'alarmas.png',
    texto:
      'Alarms lists device events with a nonzero numero_alarma and links them to the MP4000 catalog. This account has no alarms on 26 November 2026: 0 active, 0 registered, 0 resolved, and 0 pending. When a device reports a code, the row shows the status, IMEI, device, code, technical message, detection time, and whether it has been resolved. Click Catalog to look up what each code means.',
    acciones: [
      'Check **Active now** for alarms the devices are still reporting.',
      '**Pending** shows alarms no one has marked as resolved.',
      'Refresh reads the telemetry again.',
    ],
    marcos: [{ top: 12.5, left: 15.1, width: 83.7, height: 11.8, etiqueta: 'Active, registered, resolved, and pending' }],
  },
  {
    id: 'catalogo',
    titulo: 'Alarm catalog',
    imagen: 'catalogo.png',
    texto:
      'The MP4000 catalog maps numeric alarm codes to the messages users see. Look up the code reported by the device in this table. Click the pencil to edit the message. **Do not delete an alarm that devices are still reporting.**',
    acciones: [
      'Search by code, message, or title.',
      'The user message is the plain-language text. The technical title identifies the full technical record.',
      'An Active status means the code can be linked.',
    ],
    marcos: [{ top: 16, left: 17, width: 76, height: 72, etiqueta: 'Code, message, and status' }],
  },
  {
    id: 'usuarios',
    titulo: 'Create a user · open the form',
    imagen: 'usuarios.png',
    texto:
      '**+ New user** opens the form. Click the pencil to edit or the trash icon to delete. **Do not enter devices in this table:** assign them in Administration. This screen is for monitoring administrators and **does not include superadmin features**.',
    acciones: [
      'Go to Users.',
      'Click + New user.',
      'To review an existing account, click the pencil.',
    ],
    marcos: [
      { top: 7, left: 90.4, width: 8.5, height: 3.4, etiqueta: 'New user' },
      { top: 22.2, left: 16.5, width: 81, height: 4.6, etiqueta: 'guia.monitoreo account' },
    ],
  },
  {
    id: 'nuevo-usuario',
    titulo: 'Create a user · fill in the form',
    imagen: 'nuevo-usuario.png',
    texto:
      'The form asks for a **username and password**. Include the **51** country code in the WhatsApp number. Use **Monitoring** for people who monitor devices, **Administrator** for people who manage settings, and **View only** for people who should not make changes. **Telemetry analysis** shows the panel for defrost and out-of-range hours. **Save** creates the account. **Cancel** does not save anything. Assign devices after creating the account.',
    acciones: [
      'Enter a username, password, and WhatsApp number with the 51 country code.',
      'Choose the Monitoring role and the appropriate category.',
      'Enable Telemetry analysis if the user needs to see defrost and out-of-range hours.',
      'Save creates the account. Assign devices afterward in Administration.',
    ],
    marcos: [
      { top: 22, left: 37.2, width: 25.5, height: 28, etiqueta: 'Credentials and WhatsApp' },
      { top: 68.8, left: 37.5, width: 25, height: 10, etiqueta: 'Telemetry analysis' },
    ],
  },
  {
    id: 'asignar',
    titulo: 'Assign devices',
    imagen: 'asignaciones.png',
    texto:
      'Under **Administration → Assignments**, administrators can see only the accounts they created. Select devices on the right. **The same IMEI under TUNEL, STARCOOL, and THERMOKING refers to different devices:** select the row with the matching code. Click **Save assignment** to save.',
    acciones: [
      'Find the user in the left column and select the account.',
      'Select each device on the right. Check its code (TUNEL, STARCOOL, STARCOOL2, TERMOKING) as well as its IMEI.',
      'Check the access start date.',
      'Click Save assignment once the middle column shows the devices you want to keep assigned.',
    ],
    marcos: [
      { top: 17, left: 15.1, width: 20.5, height: 14.6, etiqueta: '1. Choose the account' },
      { top: 17, left: 36.2, width: 27.5, height: 15.6, etiqueta: '2. Current assignments' },
      { top: 17, left: 64.3, width: 34.5, height: 15.6, etiqueta: '3. Select devices and save' },
    ],
  },
  {
    id: 'correo',
    titulo: 'Email · open the new group form',
    imagen: 'correo.png',
    texto:
      'Email & alerts sends alerts **only for devices assigned to this account**. An administrator can have up to **2 groups** and **3 email addresses** per group. **+ New group** opens the form. **Do not click Run now:** it triggers a live sending cycle.',
    acciones: [
      'Go to Email.',
      'Click + New group.',
      'Devices shows the available fleet. It does not send anything.',
    ],
    marcos: [{ top: 16, left: 78, width: 16, height: 6, etiqueta: 'New group' }],
  },
  {
    id: 'correo-grupo',
    titulo: 'Email · recipients, WhatsApp, and devices',
    imagen: 'correo-grupo.png',
    texto:
      'The group name and customer name appear in the greeting. Click **Add** to confirm recipients, up to a **maximum of 3**. The WhatsApp checkbox enables alerts only for numbers that have already been **tested or approved**. Each device shows **ONLINE, WAIT, or OFFLINE**. If the Reefer ID is blank, the group uses the name from the Fleet list. **Create group** saves the form. **Cancel** discards it.',
    acciones: [
      'Enter the group name, customer name, and email addresses. Click Add.',
      'Enable WhatsApp only if those numbers have already been approved.',
      'Click + for each device you want to include.',
      'Check the Reefer ID and the selected hours.',
      'Create group saves the form. Cancel discards it.',
    ],
    marcos: [
      { top: 8, left: 20, width: 58, height: 22, etiqueta: 'Name, email addresses, and WhatsApp' },
      { top: 48, left: 20, width: 58, height: 38, etiqueta: 'Device, Reefer ID, and hours' },
    ],
  },
];

export function getPasosManual(locale: 'es' | 'en'): PasoManual[] {
  return locale === 'en' ? PASOS_EN : PASOS_ES;
}
