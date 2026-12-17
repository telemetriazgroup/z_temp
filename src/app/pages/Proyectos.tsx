import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useAuth } from '../AuthContext';
import { useT } from '../i18n';
import type { GrupoEquipo, Proyecto, ProyectoContenedor } from '../types';
import {
  createProyecto,
  deleteProyectoOnServer,
  ensureNationalUsaProyecto,
  fetchProyectos,
  uploadPlanoProyecto,
} from '../modules/proyectos';
import { fetchGruposEquipos } from '../modules/administracion/gruposEquiposApi';
import { fetchServerUsers } from '../modules/usuario/usersServerApi';
import { userIsSuperAdmin } from '../modules/usuario';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Checkbox } from '../components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import {
  FolderKanban,
  RefreshCw,
  Map as MapIcon,
  Boxes,
  Plus,
  Trash2,
  Upload,
  Sparkles,
} from 'lucide-react';

type DraftContenedor = {
  key: string;
  codigo: string;
  tieneMaquinaReefer: boolean;
  groupId: string | null;
  deviceToken: string | null;
};

function layoutContenedores(items: DraftContenedor[]): Omit<ProyectoContenedor, 'id'>[] {
  const cols = 2;
  const n = items.length;
  if (n === 0) return [];
  const rows = Math.ceil(n / cols);
  const top = 18;
  const bottom = 92;
  const rowH = (bottom - top) / rows;
  const gapY = 0.8;
  const h = Math.max(8, rowH - gapY);
  return items.map((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col === 0 ? 7.5 : 51.5;
    const w = 41;
    const y = top + row * rowH;
    return {
      codigo: item.codigo.trim(),
      label: item.codigo.trim(),
      rect: { x, y, w, h },
      tieneMaquinaReefer: item.tieneMaquinaReefer,
      maquinaRect: item.tieneMaquinaReefer
        ? {
            x: col === 0 ? x - 0.2 : x + w - 1.8,
            y: y + 1.5,
            w: 2,
            h: Math.min(12, h - 2),
          }
        : undefined,
      groupId: item.groupId,
      deviceToken: item.tieneMaquinaReefer ? item.deviceToken : null,
    };
  });
}

function emptyDraftRow(): DraftContenedor {
  return {
    key: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    codigo: '',
    tieneMaquinaReefer: true,
    groupId: null,
    deviceToken: null,
  };
}

function tokenLabel(token: string) {
  if (!token) return '—';
  return token.includes('|') ? token.slice(token.indexOf('|') + 1) : token;
}

