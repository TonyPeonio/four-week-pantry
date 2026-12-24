import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

// ---- Icons --------------------------------------------------------------------------------------------------------------

const ICONS = {
  budget: 'M4 19V9m5.3 10V5m5.4 14v-7M20 19V8M2.5 21.5h19',
  meals: 'M7 3v7a2.5 2.5 0 0 1-5 0V3m2.5 0v18M17 3c-2.4 1.4-3.5 4-3.5 7v3H17m0-10v18M17 3v10',
  shopping: 'M3 4h2.5l2.4 11.2h10.4L20.5 7H6.2M9 20.2a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8Zm8 0a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8Z',
  pantry: 'M5 3h14v18H5zM5 11h14M9 6.5v1.5M9 14.5v2.5',
  receipts: 'M5 3v18l2.3-1.6L9.700 21l2.300-1.600L14.300 21l2.400-1.600L19 21V3zM8.500 8h7M8.500 12h7',
  settings: 'M4 7h10m4 0h2M4 17h2m4 0h10M16 9.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400ZM8 19.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400Z',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.700-1.400',
  check: 'm5 12.500 4.500 4.500L19 7.500',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  left: 'm14.500 6-6 6 6 6',
  right: 'm9.500 6 6 6-6 6',
  swap: 'M4 8h14l-3.500-3.500M20 16H6l3.500 3.500',
  star: 'm12 4 2.500 5.200 5.700.8-4.100 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8z',
  out: 'M4 21V9l8-6 8 6v12M9.500 21v-7h5v7',
  warning: 'M12 4 2.800 20h18.400zM12 10v4.500m0 2.500v.1',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5.500M12 7.500v.1',
  camera: 'M4 8h3.500L9 5.500h6L16.500 8H20v11H4zM12 16.500a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400Z',
  text: 'M5 6h14M5 11h14M5 16h9',
  edit: 'm5 19 .800-3.800L16 5l3 3L8.800 18.200zM14 7l3 3',
  trash: 'M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13',
  freezer: 'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  spark: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.500 2.500m7 7L18 18M18 6l-2.500 2.500m-7 7L6 18',
  undo: 'M9 7 4.500 11.500 9 16M5 11.500h9a5 5 0 0 1 0 10h-2',
  file: 'M12 4v11m-4-4 4 4 4-4M5 20h14',
} as const;
export type IconName = keyof typeof ICONS;

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={ICONS[name]} /></svg>
);

// ---- Buttons and layout ---------------------------------------------------------------------------------------------------

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: 'primary' | 'plain' | 'quiet' | 'danger'; icon?: IconName; busy?: boolean; small?: boolean }

export function Button({ kind = 'plain', icon, busy, small, children, className = '', disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`button ${kind} ${small ? 'small' : ''} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="spinner" aria-hidden="true" /> : icon && <Icon name={icon} size={small ? 16 : 18} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function IconButton({ icon, label, ...rest }: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="icon-button" aria-label={label} title={label} {...rest}><Icon name={icon} /></button>;
}

export function Panel({ title, note, action, children, className = '', id }: {
  title?: ReactNode; note?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; id?: string;
}) {
  const heading = useId();
  return (
    <section className={`panel ${className}`} id={id} aria-labelledby={title ? heading : undefined}>
      {(title || action) && (
        <header className="panel-head">
          <div>
            {title && <h2 id={heading}>{title}</h2>}
            {note && <p className="note">{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

const TONE_ICON: Record<Tone, IconName> = { good: 'check', info: 'info', warning: 'warning', bad: 'warning' };
export type Tone = 'good' | 'info' | 'warning' | 'bad';

export function Notice({ tone = 'info', title, children, action, live }: { tone?: Tone; title?: ReactNode; children?: ReactNode; action?: ReactNode; live?: boolean }) {
  return (
    <div className={`notice ${tone}`} role={live ? (tone === 'bad' ? 'alert' : 'status') : undefined}>
      <Icon name={TONE_ICON[tone]} />
      <div className="notice-text">
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {action && <div className="notice-action">{action}</div>}
    </div>
  );
}

/** A shelf price tag: big dollars, small raised cents. */
export function PriceTag({ cents, note }: { cents: number; note?: ReactNode }) {
  const [whole, part] = (Math.abs(cents) / 100).toFixed(2).split('.');
  return (
    <span className="tag">
      <span className="tag-price" aria-hidden="true"><i>$</i>{Number(whole).toLocaleString('en-US')}<sup>{part}</sup></span>
      <span className="sr">${Number(whole).toLocaleString('en-US')}.{part}</span>
      {note && <span className="tag-note">{note}</span>}
    </span>
  );
}

export function Meter({ share, tone = 'good', label }: { share: number; tone?: 'good' | 'warning' | 'bad'; label: string }) {
  return (
    <div className={`meter ${tone}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, Math.max(0, share)) * 100)}>
      <span style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
    </div>
  );
}

export function Dialog({ title, children, footer, onClose, wide }: { title: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const dialog = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref} className={wide ? 'wide' : ''} aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        if (e.target === e.currentTarget) close.current();
      }}
    >
      <header className="dialog-head">
        <h2 id={heading} tabIndex={-1} autoFocus>{title}</h2>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      <div className="dialog-body">{children}</div>
      {footer && <footer className="dialog-foot">{footer}</footer>}
    </dialog>
  );
}

export function Confirm({ title, children, action, onConfirm, onClose, danger }: {
  title: string; children: ReactNode; action: string; onConfirm: () => void; onClose: () => void; danger?: boolean;
}) {
  return (
    <Dialog
      title={title} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button kind={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose(); }}>{action}</Button></>}
    >
      {children}
    </Dialog>
  );
}

