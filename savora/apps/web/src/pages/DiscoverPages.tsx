import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { problem, track } from '../lib/api';
import { BackLink, Button, C, Card, Chip, DemoBadge, Divider, Eyebrow, F, Field, FitBadge, H1, H2, inputStyle, Loading, Notice, P, Page, Pill, Row, Stack, LinkButton } from '../ui/kit';
import { LogMealSheet } from './LogMeal';

interface Suggestion { id: string; name: string; secondary: string }
interface PlaceCard {
  id: string; name: string; isDemo: boolean; cuisineLabel: string | null; address: string | null; neighbourhood: string | null; city: string | null;
  priceLabel: string | null; rating: number | null; ratingCount: number | null; openStatus: 'open' | 'closed' | 'unknown'; distanceKm: number | null;
  fit: string; confidence: string; reasons: string[]; tradeOff: string | null; outOfArea: string | null; photo: string | null; attribution: string | null;
}
interface SessionView {
  sessionId: string;
  city: { id: string; name: string; label: string; timeZone: string };
  provider: { name: string; isDemo: boolean; note: string | null };
  params: { date: string; time: string; partySize: number; budgetPerPerson: number | null; occasion: string | null; cuisine: string | null; openAtTime: boolean; includeNeighbours: string[] };
  results: PlaceCard[];
  page: number;
  remaining: number;
  validCount: number;
  excluded: { closedPermanently: number; closedTemporarily: number; closedAtTime: number; outside: number };
  shortfall: { message: string; neighbours: { id: string; name: string }[] } | null;
  exhausted?: boolean;
  message?: string;
}

const OCCASIONS = [['date', 'Date'], ['friends', 'Friends'], ['family', 'Family'], ['business', 'Business'], ['solo', 'Solo'], ['celebration', 'Celebration']];
const today = () => new Date().toISOString().slice(0, 10);

const statusText = (s: string, time: string) => (s === 'open' ? `Open at ${time}` : s === 'closed' ? `Closed at ${time}` : 'Hours not confirmed');

export const PlaceCardView: React.FC<{ p: PlaceCard; time: string; onOpen: () => void; rank?: number }> = ({ p, time, onOpen, rank }) => (
  <Card as="article" label={p.name} onClick={onOpen} accent={rank === 0}>
    <Row style={{ justifyContent: 'space-between' }} align="flex-start" wrap={false}>
      <div style={{ minWidth: 0 }}>
        {rank === 0 ? <Eyebrow color={C.bronze} style={{ marginBottom: 4 }}>Our first choice for you</Eyebrow> : null}
        <div style={{ fontFamily: F.display, fontSize: 22, color: C.ivory, lineHeight: 1.15 }}>{p.name}</div>
        <P muted small style={{ margin: '2px 0 0' }}>{[p.cuisineLabel, p.priceLabel, p.neighbourhood ?? p.city, p.distanceKm !== null ? `${p.distanceKm.toFixed(1)} km` : null].filter(Boolean).join(' · ')}</P>
      </div>
      <FitBadge fit={p.fit} confidence={p.confidence} />
    </Row>
    <Row gap={6} style={{ marginTop: 8 }}>
      {p.isDemo && <DemoBadge />}
      <Pill>{statusText(p.openStatus, time)}</Pill>
      {p.rating !== null ? <Pill>{p.rating.toFixed(1)} ★ ({p.ratingCount ?? 0})</Pill> : null}
      {p.outOfArea ? <Pill>In {p.outOfArea}</Pill> : null}
    </Row>
    <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontFamily: F.body, fontSize: 14, color: C.text2, lineHeight: 1.5 }}>
      {p.reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}
    </ul>
    {p.tradeOff ? <P muted small style={{ margin: '6px 0 0' }}>Trade-off: {p.tradeOff}</P> : null}
  </Card>
);

