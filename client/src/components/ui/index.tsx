import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, LoaderCircle, TriangleAlert, X } from 'lucide-react';
import { useEscape, useScrollLock } from '../../lib/hooks';

// ───────── Buttons ─────────

type Variant = 'primary' | 'outline' | 'ghost' | 'danger' | 'subtle';
type Size = 'sm' | 'md' | 'lg';

const btn = (variant: Variant, size: Size, full?: boolean) =>
  clsx(
    'inline-flex items-center justify-center gap-2 font-semibold tracking-wide transition-all duration-300 disabled:cursor-not-allowed disabled:opacity-50 select-none whitespace-nowrap',
    size === 'sm' && 'h-8 px-3 text-xs rounded-[3px]',
    size === 'md' && 'h-10 px-5 text-[0.8rem] rounded-[3px]',
    size === 'lg' && 'h-12 px-7 text-xs uppercase tracking-[0.2em] rounded-[2px]',
    variant === 'primary' && 'bg-gold text-ink hover:bg-gold-light shadow-[0_0_0_1px_rgba(201,164,92,.4),0_8px_30px_-12px_rgba(216,155,60,.6)]',
    variant === 'outline' && 'border border-gold/50 text-gold-light hover:border-gold hover:bg-gold/10',
    variant === 'ghost' && 'text-parchment hover:text-cream hover:bg-white/5',
    variant === 'subtle' && 'bg-ash text-parchment hover:bg-line hover:text-cream border border-line',
    variant === 'danger' && 'bg-danger/15 text-danger border border-danger/40 hover:bg-danger/25',
    full && 'w-full',
  );

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  full?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, full, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={clsx(btn(variant, size, full), className)} disabled={disabled || loading} {...rest}>
      {loading && <LoaderCircle className="size-4 animate-spin" />}
      {children}
    </button>
  );
});

export function ButtonLink({ variant = 'primary', size = 'md', className, ...rest }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={clsx(btn(variant, size), className)} {...rest} />;
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={clsx('inline-flex size-8 items-center justify-center rounded-[3px] text-muted transition hover:bg-white/5 hover:text-cream disabled:opacity-40', className)} {...rest}>
      {children}
    </button>
  );
}

// ───────── Form fields ─────────

const inputCls = (error?: string) =>
  clsx(
    'w-full rounded-[3px] border bg-ink/60 px-3.5 py-2.5 text-sm text-cream placeholder:text-dim transition focus:outline-none focus:border-gold/70 focus:bg-ink',
    error ? 'border-danger/70' : 'border-line hover:border-[#3d362b]',
  );

interface FieldWrapProps { label?: string; error?: string; hint?: ReactNode; required?: boolean; children: ReactNode; className?: string; htmlFor?: string }

export function Field({ label, error, hint, required, children, className, htmlFor }: FieldWrapProps) {
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-muted">
          {label}
          {required && <span className="ml-0.5 text-gold">*</span>}
        </label>
      )}
      {children}
      {error ? <p className="text-xs text-danger" role="alert">{error}</p> : hint ? <p className="text-xs text-dim">{hint}</p> : null}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string; hint?: ReactNode; wrapClassName?: string };
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, error, hint, wrapClassName, className, id, required, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapClassName} htmlFor={fid}>
      <input ref={ref} id={fid} required={required} aria-invalid={!!error} className={clsx(inputCls(error), className)} {...rest} />
    </Field>
  );
});

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string; hint?: ReactNode; wrapClassName?: string };
export function Textarea({ label, error, hint, wrapClassName, className, id, required, ...rest }: TextareaProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapClassName} htmlFor={fid}>
      <textarea id={fid} required={required} aria-invalid={!!error} className={clsx(inputCls(error), 'min-h-24 resize-y', className)} {...rest} />
    </Field>
  );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string; hint?: ReactNode; wrapClassName?: string };
