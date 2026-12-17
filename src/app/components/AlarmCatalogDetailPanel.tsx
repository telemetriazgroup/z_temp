import React from 'react';
import type { AlarmCatalogEntry } from '../modules/alarma';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { useLocale, useT } from '../i18n';

interface AlarmCatalogDetailPanelProps {
  catalog: AlarmCatalogEntry | null;
  alarmCode?: number | null;
  compact?: boolean;
  /** Si true (admin/superadmin), muestra ficha técnica completa. */
  showTechnical?: boolean;
  /** Sin tarjeta propia: el modal del detalle ya pone el título. */
  sinMarco?: boolean;
}

export function AlarmCatalogDetailPanel({
  catalog,
  alarmCode,
  compact = false,
  showTechnical = false,
  sinMarco = false,
}: AlarmCatalogDetailPanelProps) {
  const t = useT();
  const { locale } = useLocale();
  const en = locale === 'en';

  if (catalog == null) {
    if (alarmCode == null) return null;
    return (
      <Card className="border-amber-200 bg-amber-50/50">
        <CardContent className="pt-4 text-sm text-amber-900">
          {en ? (
            <>
              Active alarm with code <strong>{alarmCode}</strong>, no catalog entry.
            </>
          ) : (
            <>
              Alarma activa con código <strong>{alarmCode}</strong>, sin entrada en el
              catálogo.
            </>
          )}
        </CardContent>
      </Card>
    );
  }

  const mensajeEs =
    catalog.mensajeUsuario?.trim() || catalog.titleEs || `Alarma código ${catalog.code}`;
  const mensaje =
    en && catalog.titleEn?.trim()
      ? catalog.titleEn.trim()
      : mensajeEs;
  const techTitle =
    en && catalog.titleEn?.trim() ? catalog.titleEn.trim() : catalog.titleEs;
  const description =
    en && catalog.descriptionEn?.trim()
      ? catalog.descriptionEn
      : catalog.descriptionEs;
  const corrective =
    en && catalog.correctiveActionEn?.trim()
      ? catalog.correctiveActionEn
      : catalog.correctiveActionEs;
  const codeLabel = en ? `Code ${catalog.code}` : `Código ${catalog.code}`;

  if (sinMarco) {
    if (!showTechnical) {
      return (
        <p className="text-sm text-muted-foreground">
          {en
            ? 'Operator message. Technical detail is available to administrators only.'
            : 'Mensaje para el operador. El detalle técnico solo está disponible para administradores.'}
        </p>
      );
    }
    return (
      <div className="space-y-4 text-sm">
        <section>
          <h4 className="font-semibold mb-1">{t('catalogoAlarmas.colUserMessage')}</h4>
          <p className="whitespace-pre-wrap text-muted-foreground">{mensaje}</p>
        </section>
        <section>
          <h4 className="font-semibold mb-1">
            {en ? 'Description' : 'Descripción'}
          </h4>
          <p className="whitespace-pre-wrap text-muted-foreground">{description}</p>
        </section>
        <section>
          <h4 className="font-semibold mb-1">
            {en ? 'Corrective action' : 'Acción correctiva'}
          </h4>
          <p className="whitespace-pre-wrap text-muted-foreground">{corrective}</p>
        </section>
      </div>
    );
  }

  if (!showTechnical) {
    if (compact) {
      return (
        <div className="text-sm space-y-1">
          <div className="font-medium">{mensaje}</div>
          <div className="text-muted-foreground">{codeLabel}</div>
        </div>
      );
    }
    return (
      <Card className="border-red-200">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-lg">{mensaje}</CardTitle>
            <Badge variant="destructive">{codeLabel}</Badge>
          </div>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {en
            ? 'Operator message. Technical detail is available to administrators only.'
            : 'Mensaje para el operador. El detalle técnico solo está disponible para administradores.'}
        </CardContent>
      </Card>
    );
  }

  if (compact) {
    return (
      <div className="text-sm space-y-1">
        <div className="font-medium">{techTitle}</div>
        <div className="text-xs text-muted-foreground">
          {en ? 'User' : 'Usuario'}: {mensaje}
        </div>
        <div className="text-muted-foreground">
          {codeLabel} · {catalog.model}
        </div>
      </div>
    );
  }

  return (
    <Card className="border-red-200">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-lg">{techTitle}</CardTitle>
          <Badge variant="destructive">{codeLabel}</Badge>
          <Badge variant="outline">{catalog.model}</Badge>
        </div>
        {!en && catalog.titleEn ? (
          <p className="text-sm text-muted-foreground">{catalog.titleEn}</p>
        ) : null}
        {en && catalog.titleEs && catalog.titleEs !== techTitle ? (
          <p className="text-sm text-muted-foreground">{catalog.titleEs}</p>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <section>
          <h4 className="font-semibold mb-1">{t('catalogoAlarmas.colUserMessage')}</h4>
          <p className="whitespace-pre-wrap text-muted-foreground">{mensaje}</p>
        </section>
        <section>
          <h4 className="font-semibold mb-1">
            {en ? 'Description' : 'Descripción'}
          </h4>
          <p className="whitespace-pre-wrap text-muted-foreground">{description}</p>
        </section>
        <section>
          <h4 className="font-semibold mb-1">
            {en ? 'Corrective action' : 'Acción correctiva'}
          </h4>
          <p className="whitespace-pre-wrap text-muted-foreground">{corrective}</p>
        </section>
      </CardContent>
    </Card>
  );
}
