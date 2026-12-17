import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useAuth } from '../AuthContext';
import { useT } from '../i18n';
import type { GrupoEquipo, Proyecto, ProyectoContenedor } from '../types';
import {
  fetchProyecto,
  updateProyectoOnServer,
  displayToken,
  tokenToImei,
} from '../modules/proyectos';
import { findDeviceByToken } from '../modules/proyectos/deviceFromToken';
import {
  fetchGruposEquiposPublic,
  setGruposEquiposCache,
  effectiveDeviceAccessForUser,
} from '../modules/administracion';
import {
  accesoCubreDispositivo,
  imeisDuplicados,
  tokenCubiertoPorFlota,
  tokenDeDispositivo,
} from '../modules/administracion/asignacionEquipo';
import { userIsSuperAdmin, displayNameForDevice } from '../modules/usuario';
import { useDispositivosFleet } from '../DispositivosFleetContext';
import { formatTemperatura, normalizeTemperaturaUnidad } from '../lib/temperatureUnit';
import { PlanoOverlay } from '../components/proyectos/PlanoOverlay';
import { ProyectoIso3d } from '../components/proyectos/ProyectoIso3d';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Label } from '../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { ArrowLeft, Boxes, Map as MapIcon, Save } from 'lucide-react';

const SIN_ASIGNAR = 'SIN ASIGNAR';

