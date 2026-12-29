import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { Ban, CircleCheck, Palette, Trash2, Globe, KeyRound, MoreHorizontal, Pencil, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandColorPicker, isReadablePrimary } from '@/components/panels/BrandColorPicker';
import type { Brand } from '@/lib/brand';
import { notifyBrandChanged } from '@/hooks/useUniversityBrand';
import { UniversityBackups } from '@/components/panels/UniversityBackups';
import { SiteApiDialog } from '@/components/panels/SiteApiDialog';
import { OrganizationsPanel } from '@/components/panels/OrganizationsPanel';
import api from '@/lib/api';

interface Tenant {
  id: string;
  name: string;
  status: string;
  isPlatform: boolean;
  logo?: string | null;
  brand?: Brand;
  university: { name: string; code: string } | null;
  admin: { name: string; email: string } | null;
  users: number;
  students: number;
  studyCenters: number;
  programs: number;
  admissions: number;
}

interface Credentials { university: string; email: string; userId: string; password: string; }

const EMPTY_FORM = { name: '', code: '', adminName: '', adminEmail: '', adminPassword: '' };

const FIELDS: { key: keyof typeof EMPTY_FORM; label: string; type?: string; minLength?: number }[] = [
  { key: 'name', label: 'University name' },
  { key: 'code', label: 'Short code' },
  { key: 'adminName', label: 'Administrator name' },
  { key: 'adminEmail', label: 'Administrator email', type: 'email' },
  { key: 'adminPassword', label: 'Temporary password (8+ characters)', type: 'password', minLength: 8 },
];

const errorMessage = (error: unknown, fallback: string) =>
  (isAxiosError<{ message?: string }>(error) && error.response?.data?.message) || fallback;

