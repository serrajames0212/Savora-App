/**
 * Paliato UI kit: one place for layout, type and controls so every screen
 * shares spacing, contrast and 44px touch targets.
 */
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';

export const C = {
  bg: '#0F0F0F',
  surface: '#161616',
  elevated: '#1E1E1E',
  overlay: '#242424',
  ivory: '#F5F0E8',
  text2: '#C9C1B3',
  muted: '#948B7E',
  bronze: '#C9A96E',
  bronzeDeep: '#A07840',
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.14)',
  bronzeBorder: 'rgba(201,169,110,0.35)',
  bronzeGlow: 'rgba(201,169,110,0.10)',
  danger: '#E08A7A',
  ok: '#9CC79A',
};
export const F = {
  display: "'Cormorant Garamond', Georgia, serif",
  body: "'DM Sans', system-ui, sans-serif",
  mono: "'DM Mono', ui-monospace, monospace",
};

export const Page: React.FC<{ children: React.ReactNode; wide?: boolean; pad?: boolean; label?: string }> = ({ children, wide, pad = true, label }) => (
  <main aria-label={label} style={{ maxWidth: wide ? 1080 : 680, margin: '0 auto', padding: pad ? '20px 16px 32px' : 0, minHeight: '100%' }}>
    {children}
  </main>
);

export const Eyebrow: React.FC<{ children: React.ReactNode; color?: string; style?: React.CSSProperties }> = ({ children, color, style }) => (
  <div style={{ fontFamily: F.mono, fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: color ?? C.muted, ...style }}>{children}</div>
);

export const H1: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <h1 style={{ fontFamily: F.display, fontWeight: 400, fontSize: 'clamp(28px, 6vw, 40px)', lineHeight: 1.1, color: C.ivory, margin: '6px 0 8px', ...style }}>{children}</h1>
);
export const H2: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; id?: string }> = ({ children, style, id }) => (
  <h2 id={id} style={{ fontFamily: F.display, fontWeight: 400, fontSize: 24, lineHeight: 1.2, color: C.ivory, margin: '0 0 8px', ...style }}>{children}</h2>
);
export const P: React.FC<{ children: React.ReactNode; muted?: boolean; style?: React.CSSProperties; small?: boolean }> = ({ children, muted, style, small }) => (
  <p style={{ fontFamily: F.body, fontSize: small ? 13 : 15, lineHeight: 1.55, color: muted ? C.muted : C.text2, margin: '0 0 8px', ...style }}>{children}</p>
);

export const Card: React.FC<{ children: React.ReactNode; accent?: boolean; style?: React.CSSProperties; onClick?: () => void; as?: 'section' | 'div' | 'article'; label?: string }> = ({ children, accent, style, onClick, as = 'section', label }) => {
  const Tag = as;
  return (
    <Tag
      aria-label={label}
      onClick={onClick}
      {...(onClick ? { role: 'link', tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } } : {})}
      style={{
        background: C.elevated,
        border: `1px solid ${accent ? C.bronzeBorder : C.border}`,
        borderRadius: 16,
        padding: 16,
        boxShadow: accent ? `0 0 28px ${C.bronzeGlow}` : 'none',
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    >
      {children}
    </Tag>
  );
};

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export const Button: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; full?: boolean; loading?: boolean }> = ({ variant = 'primary', full, loading, children, style, disabled, ...rest }) => {
  const v: Record<BtnVariant, React.CSSProperties> = {
    primary: { background: C.bronze, color: '#16110A', border: `1px solid ${C.bronze}` },
    secondary: { background: 'transparent', color: C.ivory, border: `1px solid ${C.borderStrong}` },
    ghost: { background: 'transparent', color: C.bronze, border: '1px solid transparent' },
    danger: { background: 'transparent', color: C.danger, border: `1px solid ${C.danger}` },
  };
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      style={{
        minHeight: 44,
        padding: '10px 18px',
        borderRadius: 12,
        fontFamily: F.body,
        fontSize: 15,
        fontWeight: 500,
        cursor: disabled || loading ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        width: full ? '100%' : undefined,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        ...v[variant],
        ...style,
      }}
    >
      {loading ? <Spinner size={16} color={variant === 'primary' ? '#16110A' : C.bronze} /> : null}
      {children}
    </button>
  );
};

