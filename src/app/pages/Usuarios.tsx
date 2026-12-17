import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAuth } from '../AuthContext';
import type { Empresa, User, UserRole, UserSexo, UserCategory } from '../types';
import {
  getUsers,
  addUser,
  updateUser,
  deleteUser,
  generateUserId,
  countSuperUsers,
  userCanManageUsers,
  userIsSuperAdmin,
  userIsAdmin,
  resolveUserCategory,
  adminMaxManagedUsers,
  actorMayGrantPermission,
} from '../modules/usuario';
import { fetchEmpresas } from '../modules/empresa';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Checkbox } from '../components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Badge } from '../components/ui/badge';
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Plus, Pencil, Trash2, Shield, Thermometer, LineChart, LogIn } from 'lucide-react';
import { useT } from '../i18n';
import { joinWhatsAppNumber, splitWhatsAppNumber } from '../lib/timeZones';

const emptyForm = {
  username: '',
  password: '',
  role: 'Monitoreo' as UserRole,
  category: 'user' as UserCategory,
  superUser: false,
  maxManagedUsers: '3',
  nombres: '',
  apellidos: '',
  cargo: '',
  dni: '',
  correo: '',
  telefono: '',
  whatsappCountryCode: '51',
  whatsappNumero: '',
  aprobarWhatsapp: false,
  sexo: '' as '' | UserSexo,
  empresaId: '' as string,
  zonaHoraria: 'GMT-5',
  puedeControlTemperatura: false,
  puedeAnalisisTelemetria: false,
  puedeIncidentes: false,
  verListadoPorGrupos: false,
  flotaCompleta: false,
};

function personalPayload(form: typeof emptyForm) {
  return {
    nombres: form.nombres.trim() || undefined,
    apellidos: form.apellidos.trim() || undefined,
    cargo: form.cargo.trim() || undefined,
    dni: form.dni.trim() || undefined,
    correo: form.correo.trim() || undefined,
    telefono: form.telefono.trim() || undefined,
    whatsappNumero: joinWhatsAppNumber(form.whatsappCountryCode, form.whatsappNumero),
    sexo: form.sexo || undefined,
    empresaId: form.empresaId && form.empresaId !== '__none__' ? form.empresaId : '',
    zonaHoraria: form.zonaHoraria,
    displayName:
      [form.nombres.trim(), form.apellidos.trim()].filter(Boolean).join(' ') || undefined,
  };
}

