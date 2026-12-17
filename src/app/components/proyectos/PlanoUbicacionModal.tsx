import React from 'react';
import type { DispositivoUltimoEstado } from '../../types';
import type { UbicacionEnProyecto } from '../../modules/proyectos/ubicacionEnProyecto';
import { PlanoOverlay } from './PlanoOverlay';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Badge } from '../ui/badge';
import { useT } from '../../i18n';
import { displayToken } from '../../modules/proyectos';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ubicacion: UbicacionEnProyecto | null;
  dispositivos: DispositivoUltimoEstado[];
  tempUnidad?: 'C' | 'F';
  deviceLabel?: string;
};

export function PlanoUbicacionModal({
  open,
  onOpenChange,
  ubicacion,
  dispositivos,
  tempUnidad = 'C',
  deviceLabel,
}: Props) {
  const t = useT();
  if (!ubicacion) return null;
  const { proyecto, contenedor } = ubicacion;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('proyectos.locationTitle')}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <span>{proyecto.nombre}</span>
            <Badge variant="secondary">{contenedor.label || contenedor.codigo}</Badge>
            {deviceLabel ? (
              <span className="text-foreground font-medium">{deviceLabel}</span>
            ) : (
              <span className="font-mono text-xs">
                {displayToken(contenedor.deviceToken)}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{t('proyectos.locationHint')}</p>
        <PlanoOverlay
          proyecto={proyecto}
          dispositivos={dispositivos}
          tempUnidad={tempUnidad}
          selectedId={contenedor.id}
        />
      </DialogContent>
    </Dialog>
  );
}