// ---- Form fields ----------------------------------------------------------------------------------------------------------

function Field({ id, label, hint, error, children, className = '' }: { id: string; label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <p className="field-error" id={`${id}-hint`} role="alert">{error}</p> : hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}

interface FieldProps { label: ReactNode; hint?: ReactNode; className?: string }

export function TextField({ label, hint, className, value, onChange, max = 200, placeholder, type = 'text' }: FieldProps & {
  value: string; onChange: (v: string) => void; max?: number; placeholder?: string; type?: 'text' | 'search';
}) {
  const id = useId();
  return (
    <Field {...{ id, label, hint, className }}>
      <input id={id} type={type} value={value} maxLength={max} placeholder={placeholder} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

interface NumberProps extends FieldProps {
  /** NaN or null shows an empty box. */
  value: number | null;
  onChange: (v: number) => void;
  min: number;
  max: number;
  prefix?: string;
  suffix?: string;
  digits?: number;
  whole?: boolean;
  /** What an empty box means. Without it, an empty box is an error. */
  empty?: number;
  /** Report every keystroke, with NaN for unusable text. Otherwise a value is reported once the box is left. */
  live?: boolean;
  placeholder?: string;
}

/** A number box that lets people type freely and only passes on numbers that make sense. */
export function NumberField({ label, hint, className, value, onChange, min, max, prefix, suffix, digits = 2, whole, empty, live, placeholder }: NumberProps) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const shown = text ?? (value === null || Number.isNaN(value) || value === empty ? '' : String(Number(value.toFixed(digits))));
  const read = (raw: string): number => {
    const clean = raw.replace(/[$,\s]/g, '');
    if (clean === '') return empty ?? NaN;
    const n = /^-?\d*\.?\d*$/.test(clean) && /\d/.test(clean) ? Number(clean) : NaN;
    return n >= min && n <= max && (!whole || Number.isInteger(n)) ? n : NaN;
  };
  const bad = Number.isNaN(read(shown));
  const range = `Enter a ${whole ? 'whole ' : ''}number from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}.`;
  const commit = () => {
    setTouched(true);
    if (text === null) return;
    const n = read(text);
    if (Number.isNaN(n)) return;
    setText(null);
    if (n !== value) onChange(n);
  };
  const error = touched && bad && (text !== null || !live) ? range : null;
  return (
    <Field {...{ id, label, hint, className, error }}>
      <div className="affix">
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <input
          id={id} type="text" inputMode={whole ? 'numeric' : 'decimal'} autoComplete="off" value={shown} placeholder={placeholder}
          aria-invalid={Boolean(error) || undefined} aria-describedby={hint || error ? `${id}-hint` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            if (live) onChange(read(e.target.value));
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
          }}
        />
        {suffix && <span aria-hidden="true">{suffix}</span>}
      </div>
    </Field>
  );
}

/** Dollars in the box, whole cents in the data. */
export function MoneyField({ value, onChange, min = 0, max = 10_000, empty, ...rest }: Omit<NumberProps, 'prefix' | 'digits' | 'whole' | 'min' | 'max'> & { min?: number; max?: number }) {
  return (
    <NumberField
      {...rest} prefix="$" min={min} max={max} {...(empty !== undefined ? { empty: empty / 100 } : {})}
      value={value === null ? null : value / 100} onChange={(n) => onChange(Math.round(n * 100))}
    />
  );
}

export function SelectField<T extends string>({ label, hint, className, value, onChange, options, children }: FieldProps & {
  value: T; onChange: (v: T) => void; options?: readonly { value: T; label: string }[]; children?: ReactNode;
}) {
  const id = useId();
  return (
    <Field {...{ id, label, hint, className }}>
      <select id={id} value={value} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value as T)}>
        {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        {children}
      </select>
    </Field>
  );
}

export function DateField({ label, hint, className, value, onChange, min, max }: FieldProps & { value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const id = useId();
  return (
    <Field {...{ id, label, hint, className }}>
      <input id={id} type="date" value={value} min={min} max={max} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function Switch({ label, hint, checked, onChange, disabled }: { label: ReactNode; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="switch">
      <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.checked)} />
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      </div>
    </div>
  );
}

export function Choice<T extends string>({ legend, value, onChange, options, hideLegend }: {
  legend: string; value: T; onChange: (v: T) => void; options: readonly { value: T; label: string; note?: string }[]; hideLegend?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={hideLegend ? 'sr' : ''}>{legend}</legend>
      <div className="choice-row">
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'on' : ''}>
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}{o.note && <small>{o.note}</small>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Chips<T extends string>({ legend, hint, options, selected, onToggle }: {
  legend: string; hint?: ReactNode; options: readonly { value: T; label: string }[]; selected: readonly T[]; onToggle: (v: T) => void;
}) {
  return (
    <fieldset className="chips">
      <legend>{legend}</legend>
      {hint && <p className="hint">{hint}</p>}
      <div>
        {options.map((o) => (
          <label key={o.value} className={selected.includes(o.value) ? 'on' : ''}>
            <input type="checkbox" checked={selected.includes(o.value)} onChange={() => onToggle(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Stepper({ label, value, onChange, min, max, step = 1, format = String }: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (n: number) => string;
}) {
  const move = (by: number) => onChange(Math.min(max, Math.max(min, Math.round((value + by) / step) * step)));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => move(-step)} disabled={value <= min} aria-label={`Less: ${label}`}><Icon name="minus" size={16} /></button>
      <output aria-live="polite">{format(value)}</output>
      <button type="button" onClick={() => move(step)} disabled={value >= max} aria-label={`More: ${label}`}><Icon name="plus" size={16} /></button>
    </div>
  );
}

export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}{action}</div>
);