export const DiscoverPage: React.FC = () => {
  const nav = useNavigate();
  const provider = useQuery({ queryKey: ['provider'], queryFn: async () => (await api.get('/discovery/provider')).data });
  const recent = useQuery({ queryKey: ['recentSearches'], queryFn: async () => (await api.get('/discovery/sessions/recent')).data });
  const [q, setQ] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [city, setCity] = useState<Suggestion | null>(null);
  const [date, setDate] = useState(today());
  const [time, setTime] = useState('20:00');
  const [party, setParty] = useState(2);
  const [budget, setBudget] = useState<number | null>(50);
  const [occasion, setOccasion] = useState<string | null>(null);
  const [openNow, setOpenNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code: string | null } | null>(null);
  const session = useRef(Math.random().toString(36).slice(2));

  const [lookup, setLookup] = useState<'idle' | 'loading' | 'none' | 'error'>('idle');
  useEffect(() => {
    if (city && q === `${city.name}, ${city.secondary}`) return;
    if (q.trim().length < 2) {
      setSuggestions([]);
      setLookup('idle');
      return;
    }
    setLookup('loading');
    let live = true;
    const t = window.setTimeout(() => {
      api
        .get('/discovery/cities', { params: { q: q.trim(), session: session.current } })
        .then((r) => {
          if (!live) return;
          const list: Suggestion[] = r.data.suggestions ?? [];
          setSuggestions(list);
          setLookup(list.length ? 'idle' : 'none');
        })
        .catch(() => {
          if (!live) return;
          setSuggestions([]);
          setLookup('error');
        });
    }, 220);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q, city]);

  const search = async () => {
    if (!city) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.post('/discovery/search', { cityId: city.id, date, time, partySize: party, budgetPerPerson: budget, occasion, openAtTime: openNow, sessionToken: session.current });
      nav(`/discover/s/${r.data.sessionId}`);
    } catch (e) {
      const p = problem(e);
      setError({ message: p.message, code: p.code });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page label="Discover">
      <Eyebrow>Eat out</Eyebrow>
      <H1>Where should we eat?</H1>
      {provider.data && !provider.data.available && <Notice tone="warn" title="Restaurant search is unavailable">No places provider is configured. Paliato does not invent restaurants.</Notice>}
      {provider.data?.isDemo && <div style={{ marginBottom: 10 }}><Notice tone="warn" title="Demo venues">Restaurants here are made up for testing and labelled “Demo”. Towns, ranking, filters and city boundaries are real.</Notice></div>}
      <Stack gap={14} style={{ marginTop: 8 }}>
        <Field label="City or town" htmlFor="city">
          <input
            id="city"
            role="combobox"
            aria-expanded={suggestions.length > 0}
            aria-controls="city-list"
            aria-autocomplete="list"
            autoComplete="off"
            value={q}
            onChange={(e) => { setQ(e.target.value); setCity(null); }}
            placeholder="Start typing, e.g. Monaco"
            style={inputStyle}
          />
        </Field>
        {!city && lookup === 'loading' && suggestions.length === 0 && <P muted small style={{ margin: '-6px 0 0' }}>Looking up places…</P>}
        {!city && lookup === 'none' && <P muted small style={{ margin: '-6px 0 0' }}>No town or city matches “{q.trim()}”. Check the spelling, or try the nearest larger town.</P>}
        {!city && lookup === 'error' && <Notice tone="error">City search is not responding. Check your connection and try again.</Notice>}
        {suggestions.length > 0 && !city && (
          <ul id="city-list" role="listbox" style={{ listStyle: 'none', margin: '-8px 0 0', padding: 4, background: C.surface, border: `1px solid ${C.borderStrong}`, borderRadius: 12 }}>
            {suggestions.map((s) => (
              <li key={s.id} role="option" aria-selected={false}>
                <button type="button" onClick={() => { setCity(s); setQ(`${s.name}, ${s.secondary}`); setSuggestions([]); }} style={{ width: '100%', minHeight: 44, textAlign: 'left', background: 'none', border: 'none', color: C.ivory, fontFamily: F.body, fontSize: 15, padding: '8px 10px', cursor: 'pointer' }}>
                  {s.name} <span style={{ color: C.muted }}>· {s.secondary}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
          <Field label="Date" htmlFor="date"><input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} /></Field>
          <Field label="Time" htmlFor="time"><input id="time" type="time" value={time} onChange={(e) => setTime(e.target.value)} style={inputStyle} /></Field>
          <Field label="People" htmlFor="party"><input id="party" type="number" min={1} max={20} value={party} onChange={(e) => setParty(Math.max(1, Number(e.target.value) || 1))} style={inputStyle} /></Field>
          <Field label="Budget per person (€)" htmlFor="budget"><input id="budget" type="number" min={0} value={budget ?? ''} onChange={(e) => setBudget(e.target.value ? Number(e.target.value) : null)} style={inputStyle} placeholder="Any" /></Field>
        </div>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend style={{ fontFamily: F.body, color: C.text2, fontSize: 13, marginBottom: 6 }}>Occasion (optional)</legend>
          <Row role="radiogroup">{OCCASIONS.map(([v, l]) => <Chip key={v} role="radio" selected={occasion === v} onClick={() => setOccasion(occasion === v ? null : v)}>{l}</Chip>)}</Row>
        </fieldset>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontFamily: F.body, color: C.text2 }}>
          <input type="checkbox" checked={openNow} onChange={(e) => setOpenNow(e.target.checked)} style={{ width: 20, height: 20, accentColor: C.bronze }} />
          Only places open at that time
        </label>
        {error && <Notice tone={error.code === 'limit_city' ? 'warn' : 'error'} action={error.code === 'limit_city' ? <LinkButton to="/profile/subscription" variant="secondary">See Reserve</LinkButton> : undefined}>{error.message}</Notice>}
        <Button full loading={busy} disabled={!city} onClick={search}>{city ? `Find places in ${city.name}` : 'Choose a city from the list'}</Button>
      </Stack>
      {recent.data?.sessions?.length ? (
        <>
          <Divider />
          <Eyebrow>Recent searches</Eyebrow>
          <Stack gap={4} style={{ marginTop: 6 }}>
            {recent.data.sessions.map((s: { id: string; city: string; count: number; createdAt: string }) => (
              <Link key={s.id} to={`/discover/s/${s.id}`} style={{ color: C.text2, fontFamily: F.body, fontSize: 14, minHeight: 32 }}>{s.city} · {s.count} places · {new Date(s.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</Link>
            ))}
          </Stack>
        </>
      ) : null}
    </Page>
  );
};

export const DiscoverResultsPage: React.FC = () => {
  const { sessionId } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery<SessionView>({ queryKey: ['session', sessionId], queryFn: async () => (await api.get(`/discovery/sessions/${sessionId}`)).data });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code: string | null } | null>(null);
  if (q.isLoading) return <Loading label="Finding places" />;
  if (q.isError || !q.data) return <Page><BackLink to="/discover" /><Notice tone="error">This search was not found.</Notice></Page>;
  const s = q.data;

  const different = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/discovery/sessions/${s.sessionId}/different`);
      qc.setQueryData(['session', sessionId], r.data);
      window.scrollTo({ top: 0 });
    } finally {
      setBusy(false);
    }
  };
  const widen = async (ids: string[]) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post('/discovery/search', { cityId: s.city.id, ...s.params, includeNeighbours: [...s.params.includeNeighbours, ...ids] });
      nav(`/discover/s/${r.data.sessionId}`);
    } catch (e) {
      const p = problem(e);
      setError({ message: p.message, code: p.code });
    } finally {
      setBusy(false);
    }
  };
  const ex = s.excluded;
  return (
    <Page label={`Places in ${s.city.name}`}>
      <BackLink to="/discover" label="New search" />
      <Eyebrow>{s.params.partySize} {s.params.partySize === 1 ? 'person' : 'people'} · {s.params.time} · {s.params.budgetPerPerson ? `≤ €${s.params.budgetPerPerson} pp` : 'any budget'}</Eyebrow>
      <H1>{s.city.label}</H1>
      {s.provider.isDemo && <div style={{ marginBottom: 10 }}><Notice tone="warn" title="Demo venues">{s.provider.note}</Notice></div>}
      {s.shortfall && (
        <div style={{ marginBottom: 12 }}>
          <Notice
            tone="info"
            title="A smaller pool than we like"
            action={s.shortfall.neighbours.length ? <Row>{s.shortfall.neighbours.map((n) => <Button key={n.id} variant="secondary" loading={busy} onClick={() => widen([n.id])}>Include {n.name}</Button>)}{s.shortfall.neighbours.length > 1 && <Button variant="ghost" onClick={() => widen(s.shortfall!.neighbours.map((n) => n.id))}>Include both</Button>}</Row> : undefined}
          >
            {s.shortfall.message}
            {s.shortfall.neighbours.length ? ' You can choose to include places nearby; they will be marked.' : ''}
          </Notice>
        </div>
      )}
      {error && <div style={{ marginBottom: 10 }}><Notice tone={error.code === 'limit_city' ? 'warn' : 'error'}>{error.message}</Notice></div>}
      {s.results.length === 0 ? (
        <Notice tone="info" title={s.exhausted ? 'That is everyone' : 'No places matched'}>{s.message ?? 'Nothing verified matched this search. Try another time, or turn off “only open at that time”.'}</Notice>
      ) : (
        <Stack gap={12}>
          {s.results.map((p, i) => <PlaceCardView key={p.id} p={p} time={s.params.time} rank={s.page === 1 ? i : undefined} onOpen={() => nav(`/place/${p.id}?time=${s.params.time}&date=${s.params.date}`)} />)}
        </Stack>
      )}
      <Row style={{ marginTop: 16 }}>
        <Button variant="secondary" loading={busy} disabled={s.remaining === 0} onClick={different}>{s.remaining === 0 ? 'No more places' : 'Show me different restaurants'}</Button>
      </Row>
      <P muted small style={{ marginTop: 12 }}>
        {s.validCount} {s.provider?.isDemo ? 'demo' : 'verified'} place{s.validCount === 1 ? '' : 's'}. Left out: {ex.closedPermanently} permanently closed, {ex.closedTemporarily} temporarily closed, {ex.closedAtTime} closed at {s.params.time}, {ex.outside} outside {s.city.name}.
      </P>
    </Page>
  );
};

interface Guidance {
  mode: 'menu' | 'look-for';
  menuSource: string | null;
  onTheMenu: { name: string; description?: string; fit: string; reasons: string[]; tradeOff: string | null }[];
  askFirst: { name: string; reason: string }[];
  lookFor: { text: string; because: string }[];
  questionsForServer: string[];
  dietaryNote: string | null;
}

export const PlacePage: React.FC = () => {
  const { placeId } = useParams();
  const qc = useQueryClient();
  const search = new URLSearchParams(window.location.search);
  const q = useQuery<{ place: PlaceCard & Record<string, any>; guidance: Guidance }>({ queryKey: ['place', placeId], queryFn: async () => (await api.get(`/places/${placeId}`, { params: { time: search.get('time') ?? undefined, date: search.get('date') ?? undefined } })).data });
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const going = useQuery<{ going: boolean }>({ queryKey: ['going', placeId], queryFn: async () => (await api.get(`/checkins/going/${placeId}`)).data });
  if (q.isLoading) return <Loading label="Opening place" />;
  if (q.isError || !q.data) return <Page><BackLink /><Notice tone="error">Place not found.</Notice></Page>;
  const { place: p, guidance: g } = q.data;
  const time = search.get('time') ?? '20:00';

  const toggleSave = async () => {
    try {
      if (p.saved) await api.delete(`/favorites/item/place/${p.id}`);
      else await api.post('/favorites', { itemType: 'place', itemId: p.id });
      qc.invalidateQueries({ queryKey: ['place', placeId] });
      qc.invalidateQueries({ queryKey: ['saved'] });
      setMsg({ tone: 'ok', text: p.saved ? 'Removed from Saved.' : 'Saved.' });
    } catch (e) {
      const pr = problem(e);
      setMsg({ tone: pr.code === 'limit_favourites' ? 'warn' : 'error', text: pr.message });
    }
  };
  const evt = (kind: string) => api.post(`/places/${p.id}/events`, { kind }).catch(() => {});
  const toggleGoing = async () => {
    try {
      if (going.data?.going) {
        await api.delete(`/checkins/going/${p.id}`);
        setMsg({ tone: 'ok', text: 'Plans changed. We won’t ask about this one.' });
      } else {
        await api.post('/checkins/going', { placeId: p.id, date: search.get('date'), time: search.get('time') });
        track('going_here');
        setMsg({ tone: 'ok', text: 'Enjoy! We’ll ask how it went afterwards, so Paliato can learn what you like.' });
      }
      qc.invalidateQueries({ queryKey: ['going', placeId] });
    } catch (e) {
      setMsg({ tone: 'error', text: problem(e).message });
    }
  };

  return (
    <Page label={p.name}>
      <BackLink />
      <Row style={{ marginTop: 4 }}>
        {p.isDemo && <DemoBadge />}
        <FitBadge fit={p.fit} confidence={p.confidence} />
      </Row>
      <H1>{p.name}</H1>
      <P muted>{[p.cuisineLabel, p.priceLabel, p.address].filter(Boolean).join(' · ')}</P>
      {p.closedPermanently && <Notice tone="error" title="Permanently closed">This place has closed. It stays in your Saved list so you know.</Notice>}
      <Row style={{ marginTop: 8 }}>
        <Pill>{statusText(p.openStatus, time)}</Pill>
        {p.rating !== null ? <Pill>{p.rating.toFixed(1)} ★ ({p.ratingCount ?? 0} reviews)</Pill> : null}
      </Row>

      <Card style={{ marginTop: 14 }}>
        <Eyebrow color={C.bronze}>Why it fits you</Eyebrow>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontFamily: F.body, fontSize: 15, color: C.text2, lineHeight: 1.6 }}>{p.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>
        {p.tradeOff ? <P muted small style={{ margin: '6px 0 0' }}>Trade-off: {p.tradeOff}</P> : null}
      </Card>

      <Row style={{ marginTop: 14 }}>
        {p.directionsUrl ? <LinkButton href={p.directionsUrl} onClick={() => { evt('directions'); track('directions_requested'); }}>Directions</LinkButton> : null}
        {p.reservationUrl ? <LinkButton href={p.reservationUrl} variant="secondary" onClick={() => evt('reservation')}>Reserve a table</LinkButton> : null}
        {p.phone ? <LinkButton href={`tel:${p.phone}`} variant="secondary">Call</LinkButton> : null}
        <Button variant={going.data?.going ? 'secondary' : 'primary'} onClick={toggleGoing}>{going.data?.going ? 'Going ✓' : 'Going here'}</Button>
        <Button variant="secondary" onClick={toggleSave}>{p.saved ? 'Saved ✓' : 'Save'}</Button>
        <Button variant="secondary" onClick={() => { evt('visited'); setLogOpen(true); }}>I ate here</Button>
      </Row>
      {!p.directionsUrl && p.isDemo ? <P muted small style={{ marginTop: 8 }}>Directions appear for real places. This one is a demo.</P> : null}
      {msg && <div style={{ marginTop: 10 }}><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      {g.dietaryNote && <div style={{ marginTop: 14 }}><Notice tone="warn" title="Your boundaries">{g.dietaryNote}</Notice></div>}

      {g.mode === 'menu' ? (
        <section style={{ marginTop: 16 }} aria-labelledby="menu-h">
          <H2 id="menu-h">On the menu</H2>
          <P muted small>Source: {g.menuSource}</P>
          <Stack gap={10}>
            {g.onTheMenu.map((d) => (
              <Card key={d.name} as="article" label={d.name}>
                <Row style={{ justifyContent: 'space-between' }} wrap={false}><div style={{ fontFamily: F.display, fontSize: 20, color: C.ivory }}>{d.name}</div><FitBadge fit={d.fit} /></Row>
                {d.description ? <P muted small>{d.description}</P> : null}
                <P small style={{ margin: 0 }}>{d.reasons.join(' ')}</P>
              </Card>
            ))}
          </Stack>
          {g.askFirst.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <Notice tone="warn" title="Ask before ordering">{g.askFirst.map((a) => <div key={a.name}><b>{a.name}</b>: {a.reason}</div>)}</Notice>
            </div>
          )}
        </section>
      ) : (
        <section style={{ marginTop: 16 }} aria-labelledby="look-h">
          <H2 id="look-h">What to look for</H2>
          <P muted small>We do not have a menu we can trust for this place, so here is what to look for based on your taste.</P>
          <ul style={{ fontFamily: F.body, fontSize: 15, color: C.text2, lineHeight: 1.6, paddingLeft: 18 }}>
            {g.lookFor.map((l) => <li key={l.text}>{l.text} <span style={{ color: C.muted }}>({l.because})</span></li>)}
          </ul>
        </section>
      )}
      {g.questionsForServer.length > 0 && (
        <section style={{ marginTop: 12 }}>
          <H2 style={{ fontSize: 20 }}>Ask your server</H2>
          <ul style={{ fontFamily: F.body, fontSize: 15, color: C.text2, lineHeight: 1.6, paddingLeft: 18 }}>{g.questionsForServer.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      )}
      {p.hours?.length ? (<><Divider /><Eyebrow>Hours ({p.timeZone})</Eyebrow>{p.hours.map((h: string) => <P key={h} small style={{ margin: 0 }}>{h}</P>)}</>) : null}
      <P muted small style={{ marginTop: 12 }}>{p.attribution} · Checked {new Date(p.fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</P>
      <LogMealSheet open={logOpen} onClose={() => setLogOpen(false)} onLogged={() => qc.invalidateQueries({ queryKey: ['going', placeId] })} target={{ kind: 'ordered', placeId: p.id, name: p.name }} />
    </Page>
  );
};
