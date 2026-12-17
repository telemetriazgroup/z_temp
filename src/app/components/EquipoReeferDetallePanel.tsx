import React, { useMemo, useState } from 'react';
import type { DispositivoUltimoEstado } from '../types';
import { buildReeferDetalleItems } from '../lib/iffReeferTelemetria';
import { reeferTelemetriaLabelsFromT } from '../lib/reeferTelemetriaLabels';
import {
  normalizeTemperaturaUnidad,
  type TemperaturaUnidad,
} from '../lib/temperatureUnit';
import { useAuth } from '../AuthContext';
import { useT } from '../i18n';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './ui/collapsible';
import { cn } from './ui/utils';
import { ChevronDown, Container } from 'lucide-react';

interface Props {
  dispositivo: DispositivoUltimoEstado;
  temperaturaUnidad?: TemperaturaUnidad;
}

function DatoGrid({ items }: { items: { id: string; label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-3">
      {items.map((item) => (
        <div key={item.id}>
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="text-sm font-medium tabular-nums mt-0.5">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EquipoReeferDetallePanel({
  dispositivo,
  temperaturaUnidad,
}: Props) {
  const t = useT();
  const { user } = useAuth();
  const unit = normalizeTemperaturaUnidad(
    temperaturaUnidad ?? user?.temperaturaUnidad
  );
  const [abierto, setAbierto] = useState(false);
  const labels = useMemo(() => reeferTelemetriaLabelsFromT(t), [t]);
  const { principal, sensores, electrico, meta } = useMemo(
    () => buildReeferDetalleItems(dispositivo, unit, labels),
    [dispositivo, unit, labels]
  );

  return (
    <Collapsible open={abierto} onOpenChange={setAbierto}>
      <Card>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="w-full text-left rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <CardHeader className="pb-2 cursor-pointer hover:bg-muted/30 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Container className="h-4 w-4 text-primary shrink-0" />
                    {t('equipo.reeferData')}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground font-normal mt-1">
                    {abierto
                      ? t('equipo.noRipenerNote')
                      : t('equipo.reeferDataHint')}
                  </p>
                </div>
                <ChevronDown
                  className={cn(
                    'h-5 w-5 text-muted-foreground shrink-0 mt-0.5 transition-transform duration-200',
                    abierto && 'rotate-180'
                  )}
                />
              </div>
            </CardHeader>
          </button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="space-y-5 pt-0 border-t">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                {t('equipo.refrigeration')}
              </h3>
              <DatoGrid items={principal} />
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                {t('equipo.cargoSensors')}
              </h3>
              <DatoGrid items={sensores} />
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                {t('equipo.ambientElectrical')}
              </h3>
              <DatoGrid items={electrico} />
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                {t('equipo.stateTelemetry')}
              </h3>
              <DatoGrid items={meta} />
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
