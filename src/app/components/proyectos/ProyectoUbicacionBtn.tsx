import React from 'react';
import { Eye } from 'lucide-react';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { useT } from '../../i18n';
import type { UbicacionEnProyecto } from '../../modules/proyectos/ubicacionEnProyecto';
import { cn } from '../ui/utils';

type Props = {
  ubicacion: UbicacionEnProyecto;
  onOpen: () => void;
  className?: string;
  showName?: boolean;
  compact?: boolean;
};

export function ProyectoUbicacionBtn({
  ubicacion,
  onOpen,
  className,
  showName = true,
  compact = false,
}: Props) {
  const t = useT();
  const zone = ubicacion.contenedor.label || ubicacion.contenedor.codigo;

  return (
    <div className={cn('inline-flex items-center gap-1 min-w-0', className)}>
      {showName && (
        <Badge
          variant="outline"
          className={cn(
            'font-normal truncate max-w-[9rem] sm:max-w-[12rem]',
            compact && 'text-[10px] px-1.5 py-0'
          )}
          title={`${ubicacion.proyecto.nombre} · ${zone}`}
        >
          {ubicacion.proyecto.nombre}
          <span className="text-muted-foreground ml-1">· {zone}</span>
        </Badge>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn('shrink-0', compact ? 'h-7 w-7' : 'h-8 w-8')}
        title={t('proyectos.viewOnPlan')}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
      >
        <Eye className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      </Button>
    </div>
  );
}
