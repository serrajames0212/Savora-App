import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ALLERGY_CHOICES, DIETARY_CHOICES, type TasteProfileView } from '@paliato/shared-types';
import api, { problem } from '../lib/api';
import { useUserStore } from '../stores/useUserStore';
import { BackLink, Button, C, Card, Chip, Divider, Eyebrow, F, Field, H1, H2, inputStyle, Loading, Notice, P, Page, Pill, Row, Stack, LinkButton } from '../ui/kit';
import { FlavorCard, FlavorWheel, IdentityCard } from '../ui/Genome';

const useTaste = () => useQuery<TasteProfileView>({ queryKey: ['taste'], queryFn: async () => (await api.get('/taste/profile')).data.profile });
const label = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const LinkRow: React.FC<{ to: string; title: string; sub?: string }> = ({ to, title, sub }) => (
  <Link to={to} style={{ textDecoration: 'none' }}>
    <div style={{ minHeight: 56, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${C.border}`, padding: '8px 0' }}>
      <div><div style={{ fontFamily: F.body, color: C.ivory, fontSize: 15 }}>{title}</div>{sub ? <div style={{ fontFamily: F.body, color: C.muted, fontSize: 13 }}>{sub}</div> : null}</div>
      <span aria-hidden style={{ color: C.muted }}>›</span>
    </div>
  </Link>
);

export const ProfilePage: React.FC = () => {
  const nav = useNavigate();
  const { user, logout } = useUserStore();
  const t = useTaste();
  const plans = useQuery({ queryKey: ['plans'], queryFn: async () => (await api.get('/subscription/plans')).data });
  return (
    <Page label="Profile">
      <Eyebrow>Profile</Eyebrow>
      <H1>{user?.name}</H1>
      <P muted small>{user?.email} · {plans.data?.plan === 'reserve' ? 'Reserve' : 'Free plan'}</P>
      {t.data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, marginTop: 12 }}>
          <IdentityCard compact profile={t.data} onOpen={() => nav('/genome/identity')} />
          <FlavorCard compact profile={t.data} onOpen={() => nav('/genome/flavor')} />
        </div>
      )}
      <Stack gap={0} style={{ marginTop: 16 }}>
        <LinkRow to="/profile/learned" title="What Paliato learned" sub="Every change, why it happened, and undo" />
        <LinkRow to="/profile/evolution" title="Taste Evolution" sub="How your profile has moved over time" />
        <LinkRow to="/profile/memory" title="Memory Vault" sub="Meals you logged" />
        <LinkRow to="/profile/dietary" title="Allergies and dietary needs" sub="Hard boundaries and dislikes" />
        <LinkRow to="/shopping-list" title="Shopping list" />
        <LinkRow to="/profile/subscription" title="Reserve" sub={plans.data?.plan === 'reserve' ? 'Active' : 'More generations, searches and history'} />
        <LinkRow to="/profile/account" title="Your data" sub="Export or delete your account" />
      </Stack>
      <Button variant="secondary" style={{ marginTop: 20 }} onClick={() => { logout(); window.location.assign('/'); }}>Sign out</Button>
    </Page>
  );
};

export const IdentityGenomePage: React.FC = () => {
  const t = useTaste();
  if (t.isLoading) return <Loading />;
  if (!t.data) return <Page><Notice tone="error">Profile not found.</Notice></Page>;
  const id = t.data.identity;
  return (
    <Page label="Culinary Identity">
      <BackLink />
      <IdentityCard profile={t.data} />
      <Stack gap={14} style={{ marginTop: 16 }}>
        <section><H2>Why this identity</H2>{id.why.map((w) => <P key={w}>• {w}</P>)}</section>
        {id.cuisineAffinity.length > 0 && <section><H2>Cuisines</H2><Row>{id.cuisineAffinity.map((c) => <Pill key={c.cuisine}>{c.label} · {c.strength}</Pill>)}</Row></section>}
        {id.settings.length > 0 && <section><H2>Where you are at home</H2><P>{id.settings.join(', ')}</P></section>}
        <P muted small>Your identity only changes when several meals agree, or when you change your answers. <Link to="/genome/flavor?adjust=1" style={{ color: C.bronze }}>Adjust your profile</Link></P>
      </Stack>
    </Page>
  );
};

/** Words, not numbers: the scoring behind the genome stays private. */
const level = (score: number | null): string =>
  score === null ? 'Still learning' : score >= 7.5 ? 'Strong pull' : score >= 6 ? 'You enjoy it' : score >= 4 ? 'Neutral' : score >= 2.5 ? 'Not a big draw' : 'Rarely your thing';

export const RedoGenomeCard: React.FC = () => {
  const nav = useNavigate();
  const qc = useQueryClient();
  const st = useQuery({ queryKey: ['redo'], queryFn: async () => (await api.get('/taste/redo')).data as { available: boolean; until: string | null; used: boolean } });
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!st.data?.available) return null;
  const until = st.data.until ? new Date(st.data.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '';
  const go = async () => {
    try {
      await api.post('/taste/redo');
      qc.clear();
      useUserStore.getState().setOnboardingComplete(false);
      nav('/onboarding', { replace: true });
    } catch (e) {
      setErr(problem(e).message);
    }
  };
  return (
    <Card>
      <H2 style={{ fontSize: 20 }}>Doesn’t sound like you?</H2>
      <P muted>You can redo your Taste Genome once, until {until}. Your allergies, diet and logged meals are kept. After that, it only changes through the meals you log.</P>
      {err && <Notice tone="error">{err}</Notice>}
      {confirm ? (
        <Row><Button onClick={go}>Yes, redo it now</Button><Button variant="secondary" onClick={() => setConfirm(false)}>Cancel</Button></Row>
      ) : <Button variant="secondary" onClick={() => setConfirm(true)}>Redo my Taste Genome</Button>}
    </Card>
  );
};

export const FlavorGenomePage: React.FC = () => {
  const t = useTaste();
  if (t.isLoading) return <Loading />;
  if (!t.data) return <Page><Notice tone="error">Profile not found.</Notice></Page>;
  const f = t.data.flavor;
  return (
    <Page label="Flavour Genome">
      <BackLink />
      <Eyebrow color={C.bronze}>Flavour Genome</Eyebrow>
      <H1>{f.personality}</H1>
      <FlavorWheel axes={f.axes} size={320} />
      <P muted style={{ margin: '12px 0' }}>Your genome evolves from the meals you log and how you felt about them. One meal changes it only a little; a pattern changes it more.</P>
      <Stack gap={10}>
        {f.axes.map((a) => (
          <Card key={a.dim} as="article" label={a.label}>
            <Row style={{ justifyContent: 'space-between' }} wrap={false}>
              <div style={{ fontFamily: F.body, color: C.ivory, fontSize: 16 }}>{a.label}</div>
              <div style={{ fontFamily: F.body, color: a.score === null ? C.muted : C.bronze, fontSize: 14 }}>{level(a.score)}</div>
            </Row>
            <P muted small style={{ margin: '4px 0 0' }}>{a.plain}. For example: {a.foods.slice(0, 3).join(', ')}.</P>
            <div aria-hidden style={{ height: 6, background: C.border, borderRadius: 3, marginTop: 8 }}><div style={{ width: `${(a.score ?? 0) * 10}%`, height: 6, background: C.bronze, opacity: 0.4 + a.confidence * 0.6, borderRadius: 3 }} /></div>
          </Card>
        ))}
        <RedoGenomeCard />
      </Stack>
    </Page>
  );
};

export const LearnedPage: React.FC = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['learned'], queryFn: async () => (await api.get('/taste/learned')).data });
  if (q.isLoading) return <Loading />;
  const toggle = async (id: string, revoked: boolean) => {
    await api.post(`/taste/evidence/${id}/${revoked ? 'restore' : 'revoke'}`);
    qc.invalidateQueries({ queryKey: ['learned'] });
    qc.invalidateQueries({ queryKey: ['taste'] });
    qc.invalidateQueries({ queryKey: ['home'] });
  };
  const items = q.data?.items ?? [];
  return (
    <Page label="What Paliato learned">
      <BackLink />
      <H1>What Paliato learned</H1>
      <P muted>Every change to your profile, with its reason. Undo any of them and your profile is recalculated without it.</P>
      {items.length === 0 ? <Notice>Nothing yet. Log a meal and answer the one question afterwards.</Notice> : (
        <Stack gap={0} style={{ marginTop: 10 }}>
          {items.map((i: any) => (
            <Row key={i.id} wrap={false} style={{ justifyContent: 'space-between', borderBottom: `1px solid ${C.border}`, padding: '6px 0' }}>
              <div>
                <div style={{ fontFamily: F.body, fontSize: 15, color: i.revoked ? C.muted : C.text2, textDecoration: i.revoked ? 'line-through' : 'none' }}>{i.direction === 'up' ? '↑' : i.direction === 'down' ? '↓' : '•'} {i.text}</div>
                <div style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{new Date(i.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {KIND_LABEL[i.kind] ?? i.kind}</div>
              </div>
              <Button variant="ghost" onClick={() => toggle(i.id, i.revoked)}>{i.revoked ? 'Restore' : 'Undo'}</Button>
            </Row>
          ))}
        </Stack>
      )}
    </Page>
  );
};

const KIND_LABEL: Record<string, string> = { correction: 'your correction', feedback: 'meal feedback', reaction: 'meal reaction', onboarding: 'onboarding' };
const REASON_LABEL: Record<string, string> = { onboarding: 'Starting point', correction: 'Your correction', meal_feedback: 'Meal feedback', meal_reaction: 'Meal logged', meal_edit: 'Meal edited', meal_deleted: 'Meal removed', dietary_changed: 'Dietary change', revoked: 'Undone', restored: 'Restored' };

export const EvolutionPage: React.FC = () => {
  const q = useQuery({ queryKey: ['evolution'], queryFn: async () => (await api.get('/taste/evolution')).data });
  const plans = useQuery({ queryKey: ['plans'], queryFn: async () => (await api.get('/subscription/plans')).data });
  if (q.isLoading) return <Loading />;
  const snaps = q.data?.snapshots ?? [];
  const full = plans.data?.plan === 'reserve';
  const shown = full ? snaps : snaps.slice(-2);
  return (
    <Page label="Taste Evolution">
      <BackLink />
      <H1>Taste Evolution</H1>
      {!q.data?.enoughHistory ? (
        <Notice>Your profile has one recorded state so far. Evolution appears after your taste has actually changed, from meals you log or corrections you make.</Notice>
      ) : (
        <Stack gap={10}>
          {[...shown].reverse().map((s: any) => (
            <Card key={s.id} as="article">
              <Row style={{ justifyContent: 'space-between' }}><Eyebrow>{new Date(s.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Eyebrow><Pill>{REASON_LABEL[s.reason] ?? String(s.reason ?? '').replace(/_/g, ' ')}</Pill></Row>
              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 10, alignItems: 'center', marginTop: 6 }}>
                <FlavorWheel axes={Object.entries(s.flavor as Record<string, number>).map(([dim, v]) => ({ dim, label: dim, score: (s.confidence?.[dim] ?? 1) > 0 ? Math.round(v) / 10 : null, confidence: s.confidence?.[dim] ?? 1 }))} size={120} showLabels={false} />
                <div>
                  <P small style={{ margin: 0 }}>{s.identityChanged ? 'New identity: ' : ''}{s.identityName ?? String(s.identity).replace(/-/g, ' ')}</P>
                  {s.changes?.length ? (
                    <ul style={{ margin: '6px 0 0', paddingLeft: 16, fontFamily: F.body, fontSize: 13, color: C.text2, lineHeight: 1.5 }}>
                      {s.changes.map((c: { dim: string; text: string }) => <li key={c.dim}>{c.text}</li>)}
                    </ul>
                  ) : <P muted small style={{ margin: '4px 0 0' }}>{s.reason === 'onboarding' ? 'Your starting point.' : 'A small step. Patterns show over several meals.'}</P>}
                </div>
              </div>
            </Card>
          ))}
          {!full && snaps.length > 2 && <Notice tone="warn" action={<LinkButton to="/profile/subscription" variant="secondary">See Reserve</LinkButton>}>The free plan shows your latest change. Reserve shows your full history ({snaps.length} states).</Notice>}
        </Stack>
      )}
    </Page>
  );
};

export const MemoryVaultPage: React.FC = () => {
  const q = useQuery({ queryKey: ['vault'], queryFn: async () => (await api.get('/memory')).data });
  if (q.isLoading) return <Loading />;
  const d = q.data;
  return (
    <Page label="Memory Vault">
      <BackLink />
      <H1>Memory Vault</H1>
      <P muted small>{d.windowDays ? `Showing the last ${d.windowDays} days on the free plan.` : 'Your full history.'}</P>
      {d.entries.length === 0 ? <Notice>No meals logged {d.windowDays ? 'in this window' : 'yet'}. Log one from any recipe or place.</Notice> : (
        <Stack gap={10}>
          {d.entries.map((e: any) => (
            <Card key={e.id} as="article">
              <Eyebrow>{new Date(e.loggedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {e.kind === 'ordered' ? `At ${e.placeName ?? 'a restaurant'}` : 'Cooked'}</Eyebrow>
              <div style={{ fontFamily: F.display, fontSize: 20, color: C.ivory, marginTop: 4 }}>{e.name}</div>
              {e.reaction ? <P small style={{ margin: 0 }}>{({ loved: 'Loved it', liked: 'Liked it', ok: 'It was OK', disliked: 'Not for me' } as Record<string, string>)[e.reaction]}</P> : null}
              {e.feedbackText ? <P muted small style={{ margin: 0 }}>“{e.feedbackText}”</P> : null}
              {e.memory ? <P muted small style={{ margin: 0 }}>{e.memory}</P> : null}
            </Card>
          ))}
        </Stack>
      )}
      {d.hiddenOlder > 0 && <div style={{ marginTop: 12 }}><Notice tone="warn" action={<LinkButton to="/profile/subscription" variant="secondary">See Reserve</LinkButton>}>{d.hiddenOlder} older entr{d.hiddenOlder === 1 ? 'y is' : 'ies are'} kept safely but hidden on the free plan.</Notice></div>}
    </Page>
  );
};

export const DietaryPage: React.FC = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['dietary'], queryFn: async () => (await api.get('/dietary/profile')).data.profile });
  const [draft, setDraft] = useState<{ allergies: string[]; restrictions: string[]; dislikes: string; noneConfirmed: boolean } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (q.data && !draft) setDraft({ allergies: q.data.allergies ?? [], restrictions: q.data.restrictions ?? [], dislikes: (q.data.dislikes ?? []).join(', '), noneConfirmed: q.data.noneConfirmed }); }, [q.data, draft]);
  if (!draft) return <Loading />;
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const save = async () => {
    await api.put('/dietary/profile', { allergies: draft.allergies, restrictions: draft.restrictions, dislikes: draft.dislikes.split(',').map((s) => s.trim()).filter(Boolean), noneConfirmed: draft.noneConfirmed });
    qc.invalidateQueries();
    setMsg('Saved. Every suggestion now uses these.');
  };
  return (
    <Page label="Allergies and dietary needs">
      <BackLink />
      <H1>Your boundaries</H1>
      <P muted>Allergies and dietary needs are never relaxed. Dislikes are avoided where possible.</P>
      <Stack gap={16}>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}><legend style={{ fontFamily: F.body, color: C.ivory, marginBottom: 8 }}>Allergies</legend><Row>{ALLERGY_CHOICES.map((a) => <Chip key={a} selected={draft.allergies.includes(a)} onClick={() => setDraft({ ...draft, allergies: toggle(draft.allergies, a) })}>{label(a)}</Chip>)}</Row></fieldset>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}><legend style={{ fontFamily: F.body, color: C.ivory, marginBottom: 8 }}>How you eat</legend><Row>{DIETARY_CHOICES.map((a) => <Chip key={a} selected={draft.restrictions.includes(a)} onClick={() => setDraft({ ...draft, restrictions: toggle(draft.restrictions, a) })}>{label(a)}</Chip>)}</Row></fieldset>
        <Field label="Rather avoid" htmlFor="dl" hint="Comma separated"><input id="dl" value={draft.dislikes} onChange={(e) => setDraft({ ...draft, dislikes: e.target.value })} style={inputStyle} /></Field>
        {msg && <Notice tone="ok">{msg}</Notice>}
        <Button onClick={save}>Save</Button>
      </Stack>
    </Page>
  );
};

export const ReservePage: React.FC = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['plans'], queryFn: async () => (await api.get('/subscription/plans')).data });
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  if (q.isLoading) return <Loading />;
  const d = q.data;
  const price = `€${(d.price.amountMinor / 100).toFixed(2)}`;
  const lim = d.limits.free;
  const checkout = async () => {
    try {
      const r = await api.post('/subscription/checkout', { plan: 'monthly' });
      window.location.href = r.data.url;
    } catch (e) {
      setMsg({ tone: 'warn', text: problem(e).message });
    }
  };
  const devSwitch = async (plan: 'free' | 'reserve') => {
    const r = await api.post('/subscription/dev-switch', { plan });
    setMsg({ tone: 'ok', text: r.data.note });
    qc.invalidateQueries();
  };
  return (
    <Page label="Reserve">
      <BackLink />
      <Eyebrow color={C.bronze}>Reserve</Eyebrow>
      <H1>More room to explore.</H1>
      <P muted>You are on {d.plan === 'reserve' ? 'Reserve' : 'the free plan'}.</P>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginTop: 12 }}>
        <Card accent={d.plan === 'free'}>
          <H2>Free</H2>
          <ul style={{ fontFamily: F.body, color: C.text2, lineHeight: 1.7, paddingLeft: 18 }}>
            <li>{lim.recipeGenerationsPerDay} recipe generations a day (Cook and Fridge together)</li>
            <li>{lim.citySearchesPerDay} city searches a day</li>
            <li>{lim.favourites} saved items</li>
            <li>Memory Vault: last {lim.memoryVaultDays} days</li>
            <li>Latest Taste Evolution change</li>
          </ul>
          <P muted small>Today: {[['recipe', 'recipes'], ['city', 'city searches'], ['favourites', 'saved']].map(([k, label]) => { const u = d.usage[k]; return `${u.used}${u.limit != null ? ` of ${u.limit}` : ''} ${label}`; }).join(', ')}.</P>
        </Card>
        <Card accent={d.plan === 'reserve'}>
          <H2>Reserve</H2>
          <div style={{ fontFamily: F.display, fontSize: 30, color: C.ivory }}>{price}<span style={{ fontSize: 16, color: C.muted }}> / month</span></div>
          <P muted small>Price being tested in this beta.</P>
          <ul style={{ fontFamily: F.body, color: C.text2, lineHeight: 1.7, paddingLeft: 18 }}>
            <li>Unlimited recipe generations and city searches</li>
            <li>Unlimited saved items</li>
            <li>Full Memory Vault and Taste Evolution history</li>
          </ul>
          {d.plan === 'reserve' ? <Pill>Active</Pill> : d.checkoutAvailable ? <Button full onClick={checkout}>Start Reserve</Button> : <Notice tone="info">Checkout is not set up in this environment, so no payment can be taken here.</Notice>}
        </Card>
      </div>
      {msg && <div style={{ marginTop: 12 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      {d.devPlanSwitch && (
        <>
          <Divider />
          <Eyebrow>Local testing only</Eyebrow>
          <Row style={{ marginTop: 8 }}>
            <Button variant="secondary" onClick={() => devSwitch('reserve')}>Switch to Reserve (no payment)</Button>
            <Button variant="secondary" onClick={() => devSwitch('free')}>Switch to Free</Button>
          </Row>
        </>
      )}
    </Page>
  );
};

export const AccountPage: React.FC = () => {
  const nav = useNavigate();
  const logout = useUserStore((s) => s.logout);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const download = async () => {
    const r = await api.get('/account/export');
    const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'paliato-export.json';
    a.click();
  };
  const del = async () => {
    setError(null);
    try {
      await api.post('/account/delete', { password, confirm });
      logout();
      window.location.assign('/');
    } catch (e) {
      setError(problem(e).message);
    }
  };
  return (
    <Page label="Your data">
      <BackLink />
      <H1>Your data</H1>
      <Card>
        <H2>How Paliato learns</H2>
        <P muted>Paliato builds your taste profile from your onboarding answers and from the meals you log: what you ate, whether you enjoyed it, and anything you tell us about it. It uses this only to rank recipes and restaurants for you. Your allergies and diet are never changed by learning. You can download everything below, or delete your account and all of it.</P>
      </Card>
      <Card><H2>Export</H2><P muted>Everything Paliato stores about you, as a JSON file.</P><Button variant="secondary" onClick={download}>Download my data</Button></Card>
      <Card style={{ marginTop: 12 }}>
        <H2>Delete account</H2>
        <P muted>This permanently removes your profile, meals, recipes, saved items and lists. It cannot be undone.</P>
        <Stack gap={10}>
          <Field label="Password" htmlFor="pw"><input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} style={inputStyle} /></Field>
          <Field label="Type DELETE to confirm" htmlFor="cf"><input id="cf" value={confirm} onChange={(e) => setConfirm(e.target.value)} style={inputStyle} /></Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button variant="danger" disabled={confirm !== 'DELETE' || !password} onClick={del}>Delete my account</Button>
        </Stack>
      </Card>
    </Page>
  );
};

export const CommunityLaterPage: React.FC = () => (
  <Page>
    <BackLink />
    <H1>Community</H1>
    <Notice>Community comes later in the beta. Your profile and meals stay private.</Notice>
  </Page>
);
