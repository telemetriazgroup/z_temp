import type { TranslateVars } from '../i18n/types';
import type { ReeferTelemetriaLabels } from './iffReeferTelemetria';

type TFn = (key: string, vars?: TranslateVars) => string;

export function reeferTelemetriaLabelsFromT(t: TFn): ReeferTelemetriaLabels {
  return {
    setPoint: t('equipo.setPoint'),
    supply: t('equipo.supply'),
    returnAir: t('equipo.returnAir'),
    evaporator: t('equipo.evaporator'),
    condenser: t('equipo.condenser'),
    compressor: t('equipo.compressor'),
    powerPct: t('equipo.powerPct'),
    consumption: t('equipo.consumption'),
    alarms: t('equipo.alarms'),
    inRange: t('equipo.inRange'),
    defrost: t('equipo.defrost'),
    equipment: t('equipo.equipment'),
    yes: t('equipo.yes'),
    no: t('equipo.no'),
    active: t('equipo.active'),
    inactive: t('equipo.inactive'),
    setTemp: t('equipo.setTemp'),
    supplyShort: t('equipo.supplyShort'),
    returnShort: t('equipo.returnShort'),
    compressorShort: t('equipo.compressorShort'),
    electricConsumption: t('equipo.electricConsumption'),
    motorState: t('equipo.motorState'),
    cargoSensor: t('equipo.cargoSensor'),
    ambient: t('equipo.ambient'),
    humidity: t('equipo.humidity'),
    voltage: t('equipo.voltage'),
    frequency: t('equipo.frequency'),
    phase: t('equipo.phase'),
    battery: t('equipo.battery'),
    alarmPresent: t('equipo.alarmPresent'),
    connection: t('equipo.connection'),
    tempInRange: t('equipo.tempInRange'),
    lastTelemetry: t('equipo.lastTelemetry'),
    telemetryId: t('equipo.telemetryId'),
    location: t('equipo.location'),
    model: t('equipo.model'),
    unitCode: t('equipo.unitCode'),
    noRipenerNote: t('equipo.noRipenerNote'),
  };
}