export default function Usuarios() {
  const t = useT();
  const navigate = useNavigate();
  const { user: currentUser, refreshUser, enterAs } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const isSuper = userIsSuperAdmin(currentUser);
  const isAdmin = userIsAdmin(currentUser);
  const canManage = userCanManageUsers(currentUser);
  const canGrantControl = actorMayGrantPermission(
    currentUser,
    'puedeControlTemperatura'
  );
  const canGrantAnalisis = actorMayGrantPermission(
    currentUser,
    'puedeAnalisisTelemetria'
  );
  const showSpecialPermissions = canGrantControl || canGrantAnalisis;
  const quotaMax = adminMaxManagedUsers(currentUser);
  const managedCount = users.filter(
    (u) =>
      u.createdBy &&
      u.createdBy.toLowerCase() === (currentUser?.username ?? '').toLowerCase() &&
      u.id !== currentUser?.id
  ).length;

  const reload = useCallback(async () => {
    if (!userCanManageUsers(currentUser)) return;
    setLoading(true);
    try {
      const [list, emps] = await Promise.all([
        getUsers(currentUser!.username),
        fetchEmpresas().catch(() => [] as Empresa[]),
      ]);
      setUsers(list);
      setEmpresas(emps);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('usuarios.loadError'));
    } finally {
      setLoading(false);
    }
  }, [currentUser, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!canManage) {
    return <Navigate to="/" replace />;
  }

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      category: isAdmin ? 'user' : 'user',
      role: isAdmin ? 'Monitoreo' : 'Monitoreo',
      // Hereda la vista por grupos del admin creador.
      verListadoPorGrupos: currentUser?.verListadoPorGrupos === true,
    });
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (u: User) => {
    const cat = resolveUserCategory(u);
    setEditingId(u.id);
    setForm({
      username: u.username,
      password: '',
      role: u.role,
      category: cat,
      superUser: cat === 'superadmin',
      maxManagedUsers: String(u.maxManagedUsers ?? 3),
      nombres: u.nombres ?? '',
      apellidos: u.apellidos ?? '',
      cargo: u.cargo ?? '',
      dni: u.dni ?? '',
      correo: u.correo ?? '',
      telefono: u.telefono ?? '',
      ...(() => {
        const parts = splitWhatsAppNumber(u.whatsappNumero ?? '');
        return {
          whatsappCountryCode: parts.countryCode || '51',
          whatsappNumero: parts.national,
        };
      })(),
      aprobarWhatsapp: false,
      sexo: (u.sexo as UserSexo) ?? '',
      empresaId: u.empresaId ?? '',
      zonaHoraria: u.zonaHoraria ?? 'GMT-5',
      puedeControlTemperatura: u.puedeControlTemperatura === true,
      puedeAnalisisTelemetria: u.puedeAnalisisTelemetria === true,
      puedeIncidentes: u.puedeIncidentes === true,
      verListadoPorGrupos: u.verListadoPorGrupos === true,
      flotaCompleta:
        resolveUserCategory(u) === 'admin' && u.deviceAccess?.includes('all') === true,
    });
    setError(null);
    setDialogOpen(true);
  };

  const submit = async () => {
    setError(null);
    const username = form.username.trim();
    if (!username) {
      setError(t('usuarios.usernameRequired'));
      return;
    }
    if (!editingId && !form.password.trim()) {
      setError(t('usuarios.passwordRequired'));
      return;
    }

    setSaving(true);
    try {
      const personal = personalPayload(form);
      let category: UserCategory = form.category;
      if (isAdmin) category = 'user';
      if (form.superUser && isSuper) category = 'superadmin';

      const payloadBase = {
        username,
        password: form.password.trim(),
        role: form.role,
        category,
        superUser: category === 'superadmin',
        puedeControlTemperatura:
          canGrantControl && form.puedeControlTemperatura === true,
        puedeAnalisisTelemetria:
          canGrantAnalisis && form.puedeAnalisisTelemetria === true,
        puedeIncidentes: isSuper && category === 'admin' && form.puedeIncidentes === true,
        verListadoPorGrupos: form.verListadoPorGrupos === true,
        aprobarWhatsapp: form.aprobarWhatsapp === true,
        ...personal,
      };

      if (category === 'superadmin' || category === 'admin') {
        const maxN = Number(form.maxManagedUsers);
        const flotaCompleta = isSuper && category === 'admin' && form.flotaCompleta === true;
        const adminFields =
          category === 'admin'
            ? {
                deviceAccess: (flotaCompleta ? ['all'] : []) as string[],
                groupIds: [] as string[],
                maxManagedUsers: Number.isFinite(maxN) ? maxN : 3,
                deviceNames: undefined,
              }
            : { deviceAccess: ['all'] as string[], deviceNames: undefined };

        if (editingId) {
          const prev = users.find((x) => x.id === editingId);
          const keepAccess =
            category === 'admin' && editingId
              ? {
                  deviceAccess: flotaCompleta
                    ? (['all'] as string[])
                    : (prev?.deviceAccess ?? []).filter((x) => x !== 'all'),
                  groupIds: flotaCompleta ? [] : (prev?.groupIds ?? []),
                  maxManagedUsers: Number.isFinite(maxN) ? maxN : 3,
                  deviceNames: undefined,
                }
              : adminFields;
          await updateUser(
            editingId,
            {
              ...payloadBase,
              ...(category === 'admin' ? keepAccess : adminFields),
            },
            currentUser!.username
          );
          if (currentUser?.id === editingId) await refreshUser();
        } else {
          await addUser(
            {
              id: generateUserId(),
              ...payloadBase,
              ...adminFields,
            } as User,
            currentUser!.username
          );
        }
      } else {
        // Flota solo vía Administración (sin IMEI libre en este formulario).
        if (editingId) {
          await updateUser(editingId, { ...payloadBase }, currentUser!.username);
          if (currentUser?.id === editingId) await refreshUser();
        } else {
          await addUser(
            {
              id: generateUserId(),
              ...payloadBase,
              deviceAccess: [],
              groupIds: [],
            } as User,
            currentUser!.username
          );
        }
      }
      setDialogOpen(false);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('usuarios.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleEnter = async (u: User) => {
    setError(null);
    try {
      await enterAs(u);
      navigate('/listado', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('usuarios.enterError'));
    }
  };

  const handleDelete = async (u: User) => {
    if (u.id === currentUser?.id) {
      alert(t('usuarios.cannotDeleteSelf'));
      return;
    }
    if (!window.confirm(t('usuarios.deleteConfirm', { name: u.username }))) return;
    try {
      await deleteUser(u.id, currentUser!.username);
      await reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : t('usuarios.deleteError'));
    }
  };

  const empresaLabel = (id?: string) =>
    empresas.find((e) => e.id === id)?.nombre ?? '—';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Shield className="h-8 w-8" />
            {t('usuarios.title')}
          </h1>
          <p className="text-gray-500 mt-1">
            {isAdmin
              ? t('usuarios.subtitleAdmin', { max: quotaMax, used: managedCount })
              : t('usuarios.subtitleSuper')}
          </p>
        </div>
        <Button onClick={openCreate} disabled={isAdmin && managedCount >= quotaMax}>
          <Plus className="h-4 w-4 mr-2" />
          {t('usuarios.newUser')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('usuarios.listTitle')}</CardTitle>
          <CardDescription>
            {t('usuarios.listDesc')}
            {isSuper ? t('usuarios.listDescEnter') : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">{t('usuarios.loadingUsers')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('usuarios.tableUser')}</TableHead>
                  <TableHead>{t('usuarios.tableName')}</TableHead>
                  <TableHead>{t('usuarios.tablePosition')}</TableHead>
                  <TableHead>{t('usuarios.tableCompany')}</TableHead>
                  <TableHead>{t('usuarios.tableRole')}</TableHead>
                  <TableHead>{t('usuarios.tableType')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">{u.username}</TableCell>
                    <TableCell className="text-sm">
                      {[u.nombres, u.apellidos].filter(Boolean).join(' ') ||
                        u.displayName ||
                        '—'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {u.cargo ?? '—'}
                    </TableCell>
                    <TableCell className="text-sm">{empresaLabel(u.empresaId)}</TableCell>
                    <TableCell>
                      {u.role === 'Administrador'
                        ? t('roles.administrator')
                        : u.role === 'Monitoreo'
                          ? t('roles.monitoring')
                          : u.role === 'Solo Vista'
                            ? t('roles.viewOnly')
                            : u.role}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant={
                            resolveUserCategory(u) === 'superadmin'
                              ? 'default'
                              : resolveUserCategory(u) === 'admin'
                                ? 'outline'
                                : 'secondary'
                          }
                        >
                          {t(`roles.${resolveUserCategory(u)}`)}
                        </Badge>
                        {u.puedeControlTemperatura === true && (
                          <Badge
                            variant="outline"
                            className="gap-1 text-[10px]"
                            title={t('usuarios.controlTemp')}
                          >
                            <Thermometer className="h-3 w-3" />
                            {t('usuarios.controlBadge')}
                          </Badge>
                        )}
                        {resolveUserCategory(u) === 'admin' &&
                          u.deviceAccess?.includes('all') === true && (
                          <Badge
                            variant="outline"
                            className="text-[10px]"
                            title={t('usuarios.fullFleet')}
                          >
                            {t('usuarios.fullFleetBadge')}
                          </Badge>
                        )}
                        {u.puedeIncidentes === true && (
                          <Badge
                            variant="outline"
                            className="text-[10px]"
                            title={t('usuarios.incidentsTab')}
                          >
                            {t('usuarios.incidentsBadge')}
                          </Badge>
                        )}
                        {u.puedeAnalisisTelemetria === true && (
                          <Badge
                            variant="outline"
                            className="gap-1 text-[10px]"
                            title={t('usuarios.analisisTelemetria')}
                          >
                            <LineChart className="h-3 w-3" />
                            {t('usuarios.analisisBadge')}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {isSuper && u.id !== currentUser?.id && (
                        <Button
                          variant="ghost"
                          size="icon"
                          title={t('usuarios.enterAs', { name: u.username })}
                          onClick={() => void handleEnter(u)}
                        >
                          <LogIn className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => openEdit(u)}
                        disabled={
                          u.id === currentUser?.id ||
                          (isAdmin && resolveUserCategory(u) !== 'user')
                        }
                        title={
                          u.id === currentUser?.id
                            ? t('usuarios.editOwnInProfile')
                            : undefined
                        }
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => void handleDelete(u)}
                        disabled={
                          u.id === currentUser?.id ||
                          (userIsSuperAdmin(u) && countSuperUsers(users) <= 1) ||
                          (isAdmin && resolveUserCategory(u) !== 'user')
                        }
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingId ? t('usuarios.editUser') : t('usuarios.newUser')}
            </DialogTitle>
            <DialogDescription>
              {editingId ? t('usuarios.editHint') : t('usuarios.createHint')}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>{t('usuarios.usernameLabel')}</Label>
                <Input
                  value={form.username}
                  onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                  disabled={editingId != null}
                  autoComplete="off"
                  placeholder={t('usuarios.placeholderUsername')}
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('usuarios.passwordLabel')}</Label>
                <Input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  autoComplete="new-password"
                  placeholder={t('usuarios.placeholderPassword')}
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>{t('perfil.firstName')}</Label>
                <Input
                  value={form.nombres}
                  onChange={(e) => setForm((f) => ({ ...f, nombres: e.target.value }))}
                  placeholder={t('usuarios.placeholderFirstName')}
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('perfil.lastName')}</Label>
                <Input
                  value={form.apellidos}
                  onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
                  placeholder={t('usuarios.placeholderLastName')}
                />
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>{t('perfil.position')}</Label>
                <Input
                  value={form.cargo}
                  onChange={(e) => setForm((f) => ({ ...f, cargo: e.target.value }))}
                  placeholder={t('usuarios.placeholderPosition')}
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('perfil.dni')}</Label>
                <Input
                  value={form.dni}
                  onChange={(e) => setForm((f) => ({ ...f, dni: e.target.value }))}
                  placeholder={t('usuarios.placeholderDni')}
                />
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>{t('perfil.email')}</Label>
                <Input
                  type="email"
                  value={form.correo}
                  onChange={(e) => setForm((f) => ({ ...f, correo: e.target.value }))}
                  placeholder={t('usuarios.placeholderEmail')}
                />
              </div>
              <div className="grid gap-2">
                <Label>{t('perfil.phone')}</Label>
                <Input
                  value={form.telefono}
                  onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))}
                  placeholder={t('usuarios.placeholderPhone')}
                />
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label>{t('perfil.whatsappTitle')}</Label>
                <div className="flex max-w-md items-stretch">
                  <div className="flex items-center rounded-l-md border border-r-0 bg-muted/40 px-2 gap-0.5">
                    <span className="text-sm text-muted-foreground">+</span>
                    <Input
                      className="h-8 w-14 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
                      inputMode="numeric"
                      aria-label={t('perfil.whatsappCountryCode')}
                      value={form.whatsappCountryCode}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          whatsappCountryCode: e.target.value
                            .replace(/\D/g, '')
                            .slice(0, 3),
                        }))
                      }
                      onBlur={() => {
                        if (!form.whatsappCountryCode.trim()) {
                          setForm((f) => ({ ...f, whatsappCountryCode: '51' }));
                        }
                      }}
                    />
                  </div>
                  <Input
                    className="rounded-l-none"
                    inputMode="numeric"
                    placeholder={t('perfil.whatsappNumberPlaceholder')}
                    value={form.whatsappNumero}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        whatsappNumero: e.target.value.replace(/\D/g, '').slice(0, 12),
                      }))
                    }
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t('perfil.whatsappHint')}
                </p>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.aprobarWhatsapp === true}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, aprobarWhatsapp: e.target.checked }))
                    }
                  />
                  {t('usuarios.approveWhatsapp')}
                </label>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>{t('perfil.gender')}</Label>
                <Select
                  value={form.sexo || '__none__'}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      sexo: v === '__none__' ? '' : (v as UserSexo),
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('common.optional')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">—</SelectItem>
                    <SelectItem value="M">{t('perfil.genderMale')}</SelectItem>
                    <SelectItem value="F">{t('perfil.genderFemale')}</SelectItem>
                    <SelectItem value="O">{t('perfil.genderOther')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>{t('perfil.company')}</Label>
                <Select
                  value={form.empresaId || '__none__'}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      empresaId: v === '__none__' ? '' : v,
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('usuarios.noCompany')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{t('usuarios.noCompany')}</SelectItem>
                    {empresas.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-2">
              <Label>{t('usuarios.operationalRole')}</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm((f) => ({ ...f, role: v as UserRole }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!isAdmin && (
                    <SelectItem value="Administrador">{t('roles.administrator')}</SelectItem>
                  )}
                  <SelectItem value="Monitoreo">{t('roles.monitoring')}</SelectItem>
                  <SelectItem value="Solo Vista">{t('roles.viewOnly')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isSuper && (
              <>
                <div className="grid gap-2">
                  <Label>{t('usuarios.category')}</Label>
                  <Select
                    value={form.category}
                    onValueChange={(v) =>
                      setForm((f) => ({
                        ...f,
                        category: v as UserCategory,
                        superUser: v === 'superadmin',
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">{t('roles.user')}</SelectItem>
                      <SelectItem value="admin">{t('roles.admin')}</SelectItem>
                      <SelectItem value="superadmin">{t('roles.superadmin')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {form.category === 'admin' && (
                  <div className="grid gap-2">
                    <Label>{t('usuarios.quota')}</Label>
                    <Input
                      type="number"
                      min={0}
                      value={form.maxManagedUsers}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, maxManagedUsers: e.target.value }))
                      }
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {t('usuarios.quotaHint')}
                    </p>
                  </div>
                )}
                {form.category === 'admin' && (
                  <div className="flex items-start gap-3 rounded-md border p-3">
                    <Checkbox
                      id="flota-completa"
                      checked={form.flotaCompleta}
                      onCheckedChange={(v) =>
                        setForm((f) => ({ ...f, flotaCompleta: v === true }))
                      }
                    />
                    <div className="grid gap-1 leading-none">
                      <Label htmlFor="flota-completa" className="cursor-pointer">
                        {t('usuarios.fullFleet')}
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        {t('usuarios.fullFleetHint')}
                      </p>
                    </div>
                  </div>
                )}
                {isSuper && form.category === 'admin' && (
                  <div className="flex items-start gap-3 rounded-md border p-3">
                    <Checkbox
                      id="puede-incidentes"
                      checked={form.puedeIncidentes}
                      onCheckedChange={(v) =>
                        setForm((f) => ({ ...f, puedeIncidentes: v === true }))
                      }
                    />
                    <div className="grid gap-1 leading-none">
                      <Label htmlFor="puede-incidentes" className="cursor-pointer">
                        {t('usuarios.incidentsTab')}
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        {t('usuarios.incidentsTabHint')}
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}

            {(isAdmin || form.category === 'user') && (
              <p className="text-xs text-muted-foreground rounded-md border bg-muted/40 px-3 py-2">
                {t('usuarios.fleetHint', {
                  quota: isAdmin
                    ? t('usuarios.fleetHintAdmin', {
                        used: managedCount,
                        max: quotaMax,
                      })
                    : '',
                })}
              </p>
            )}

            <div className="flex items-start gap-3 rounded-md border p-3">
              <Checkbox
                id="ver-listado-grupos"
                checked={form.verListadoPorGrupos}
                onCheckedChange={(v) =>
                  setForm((f) => ({ ...f, verListadoPorGrupos: v === true }))
                }
              />
              <div className="grid gap-1 leading-none">
                <Label htmlFor="ver-listado-grupos" className="cursor-pointer">
                  {t('usuarios.viewByGroups')}
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  {t('usuarios.viewByGroupsHint')}
                </p>
              </div>
            </div>

            {showSpecialPermissions && (
              <div className="rounded-md border p-3 space-y-3">
                {canGrantControl && (
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id="puede-control-temp"
                      checked={form.puedeControlTemperatura}
                      onCheckedChange={(v) =>
                        setForm((f) => ({
                          ...f,
                          puedeControlTemperatura: v === true,
                        }))
                      }
                    />
                    <div className="grid gap-1 leading-none">
                      <Label
                        htmlFor="puede-control-temp"
                        className="flex items-center gap-1.5 cursor-pointer"
                      >
                        <Thermometer className="h-3.5 w-3.5" />
                        {t('usuarios.controlTemp')}
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        {t('usuarios.controlTempHint')}
                      </p>
                    </div>
                  </div>
                )}
                {canGrantAnalisis && (
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id="puede-analisis-telemetria"
                      checked={form.puedeAnalisisTelemetria}
                      onCheckedChange={(v) =>
                        setForm((f) => ({
                          ...f,
                          puedeAnalisisTelemetria: v === true,
                        }))
                      }
                    />
                    <div className="grid gap-1 leading-none">
                      <Label
                        htmlFor="puede-analisis-telemetria"
                        className="flex items-center gap-1.5 cursor-pointer"
                      >
                        <LineChart className="h-3.5 w-3.5" />
                        {t('usuarios.analisisTelemetria')}
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        {t('usuarios.analisisTelemetriaHint')}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => void submit()} disabled={saving}>
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
