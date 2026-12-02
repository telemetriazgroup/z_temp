Tenemos esta estructura de informacion en los equipos 

        "temp_supply_1": -10.4,
        "temp_supply_2": null,
        "return_air": -4.5,
        "evaporation_coil": -1.9,
        "condensation_coil": 34.9,
        "compress_coil_1": 48.5,
        "compress_coil_2": null,
        "ambient_air": 24.7,
        "cargo_1_temp": null,
        "cargo_2_temp": null,
        "cargo_3_temp": null,
        "cargo_4_temp": null,
        "relative_humidity": null,
        "avl": null,
        "suction_pressure": null,
        "discharge_pressure": null,
        "line_voltage": 439,
        "line_frequency": 60,
        "consumption_ph_1": 5,
        "consumption_ph_2": 5,
        "consumption_ph_3": 5,
        "co2_reading": null,
        "o2_reading": null,
        "evaporator_speed": 0,
        "condenser_speed": 0,
        "battery_voltage": 41.8,
        "power_kwh": 6300,
        "power_trip_reading": 977,
        "power_trip_duration": 21736459,
        "suction_temp": null,
        "discharge_temp": null,
        "supply_air_temp": -10.4,
        "return_air_temp": -8.5,
        "dl_battery_temp": 41.58,
        "dl_battery_charge": 0.09,
        "power_consumption": 3.82,
        "power_consumption_avg": 2.7,
        "suction_pressure_2": null,
        "suction_temp_2": null,
        "alarm_present": 0,
        "set_point": -10,
        "capacity_load": 100,
        "power_state": 1,
        "controlling_mode": 1,
        "humidity_control": 0,
        "humidity_set_point": null,
        "fresh_air_ex_mode": 0,
        "fresh_air_ex_rate": null,
        "fresh_air_ex_delay": null,
        "set_point_o2": null,
        "set_point_co2": null,
        "defrost_term_temp": 18,
        "defrost_interval": 2,
        "water_cooled_conde": 0,
        "usda_trip": 0,
        "evaporator_exp_valve": null,
        "suction_mod_valve": null,
        "hot_gas_valve": null,
        "economizer_valve": null,
        "sp_ethyleno": null,
        "stateProcess": "None",
        "inyeccion_hora": null,
        "ethylene": null,
        "numero_alarma": null,
        "alarma_01": null,
        "alarma_02": null,
        "alarma_03": null,
        "alarma_04": null,
        "alarma_05": null,
        "alarma_06": null,
        "alarma_07": null,
        "alarma_08": null,
        "alarma_09": null,
        "alarma_10": null,
        "imei": "867858038958891",
        "ip": "10.142.125.232,26,0",
        "device": "ZGRU5224610",
        "fecha": "2026-08-21T17:02:13.235000",
        "created_at": "2026-08-21T17:02:13.235000",
        "telemetria_id": 15580,
        "inyeccion_pwm": null,
        "longitud": null,
        "latitud": null