export const Chip: React.FC<{ selected?: boolean; onClick?: () => void; children: React.ReactNode; role?: string; disabled?: boolean; title?: string }> = ({ selected, onClick, children, role, disabled, title }) => (
  <button
    type="button"
    role={role}
    aria-pressed={role ? undefined : selected}
    aria-checked={role === 'radio' || role === 'checkbox' ? selected : undefined}
    onClick={onClick}
    disabled={disabled}
    title={title}
    style={{
      minHeight: 44,
      padding: '8px 14px',
      borderRadius: 999,
      border: `1px solid ${selected ? C.bronze : C.borderStrong}`,
      background: selected ? 'rgba(201,169,110,0.16)' : 'transparent',
      color: selected ? C.ivory : C.text2,
      fontFamily: F.body,
      fontSize: 14,
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.5 : 1,
    }}
  >
    {children}
  </button>
);

export const Row: React.FC<{ children: React.ReactNode; gap?: number; wrap?: boolean; style?: React.CSSProperties; align?: React.CSSProperties['alignItems']; role?: string; 'aria-label'?: string }> = ({ children, gap = 8, wrap = true, style, align = 'center', role, 'aria-label': ariaLabel }) => (
  <div role={role} aria-label={ariaLabel} style={{ display: 'flex', gap, flexWrap: wrap ? 'wrap' : 'nowrap', alignItems: align, ...style }}>{children}</div>
);
export const Stack: React.FC<{ children: React.ReactNode; gap?: number; style?: React.CSSProperties }> = ({ children, gap = 12, style }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap, ...style }}>{children}</div>
);

export const Spinner: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = C.bronze }) => (
  <span
    aria-hidden
    style={{ width: size, height: size, borderRadius: '50%', border: `2px solid ${color}`, borderRightColor: 'transparent', display: 'inline-block', animation: 'pal-spin 0.8s linear infinite' }}
  />
);

export const Loading: React.FC<{ label?: string }> = ({ label = 'Loading' }) => (
  <div role="status" aria-live="polite" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 24, color: C.muted, fontFamily: F.body }}>
    <Spinner /> {label}…
  </div>
);

export const Notice: React.FC<{ tone?: 'info' | 'warn' | 'error' | 'ok'; title?: string; children?: React.ReactNode; action?: React.ReactNode }> = ({ tone = 'info', title, children, action }) => {
  const colour = tone === 'error' ? C.danger : tone === 'warn' ? C.bronze : tone === 'ok' ? C.ok : C.text2;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} style={{ border: `1px solid ${colour}55`, background: `${colour}12`, borderRadius: 12, padding: '12px 14px', fontFamily: F.body, color: C.text2, fontSize: 14, lineHeight: 1.5 }}>
      {title ? <div style={{ color: colour, fontWeight: 500, marginBottom: children ? 4 : 0 }}>{title}</div> : null}
      {children}
      {action ? <div style={{ marginTop: 10 }}>{action}</div> : null}
    </div>
  );
};

export const BackLink: React.FC<{ to?: string; label?: string }> = ({ to, label = 'Back' }) => {
  const nav = useNavigate();
  return (
    <button type="button" onClick={() => (to ? nav(to) : nav(-1))} style={{ minHeight: 44, background: 'none', border: 'none', color: C.bronze, fontFamily: F.body, fontSize: 14, cursor: 'pointer', padding: '0 4px 0 0' }}>
      ← {label}
    </button>
  );
};

