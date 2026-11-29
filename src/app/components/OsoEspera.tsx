import React from 'react';
import zBear from '../../assets/z-transparent.webp';
import { cn } from './ui/utils';

type Props = {
  mensaje: string;
  detalle?: string | null;
  className?: string;
  tamano?: 'md' | 'lg';
};

/** Mismo oso del inicio: logo transparente, centrado, sin recuadro. */
export function OsoEspera({ mensaje, detalle, className, tamano = 'lg' }: Props) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center gap-5 px-6 text-center', className)}
      role="status"
      aria-live="polite"
      aria-label={detalle ? `${mensaje} ${detalle}` : mensaje}
    >
      <img
        src={zBear}
        alt=""
        className={cn(
          'w-auto bg-transparent object-contain pointer-events-none select-none animate-pulse',
          tamano === 'lg' ? 'h-28 max-h-36' : 'h-28 max-h-36'
        )}
      />
      <div className="space-y-1">
        <p className="text-center text-lg sm:text-xl font-semibold text-foreground/80">
          {mensaje}
        </p>
        {detalle ? (
          <p className="text-sm text-muted-foreground max-w-md">{detalle}</p>
        ) : null}
      </div>
      <div className="flex gap-1.5" aria-hidden>
        <span className="h-1.5 w-6 rounded-full bg-sky-600" />
        <span className="h-1.5 w-6 rounded-full bg-muted" />
      </div>
    </div>
  );
}

/** Velo del inicio: deja ver la página que se está cargando. */
export function OsoVelo({
  mensaje,
  detalle,
  className,
}: {
  mensaje: string;
  detalle?: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'fixed inset-0 z-30 flex flex-col items-center justify-center',
        className
      )}
    >
      <div className="absolute inset-0 bg-background/85 backdrop-blur-[2px]" />
      <div className="relative z-10">
        <OsoEspera mensaje={mensaje} detalle={detalle} />
      </div>
    </div>
  );
}
