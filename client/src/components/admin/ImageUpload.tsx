import { useRef, useState } from 'react';
import { ImagePlus, LoaderCircle, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../context/Toast';

interface Props {
  value: string | null;
  onChange: (url: string | null, publicId: string | null) => void;
  folder: string;
  label?: string;
  aspect?: string;
}

const MAX_MB = 5;

/** Uploads to /admin/uploads (Cloudinary or local disk) and returns the stored URL. */
export function ImageUpload({ value, onChange, folder, label = 'Image', aspect = 'aspect-[4/3]' }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const toast = useToast();

  const handle = async (file?: File | null) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return toast('Choose a JPEG, PNG, WebP or GIF image.', 'error');
    if (file.size > MAX_MB * 1024 * 1024) return toast(`Images must be under ${MAX_MB}MB.`, 'error');
    setBusy(true);
    try {
      const r = await api.upload(file, folder);
      onChange(r.url, r.publicId);
      toast('Image uploaded');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">{label}</span>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void handle(e.dataTransfer.files[0]); }}
        className={`group relative ${aspect} w-full overflow-hidden rounded-[3px] border border-dashed ${drag ? 'border-gold bg-gold/5' : 'border-line bg-ink/60'}`}
      >
        {value ? (
          <>
            <img src={value} alt="" className="size-full object-cover" />
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-ink/70 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
              <button type="button" onClick={() => input.current?.click()} className="rounded-[3px] bg-gold px-3 py-1.5 text-xs font-semibold text-ink">Replace</button>
              <button type="button" onClick={() => onChange(null, null)} className="rounded-[3px] border border-danger/50 bg-ink px-2 py-1.5 text-danger" aria-label="Remove image"><Trash2 className="size-3.5" /></button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => input.current?.click()} className="flex size-full flex-col items-center justify-center gap-2 text-muted hover:text-cream">
            <ImagePlus className="size-6" />
            <span className="text-xs">Click or drop an image</span>
            <span className="text-[0.65rem] text-dim">JPEG, PNG, WebP · max {MAX_MB}MB</span>
          </button>
        )}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-ink/80"><LoaderCircle className="size-6 animate-spin text-gold" /></div>}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => void handle(e.target.files?.[0])} />
      </div>
    </div>
  );
}
