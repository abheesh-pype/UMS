import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { contrast, DEFAULT_PRIMARY, DEFAULT_SIDEBAR, textOn, type Brand } from '@/lib/brand';

const FIELDS = [
  { key: 'primary' as const, label: 'Primary color', fallback: DEFAULT_PRIMARY, swatches: ['#ef5944', '#2563eb', '#4f46e5', '#7c3aed', '#047857', '#0f766e', '#b91c1c', '#b45309'] },
  { key: 'sidebar' as const, label: 'Sidebar color', fallback: DEFAULT_SIDEBAR, swatches: ['#161b2c', '#111827', '#1e3a8a', '#312e81', '#064e3b', '#4c0519', '#3b0764', '#ffffff'] },
];

export const isReadablePrimary = (colour?: string | null) => !colour || contrast(colour, '#ffffff') >= 3;

export function BrandColorPicker({ value, onChange }: { value: Brand; onChange: (value: Brand) => void }) {
  const primary = value.primary || DEFAULT_PRIMARY;
  const sidebar = value.sidebar || DEFAULT_SIDEBAR;
  const highlight = contrast(primary, sidebar) >= 1.8 ? primary : textOn(sidebar);

  return (
    <div className="space-y-4">
      {FIELDS.map(({ key, label, fallback, swatches }) => {
        const selected = value[key] || fallback;
        return (
          <fieldset key={key} className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{label}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {swatches.map(colour => (
                <button key={colour} type="button" aria-label={`${label} ${colour}`} aria-pressed={selected === colour}
                  onClick={() => onChange({ ...value, [key]: colour })}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-border"
                  style={{ background: colour, color: textOn(colour) }}>
                  {selected === colour && <Check className="h-4 w-4" />}
                </button>
              ))}
              <input type="color" aria-label={`Custom ${label.toLowerCase()}`} value={selected}
                onChange={event => onChange({ ...value, [key]: event.target.value })}
                className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent" />
              {value[key] && (
                <Button type="button" variant="link" size="sm" className="h-auto px-1" onClick={() => onChange({ ...value, [key]: null })}>Default</Button>
              )}
            </div>
          </fieldset>
        );
      })}
      {!isReadablePrimary(value.primary) && (
        <p role="alert" className="text-sm text-destructive">The primary color is too light to read on white. Choose a darker one.</p>
      )}
      <div aria-hidden="true" className="flex overflow-hidden rounded-lg border border-border">
        <div className="w-28 space-y-2 p-3 text-xs" style={{ background: sidebar, color: textOn(sidebar) }}>
          <div className="rounded px-2 py-1 font-semibold" style={{ background: highlight, color: textOn(highlight) }}>Overview</div>
          <div className="px-2 opacity-70">Students</div>
        </div>
        <div className="flex flex-1 items-center justify-center gap-4 bg-white p-3 text-xs">
          <span className="rounded-md px-3 py-1.5 font-semibold" style={{ background: primary, color: textOn(primary) }}>Button</span>
          <span className="font-medium underline" style={{ color: primary }}>Link</span>
        </div>
      </div>
    </div>
  );
}
