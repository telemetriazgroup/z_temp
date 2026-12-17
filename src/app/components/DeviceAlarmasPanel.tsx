import React, { useMemo, useState } from 'react';
import type { UltimoDatoDispositivo } from '../types';
import type { AlarmaSlotResuelta } from '../modules/alarma/alarmSlots';
import { resolveAlarmSlotsFromUltimoDato } from '../modules/alarma/alarmSlots';
import { AlarmCatalogDetailPanel } from './AlarmCatalogDetailPanel';
import { useAuth } from '../AuthContext';
import { userCanManageUsers } from '../modules/usuario';
import { Card, CardContent } from './ui/card';
import { Badge } from './ui/badge';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from './ui/accordion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { Bell, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useT } from '../i18n';

interface Props {
  ultimoDato: UltimoDatoDispositivo;
  compact?: boolean;
}

export function DeviceAlarmasPanel({ ultimoDato }: Props) {
  const t = useT();
  const { user } = useAuth();
  const showTechnical = userCanManageUsers(user);
  const alarmas = useMemo(
    () => resolveAlarmSlotsFromUltimoDato(ultimoDato),
    [ultimoDato]
  );
  const [seleccion, setSeleccion] = useState<AlarmaSlotResuelta | null>(null);

  if (alarmas.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-6 flex items-center gap-3 text-sm text-muted-foreground">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          {t('equipo.noActiveAlarms')}
        </CardContent>
      </Card>
    );
  }

  const tituloSeleccion = seleccion
    ? showTechnical
      ? seleccion.titleEs
      : seleccion.mensajeUsuario
    : '';

  return (
    <>
      <Accordion type="single" collapsible>
        <AccordionItem value="alarmas" className="rounded-lg border bg-card px-4">
          <AccordionTrigger className="hover:no-underline">
            <span className="flex items-center gap-2 text-left">
              <Bell className="h-4 w-4 text-red-600 shrink-0" />
              <span>Alarmas activas</span>
              <Badge variant="destructive">{alarmas.length}</Badge>
            </span>
          </AccordionTrigger>
          <AccordionContent>
            <p className="text-xs text-muted-foreground mb-2">
              Pulse una alarma para ver qué significa.
            </p>
            <ul className="divide-y rounded-md border">
              {alarmas.map((a) => (
                <li key={`${a.slot}-${a.code}`}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60"
                    onClick={() => setSeleccion(a)}
                  >
                    <Badge variant="destructive" className="shrink-0">
                      {a.code}
                    </Badge>
                    <span className="min-w-0 flex-1 text-sm">
                      {showTechnical ? a.titleEs : a.mensajeUsuario}
                    </span>
                    {showTechnical && (
                      <span className="hidden sm:inline font-mono text-[10px] text-muted-foreground">
                        {a.slot}
                      </span>
                    )}
                    {showTechnical && !a.enCatalogo && (
                      <Badge variant="secondary" className="shrink-0 gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Sin ficha
                      </Badge>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <Dialog
        open={seleccion != null}
        onOpenChange={(abierto) => {
          if (!abierto) setSeleccion(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          {seleccion && (
            <>
              <DialogHeader>
                <DialogTitle>{tituloSeleccion}</DialogTitle>
                <DialogDescription>
                  Código {seleccion.code}
                  {showTechnical ? ` · ${seleccion.slot}` : ''}
                </DialogDescription>
              </DialogHeader>
              <AlarmCatalogDetailPanel
                catalog={seleccion.catalog}
                alarmCode={seleccion.code}
                showTechnical={showTechnical}
                sinMarco
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
