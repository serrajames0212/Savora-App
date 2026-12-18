import React from 'react';
import { NavLink } from 'react-router-dom';
import { C, F } from './kit';

const I = ({ d }: { d: React.ReactNode }) => (
  <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
const items = [
  { to: '/home', label: 'Home', icon: <I d={<><path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z" /><polyline points="9 21 9 12 15 12 15 21" /></>} /> },
  { to: '/discover', label: 'Discover', icon: <I d={<><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></>} /> },
  { to: '/cook', label: 'Cook', icon: <I d={<><path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" /><line x1="6" y1="17" x2="18" y2="17" /></>} /> },
  { to: '/saved', label: 'Saved', icon: <I d={<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />} /> },
  { to: '/profile', label: 'Profile', icon: <I d={<><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>} /> },
];

export const BottomNav: React.FC = () => (
  <nav aria-label="Main" style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50, background: C.surface, borderTop: `1px solid ${C.border}`, paddingBottom: 'env(safe-area-inset-bottom)' }}>
    <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', justifyContent: 'space-around' }}>
      {items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          style={({ isActive }) => ({ minWidth: 60, minHeight: 60, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, color: isActive ? C.bronze : C.muted, textDecoration: 'none' })}
        >
          {it.icon}
          <span style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{it.label}</span>
        </NavLink>
      ))}
    </div>
  </nav>
);