export const FitBadge: React.FC<{ fit?: string | null; confidence?: string | null }> = ({ fit, confidence }) =>
  fit ? (
    <span title={confidence ? `Confidence: ${confidence}` : undefined} style={{ fontFamily: F.mono, fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: fit === 'Strong fit' ? C.bronze : C.text2, border: `1px solid ${fit === 'Strong fit' ? C.bronzeBorder : C.borderStrong}`, borderRadius: 999, padding: '4px 10px' }}>
      {fit}
    </span>
  ) : null;

export const DemoBadge: React.FC = () => (
  <span style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#16110A', background: C.text2, borderRadius: 6, padding: '3px 6px' }}>Demo data</span>
);

export const Field: React.FC<{ label: string; htmlFor: string; hint?: string; children: React.ReactNode }> = ({ label, htmlFor, hint, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <label htmlFor={htmlFor} style={{ fontFamily: F.body, fontSize: 13, color: C.text2 }}>{label}</label>
    {children}
    {hint ? <span style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{hint}</span> : null}
  </div>
);

export const inputStyle: React.CSSProperties = {
  minHeight: 44,
  width: '100%',
  boxSizing: 'border-box',
  background: C.surface,
  border: `1px solid ${C.borderStrong}`,
  borderRadius: 12,
  padding: '10px 12px',
  color: C.ivory,
  fontFamily: F.body,
  fontSize: 16,
};

export const Sheet: React.FC<{ open: boolean; onClose: () => void; title: string; children: React.ReactNode }> = ({ open, onClose, title, children }) => {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 560, maxHeight: '88vh', overflowY: 'auto', background: C.elevated, borderTopLeftRadius: 20, borderTopRightRadius: 20, border: `1px solid ${C.border}`, padding: '16px 16px calc(20px + env(safe-area-inset-bottom))' }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: 8 }} wrap={false}>
          <H2 style={{ margin: 0 }}>{title}</H2>
          <button type="button" aria-label="Close" onClick={onClose} style={{ minWidth: 44, minHeight: 44, background: 'none', border: 'none', color: C.text2, fontSize: 22, cursor: 'pointer' }}>×</button>
        </Row>
        {children}
      </div>
    </div>
  );
};

export const Divider: React.FC = () => <hr style={{ border: 'none', borderTop: `1px solid ${C.border}`, margin: '16px 0' }} />;

export const Pill: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ fontFamily: F.body, fontSize: 12, color: C.text2, border: `1px solid ${C.border}`, borderRadius: 999, padding: '3px 9px' }}>{children}</span>
);

/** A link that looks like a button (no nested interactive elements). */
export const LinkButton: React.FC<{ to?: string; href?: string; onClick?: () => void; variant?: BtnVariant; full?: boolean; children: React.ReactNode }> = ({ to, href, onClick, variant = 'primary', full, children }) => {
  const v: Record<BtnVariant, React.CSSProperties> = {
    primary: { background: C.bronze, color: '#16110A', border: `1px solid ${C.bronze}` },
    secondary: { background: 'transparent', color: C.ivory, border: `1px solid ${C.borderStrong}` },
    ghost: { background: 'transparent', color: C.bronze, border: '1px solid transparent' },
    danger: { background: 'transparent', color: C.danger, border: `1px solid ${C.danger}` },
  };
  const style: React.CSSProperties = { minHeight: 44, padding: '10px 18px', borderRadius: 12, fontFamily: F.body, fontSize: 15, fontWeight: 500, textDecoration: 'none', display: full ? 'flex' : 'inline-flex', width: full ? '100%' : undefined, boxSizing: 'border-box', alignItems: 'center', justifyContent: 'center', ...v[variant] };
  if (href) {
    const external = /^https?:/.test(href);
    return (
      <a href={href} onClick={onClick} style={style} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
        {children}
      </a>
    );
  }
  return (
    <Link to={to ?? '/'} onClick={onClick} style={style}>
      {children}
    </Link>
  );
};
