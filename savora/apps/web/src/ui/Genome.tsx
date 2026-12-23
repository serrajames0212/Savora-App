import React from 'react';
import type { FlavorAxisView, TasteProfileView } from '@paliato/shared-types';
import { C, Card, Eyebrow, F, P, Pill, Row } from './kit';

/** Radial flavour wheel. Unknown dimensions are drawn as hollow dots, never as a midpoint. */
export const FlavorWheel: React.FC<{ axes: Pick<FlavorAxisView, 'dim' | 'label' | 'score' | 'confidence'>[]; size?: number; showLabels?: boolean }> = ({ axes, size = 260, showLabels = true }) => {
  const pad = showLabels ? 54 : 8;
  const r = size / 2 - pad;
  const cx = size / 2;
  const cy = size / 2;
  const n = axes.length;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [cx + Math.cos(a) * r * v, cy + Math.sin(a) * r * v] as const;
  };
  const known = axes.map((a, i) => ({ a, i })).filter(({ a }) => a.score !== null);
  const poly = axes.map((a, i) => pt(i, a.score === null ? 0 : a.score / 10)).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const summary = axes.map((a) => `${a.label}: ${a.score === null ? 'still learning' : a.score >= 7.5 ? 'strong' : a.score >= 6 ? 'enjoys' : a.score >= 4 ? 'neutral' : 'low'}`).join(', ');
  return (
    <svg viewBox={showLabels ? `-36 0 ${size + 72} ${size}` : `0 0 ${size} ${size}`} width="100%" style={{ maxWidth: showLabels ? size + 72 : size, display: 'block', margin: '0 auto' }} role="img" aria-label={`Flavour Genome: ${summary}`}>
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <circle key={k} cx={cx} cy={cy} r={r * k} fill="none" stroke="rgba(255,255,255,0.07)" />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.06)" />;
      })}
      {known.length > 2 && <polygon points={poly} fill="rgba(201,169,110,0.18)" stroke={C.bronze} strokeWidth={1.5} />}
      {axes.map((a, i) => {
        const [x, y] = pt(i, a.score === null ? 0.5 : a.score / 10);
        return a.score === null ? (
          <circle key={a.dim} cx={x} cy={y} r={4} fill="none" stroke={C.muted} strokeDasharray="2 2" />
        ) : (
          <circle key={a.dim} cx={x} cy={y} r={3.5} fill={C.bronze} opacity={0.4 + a.confidence * 0.6} />
        );
      })}
      {showLabels &&
        axes.map((a, i) => {
          const [x, y] = pt(i, 1.2);
          return (
            <text key={a.dim} x={x} y={y} fill={a.score === null ? C.muted : C.text2} fontSize={9.5} fontFamily="DM Sans, sans-serif" textAnchor={x < cx - 5 ? 'end' : x > cx + 5 ? 'start' : 'middle'} dominantBaseline="middle">
              {a.label.replace(' & ', ' & ')}
            </text>
          );
        })}
    </svg>
  );
};

export const IdentityCard: React.FC<{ profile: Pick<TasteProfileView, 'identity'>; onOpen?: () => void; compact?: boolean }> = ({ profile, onOpen, compact }) => (
  <Card accent onClick={onOpen} label="Culinary Identity">
    <Eyebrow color={C.bronze}>Culinary Identity</Eyebrow>
    <div style={{ fontFamily: F.display, fontSize: compact ? 26 : 32, color: C.ivory, margin: '6px 0 6px', lineHeight: 1.1 }}>{profile.identity.title}</div>
    {profile.identity.secondary ? <P muted small style={{ margin: '0 0 6px' }}>with a streak of {profile.identity.secondary.title}</P> : null}
    <P style={{ margin: 0 }}>{profile.identity.portrait}</P>
    {!compact && profile.identity.traits?.length ? (
      <Row style={{ marginTop: 10 }}>
        {profile.identity.traits.slice(0, 4).map((t) => (
          <Pill key={t}>{t}</Pill>
        ))}
      </Row>
    ) : null}
  </Card>
);

export const FlavorCard: React.FC<{ profile: { flavor: Pick<TasteProfileView['flavor'], 'axes' | 'dominant' | 'personality'> & Partial<Pick<TasteProfileView['flavor'], 'lessFavoured' | 'uncertain'>> }; onOpen?: () => void; compact?: boolean }> = ({ profile, onOpen, compact }) => (
  <Card onClick={onOpen} label="Flavour Genome">
    <Eyebrow color={C.bronze}>Flavour Genome</Eyebrow>
    <div style={{ display: 'grid', gridTemplateColumns: compact ? '120px 1fr' : '1fr', gap: 12, alignItems: 'center', marginTop: 8 }}>
      <FlavorWheel axes={profile.flavor.axes} size={compact ? 120 : 280} showLabels={!compact} />
      <div>
        <P style={{ margin: '0 0 6px' }}>{profile.flavor.personality}</P>
        {profile.flavor.dominant.length ? <P muted small style={{ margin: 0 }}>Strongest: {profile.flavor.dominant.join(', ')}</P> : null}
        {!compact && profile.flavor.lessFavoured?.length ? <P muted small style={{ margin: '4px 0 0' }}>Less for you: {profile.flavor.lessFavoured.join(', ')}</P> : null}
        {!compact && profile.flavor.uncertain?.length ? <P muted small style={{ margin: '4px 0 0' }}>Still learning: {profile.flavor.uncertain.join(', ')}</P> : null}
      </div>
    </div>
  </Card>
);
