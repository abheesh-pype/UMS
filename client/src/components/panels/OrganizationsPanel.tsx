import { useState, useEffect, useCallback, type ElementType, type FormEvent } from 'react';
import { ArrowLeft, Building2, Mail, MapPin, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { LogoUpload } from '@/components/panels/LogoUpload';
import { BrandColorPicker, isReadablePrimary } from '@/components/panels/BrandColorPicker';
import type { Brand } from '@/lib/brand';
import { notifyBrandChanged } from '@/hooks/useUniversityBrand';
import api from '@/lib/api';

interface Organization {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address?: string | null;
  status?: string | null;
  logo?: string | null;
  createdAt: string;
  brand?: Brand;
  metadata?: { brand?: Brand } | null;
}

type Field = 'name' | 'email' | 'phone' | 'address';
type OptionalField = Exclude<Field, 'name'>;

const CONTACT_FIELDS: { key: OptionalField; label: string; icon: ElementType }[] = [
  { key: 'email', label: 'Email', icon: Mail },
  { key: 'phone', label: 'Phone', icon: Phone },
  { key: 'address', label: 'Address', icon: MapPin },
];

const EMPTY_FORM: Record<Field, string> = { name: '', email: '', phone: '', address: '' };

const errorMessage = (error: unknown, fallback: string) =>
  (isAxiosError<{ message?: string }>(error) && error.response?.data?.message) || fallback;

// Older records may only have the contact* columns filled in
const valueOf = (organization: Organization, key: OptionalField) => {
  if (key === 'email') return organization.email || organization.contactEmail || '';
  if (key === 'phone') return organization.phone || organization.contactPhone || '';
  return organization.address || '';
};

// Empty values are saved as null: an empty string would clash with the unique email column
const toPayload = (form: Record<Field, string>) => {
  const email = form.email.trim() || null;
  const phone = form.phone.trim() || null;
  return {
    name: form.name.trim(),
    email,
    phone,
    contactEmail: email,
    contactPhone: phone,
    address: form.address.trim() || null,
  };
};

/** With `tenantId`, shows that university's profile to the platform owner; otherwise your own. */
export function OrganizationsPanel({ tenantId, onBack }: { tenantId?: string; onBack?: () => void } = {}) {
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState<Field | null>(null); // the field the form opens on
  const [removing, setRemoving] = useState<OptionalField | null>(null);
  const [colors, setColors] = useState<Brand>({});
  const [savingColors, setSavingColors] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await api.get(tenantId ? `/tenants/${tenantId}` : '/organizations');
      setOrganization((tenantId ? response.data.data : response.data.data?.[0]) ?? null);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setColors(organization?.brand || organization?.metadata?.brand || {}); }, [organization]);

  const saveColors = async () => {
    if (!organization) return;
    setSavingColors(true);
    try {
      await api.put(tenantId ? `/tenants/${tenantId}` : `/organizations/${organization.id}`, { name: organization.name, brand: colors });
      toast.success('Colors saved');
      notifyBrandChanged();
      await load();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the colors'));
    } finally {
      setSavingColors(false);
    }
  };

  const openForm = (field: Field) => {
    setForm(organization
      ? {
          name: organization.name,
          email: valueOf(organization, 'email'),
          phone: valueOf(organization, 'phone'),
          address: valueOf(organization, 'address'),
        }
      : EMPTY_FORM);
    setEditing(field);
  };

  const save = async (values: Record<Field, string>, success: string) => {
    setSaving(true);
    try {
      if (organization) {
        await api.put(tenantId ? `/tenants/${tenantId}` : `/organizations/${organization.id}`, toPayload(values));
      } else {
        // The create endpoint expects omitted fields rather than nulls
        await api.post('/organizations', Object.fromEntries(Object.entries(toPayload(values)).filter(([, value]) => value)));
      }
      toast.success(success);
      notifyBrandChanged();
      setEditing(null);
      setRemoving(null);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the profile'));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast.error('Enter the university name');
      return;
    }
    save(form, organization ? 'Profile updated' : 'Profile created');
  };

  const saveLogo = async (logo: string | null) => {
    if (!organization) return;
    try {
      await api.put(tenantId ? `/tenants/${tenantId}` : `/organizations/${organization.id}`, { name: organization.name, logo });
      toast.success(logo ? 'Logo saved' : 'Logo removed');
      notifyBrandChanged();
      await load();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the logo'));
    }
  };

  const handleRemove = () => {
    if (!organization || !removing) return;
    save({
      name: organization.name,
      email: valueOf(organization, 'email'),
      phone: valueOf(organization, 'phone'),
      address: valueOf(organization, 'address'),
      [removing]: '',
    }, 'Detail removed');
  };

  if (loading) {
    return <div className="h-64 rounded-xl bg-muted animate-pulse" />;
  }

  if (loadFailed) {
    return (
      <Card className="py-6">
        <CardContent role="alert" className="flex flex-col items-center gap-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">The university profile could not be loaded.</p>
          <Button variant="outline" onClick={load}>Try again</Button>
        </CardContent>
      </Card>
    );
  }

  const removingLabel = CONTACT_FIELDS.find(field => field.key === removing)?.label.toLowerCase();

  return (
    <div className="space-y-6">
      <header className="pb-2">
        {onBack && (
          <Button variant="ghost" size="sm" className="-ml-3 mb-3" onClick={onBack}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            All universities
          </Button>
        )}
        <h1 className="text-3xl font-bold tracking-tight text-foreground">{organization?.name || 'University Profile'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Name and contact details.</p>
      </header>

      {!organization ? (
        <Card className="py-6">
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="rounded-2xl bg-muted p-4 text-muted-foreground"><Building2 className="h-8 w-8" /></div>
            <div>
              <p className="font-semibold">No profile yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Create one to add your university's name and contact details.</p>
            </div>
            <Button onClick={() => openForm('name')}>
              <Plus className="mr-2 h-4 w-4" />
              Create profile
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="py-6">
            <CardContent className="flex h-full flex-col items-center justify-center gap-4 text-center">
              <LogoUpload name={organization.name} logo={organization.logo} onSave={saveLogo} />
              <div className="space-y-2">
                <h2 className="break-words text-xl font-semibold">{organization.name}</h2>
                <Badge variant="outline" className="capitalize">{organization.status || 'active'}</Badge>
                <p className="text-xs text-muted-foreground">
                  Created {new Date(organization.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
              <Button onClick={() => openForm('name')}>
                <Pencil className="mr-2 h-4 w-4" />
                Edit profile
              </Button>
            </CardContent>
          </Card>

          <Card className="gap-4 py-6 lg:col-span-2">
            <CardHeader>
              <CardTitle>Contact details</CardTitle>
              <CardDescription>Add, change or remove each detail.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border">
                {CONTACT_FIELDS.map(({ key, label, icon: Icon }) => {
                  const value = valueOf(organization, key);
                  return (
                    <li key={key} className="flex items-center gap-4 py-4 last:pb-0">
                      <div className="rounded-lg bg-muted p-2.5 text-muted-foreground"><Icon className="h-4 w-4" /></div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className={value ? 'whitespace-pre-line break-words text-sm font-medium' : 'text-sm italic text-muted-foreground'}>
                          {value || 'Not added'}
                        </p>
                      </div>
                      {value ? (
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" aria-label={`Edit ${label.toLowerCase()}`} onClick={() => openForm(key)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label={`Remove ${label.toLowerCase()}`} className="text-destructive hover:text-destructive" onClick={() => setRemoving(key)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ) : (
                        <Button variant="outline" size="sm" onClick={() => openForm(key)}>
                          <Plus className="mr-1 h-4 w-4" />
                          Add
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          <Card className="gap-4 py-6 lg:col-span-3">
            <CardHeader>
              <CardTitle>Brand colors</CardTitle>
              <CardDescription>Used on this university's dashboards and application forms.</CardDescription>
            </CardHeader>
            <CardContent className="max-w-xl space-y-4">
              <BrandColorPicker value={colors} onChange={setColors} />
              <Button disabled={savingColors || !isReadablePrimary(colors.primary)} onClick={saveColors}>
                {savingColors ? 'Saving…' : 'Save colors'}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={open => { if (!open && !saving) setEditing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{organization ? 'Edit profile' : 'Create profile'}</DialogTitle>
            <DialogDescription>Only the name is required.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">University name *</Label>
                <Input id="name" required autoFocus={editing === 'name'} value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" autoFocus={editing === 'email'} placeholder="contact@university.edu" value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone</Label>
                  <Input id="phone" type="tel" autoFocus={editing === 'phone'} placeholder="+91 98765 43210" value={form.phone}
                    onChange={e => setForm({ ...form, phone: e.target.value })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="address">Address</Label>
                <Textarea id="address" rows={3} autoFocus={editing === 'address'} value={form.address}
                  onChange={e => setForm({ ...form, address: e.target.value })} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : organization ? 'Save changes' : 'Create profile'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={removing !== null} onOpenChange={open => { if (!open && !saving) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the {removingLabel}?</AlertDialogTitle>
            <AlertDialogDescription>You can add it again later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={saving} onClick={event => { event.preventDefault(); handleRemove(); }}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