export default function ProyectoDetalle() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const { user } = useAuth();
  const canManage = userIsSuperAdmin(user);
  const tempUnidad = normalizeTemperaturaUnidad(user?.temperaturaUnidad);
  const { data: fleetData, ensureFleet } = useDispositivosFleet();
  const dispositivos = fleetData?.data?.dispositivos ?? [];
  const dups = useMemo(() => imeisDuplicados(dispositivos), [dispositivos]);

  const [proyecto, setProyecto] = useState<Proyecto | null>(null);
  const [grupos, setGrupos] = useState<GrupoEquipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ProyectoContenedor | null>(null);
  const [draftToken, setDraftToken] = useState<string>('__none__');

  const reload = useCallback(async () => {
    if (!user?.username || !id) return;
    setLoading(true);
    setError(null);
    try {
      const [p, g] = await Promise.all([
        fetchProyecto(id, user.username),
        fetchGruposEquiposPublic(user.username).catch(() => [] as GrupoEquipo[]),
        ensureFleet(),
      ]);
      setProyecto(p);
      setGruposEquiposCache(g);
      setGrupos(g);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('proyectos.loadError'));
    } finally {
      setLoading(false);
    }
  }, [user?.username, id, ensureFleet, t]);

  useEffect(() => {
    if (!userIsSuperAdmin(user)) return;
    void reload();
  }, [reload, user]);

  const grupoNombre = useCallback(
    (gid: string | null | undefined) => {
      if (!gid) return '—';
      return grupos.find((g) => g.id === gid)?.nombre ?? gid;
    },
    [grupos]
  );

  const actorTokens = useMemo(() => {
    const eff = effectiveDeviceAccessForUser(user, grupos);
    if (eff === 'all') return 'all' as const;
    return eff;
  }, [user, grupos]);

  const assignableDevices = useMemo(() => {
    if (!selected?.tieneMaquinaReefer) return [];
    let pool = dispositivos;
    if (actorTokens !== 'all') {
      pool = pool.filter((d) =>
        accesoCubreDispositivo(actorTokens, d, dups)
      );
    }
    if (selected.groupId) {
      const g = grupos.find((x) => x.id === selected.groupId);
      const gTokens = (g?.imeis ?? []).map(String);
      if (gTokens.length) {
        pool = pool.filter(
          (d) =>
            accesoCubreDispositivo(gTokens, d, dups) ||
            tokenCubiertoPorFlota(
              gTokens,
              tokenDeDispositivo(d, dups)
            )
        );
      }
    }
    return pool;
  }, [selected, dispositivos, actorTokens, dups, grupos]);

  const openAssign = (c: ProyectoContenedor) => {
    if (!c.tieneMaquinaReefer) return;
    if (!canManage) return;
    setSelected(c);
    setDraftToken(c.deviceToken || '__none__');
  };

  const saveAssign = async () => {
    if (!proyecto || !selected || !user?.username) return;
    setSaving(true);
    setError(null);
    try {
      const nextContenedores = proyecto.contenedores.map((c) =>
        c.id === selected.id
          ? {
              ...c,
              deviceToken:
                draftToken === '__none__' ? null : draftToken,
            }
          : c
      );
      const updated = await updateProyectoOnServer(
        proyecto.id,
        { contenedores: nextContenedores },
        user.username
      );
      setProyecto(updated);
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('proyectos.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (!userIsSuperAdmin(user)) {
    return <Navigate to="/" replace />;
  }

  if (loading && !proyecto) {
    return <p className="text-sm text-muted-foreground p-4">{t('common.loading')}</p>;
  }

  if (!proyecto) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link to="/proyectos">
            <ArrowLeft className="h-4 w-4 mr-1" />
            {t('common.back')}
          </Link>
        </Button>
        <p className="text-red-600">{error || t('proyectos.notFound')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-1 -ml-2">
            <Link to="/proyectos">
              <ArrowLeft className="h-4 w-4 mr-1" />
              {t('proyectos.title')}
            </Link>
          </Button>
          <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2">
            <MapIcon className="h-7 w-7" />
            {proyecto.nombre}
          </h1>
          {proyecto.descripcion && (
            <p className="text-muted-foreground mt-1 text-sm">{proyecto.descripcion}</p>
          )}
          <div className="flex flex-wrap gap-1.5 mt-2">
            {proyecto.groupIds.map((gid) => (
              <Badge key={gid} variant="secondary">
                {grupoNombre(gid)}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </div>
      )}

      <Tabs defaultValue="plano">
        <TabsList>
          <TabsTrigger value="plano">{t('proyectos.tabPlan')}</TabsTrigger>
          <TabsTrigger value="asignaciones">{t('proyectos.tabAssign')}</TabsTrigger>
          <TabsTrigger value="iso3d">{t('proyectos.tab3d')}</TabsTrigger>
        </TabsList>

        <TabsContent value="plano" className="mt-4 space-y-2">
          <p className="text-xs text-muted-foreground">
            {canManage ? t('proyectos.planEditHint') : t('proyectos.planViewHint')}
          </p>
          <PlanoOverlay
            proyecto={proyecto}
            dispositivos={dispositivos}
            tempUnidad={tempUnidad}
            selectedId={selected?.id}
            onSelect={canManage ? openAssign : undefined}
            editable={canManage}
          />
        </TabsContent>

        <TabsContent value="asignaciones" className="mt-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Boxes className="h-4 w-4" />
                {t('proyectos.tabAssign')}
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('proyectos.container')}</TableHead>
                    <TableHead>{t('proyectos.machine')}</TableHead>
                    <TableHead>{t('proyectos.group')}</TableHead>
                    <TableHead>{t('proyectos.device')}</TableHead>
                    <TableHead>{t('listado.set')}</TableHead>
                    <TableHead>{t('listado.returnTemp')}</TableHead>
                    <TableHead>{t('listado.supply')}</TableHead>
                    {canManage && <TableHead />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...proyecto.contenedores]
                    .sort((a, b) =>
                      a.codigo.localeCompare(b.codigo, undefined, { numeric: true })
                    )
                    .map((c) => {
                      const device = findDeviceByToken(dispositivos, c.deviceToken);
                      return (
                        <TableRow key={c.id}>
                          <TableCell className="font-medium">{c.label || c.codigo}</TableCell>
                          <TableCell>
                            {c.tieneMaquinaReefer
                              ? t('common.yes')
                              : t('common.no')}
                          </TableCell>
                          <TableCell>{grupoNombre(c.groupId)}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {displayToken(c.deviceToken)}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatTemperatura(
                              device?.ultimo_dato?.set_point ?? null,
                              tempUnidad
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatTemperatura(
                              device?.ultimo_dato?.return_air ?? null,
                              tempUnidad
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatTemperatura(
                              device?.ultimo_dato?.temp_supply_1 ?? null,
                              tempUnidad
                            )}
                          </TableCell>
                          {canManage && (
                            <TableCell>
                              {c.tieneMaquinaReefer && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openAssign(c)}
                                >
                                  {t('proyectos.assign')}
                                </Button>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="iso3d" className="mt-4">
          <ProyectoIso3d
            proyecto={proyecto}
            dispositivos={dispositivos}
            tempUnidad={tempUnidad}
            onSelect={(cid) => {
              const c = proyecto.contenedores.find((x) => x.id === cid);
              if (c) openAssign(c);
            }}
          />
        </TabsContent>
      </Tabs>

      <Dialog
        open={selected != null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('proyectos.assignTitle', {
                code: selected?.codigo ?? '',
              })}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              {t('proyectos.assignHint', {
                group: grupoNombre(selected?.groupId),
              })}
            </p>
            <div className="space-y-1.5">
              <Label>{t('proyectos.device')}</Label>
              <Select value={draftToken} onValueChange={setDraftToken}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t('proyectos.noDevice')}</SelectItem>
                  {assignableDevices.map((d) => {
                    const token = tokenDeDispositivo(d, dups);
                    const name = displayNameForDevice(
                      user,
                      d.imei,
                      d.codigo ? `${d.codigo}-${d.imei}` : d.imei,
                      {},
                      SIN_ASIGNAR,
                      dups.has(d.imei)
                    );
                    return (
                      <SelectItem key={token} value={token}>
                        {name !== SIN_ASIGNAR
                          ? `${name} · ${tokenToImei(token)}`
                          : token}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => void saveAssign()} disabled={saving}>
              <Save className="h-4 w-4 mr-1" />
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
