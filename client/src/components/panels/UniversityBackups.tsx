import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import api from '@/lib/api';

interface Backup { file: string; name: string; createdAt: string; users: number; students: number; size: number; restored: boolean; }

const errorMessage = (error: unknown, fallback: string) =>
  (isAxiosError<{ message?: string }>(error) && error.response?.data?.message) || fallback;

/** Backup files of deleted universities. A downloaded file can be uploaded again. */
export function UniversityBackups({ version, onRestored }: { version: number; onRestored: () => void }) {
  const [backups, setBackups] = useState<Backup[]>([]);
  const [busy, setBusy] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const response = await api.get('/tenants/backups');
      setBackups(response.data.data || []);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not load the backups'));
    }
  }, []);

  useEffect(() => { load(); }, [load, version]);

  const run = async (file: string, action: () => Promise<unknown>, failed: string) => {
    setBusy(file);
    try {
      await action();
    } catch (error) {
      toast.error(errorMessage(error, failed));
    } finally {
      setBusy('');
    }
  };

  const download = (backup: Backup) => run(backup.file, async () => {
    const response = await api.get(`/tenants/backups/${backup.file}`, { responseType: 'blob' });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = backup.file;
    link.click();
    URL.revokeObjectURL(url);
  }, 'Could not download the backup');

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    run('upload', async () => {
      await api.post('/tenants/backups', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Backup uploaded. Choose Restore to bring the university back.');
      await load();
    }, 'Could not upload the file');
  };

  const restore = (backup: Backup) => {
    if (!window.confirm(`Restore ${backup.name}? It comes back deactivated.`)) return;
    run(backup.file, async () => {
      await api.post(`/tenants/backups/${backup.file}/restore`);
      toast.success('University restored. Activate it to let its users sign in.');
      onRestored();
      await load();
    }, 'Could not restore the university');
  };

  const remove = (backup: Backup) => {
    if (!window.confirm(`Delete this backup of ${backup.name}? ${backup.restored ? '' : 'The university can then never be restored.'}`)) return;
    run(backup.file, async () => {
      await api.delete(`/tenants/backups/${backup.file}`);
      toast.success('Backup deleted');
      await load();
    }, 'Could not delete the backup');
  };

  return (
    <Card className="gap-4 py-6">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <CardTitle>Deleted universities</CardTitle>
          <CardDescription>Backup files hold personal data. Keep downloads somewhere private.</CardDescription>
        </div>
        <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" onChange={upload} />
        <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => fileInput.current?.click()}>
          <Upload className="mr-2 h-4 w-4" />
          {busy === 'upload' ? 'Uploading…' : 'Upload backup'}
        </Button>
      </CardHeader>
      <CardContent>
        {!backups.length && <p className="text-sm text-muted-foreground">No backups on the server.</p>}
        <ul className="divide-y divide-border">
          {backups.map(backup => (
            <li key={backup.file} className="flex flex-wrap items-center justify-between gap-3 py-4 last:pb-0">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{backup.name}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(backup.createdAt).toLocaleString()} · {backup.users} users · {backup.students} students · {Math.max(1, Math.round(backup.size / 1024))} KB
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={Boolean(busy) || backup.restored} onClick={() => restore(backup)}>
                  <RotateCcw className="mr-2 h-4 w-4" />
                  {backup.restored ? 'Restored' : 'Restore'}
                </Button>
                <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => download(backup)}>
                  <Download className="mr-2 h-4 w-4" />
                  Download
                </Button>
                <Button variant="ghost" size="icon" aria-label={`Delete backup of ${backup.name}`} disabled={Boolean(busy)} className="text-destructive hover:text-destructive" onClick={() => remove(backup)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
