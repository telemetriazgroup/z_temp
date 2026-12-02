
### Pendiente 1 — Campo canónico por magnitud *(bloqueante)*

se usara el Tr_Timer1 como principal , y el Tr_Timer2 es normlamnete funcionamiento efectivo , y el Tr_TIMER1 ES FUNCIONAMIENTO TOTAL YA SEA EN VACIO SIN CONECTAR AL REEFER y conectado al reefer

Voltaje del certificado de servicio sera el Dv_Voltage

Estado encendido/apagado es on_off

Frecuencia principal  Dv_Frequency

### Pendiente 2 — Diccionario de modos y configuración, y confirmación del método EcoPower *(bloqueante)*


se hara un diccionario de esos campos para que se vincule y se muestre al usuario como un dato con sentido , se esta estudiando la posibilidad de incluir un campo ecopower con dado 1 si eta activado o 0 si esta desactivado asiq uqe de monento priorizar la inferencia de estado , pero dejar la posibilidad de cosniderra campo ecopower caundo la investigacion este resuelta .

### Pendiente 3 — Diccionario de alarmas *(bloqueante para mantenimiento correctivo)*


EXiste un diccionario de alarmas y mensajes que se acoplara como un modulo para que tenga sentido la informacion 
Un código desconocido no debe descartarse. efectivamente , debido a que en el modulo de alertas y mensajes  se puede ir acoplando mas . tener en cuenta que son catalogos distintos las alarmas y los mensajes


### Pendiente 4 — Contrato técnico de la recuperación de memoria, y su gestión administrable *(bloqueante de diseño)*

norlamente los huecos d ehoras que se recuperar seran trazabilidad que completaran los datos de consumo de combustible , comportamiento . debido a que si tengo un horometro de 130 y al final tengo un horometro de 151 y se conecto online , pero duarnte un tiene del horometro 141 a 148 no hubo trasmision  , la recuperar esos datos , etndremos un contador de 142,142,144,145 ,146 ,147 a completar ese vacio . el desafio esta cuando el equipo termina servicio sin que en la zoan haya cobertura . alli es importante la foto final del equipo o el chofer cuando llega al punto para que se haga el calculo del hormoetro y nivel de combustible . de forma manual y cuando el equpo vuelva a tener conexion se consilian los datos , en la pracica el sistema debe registrar tambien de forma manual las fotos del operario , dado a que es normla que antes de iniciar una operacion , el equipo encienda el generador y se obtienen eso datos , entonces el que prueba el genrador antes d ela salida tambien alimenta esos datos , para que sean evidencia fisica que se valida con la telemetria .


### Pendiente 5 — Matriz de propiedad de datos con Odoo

ante caida de odoo los datos estan en nuestros sistema interno y se prioriza la venta con la ultiam informacion disponible y se le infroma al cleinte que puede pagar , la facturazion queda pendiente hasta que odoo se restablesca o se haga directo en sunat , el pago se realiza por deposito entonces el cliente debe caragar su vauche ro comporbante y luego esto se conecta con la linea de atencion donde conmcretan ya con un personal de taencion al client el contrato final o el servico que se esta contratando o comprando .

### Pendiente 6 — Flujo de validación del pago

un comprabante valido es la imagen o pdf d ela trasferencia bancaria , debido que al momento que el cliente dice que ya pago , le sale la opcion de cargar eso y ahi empieza la alerta por wattsapp a un comercial disponible y el paso de concretar el negocio ya que el pago se ha hecho  -

el pago lo valida el comercial medinate apoyo de tesoreria 

el cliente tiene 48 horas para ingresar el pago del vaucher sino su reserva queda suspendida 

si los montos no coiciden se le da la opcion al cliente de completar el pago o es posible que reuqiera un pago extra no contemplado que se resuelve ya con el comercial .

no se puede despachar sin comporbar si tiene credito igual debe validarlo un comercial 

se vita que el comercial se use dos veces con la comprobacion por tesoreria .


### Pendiente 7 — La extensión de garantía como producto vendible

precio , no es fijo depende del modelo y la voloracion tecnica , los equipos presentas distintos estados , y la valoracion tecnica viene con la recomendacion de ofrecer extender garantia , o un muestra del estado de 0 a 100 , que luego puede usarase para incrementar el precio segun rango ejemplo si estado esta entre 1 a 20 s eentinede que esta en estado critico x4  del preico normal de extension , si esta entre 21 a 40 x3 del precio y asi sucesivamente . se entined eque si esta al 100 se mantine un precio estandariazado de extension por modelo .

valoracion tecnica est defindo directamente por procedimeinto tecnicos d ela empresa que clasifican estado dentre 0 a 100 donde 0 es no se recomienda extender garantia y cada nuevo manteniemiento se revalua 

se exige que todo las extensiones y mantemientos se hagan dentro d ela matriz , cualquier alteracion deja invalido la garantia 

si se rechaza no se avisa al cliente , dado a que ofrecer o no es una decison que nace del comercial previa evaluacion tecnica despues de un mantenimeinto preventivo o correctivo , y teniendo en cuenta que ya se vence la garantia o ya esta vencida .


### Pendiente 8 — El histórico de 12 meses como nivel comercial


solo hay un bivel de suscripcion en generadores se ofrece los ultimos 12 meses , si el cliente reuqiere informacion anterior es un costo extra sujeto a disponibilidad .

solo se limita el comportamiento de los datos d ela telemtria lo resto no s elimita .

dar la mposinilidad d eun limite visible con opcion a compra de servicio .

### Pendiente 9 — Gestión remota de la configuración del equipo
 la plataforma abosrve esa configuarcion desde el lado de la matriz 


 ### Pendiente 10 — Captura del setpoint cuando no hay reefer integrado

en este caso se habilita un modulo para que el que conecte el reefer cargaue la imgen del esttaus del reefer de forma periodica si se requiere esto hace las veces de registro sino exite teletria de reefer aplicada y si hay telemtrai de reefer sigue funcionando , y ya tenemos 2 fuentes de datos que s epuedne usar en el reporte del servicio .