De los cuales tomaremos los siguientes campos : 


        "temp_supply_1": -10.4, nombre->"Suministro"// se grafica y se pone en tabla . rango valido de -45 a 50 grados fuera de eso NA en tabla y null en grafica
        "temp_supply_2": null,  nombre->"Suministro 2"// se grafica y se pone en tabla . rango valido de -45 a 50 grados fuera de eso NA en tabla y null en grafica
        "return_air": -4.5, nombre->"Retorno"// se grafica y se pone en tabla . rango valido de -45 a 50 grados fuera de eso NA en tabla y null en grafica
        "evaporation_coil": -1.9, nombre->"Evaporador" // se grafica y se pone en tabla . rango valido de -45 a 50 grados fuera de eso NA en tabla y null en grafica
        "condensation_coil": 34.9, nombre->"Condensador"// se grafica y se pone en tabla . rango valido de -45 a 99 grados fuera de eso NA en tabla y null en grafica
        "compress_coil_1": 48.5,  nombre->"Compresor" // se grafica y se pone en tabla . rango valido de -45 a 120 grados fuera de eso NA en tabla y null en grafica
        "ambient_air": 24.7,  nombre->"Exterior"// se grafica y se pone en tabla . rango valido de -45 a 50 grados fuera de eso NA en tabla y null en grafica
        "cargo_1_temp": null,  nombre->"USDA 1"// se grafica y se pone en tabla . rango valido de -40 a 50 grados fuera de eso NA en tabla y null en grafica
        "cargo_2_temp": null,  nombre->"USDA 2"/// se grafica y se pone en tabla . rango valido de -40 a 50 grados fuera de eso NA en tabla y null en grafica
        "cargo_3_temp": null,  nombre->"USDA 3"/// se grafica y se pone en tabla . rango valido de -40 a 50 grados fuera de eso NA en tabla y null en grafica
        "cargo_4_temp": null,  nombre->"USDA 4"/// se grafica y se pone en tabla . rango valido de -40 a 50 grados fuera de eso NA en tabla y null en grafica
        "relative_humidity": null,  nombre->"Humedad"/// se grafica y se pone en tabla . rango valido de 20 a 99 por ciento fuera de eso NA en tabla y null en grafica
        "avl": null, nombre->"AVL"/// se pone en tabla . rango valido de 0 a 250 por cfm fuera de eso NA en tabla 
        "line_voltage": 439,  nombre->"Voltaje"/// se pone en tabla . rango valido de 0 a 500 por voltios fuera de eso NA en tabla 
         "line_frequency": 60,nombre->"Frecuencia "/// se pone en tabla . rango valido de 0 a 90  fuera de eso NA en tabla 
        "consumption_ph_1": 5, nombre->"Fase 1"/ // se pone en tabla . rango valido de 0 a 19.9 por Ampere fuera de eso NA en tabla
        "consumption_ph_2": 5, nombre->"Fase 2" // se pone en tabla . rango valido de 0 a 19.9 por Ampere fuera de eso NA en tabla
        "consumption_ph_3": 5, nombre->"Fase 3" // se pone en tabla . rango valido de 0 a 19.9 por Ampere fuera de eso NA en tabla
        "co2_reading": null, nombre->"CO2"// se grafica y se pone en tabla . rango valido de 0 a 24.9 por ciento fuera de eso NA en tabla y null en grafica
        "o2_reading": null,nombre->"O2"// se grafica y se pone en tabla . rango valido de 0 a 24.9 por ciento fuera de eso NA en tabla y null en grafica
        "evaporator_speed": 0, nombre->"Ventilacion Evaporador"// se pone en tabla . rango valido de 0 a 99  fuera de eso NA en tabla
        "condenser_speed": 0, nombre->"Ventilacion Condensador"// se pone en tabla . rango valido de 0 a 99  fuera de eso NA en tabla
        "battery_voltage": 41.8, nombre->"V Bateria" //se pone en tabla  ,dividir entre 10 si es mayor a 10 . rango valido de 0 a 12 despues de la operacion 
        "power_kwh": 6300,  nombre->"Contador Electrico"// se pone en tabla , tiene que ser mayor a 0.1 para ser valido en kwh
        "supply_air_temp": -10.4,  nombre->"Sensor Aire Suministro"// se pone en tabla . rango valido de -40 a 50 grados fuera de eso NA en tabla
        "return_air_temp": -8.5,  nombre->"Sensor Aire Retorno"/// se pone en tabla . rango valido de -40 a 50 grados fuera de eso NA en tabla
        "dl_battery_temp": 41.58,   nombre->"Temperatura Bateria"/// se pone en tabla . rango valido de -40 a 120 grados fuera de eso NA en tabla
        "power_consumption": 3.82,  nombre->"Consumo"// se pone en tabla . rango valido de 0.1 a 20  kwh fuera de eso NA en tabla
        "power_consumption_avg": 2.7,  nombre->"Consumo Promedio"/// se pone en tabla . rango valido de 0.1 a 20  kwh fuera de eso NA en tabla
        "alarm_present": 0,  nombre->"Alarmas Presentes"// se pone en tabla . rango valido de 0 a 9   fuera de eso NA en tabla
        "set_point": -10, nombre->"Set Temperatura" // se grafica y se pone en tabla . rango valido de -40 a 50 grados fuera de eso NA en tabla y null en grafica
        "capacity_load": 100,  nombre->"Potencia Compresor"// se grafica y se pone en tabla . rango valido de 0 a 100 por ciento fuera de eso NA en tabla y null en grafica
        "power_state": 1,nombre->"Power" // es 0 o 1 donde 0 significa apagado y 1 encendido , importante si consumption_ph_1 o consumption_ph_2 , consumption_ph_3 son mayores a 0.5 no puede estar apagado aunque power_state diga 0 , ya que hay señal de corriente 
        "controlling_mode": 1, nombre->"Modo Control"// se pone en tabla . rango valido de 0 a 9   fuera de eso NA en tabla
        "humidity_control": 0, nombre->"Control Humedad"/// se pone en tabla . rango valido de 0 a 9   fuera de eso NA en tabla
        "humidity_set_point": null,  nombre->"Set Humedad"/// se grafica y se pone en tabla . rango valido de 20 a 99 por ciento fuera de eso NA en tabla y null en grafica
        "fresh_air_ex_mode": 0, nombre->"Control Ventilacion"// se pone en tabla . rango valido de 0 a 9   fuera de eso NA en tabla
        "set_point_o2": null,nombre->"Set O2" // se grafica y se pone en tabla . rango valido de 0 a 24.9 por ciento fuera de eso NA en tabla y null en grafica
        "set_point_co2": null,nombre->"Set CO2" // se grafica y se pone en tabla . rango valido de 0 a 24.9 por ciento fuera de eso NA en tabla y null en grafica
        "defrost_term_temp": 18, nombre->"Temporizador Defrost"// se pone en tabla . rango valido de 0 a 24  fuera de eso NA en tabla
        "defrost_interval": 2, nombre->"Intervalo Defrost"/// se pone en tabla . rango valido de 0 a 24  fuera de eso NA en tabla
        "sp_ethyleno": null, nombre->"SP Etileno"/// se pone en tabla y se grafica . rango valido de 0 a 300  fuera de eso NA en tabla y null en grafica
        "inyeccion_hora": null, nombre->"Horas Inyeccion"/// se pone en tabla . rango valido de 0 a 120  fuera de eso NA en tabla
        "ethylene": null, nombre->"Etileno"// se pone en tabla y se grafica . rango valido de 0 a 300  fuera de eso NA en tabla y null en grafica
        "numero_alarma": null,  nombre->"Alarmas"/  // se pone en tabla . rango valido de 0 a 9   fuera de eso NA en tabla
        "alarma_01": null,  nombre->"Alarma 1"/ // se pone en tabla . rango valido de 0 a 200   fuera de eso NA en tabla
        "alarma_02": null, nombre->"Alarma 2"/// se pone en tabla . rango valido de 0 a 200   fuera de eso NA en tabla
        "fecha": "2026-08-21T17:02:13.235000", null, nombre->"Fecha"// se pone en tabla y en la grafica  , tambien se puede usar created_at si fecha no esta disponible


        El objetivo es tener 3 perfiles de maquinas que llevaran grupos de datos de forma predefinida que son REEFER , TUNEL y MADURADOR

        REEFER 
        -> en grafica tiene activado 
    temp_supply_1 , return_air ,evaporation_coil y set_point y la fecha como guia de la linea de tiempo
    posibilidad de graficar 
        -> en tabla tiene activado 
    temp_supply_1 , return_air ,evaporation_coil , set_point ,compress_coil_1 ,ambient_air ,cargo_1_temp ,cargo_2_temp,cargo_3_temp,cargo_4_temp , line_voltage,line_frequency,consumption_ph_1,consumption_ph_2,consumption_ph_3,relative_humidity


        TUNEL 
        -> en grafica tiene activado 
    cargo_1_temp ,cargo_2_temp,cargo_3_temp ,return_air y set_point
    posibilidad de graficar 
        -> en tabla tiene activado 
    temp_supply_1 , return_air ,evaporation_coil ,set_point ,compress_coil_1,ambient_air ,cargo_1_temp ,cargo_2_temp,cargo_3_temp,cargo_4_temp , line_voltage,line_frequency,consumption_ph_1,consumption_ph_2,consumption_ph_3,relative_humidity ,


            MADURADOR 
        -> en grafica tiene activado 
ethylene , co2_reading , relative_humidity , return_air ,set_point 
    posibilidad de graficar 
        -> en tabla tiene activado 
    temp_supply_1 , return_air ,evaporation_coil y set_point ,compress_coil_1,ambient_air ,cargo_1_temp ,cargo_2_temp,cargo_3_temp,cargo_4_temp , line_voltage,line_frequency,consumption_ph_1,consumption_ph_2,consumption_ph_3,controlling_mode ,ethylene , co2_reading , avl 



    Cada usuario puede acceder a la configuracion de su equipo y seleccionar uno de los 3 predefinidos o construir su perfil propio que puede incluir los datos que s epuedes graficar y los datos que se pueden ver en tabla . y ese registro se gusarda para que el usuario en cuestion vea la infromacion a su manera y eso se carga por cada dispositivo y usuario , dado a que un usuario puede tener el mismo equipo pero con otra configuracion que otro usuario que tiene la misma maquina .

    Ahoara las graficas se dividne en y1 que estara a la izquierda que tendra todo los valores de temperatura , la y2 que estara para el lado derecho que tendra todo los valores de porcentaje y la y3 que tambien estara en el lado derecho y son para valores que tiene  rangos mayores de 100 como el etileno 

    