export default function Proyectos() {
  const t = useT();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [list, setList] = useState<Proyecto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [grupos, setGrupos] = useState<GrupoEquipo[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [ownerUsername, setOwnerUsername] = useState('');
  const [planoUrl, setPlanoUrl] = useState('');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [contenedores, setContenedores] = useState<DraftContenedor[]>([emptyDraftRow()]);
  const [formError, setFormError] = useState<string | null>(null);
  const canManage = userIsSuperAdmin(user);

  const reload = useCallback(async () => {
    if (!user?.username) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProyectos(user.username);
      setList(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('proyectos.loadError'));
    } finally {
      setLoading(false);
    }
  }, [user?.username, t]);

  useEffect(() => {
    if (!userIsSuperAdmin(user)) return;
    void reload();
  }, [reload, user]);

  const loadFormMeta = async () => {
    if (!user?.username) return;
    try {
      const [g, users] = await Promise.all([
        fetchGruposEquipos(user.username, true),
        fetchServerUsers(user.username),
      ]);
      setGrupos(g);
      setOwners(
        [...new Set(users.map((u) => u.username).filter(Boolean))].sort((a, b) =>
          a.localeCompare(b)
        )
      );
    } catch {
      /* meta opcional */
    }
  };

  const openCreate = async () => {
    setFormError(null);
    setNombre('');
    setDescripcion('');
    setOwnerUsername('');
    setPlanoUrl('');
    setGroupIds([]);
    setContenedores([emptyDraftRow()]);
    setDialogOpen(true);
    await loadFormMeta();
  };

  const restoreNationalUsa = async () => {
    if (!user?.username) return;
    setSeeding(true);
    setError(null);
    try {
      const p = await ensureNationalUsaProyecto(user.username);
      await reload();
      navigate(`/proyectos/${p.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('proyectos.seedError'));
    } finally {
      setSeeding(false);
    }
  };

  const toggleGroup = (id: string, checked: boolean) => {
    setGroupIds((prev) =>
      checked ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)
    );
  };

  const devicesFromSelectedGroups = useMemo(() => {
    const selected = grupos.filter((g) => groupIds.includes(g.id));
    const out: { token: string; groupId: string; groupName: string }[] = [];
    for (const g of selected) {
      for (const raw of g.imeis ?? []) {
        const token = String(raw || '').trim();
        if (!token) continue;
        out.push({ token, groupId: g.id, groupName: g.nombre });
      }
    }
    return out;
  }, [grupos, groupIds]);

  /** Rellena contenedores 1:1 desde IMEIs de los grupos marcados. */
  const fillFromGroups = () => {
    if (devicesFromSelectedGroups.length === 0) {
      setFormError(t('proyectos.needGroupsForContainers'));
      return;
    }
    setFormError(null);
    setContenedores(
      devicesFromSelectedGroups.map((d, i) => ({
        key: `c-g-${d.token}-${i}`,
        codigo: `N-${String(i + 1).padStart(2, '0')}`,
        tieneMaquinaReefer: true,
        groupId: d.groupId,
        deviceToken: d.token,
      }))
    );
  };

  const onPickPlano = async (file: File | null) => {
    if (!file || !user?.username) return;
    setUploading(true);
    setFormError(null);
    try {
      const uploaded = await uploadPlanoProyecto(file, user.username);
      setPlanoUrl(uploaded.url);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : t('proyectos.uploadError'));
    } finally {
      setUploading(false);
    }
  };

  const submitCreate = async () => {
    if (!user?.username) return;
    const name = nombre.trim();
    if (!name) {
      setFormError(t('proyectos.nameRequired'));
      return;
    }
    if (!planoUrl.trim()) {
      setFormError(t('proyectos.planRequired'));
      return;
    }
    const codes = contenedores
      .map((c) => ({ ...c, codigo: c.codigo.trim() }))
      .filter((c) => c.codigo);
    if (codes.length === 0) {
      setFormError(t('proyectos.containersRequired'));
      return;
    }
    const seen = new Map<string, true>();
    for (const c of codes) {
      const key = c.codigo.toUpperCase();
      if (seen.has(key)) {
        setFormError(t('proyectos.duplicateContainer', { code: c.codigo }));
        return;
      }
      seen.set(key, true);
    }
    setSaving(true);
    setFormError(null);
    try {
      const created = await createProyecto(
        {
          nombre: name,
          descripcion: descripcion.trim(),
          planoUrl: planoUrl.trim(),
          ownerUsername: ownerUsername.trim() || user.username,
          groupIds,
          contenedores: layoutContenedores(codes) as ProyectoContenedor[],
        },
        user.username
      );
      setDialogOpen(false);
      await reload();
      navigate(`/proyectos/${created.id}`);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : t('proyectos.createError'));
    } finally {
      setSaving(false);
    }
  };

  const removeProject = async (p: Proyecto) => {
    if (!user?.username) return;
    if (!window.confirm(t('proyectos.deleteConfirm', { name: p.nombre }))) return;
    try {
      await deleteProyectoOnServer(p.id, user.username);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('proyectos.saveError'));
    }
  };

  const groupLabel = useMemo(() => {
    const map = new globalThis.Map(grupos.map((g) => [g.id, g.nombre] as const));
    return (id: string) => map.get(id) ?? id;
  }, [grupos]);

  const hasNational = list.some(
    (p) =>
      p.id === 'prj-national-usa-v01' ||
      p.nombre.trim() === 'NATIONAL USA – V01'
  );

  if (!userIsSuperAdmin(user)) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <FolderKanban className="h-8 w-8" />
            {t('proyectos.title')}
          </h1>
          <p className="text-muted-foreground mt-1">{t('proyectos.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            {t('common.update')}
          </Button>
          {canManage && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void restoreNationalUsa()}
                disabled={seeding}
              >
                <Sparkles className={`h-4 w-4 mr-2 ${seeding ? 'animate-pulse' : ''}`} />
                {hasNational ? t('proyectos.restoreNational') : t('proyectos.seedNational')}
              </Button>
              <Button size="sm" onClick={() => void openCreate()}>
                <Plus className="h-4 w-4 mr-2" />
                {t('proyectos.new')}
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      ) : list.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground space-y-3">
            <p>{t('proyectos.empty')}</p>
            {canManage && (
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Button size="sm" onClick={() => void restoreNationalUsa()} disabled={seeding}>
                  <Sparkles className="h-4 w-4 mr-2" />
                  {t('proyectos.seedNational')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => void openCreate()}>
                  <Plus className="h-4 w-4 mr-2" />
                  {t('proyectos.new')}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => {
            const machines = p.contenedores.filter((c) => c.tieneMaquinaReefer).length;
            const assigned = p.contenedores.filter((c) => c.deviceToken).length;
            return (
              <Card key={p.id} className="hover:border-primary/40 transition-colors">
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <MapIcon className="h-4 w-4 shrink-0" />
                    {p.nombre}
                  </CardTitle>
                  <CardDescription className="line-clamp-2">
                    {p.descripcion || t('proyectos.noDescription')}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">
                      {t('proyectos.containersCount', { count: p.contenedores.length })}
                    </Badge>
                    <Badge variant="outline" className="gap-1">
                      <Boxes className="h-3 w-3" />
                      {t('proyectos.machinesAssigned', {
                        assigned,
                        total: machines,
                      })}
                    </Badge>
                    {p.ownerUsername && (
                      <Badge variant="outline">{p.ownerUsername}</Badge>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button asChild className="flex-1">
                      <Link to={`/proyectos/${p.id}`}>{t('proyectos.open')}</Link>
                    </Button>
                    {canManage && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="shrink-0 text-destructive"
                        title={t('common.delete')}
                        onClick={() => void removeProject(p)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('proyectos.new')}</DialogTitle>
            <DialogDescription>{t('proyectos.createHint')}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              {t('proyectos.createSteps')}
            </div>

            <div className="grid gap-2">
              <Label>{t('proyectos.name')}</Label>
              <Input
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder={t('proyectos.namePlaceholder')}
                autoFocus
              />
            </div>
            <div className="grid gap-2">
              <Label>{t('proyectos.description')}</Label>
              <Textarea
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                rows={2}
                placeholder={t('proyectos.descriptionPlaceholder')}
              />
            </div>
            <div className="grid gap-2">
              <Label>{t('proyectos.owner')}</Label>
              {owners.length > 0 ? (
                <Select
                  value={ownerUsername || '__none__'}
                  onValueChange={(v) => setOwnerUsername(v === '__none__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('proyectos.ownerPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{t('proyectos.ownerSelf')}</SelectItem>
                    {owners.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                  placeholder={user?.username ?? ''}
                />
              )}
            </div>

            <div className="grid gap-2">
              <Label>{t('proyectos.planImage')}</Label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploading}
                  onClick={() => {
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = 'image/png,image/jpeg,image/webp';
                    input.onchange = () => {
                      const f = input.files?.[0] ?? null;
                      void onPickPlano(f);
                    };
                    input.click();
                  }}
                >
                  <Upload className={`h-4 w-4 mr-2 ${uploading ? 'animate-pulse' : ''}`} />
                  {uploading ? t('proyectos.uploading') : t('proyectos.uploadPlan')}
                </Button>
              </div>
              <Input
                value={planoUrl}
                onChange={(e) => setPlanoUrl(e.target.value)}
                placeholder="/reefer/planos/mi-plano.png"
                className="font-mono text-xs"
              />
              {planoUrl.trim() ? (
                <div className="overflow-hidden rounded-md border bg-muted/20">
                  <img
                    src={planoUrl.trim()}
                    alt=""
                    className="max-h-40 w-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">{t('proyectos.planImageHint')}</p>
            </div>

            {grupos.length > 0 && (
              <div className="grid gap-2">
                <Label>{t('proyectos.groups')}</Label>
                <div className="max-h-36 overflow-y-auto rounded-md border p-2 space-y-2">
                  {grupos.map((g) => {
                    const checked = groupIds.includes(g.id);
                    return (
                      <label key={g.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => toggleGroup(g.id, v === true)}
                        />
                        <span>{groupLabel(g.id)}</span>
                        <span className="text-xs text-muted-foreground">
                          ({g.imeis?.length ?? 0})
                        </span>
                      </label>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-fit"
                  onClick={fillFromGroups}
                  disabled={devicesFromSelectedGroups.length === 0}
                >
                  {t('proyectos.fillFromGroups', {
                    count: devicesFromSelectedGroups.length,
                  })}
                </Button>
              </div>
            )}

            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label>{t('proyectos.containers')}</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setContenedores((prev) => [...prev, emptyDraftRow()])}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  {t('proyectos.addContainer')}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t('proyectos.containersHint')}</p>
              <div className="space-y-3">
                {contenedores.map((c, idx) => (
                  <div key={c.key} className="rounded-md border p-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <Input
                        value={c.codigo}
                        onChange={(e) =>
                          setContenedores((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, codigo: e.target.value } : row
                            )
                          )
                        }
                        placeholder={`N-${String(idx + 1).padStart(2, '0')}`}
                        className="flex-1"
                      />
                      <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                        <Checkbox
                          checked={c.tieneMaquinaReefer}
                          onCheckedChange={(v) =>
                            setContenedores((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      tieneMaquinaReefer: v === true,
                                      deviceToken: v === true ? row.deviceToken : null,
                                    }
                                  : row
                              )
                            )
                          }
                        />
                        {t('proyectos.machine')}
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0"
                        disabled={contenedores.length <= 1}
                        onClick={() =>
                          setContenedores((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    {c.tieneMaquinaReefer && (
                      <Select
                        value={c.deviceToken || '__none__'}
                        onValueChange={(v) => {
                          const token = v === '__none__' ? null : v;
                          const hit = devicesFromSelectedGroups.find((d) => d.token === token);
                          setContenedores((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    deviceToken: token,
                                    groupId: hit?.groupId ?? row.groupId,
                                  }
                                : row
                            )
                          );
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder={t('proyectos.device')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">{t('proyectos.noDevice')}</SelectItem>
                          {devicesFromSelectedGroups.map((d) => (
                            <SelectItem key={`${d.groupId}-${d.token}`} value={d.token}>
                              {tokenLabel(d.token)} · {d.groupName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                ))}
              </div>
            </div>
            {formError && <p className="text-sm text-red-600">{formError}</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => void submitCreate()} disabled={saving || uploading}>
              {saving ? t('common.saving') : t('common.create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
