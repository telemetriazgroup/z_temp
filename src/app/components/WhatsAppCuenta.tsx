import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../AuthContext';
import { userMayAccessDispositivo } from '../modules/usuario';
import { imeisDuplicados } from '../modules/administracion/asignacionEquipo';
import { fetchUltimoEstadoDispositivos } from '../api/termoking';
import { deviceRowKey } from '../modules/correo/alertEngine';
import type { DispositivoUltimoEstado } from '../types';
import { joinWhatsAppNumber, splitWhatsAppNumber } from '../lib/timeZones';
import { useT } from '../i18n';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';

const BASE = import.meta.env.VITE_CORREO_API_BASE ?? '/reefer/api/correo';

type Contacto = {
  telefono: string;
  alertasHabilitadas: boolean;
  alertasPausadas: boolean;
  pruebaRespuestas: number;
  pruebaRequeridas: number;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const raw = localStorage.getItem('ztrack_user');
    if (!raw) return h;
    const user = JSON.parse(raw) as { username?: string; superUser?: boolean; category?: string };
    if (user.username?.trim()) h['X-ZTrack-User'] = user.username.trim();
    if (user.superUser === true || user.category === 'superadmin') h['X-ZTrack-Super-User'] = 'true';
  } catch {
    /* sin sesión */
  }
  return h;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/whatsapp${path}`, {
    ...init,
    headers: { ...headers(), ...(init?.headers ?? {}) },
  });
  const body = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok || body.ok === false) throw new Error(body.error || `Error ${res.status}`);
  return body;
}

export function WhatsAppCuenta() {
  const t = useT();
  const { user, applyUser } = useAuth();
  const initial = splitWhatsAppNumber(user?.whatsappNumero ?? '');
  const [countryCode, setCountryCode] = useState(initial.countryCode || '51');
  const [national, setNational] = useState(initial.national);
  const [contacto, setContacto] = useState<Contacto | null>(null);
  const [silencios, setSilencios] = useState<string[]>([]);
  const [equipos, setEquipos] = useState<DispositivoUltimoEstado[]>([]);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api<{ data: { numero: string; contacto: Contacto | null; silencios: string[] } }>('/mio')
      .then((body) => {
        const parts = splitWhatsAppNumber(body.data.numero || '');
        setCountryCode(parts.countryCode || '51');
        setNational(parts.national);
        setContacto(body.data.contacto);
        setSilencios(body.data.silencios ?? []);
      })
      .catch(() => {});
    fetchUltimoEstadoDispositivos()
      .then((r) => setEquipos((r.data.dispositivos ?? []).filter((d) => d.estado_conexion !== 'historial')))
      .catch(() => {});
  }, []);

  const mios = useMemo(() => {
    const repetidos = imeisDuplicados(equipos);
    return equipos.filter((d) => userMayAccessDispositivo(user, d, repetidos)).slice(0, 80);
  }, [equipos, user]);

  async function guardar() {
    setGuardando(true);
    try {
      const numero = joinWhatsAppNumber(countryCode, national);
      const body = await api<{ data: { numero: string; contacto: Contacto | null } }>('/mio', {
        method: 'POST',
        body: JSON.stringify({ numero }),
      });
      setContacto(body.data.contacto);
      const parts = splitWhatsAppNumber(body.data.numero || '');
      setCountryCode(parts.countryCode || '51');
      setNational(parts.national);
      if (user) applyUser({ ...user, whatsappNumero: body.data.numero, password: '' });
      toast.success(numero ? t('perfil.whatsappSaved') : t('perfil.whatsappRemoved'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.unknownError'));
    } finally {
      setGuardando(false);
    }
  }

  async function probar() {
    try {
      await api('/mio/prueba', { method: 'POST' });
      toast.success(t('perfil.whatsappTestSent'));
      const body = await api<{ data: { contacto: Contacto | null } }>('/mio');
      setContacto(body.data.contacto);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.unknownError'));
    }
  }

  async function pausar(pausadas: boolean) {
    try {
      const body = await api<{ data: Contacto }>('/mio/pausa', {
        method: 'POST',
        body: JSON.stringify({ pausadas }),
      });
      setContacto(body.data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.unknownError'));
    }
  }

  async function silenciar(rowKey: string, silenciado: boolean) {
    try {
      const body = await api<{ data: string[] }>('/mio/silencio', {
        method: 'PUT',
        body: JSON.stringify({ rowKey, silenciado }),
      });
      setSilencios(body.data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.unknownError'));
    }
  }

  const estado = !contacto
    ? t('perfil.whatsappNoNumber')
    : contacto.alertasHabilitadas
      ? contacto.alertasPausadas
        ? t('perfil.whatsappPaused')
        : t('perfil.whatsappApproved')
      : t('perfil.whatsappPending', {
          done: contacto.pruebaRespuestas,
          required: contacto.pruebaRequeridas,
        });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{t('perfil.whatsappTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('perfil.whatsappHint')}</p>
        <div className="flex max-w-md items-stretch">
          <div className="flex items-center rounded-l-md border border-r-0 bg-muted/40 px-2 gap-0.5">
            <span className="text-sm text-muted-foreground">+</span>
            <Input
              className="h-8 w-14 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
              inputMode="numeric"
              aria-label={t('perfil.whatsappCountryCode')}
              value={countryCode}
              onChange={(e) =>
                setCountryCode(e.target.value.replace(/\D/g, '').slice(0, 3) || '')
              }
              onBlur={() => {
                if (!countryCode.trim()) setCountryCode('51');
              }}
            />
          </div>
          <input
            className="h-9 flex-1 rounded-r-md border bg-background px-3 text-sm"
            inputMode="numeric"
            placeholder={t('perfil.whatsappNumberPlaceholder')}
            value={national}
            onChange={(e) => setNational(e.target.value.replace(/\D/g, '').slice(0, 12))}
          />
        </div>
        <p className="text-sm">{estado}</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={guardando} onClick={guardar}>
            {t('perfil.whatsappSaveNumber')}
          </Button>
          <Button variant="outline" disabled={!contacto} onClick={probar}>
            {t('perfil.whatsappLinkTest')}
          </Button>
          {contacto?.alertasHabilitadas && (
            <Button variant="outline" onClick={() => pausar(!contacto.alertasPausadas)}>
              {contacto.alertasPausadas
                ? t('perfil.whatsappResumeAll')
                : t('perfil.whatsappPauseAll')}
            </Button>
          )}
        </div>
        {contacto?.alertasHabilitadas && mios.length > 0 && (
          <div className="max-h-52 overflow-auto rounded border">
            {mios.map((d) => {
              const key = deviceRowKey(d);
              const off = silencios.includes(key);
              return (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-sm last:border-0"
                >
                  <span>
                    {d.codigo} · {d.imei}
                  </span>
                  <input
                    type="checkbox"
                    checked={!off}
                    onChange={() => silenciar(key, !off)}
                  />
                </label>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
