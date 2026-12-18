import React from 'react';
import { C, F } from './kit';

const NOISE = `<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='4' stitchTiles='stitch'/></filter><rect width='200' height='200' filter='url(%23n)' opacity='0.4'/></svg>`;

/** The branded opening (kept from the original Home). */
export const Brand: React.FC<{ tagline?: string; sub?: string; compact?: boolean; greeting?: string }> = ({ tagline = 'Taste, remembered differently.', sub, compact, greeting }) => (
  <header
    style={{
      position: 'relative',
      overflow: 'hidden',
      background: 'radial-gradient(ellipse at 40% 60%, #1a1208 0%, #0f0f0f 70%)',
      padding: compact ? '36px 16px 28px' : '72px 16px 48px',
      textAlign: 'center',
    }}
  >
    <div aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `url("data:image/svg+xml,${NOISE}")`, opacity: 0.05, pointerEvents: 'none' }} />
    <svg aria-hidden viewBox="0 0 200 200" width="220" height="220" style={{ position: 'absolute', top: -20, right: -20, opacity: 0.1, pointerEvents: 'none' }}>
      {[40, 70, 100, 130, 160].map((r) => (
        <circle key={r} cx="200" cy="0" r={r} fill="none" stroke={C.bronze} strokeWidth="0.8" />
      ))}
    </svg>
    <div style={{ position: 'relative', fontFamily: F.display, fontSize: compact ? 'clamp(28px, 6vw, 40px)' : 'clamp(36px, 8vw, 56px)', color: C.ivory, letterSpacing: '0.25em', textTransform: 'lowercase' }}>paliato</div>
    {greeting ? <div style={{ position: 'relative', fontFamily: F.mono, fontSize: 12, letterSpacing: '0.12em', textTransform: 'uppercase', color: C.bronze, marginTop: 10 }}>{greeting}</div> : null}
    <div style={{ position: 'relative', fontFamily: F.display, fontWeight: 300, fontSize: compact ? 20 : 'clamp(20px, 4.5vw, 30px)', color: C.ivory, marginTop: 12 }}>{tagline}</div>
    {sub ? <div style={{ position: 'relative', fontFamily: F.body, fontSize: 14, color: C.text2, maxWidth: 440, margin: '10px auto 0', lineHeight: 1.5 }}>{sub}</div> : null}
  </header>
);
