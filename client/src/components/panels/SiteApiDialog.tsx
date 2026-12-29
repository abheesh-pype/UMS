import { useState, useEffect } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import api from '@/lib/api';

interface SiteApi { key: string | null; enabled: boolean; programs: boolean; login: boolean; origins: string[]; }

const API_URL = import.meta.env.VITE_API_URL || '/api/v1';
const SITE_API_URL = new URL(API_URL.replace(/\/api\/v1\/?$/, '/api/site/v1'), window.location.origin).href;

const guide = (key: string) => `Base URL: ${SITE_API_URL}/${key}

1. University details
GET /university
-> { "success": true, "data": { "name", "logo", "email", "phone", "address",
     "colors": { "primary", "sidebar" }, "applyUrl", "statusUrl" } }
(a color is null when the default is used)
Link your "Enroll now" button to applyUrl and "Application status" to statusUrl.

2. Programmes
GET /programs
-> { "success": true, "count": 2, "data": [ { "id", "name", "courseName", "code",
     "description", "courseType", "duration", "specialisations" } ] }

3. Sign in
POST /login
Content-Type: application/json
{ "email": "email or user ID", "password": "..." }
-> { "success": true, "data": { "redirectUrl": "..." } }
Send the browser to redirectUrl within 60 seconds. It works once.

Example
const response = await fetch('${SITE_API_URL}/${key}/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
const result = await response.json();
if (result.success) window.location.href = result.data.redirectUrl;
else alert(result.message);`;

const copy = async (text: string, done: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error('Could not copy. Select the text and copy it.');
  }
};

export function SiteApiDialog({ university, onClose }: { university: { id: string; name: string } | null; onClose: () => void }) {
  const [settings, setSettings] = useState<SiteApi | null>(null);
  const [origins, setOrigins] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSettings(null);
    if (!university) return;
    let active = true;
    api.get(`/tenants/${university.id}/site-api`)
      .then(response => {
        if (!active) return;
        setSettings(response.data.data);
        setOrigins(response.data.data.origins.join('\n'));
      })
      .catch(() => { toast.error('Could not load the website settings'); onClose(); });
    return () => { active = false; };
  // onClose is recreated on every render of the parent
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [university?.id]);

  const save = async (newKey = false) => {
    if (!university || !settings) return;
    if (newKey && !window.confirm('Create a new key? The university\'s website stops working until it uses the new one.')) return;
    setSaving(true);
    try {
      const response = await api.put(`/tenants/${university.id}/site-api`, { ...settings, origins: origins.split('\n'), newKey });
      setSettings(response.data.data);
      setOrigins(response.data.data.origins.join('\n'));
      toast.success(newKey ? 'New key created' : 'Settings saved');
    } catch (error) {
      toast.error((isAxiosError<{ message?: string }>(error) && error.response?.data?.message) || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const toggles = [
    { key: 'enabled' as const, label: 'Website API', hint: 'Turn all access on or off' },
    { key: 'programs' as const, label: 'List programmes', hint: 'Active programmes are public' },
    { key: 'login' as const, label: 'Sign in', hint: 'Users sign in from the university\'s website' },
  ];

  return (
    <Dialog open={university !== null} onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Website API</DialogTitle>
          <DialogDescription>Lets {university?.name} connect its own website.</DialogDescription>
        </DialogHeader>

        {!settings ? (
          <div className="h-48 rounded-xl bg-muted animate-pulse" />
        ) : (
          <div className="space-y-6">
            <div className="space-y-4">
              {toggles.map(({ key, label, hint }) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor={`site-${key}`}>{label}</Label>
                    <p className="text-xs text-muted-foreground">{hint}</p>
                  </div>
                  <Switch id={`site-${key}`} checked={settings[key]} onCheckedChange={value => setSettings({ ...settings, [key]: value })} />
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="site-origins">Allowed websites (one per line)</Label>
              <Textarea id="site-origins" rows={3} placeholder="https://www.university.edu" value={origins} onChange={event => setOrigins(event.target.value)} />
            </div>

            {settings.key ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">API guide for the university</p>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" disabled={saving} onClick={() => save(true)}>
                      <RefreshCw className="mr-2 h-4 w-4" />
                      New key
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => copy(guide(settings.key!), 'API guide copied')}>
                      <Copy className="mr-2 h-4 w-4" />
                      Copy
                    </Button>
                  </div>
                </div>
                <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-4 text-xs">{guide(settings.key)}</pre>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Save once to create the key and the API guide.</p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>Close</Button>
          <Button disabled={saving || !settings} onClick={() => save()}>{saving ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