export function Select({ label, error, hint, wrapClassName, className, id, required, children, ...rest }: SelectProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapClassName} htmlFor={fid}>
      <select
        id={fid}
        required={required}
        aria-invalid={!!error}
        className={clsx(inputCls(error), 'appearance-none bg-[length:12px] bg-[right_0.9rem_center] bg-no-repeat pr-9', className)}
        style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239b917f' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
        {...rest}
      >
        {children}
      </select>
    </Field>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <label className={clsx('flex cursor-pointer items-start gap-3', disabled && 'cursor-not-allowed opacity-50')}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx('relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full border transition', checked ? 'border-gold bg-gold/80' : 'border-line bg-ash')}
      >
        <span className={clsx('absolute top-0.5 size-3.5 rounded-full transition-all', checked ? 'left-[18px] bg-ink' : 'left-0.5 bg-muted')} />
      </button>
      <span className="flex flex-col">
        <span className="text-sm text-cream">{label}</span>
        {description && <span className="text-xs text-dim">{description}</span>}
      </span>
    </label>
  );
}

export function Checkbox({ checked, onChange, label, error }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; error?: string }) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-parchment">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[#c9a45c]" />
        <span>{label}</span>
      </label>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

// ───────── Feedback ─────────

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={clsx('animate-spin text-gold', className ?? 'size-5')} aria-label="Loading" />;
}

export function PageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted" role="status">
      <Spinner className="size-6" />
      <span className="text-xs uppercase tracking-[0.25em]">{label}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-[3px] bg-ash/70', className)} />;
}

export function EmptyState({ icon: Icon, title, description, action }: { icon?: React.ComponentType<{ className?: string }>; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {Icon && <Icon className="mb-4 size-8 text-bronze" />}
      <p className="display text-2xl">{title}</p>
      {description && <p className="mt-2 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center" role="alert">
      <TriangleAlert className="size-7 text-danger" />
      <p className="text-sm text-parchment">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'gold' | 'success' | 'danger' | 'info' | 'warning' | 'muted'; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.12em]',
        tone === 'neutral' && 'border-line bg-ash text-parchment',
        tone === 'gold' && 'border-gold/40 bg-gold/10 text-gold-light',
        tone === 'success' && 'border-success/40 bg-success/10 text-success',
        tone === 'danger' && 'border-danger/40 bg-danger/10 text-danger',
        tone === 'info' && 'border-info/40 bg-info/10 text-info',
        tone === 'warning' && 'border-amber/40 bg-amber/10 text-amber',
        tone === 'muted' && 'border-line bg-transparent text-dim',
        className,
      )}
    >
      {children}
    </span>
  );
}

// ───────── Overlay ─────────

export function Modal({ open, onClose, title, children, footer, size = 'md', description }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  useScrollLock(open);
  useEscape(onClose, open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div
        className={clsx(
          'relative flex max-h-[92vh] w-full animate-fade-up flex-col overflow-hidden border border-line bg-coal shadow-2xl shadow-black sm:rounded-[4px]',
          size === 'sm' && 'sm:max-w-md',
          size === 'md' && 'sm:max-w-xl',
          size === 'lg' && 'sm:max-w-3xl',
          size === 'xl' && 'sm:max-w-5xl',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="display text-2xl">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <IconButton label="Close" onClick={onClose}>
            <X className="size-4" />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-ink/40 px-5 py-3.5 sm:px-6">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger, loading, onConfirm, onClose }: { open: boolean; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-parchment">{message}</div>
    </Modal>
  );
}

// ───────── Pagination ─────────

export function Pagination({ page, totalPages, total, onPage }: { page: number; totalPages: number; total?: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return total !== undefined ? <p className="px-1 py-3 text-xs text-dim">{total} result{total === 1 ? '' : 's'}</p> : null;
  return (
    <div className="flex items-center justify-between gap-3 px-1 py-3 text-xs text-muted">
      <span>
        Page {page} of {totalPages}
        {total !== undefined && ` · ${total} results`}
      </span>
      <div className="flex gap-1">
        <IconButton label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <IconButton label="Next page" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          <ChevronRight className="size-4" />
        </IconButton>
      </div>
    </div>
  );
}
