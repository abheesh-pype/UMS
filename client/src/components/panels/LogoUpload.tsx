import { useRef, useState, type ChangeEvent } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

const MAX_SIDE = 256;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

// Shrinks the picture in the browser so only a small image is stored
const toLogo = async (file: File) => {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
};

export function LogoUpload({ name, logo, onSave }: { name: string; logo?: string | null; onSave: (logo: string | null) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const save = async (value: string | null) => {
    setBusy(true);
    try {
      await onSave(value);
    } finally {
      setBusy(false);
    }
  };

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // allows picking the same file again
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > MAX_FILE_BYTES) {
      toast.error('Choose a PNG, JPG or WebP image under 5 MB');
      return;
    }
    let value: string;
    try {
      value = await toLogo(file);
    } catch {
      toast.error('That image could not be read');
      return;
    }
    await save(value);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      {logo ? (
        <img src={logo} alt={`${name} logo`} className="h-24 w-24 rounded-2xl border border-border bg-white object-contain p-2" />
      ) : (
        <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-primary/10 text-2xl font-bold text-primary">
          {name.slice(0, 2).toUpperCase()}
        </div>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={choose} />
      <div className="flex gap-1">
        <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          <Upload className="mr-2 h-4 w-4" />
          {busy ? 'Saving…' : logo ? 'Change logo' : 'Upload logo'}
        </Button>
        {logo && (
          <Button variant="ghost" size="icon" aria-label="Remove logo" disabled={busy} className="text-destructive hover:text-destructive"
            onClick={() => { if (window.confirm('Remove the logo?')) save(null); }}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