export function TenantsPanel() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [colors, setColors] = useState<Brand>({});
  const [colorsFor, setColorsFor] = useState<Tenant | null>(null);
  const [editedColors, setEditedColors] = useState<Brand>({});
  const [deleting, setDeleting] = useState<Tenant | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [backupsVersion, setBackupsVersion] = useState(0);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [siteFor, setSiteFor] = useState<Tenant | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await api.get('/tenants');
      setTenants(response.data.data || []);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not load universities'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const saveColors = async () => {
    if (!colorsFor) return;
    setSaving(true);
    try {
      await api.put(`/tenants/${colorsFor.id}`, { name: colorsFor.name, brand: editedColors });
      toast.success('Colors saved');
      notifyBrandChanged();
      setColorsFor(null);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the colors'));
    } finally {
      setSaving(false);
    }
  };

  const deleteUniversity = async (event: FormEvent) => {
    event.preventDefault();
    if (!deleting || confirmName !== deleting.name) return;
    setSaving(true);
    try {
      await api.delete(`/tenants/${deleting.id}`, { data: { confirmName } });
      toast.success('University deleted. A backup was saved.');
      setBackupsVersion(version => version + 1);
      setDeleting(null);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not delete the university'));
    } finally {
      setSaving(false);
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await api.post('/tenants', { ...form, brand: colors });
      const created = response.data.data;
      setCredentials({ university: form.name, email: created.adminEmail, userId: created.adminUserId, password: form.adminPassword });
      setOpen(false);
      setForm(EMPTY_FORM);
      setColors({});
      await load();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not create the university'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (tenant: Tenant) => {
    const status = tenant.status === 'suspended' ? 'active' : 'suspended';
    if (status === 'suspended' && !window.confirm(`Deactivate ${tenant.name}? Its users will not be able to sign in. Nothing is deleted, and you can activate it again.`)) return;
    try {
      await api.put(`/tenants/${tenant.id}/status`, { status });
      toast.success(status === 'active' ? 'University activated' : 'University deactivated');
      await load();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not change the status'));
    }
  };

  const resetPassword = async (tenant: Tenant) => {
    const name = tenant.university?.name || tenant.name;
    if (!window.confirm(`Reset the administrator password for ${name}? The old one will stop working.`)) return;
    // Readable one-time password, shown once
    const password = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 55]).join('');
    try {
      const response = await api.put(`/tenants/${tenant.id}/admin-password`, { password });
      const { adminEmail, adminUserId } = response.data.data;
      setCredentials({ university: name, email: adminEmail, userId: adminUserId, password });
    } catch (error) {
      toast.error(errorMessage(error, 'Could not reset the password'));
    }
  };

  const loginDetails = credentials
    ? `${credentials.university}\nSign in: ${window.location.origin}\nEmail: ${credentials.email}\nUser ID: ${credentials.userId}\nPassword: ${credentials.password}`
    : '';

  const copyDetails = async () => {
    try {
      await navigator.clipboard.writeText(loginDetails);
      toast.success('Login details copied');
    } catch {
      toast.error('Could not copy. Select the text and copy it.');
    }
  };

  if (profileId) {
    return <OrganizationsPanel tenantId={profileId} onBack={() => { setProfileId(null); load(); }} />;
  }

  const term = query.trim().toLowerCase();
  const visible = tenants.filter(tenant =>
    [tenant.name, tenant.university?.code, tenant.admin?.email].some(value => value?.toLowerCase().includes(term)));
  const totals = [
    { label: 'Universities', value: tenants.length },
    { label: 'Active', value: tenants.filter(tenant => tenant.status !== 'suspended').length },
    { label: 'Students', value: tenants.reduce((sum, tenant) => sum + tenant.students, 0) },
    { label: 'Admissions', value: tenants.reduce((sum, tenant) => sum + tenant.admissions, 0) },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Universities</h1>
          <p className="mt-1 text-sm text-muted-foreground">Create universities and supervise them. Each one has its own separate data.</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Add university
        </Button>
      </header>

      {loading ? (
        <div className="h-64 rounded-xl bg-muted animate-pulse" />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
            {totals.map(({ label, value }) => (
              <Card key={label} className="gap-1 px-5 py-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-semibold tracking-tight">{value.toLocaleString()}</dd>
              </Card>
            ))}
          </dl>

          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search universities" placeholder="Search by name, code or email" className="pl-9"
              value={query} onChange={event => setQuery(event.target.value)} />
          </div>

          {visible.length === 0 ? (
            <Card className="py-10">
              <CardContent className="text-center text-sm text-muted-foreground">
                {term ? 'No university matches your search.' : 'No universities yet.'}
              </CardContent>
            </Card>
          ) : (
            <ul className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              {visible.map(tenant => {
                const suspended = tenant.status === 'suspended';
                return (
                  <li key={tenant.id}>
                    <Card className="h-full gap-5 py-6">
                      <CardContent className="flex items-start gap-4">
                        {tenant.logo ? (
                          <img src={tenant.logo} alt="" className="h-12 w-12 shrink-0 rounded-xl border border-border bg-white object-contain p-1" />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 font-bold text-primary">
                            {tenant.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <button type="button" className="block max-w-full truncate text-left text-lg font-semibold hover:text-primary hover:underline" onClick={() => setProfileId(tenant.id)}>
                            {tenant.name}
                          </button>
                          <p className="truncate text-sm text-muted-foreground">
                            {tenant.university?.code || 'No code'} · {tenant.admin?.email || 'No administrator'}
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <Badge variant="outline" className={suspended ? 'border-destructive/40 text-destructive' : 'border-success/40 text-success'}>
                              {suspended ? 'Deactivated' : 'Active'}
                            </Badge>
                          </div>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Actions for ${tenant.name}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setProfileId(tenant.id)}>
                              <Pencil className="mr-2 h-4 w-4" />
                              Open profile
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { setEditedColors(tenant.brand || {}); setColorsFor(tenant); }}>
                              <Palette className="mr-2 h-4 w-4" />
                              Brand colors
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setSiteFor(tenant)}>
                              <Globe className="mr-2 h-4 w-4" />
                              Website API
                            </DropdownMenuItem>
                            {!tenant.isPlatform && (
                              <>
                                <DropdownMenuItem onSelect={() => resetPassword(tenant)}>
                                  <KeyRound className="mr-2 h-4 w-4" />
                                  Reset password
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => toggle(tenant)} className={suspended ? '' : 'text-destructive focus:text-destructive'}>
                                  {suspended ? <CircleCheck className="mr-2 h-4 w-4" /> : <Ban className="mr-2 h-4 w-4" />}
                                  {suspended ? 'Activate' : 'Deactivate'}
                                </DropdownMenuItem>
                                <DropdownMenuItem disabled={!suspended} onSelect={() => { setConfirmName(''); setDeleting(tenant); }} className="text-destructive focus:text-destructive">
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  {suspended ? 'Delete' : 'Delete (deactivate first)'}
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </CardContent>
                      <CardContent className="mt-auto">
                        <dl className="grid grid-cols-3 gap-4 border-t border-border pt-5 sm:grid-cols-5">
                          {[
                            ['Students', tenant.students],
                            ['Admissions', tenant.admissions],
                            ['Centres', tenant.studyCenters],
                            ['Programmes', tenant.programs],
                            ['Users', tenant.users],
                          ].map(([label, value]) => (
                            <div key={label}>
                              <dt className="text-xs text-muted-foreground">{label}</dt>
                              <dd className="mt-1 text-lg font-semibold">{value.toLocaleString()}</dd>
                            </div>
                          ))}
                        </dl>
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <SiteApiDialog university={siteFor} onClose={() => setSiteFor(null)} />

      <Dialog open={open} onOpenChange={value => { if (!saving) setOpen(value); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add university</DialogTitle>
            <DialogDescription>Creates the university and its first administrator.</DialogDescription>
          </DialogHeader>
          <form onSubmit={create} className="space-y-6">
            <div className="space-y-4">
              {FIELDS.map(({ key, label, type = 'text', minLength }) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={key}>{label}</Label>
                  <Input id={key} type={type} minLength={minLength} required autoComplete="new-password" value={form[key]}
                    onChange={e => setForm({ ...form, [key]: e.target.value })} />
                </div>
              ))}
              <BrandColorPicker value={colors} onChange={setColors} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving || !isReadablePrimary(colors.primary)}>{saving ? 'Creating…' : 'Create university'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={colorsFor !== null} onOpenChange={value => { if (!value && !saving) setColorsFor(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Brand colors</DialogTitle>
            <DialogDescription>Used on {colorsFor?.name}'s dashboards and application forms.</DialogDescription>
          </DialogHeader>
          <BrandColorPicker value={editedColors} onChange={setEditedColors} />
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setColorsFor(null)}>Cancel</Button>
            <Button disabled={saving || !isReadablePrimary(editedColors.primary)} onClick={saveColors}>{saving ? 'Saving…' : 'Save colors'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <UniversityBackups version={backupsVersion} onRestored={load} />

      <Dialog open={deleting !== null} onOpenChange={value => { if (!value && !saving) setDeleting(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {deleting?.name}?</DialogTitle>
            <DialogDescription>A backup file is saved first, so you can restore it later.</DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            Everything belonging to this university is removed, including {deleting?.users} users, {deleting?.students} students,
            {' '}{deleting?.admissions} admissions, {deleting?.programs} programmes and {deleting?.studyCenters} study centres, with their fees and records.
          </p>
          <form onSubmit={deleteUniversity} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="confirmName">Type <strong>{deleting?.name}</strong> to confirm</Label>
              <Input id="confirmName" autoComplete="off" value={confirmName} onChange={event => setConfirmName(event.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setDeleting(null)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={saving || confirmName !== deleting?.name}>{saving ? 'Deleting…' : 'Delete permanently'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={credentials !== null} onOpenChange={value => { if (!value) setCredentials(null); }}>
        <DialogContent onInteractOutside={event => event.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Login details</DialogTitle>
            <DialogDescription>Send these to the university's administrator. The password is shown only once.</DialogDescription>
          </DialogHeader>
          <pre className="whitespace-pre-wrap break-all rounded-lg bg-muted p-4 text-sm">{loginDetails}</pre>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCredentials(null)}>Done</Button>
            <Button onClick={copyDetails}>Copy</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
