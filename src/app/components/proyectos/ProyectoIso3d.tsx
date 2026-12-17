import React, { useMemo } from 'react';
import type { Proyecto, DispositivoUltimoEstado } from '../../types';
import { findDeviceByToken } from '../../modules/proyectos/deviceFromToken';
import { displayToken } from '../../modules/proyectos';
import { formatTemperatura, normalizeTemperaturaUnidad } from '../../lib/temperatureUnit';
import { cn } from '../ui/utils';
import { useT } from '../../i18n';

type Props = {
  proyecto: Proyecto;
  dispositivos: DispositivoUltimoEstado[];
  tempUnidad?: 'C' | 'F';
  onSelect?: (containerId: string) => void;
};

function statusColor(device: DispositivoUltimoEstado | undefined): string {
  if (!device) return 'bg-slate-400';
  const st = String(device.estado_conexion || '').toLowerCase();
  if (st === 'online') {
    if (device.en_rango === false) return 'bg-red-500';
    return 'bg-emerald-500';
  }
  if (st === 'wait') return 'bg-amber-500';
  return 'bg-slate-500';
}

export function ProyectoIso3d({
  proyecto,
  dispositivos,
  tempUnidad = 'C',
  onSelect,
}: Props) {
  const t = useT();
  const unidad = normalizeTemperaturaUnidad(tempUnidad);

  const boxes = useMemo(() => {
    const sorted = [...proyecto.contenedores].sort((a, b) =>
      a.codigo.localeCompare(b.codigo, undefined, { numeric: true })
    );
    const left = sorted.filter((c) => c.rect.x < 50);
    const right = sorted.filter((c) => c.rect.x >= 50);
    return { left, right };
  }, [proyecto.contenedores]);

  const renderCol = (list: typeof proyecto.contenedores, side: 'left' | 'right') => (
    <div className="flex flex-col gap-3">
      {list.map((c) => {
        const device = findDeviceByToken(dispositivos, c.deviceToken);
        const setP = device?.ultimo_dato?.set_point ?? null;
        const ret = device?.ultimo_dato?.return_air ?? null;
        const sup = device?.ultimo_dato?.temp_supply_1 ?? null;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelect?.(c.id)}
            className={cn(
              'relative w-44 sm:w-52 text-left transition-transform hover:-translate-y-0.5',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md'
            )}
            style={{
              transform: 'rotateX(55deg) rotateZ(-35deg)',
              transformStyle: 'preserve-3d',
            }}
          >
            <div
              className={cn(
                'rounded-md border shadow-md p-2 min-h-[4.5rem]',
                c.tieneMaquinaReefer
                  ? 'bg-sky-100/90 border-sky-700/40 dark:bg-sky-950/80'
                  : 'bg-amber-50/90 border-amber-700/30 dark:bg-amber-950/50'
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-sm">{c.label || c.codigo}</span>
                <span
                  className={cn(
                    'h-2.5 w-2.5 rounded-full shrink-0',
                    c.tieneMaquinaReefer ? statusColor(device) : 'bg-muted-foreground/40'
                  )}
                />
              </div>
              {c.tieneMaquinaReefer ? (
                <div className="mt-1 space-y-0.5 text-[11px] tabular-nums">
                  <div className="truncate text-muted-foreground">
                    {displayToken(c.deviceToken)}
                  </div>
                  <div className="grid grid-cols-3 gap-1 font-medium">
                    <span title={t('listado.set')}>
                      S {formatTemperatura(setP, unidad)}
                    </span>
                    <span title={t('listado.returnTemp')}>
                      R {formatTemperatura(ret, unidad)}
                    </span>
                    <span title={t('listado.supply')}>
                      Su {formatTemperatura(sup, unidad)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t('proyectos.noMachine')}
                </p>
              )}
            </div>
            <div
              className={cn(
                'absolute -bottom-1 left-1 right-1 h-2 rounded-b opacity-70',
                c.tieneMaquinaReefer ? 'bg-sky-700/50' : 'bg-amber-700/40'
              )}
              style={{ transform: 'translateZ(-8px)' }}
              aria-hidden
            />
            <span className="sr-only">{side}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="rounded-lg border bg-gradient-to-b from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-950 p-6 overflow-x-auto">
      <p className="text-xs text-muted-foreground mb-4">{t('proyectos.isoHint')}</p>
      <div
        className="flex justify-center gap-10 sm:gap-16 py-8"
        style={{ perspective: '900px' }}
      >
        {renderCol(boxes.left, 'left')}
        {renderCol(boxes.right, 'right')}
      </div>
    </div>
  );
}
