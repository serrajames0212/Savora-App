import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { newKey, problem, track } from '../lib/api';
import { BackLink, Button, C, Card, Chip, Divider, Eyebrow, F, Field, FitBadge, H1, H2, inputStyle, Loading, Notice, P, Page, Pill, Row, Sheet, Stack, LinkButton } from '../ui/kit';
import { MOODS, fmtIngredient, scaleQty, type RecipeView } from './cookShared';
import { LogMealSheet } from './LogMeal';

interface GenError { message: string; code: string | null; suggestions?: string[] }

function useGenerate() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GenError | null>(null);
  const run = async (path: string, body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post(path, { ...body, requestKey: newKey() });
      qc.invalidateQueries({ queryKey: ['plans'] });
      qc.invalidateQueries({ queryKey: ['home'] });
      nav(`/recipe/${r.data.recipe.id}`);
    } catch (e) {
      const p = problem(e);
      setError({ message: p.message, code: p.code, suggestions: (p.data.suggestions as string[]) ?? [] });
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error };
}

const GenErrorNotice: React.FC<{ error: GenError }> = ({ error }) => (
  <Notice
    tone={error.code?.startsWith('limit') ? 'warn' : 'error'}
    title={error.code?.startsWith('limit') ? 'Daily limit reached' : 'No recipe this time'}
    action={error.code?.startsWith('limit') ? <LinkButton to="/profile/subscription" variant="secondary">See Reserve</LinkButton> : undefined}
  >
    {error.message}
    {error.suggestions?.length ? <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{error.suggestions.map((s) => <li key={s}>{s}</li>)}</ul> : null}
  </Notice>
);

const Allowance: React.FC = () => {
  const q = useQuery({ queryKey: ['plans'], queryFn: async () => (await api.get('/subscription/plans')).data });
  if (!q.data || q.data.usage.recipe.limit === null) return null;
  const left = Math.max(0, q.data.usage.recipe.limit - q.data.usage.recipe.used);
  return <P muted small>{left} of {q.data.usage.recipe.limit} recipe generations left today (shared with Fridge). Reopening saved recipes is always free.</P>;
};

export const CookPage: React.FC = () => {
  const [params] = useSearchParams();
  const [mood, setMood] = useState<string>(params.get('mood') ?? '');
  const [servings, setServings] = useState(2);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [craving, setCraving] = useState('');
  const g = useGenerate();
  return (
    <Page label="Cook">
      <Eyebrow>Cook</Eyebrow>
      <H1>Tonight feels like…</H1>
      <Stack gap={16} style={{ marginTop: 8 }}>
        <div role="radiogroup" aria-label="Mood" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
          {MOODS.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mood === m.id} onClick={() => setMood(m.id)} style={{ minHeight: 72, textAlign: 'left', background: mood === m.id ? 'rgba(201,169,110,0.14)' : C.elevated, border: `1px solid ${mood === m.id ? C.bronze : C.border}`, borderRadius: 14, padding: 12, color: C.ivory, cursor: 'pointer' }}>
              <div style={{ fontFamily: F.display, fontSize: 20 }}>{m.label}</div>
              <div style={{ fontFamily: F.body, fontSize: 12, color: C.muted }}>{m.line}</div>
            </button>
          ))}
        </div>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend style={{ fontFamily: F.body, color: C.text2, fontSize: 13, marginBottom: 6 }}>Servings</legend>
          <Row role="radiogroup">{[1, 2, 3, 4, 6].map((n) => <Chip key={n} role="radio" selected={servings === n} onClick={() => setServings(n)}>{n}</Chip>)}</Row>
        </fieldset>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend style={{ fontFamily: F.body, color: C.text2, fontSize: 13, marginBottom: 6 }}>Time</legend>
          <Row role="radiogroup">{[[null, 'Any'], [20, '20 min'], [25, '25 min'], [40, '40 min'], [60, '1 hour']].map(([v, l]) => <Chip key={String(v)} role="radio" selected={minutes === v} onClick={() => setMinutes(v as number | null)}>{l as string}</Chip>)}</Row>
        </fieldset>
        <Field label="Craving anything? (optional)" htmlFor="craving" hint="For example: something with lemon, or a noodle soup.">
          <input id="craving" value={craving} onChange={(e) => setCraving(e.target.value)} style={inputStyle} maxLength={120} />
        </Field>
        {g.error && <GenErrorNotice error={g.error} />}
        <Button full loading={g.busy} disabled={!mood} onClick={() => g.run('/recipe/generate', { mood, servings, maxMinutes: minutes, craving: craving || null })}>
          {mood ? `Cook something ${MOODS.find((m) => m.id === mood)?.label.toLowerCase()}` : 'Choose a mood first'}
        </Button>
        <Allowance />
        <Row>
          <Link to="/fridge" style={{ color: C.bronze, fontFamily: F.body, fontSize: 14 }}>Cook from what you have →</Link>
          <Link to="/saved?type=recipe" style={{ color: C.bronze, fontFamily: F.body, fontSize: 14 }}>Saved recipes →</Link>
        </Row>
      </Stack>
    </Page>
  );
};

const FRIDGE_KEY = 'paliato-fridge';

export const FridgePage: React.FC = () => {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(FRIDGE_KEY) ?? '[]') as string[]; } catch { return []; } })();
  const [items, setItems] = useState<string[]>(saved);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'only' | 'extras'>('only');
  const [servings, setServings] = useState(2);
  const [minutes, setMinutes] = useState<number | null>(25);
  const g = useGenerate();
  useEffect(() => {
    localStorage.setItem(FRIDGE_KEY, JSON.stringify(items));
  }, [items]);
  const add = () => {
    const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) setItems((x) => [...x, ...parts.filter((p) => !x.some((y) => y.toLowerCase() === p.toLowerCase()))]);
    setText('');
  };
  return (
    <Page label="Fridge">
      <BackLink to="/cook" label="Cook" />
      <Eyebrow>Fridge</Eyebrow>
      <H1>What do you have?</H1>
      <P muted>Salt, black pepper and water are assumed. Everything else comes from your list.</P>
      <Stack gap={14} style={{ marginTop: 8 }}>
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <Field label="Add ingredients" htmlFor="ing" hint="Type one or several, separated by commas, then press Add.">
            <Row wrap={false}>
              <input id="ing" value={text} onChange={(e) => setText(e.target.value)} style={inputStyle} placeholder="courgettes, eggs, lemon" />
              <Button type="submit" variant="secondary">Add</Button>
            </Row>
          </Field>
        </form>
        {items.length > 0 ? (
          <Row>
            {items.map((i) => <Chip key={i} selected onClick={() => setItems(items.filter((x) => x !== i))} title={`Remove ${i}`}>{i} ×</Chip>)}
            <Button variant="ghost" onClick={() => setItems([])}>Clear</Button>
          </Row>
        ) : <P muted small>Nothing added yet.</P>}
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend style={{ fontFamily: F.body, color: C.text2, fontSize: 13, marginBottom: 6 }}>Rules</legend>
          <Row role="radiogroup">
            <Chip role="radio" selected={mode === 'only'} onClick={() => setMode('only')}>Only what I have</Chip>
            <Chip role="radio" selected={mode === 'extras'} onClick={() => setMode('extras')}>A few extras are fine</Chip>
          </Row>
        </fieldset>
        <Row>
          <span style={{ fontFamily: F.body, color: C.text2, fontSize: 13 }}>Servings</span>
          {[1, 2, 4].map((n) => <Chip key={n} role="radio" selected={servings === n} onClick={() => setServings(n)}>{n}</Chip>)}
          <span style={{ fontFamily: F.body, color: C.text2, fontSize: 13, marginLeft: 8 }}>Time</span>
          {[[25, '25 min'], [40, '40 min'], [null, 'Any']].map(([v, l]) => <Chip key={String(v)} role="radio" selected={minutes === v} onClick={() => setMinutes(v as number | null)}>{l as string}</Chip>)}
        </Row>
        {g.error && <GenErrorNotice error={g.error} />}
        <Button full loading={g.busy} disabled={!items.length} onClick={() => g.run('/recipe/fridge', { pantry: items.map((name) => ({ name })), pantryMode: mode, servings, maxMinutes: minutes })}>Find a recipe</Button>
        <Allowance />
      </Stack>
    </Page>
  );
};

export const RecipePage: React.FC = () => {
  const { recipeId } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery<{ recipe: RecipeView; progress: { step: number } | null }>({ queryKey: ['recipe', recipeId], queryFn: async () => (await api.get(`/recipe/${recipeId}`)).data });
  const [servings, setServings] = useState<number | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const [another, setAnother] = useState(false);
  const r = q.data?.recipe;
  const s = servings ?? r?.servings ?? 2;
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  useEffect(() => { if (r) setSelected(Object.fromEntries(r.ingredients.map((i) => [i.name, !i.optional && !['salt', 'black pepper', 'water'].includes(i.name.toLowerCase())]))); }, [r]);

  if (q.isLoading) return <Loading label="Opening recipe" />;
  if (q.isError || !r) return <Page><BackLink /><Notice tone="error" title="Recipe not found">This recipe is not in your account.</Notice></Page>;

  const toggleSave = async () => {
    try {
      if (r.saved) await api.delete(`/favorites/item/recipe/${r.id}`);
      else await api.post('/favorites', { itemType: 'recipe', itemId: r.id });
      qc.invalidateQueries({ queryKey: ['recipe', recipeId] });
      qc.invalidateQueries({ queryKey: ['saved'] });
      setMsg({ tone: 'ok', text: r.saved ? 'Removed from Saved.' : 'Saved. It will open exactly like this, even after you sign out.' });
    } catch (e) {
      const p = problem(e);
      setMsg({ tone: p.code === 'limit_favourites' ? 'warn' : 'error', text: p.message });
    }
  };
  const doAnother = async () => {
    setAnother(true);
    setMsg(null);
    try {
      const body: Record<string, unknown> = { requestKey: newKey(), servings: r.servings };
      if (r.source === 'fridge') {
        const items = JSON.parse(localStorage.getItem('paliato-fridge') ?? '[]') as string[];
        body.pantry = items.map((name) => ({ name }));
        body.pantryMode = r.pantry && r.pantry.coverage < 1 ? 'extras' : 'only';
      }
      const res = await api.post(`/recipe/${r.id}/another`, body);
      qc.invalidateQueries({ queryKey: ['plans'] });
      nav(`/recipe/${res.data.recipe.id}`);
    } catch (e) {
      const p = problem(e);
      setMsg({ tone: p.code?.startsWith('limit') ? 'warn' : 'error', text: [p.message, ...((p.data.suggestions as string[]) ?? [])].join(' ') });
    } finally {
      setAnother(false);
    }
  };
  const addToList = async () => {
    try {
      const res = await api.post('/shopping/from-recipe', { recipeId: r.id, servings: s, selected: Object.entries(selected).filter(([, v]) => v).map(([k]) => k), requestKey: `${r.id}:${s}:${Object.values(selected).join('')}` });
      setShopOpen(false);
      setMsg({ tone: 'ok', text: res.data.repeated ? 'Already on your list.' : `Added ${res.data.added} item${res.data.added === 1 ? '' : 's'}${res.data.merged ? `, combined ${res.data.merged}` : ''}.` });
    } catch (e) {
      setMsg({ tone: 'error', text: problem(e).message });
    }
  };

  return (
    <Page label={r.title}>
      <BackLink />
      <Row style={{ marginTop: 4 }}>
        <Eyebrow>{r.cuisineInspiration} · {MOODS.find((m) => m.id === r.mood)?.label ?? r.mood} · {r.cookingTime.total} min</Eyebrow>
        {r.rank ? <FitBadge fit={r.rank.fit} confidence={r.rank.confidence} /> : null}
      </Row>
      <H1>{r.title}</H1>
      <P>{r.description}</P>
      {r.whyThisFits ? <Card style={{ marginTop: 10 }}><Eyebrow color={C.bronze}>Why this fits you</Eyebrow><P style={{ margin: '6px 0 0' }}>{r.whyThisFits}</P>{r.rank?.tradeOff ? <P muted small style={{ margin: '6px 0 0' }}>Trade-off: {r.rank.tradeOff}</P> : null}</Card> : null}
      <Row style={{ marginTop: 12 }}>
        <Pill>{r.provider === 'paliato-library' ? 'Paliato kitchen library' : 'Written for you'}</Pill>
        {r.origin ? <Pill>{r.origin === 'traditional' ? 'Traditional' : r.origin === 'adaptation' ? 'Adapted' : 'Original'}{r.inspiration ? ` · ${r.inspiration}` : ''}</Pill> : null}
        <Pill>{r.difficulty} effort</Pill>
        <Pill>Prep {r.cookingTime.prep} · Cook {r.cookingTime.cook}</Pill>
      </Row>
      <Row style={{ marginTop: 14 }}>
        <LinkButton to={`/recipe/${r.id}/cook`}>Start Cook Mode</LinkButton>
        <Button variant="secondary" onClick={toggleSave}>{r.saved ? 'Saved ✓' : 'Save'}</Button>
        <Button variant="secondary" onClick={() => setShopOpen(true)}>Shopping list</Button>
        <Button variant="secondary" onClick={() => setLogOpen(true)}>I cooked this</Button>
        <Button variant="ghost" loading={another} onClick={doAnother}>Generate another</Button>
      </Row>
      {msg && <div style={{ marginTop: 10 }}><Notice tone={msg.tone}>{msg.text}{msg.tone === 'warn' ? <> <Link to="/profile/subscription" style={{ color: C.bronze }}>See Reserve</Link></> : null}</Notice></div>}

      <Divider />
      <Row style={{ justifyContent: 'space-between' }}>
        <H2 style={{ margin: 0 }}>Ingredients</H2>
        <Row role="radiogroup" aria-label="Servings">
          {[1, 2, 4, 6].map((n) => <Chip key={n} role="radio" selected={s === n} onClick={() => setServings(n)}>{n} {n === 1 ? 'serving' : 'servings'}</Chip>)}
        </Row>
      </Row>
      <ul style={{ fontFamily: F.body, color: C.text2, fontSize: 15, lineHeight: 1.7, paddingLeft: 18 }}>
        {r.ingredients.map((i) => <li key={i.name}>{fmtIngredient(i, r.servings, s)}{i.optional ? <span style={{ color: C.muted }}> (optional)</span> : null}</li>)}
      </ul>
      {r.pantry ? (
        <Card style={{ margin: '8px 0' }} label="From your kitchen">
          <Eyebrow>From your kitchen</Eyebrow>
          {r.pantry.have.length ? <P small style={{ margin: '6px 0 0' }}>You have: {r.pantry.have.join(', ')}</P> : null}
          {r.pantry.missingEssential.length ? <P small style={{ margin: '4px 0 0', color: C.bronze }}>To buy: {r.pantry.missingEssential.join(', ')}</P> : <P small style={{ margin: '4px 0 0' }}>Nothing to buy.</P>}
          {r.pantry.missingOptional.length ? <P muted small style={{ margin: '4px 0 0' }}>Optional, skip if you like: {r.pantry.missingOptional.join(', ')}</P> : null}
        </Card>
      ) : null}
      {r.equipment?.length ? <P muted small>You will need: {r.equipment.join(', ')}.</P> : null}

      <H2 style={{ marginTop: 16 }}>Method</H2>
      <ol style={{ fontFamily: F.body, color: C.text2, fontSize: 15, lineHeight: 1.6, paddingLeft: 20 }}>
        {r.steps.map((st) => (
          <li key={st.step} style={{ marginBottom: 10 }}>
            {st.instruction}
            {st.cue ? <div style={{ color: C.muted, fontSize: 13 }}>Look for: {st.cue}</div> : null}
          </li>
        ))}
      </ol>
      {r.substitutions?.length ? (<><H2>Swaps</H2>{r.substitutions.map((x) => <P key={x.original} small>{x.original} → {x.substitute}{x.note ? ` (${x.note})` : ''}</P>)}</>) : null}
      {r.platingSuggestion ? <P muted small>To serve: {r.platingSuggestion}</P> : null}
      {r.pairingSuggestion ? <P muted small>To drink: {r.pairingSuggestion}</P> : null}

      <Sheet open={shopOpen} onClose={() => setShopOpen(false)} title="Add to shopping list">
        <P muted small>For {s} servings. Untick anything you already have.</P>
        <Stack gap={4}>
          {r.ingredients.map((i) => (
            <label key={i.name} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontFamily: F.body, color: C.text2 }}>
              <input type="checkbox" checked={!!selected[i.name]} onChange={(e) => setSelected({ ...selected, [i.name]: e.target.checked })} style={{ width: 20, height: 20, accentColor: C.bronze }} />
              {i.name}{scaleQty(i.quantity, r.servings, s) !== null ? ` · ${scaleQty(i.quantity, r.servings, s)} ${i.unit !== 'whole' ? i.unit : ''}` : ''}
            </label>
          ))}
        </Stack>
        <Button full style={{ marginTop: 12 }} onClick={addToList}>Add selected</Button>
      </Sheet>
      <LogMealSheet open={logOpen} onClose={() => setLogOpen(false)} target={{ kind: 'cooked', recipeId: r.id, name: r.title }} />
    </Page>
  );
};

export const CookModePage: React.FC = () => {
  const { recipeId } = useParams();
  const nav = useNavigate();
  const q = useQuery<{ recipe: RecipeView; progress: { step: number } | null }>({ queryKey: ['recipe', recipeId], queryFn: async () => (await api.get(`/recipe/${recipeId}`)).data });
  const [step, setStep] = useState<number | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const r = q.data?.recipe;
  const current = step ?? q.data?.progress?.step ?? 0;
  const steps = useMemo(() => r?.steps ?? [], [r]);
  useEffect(() => {
    if (!r || step === null) return;
    api.put(`/recipe/${r.id}/progress`, { step }).catch(() => {});
  }, [step, r]);
  useEffect(() => { if (r && step === null) track('cooking_started'); }, [r, step]);

  if (q.isLoading) return <Loading label="Opening Cook Mode" />;
  if (!r) return <Page><BackLink /><Notice tone="error">Recipe not found.</Notice></Page>;
  const done = current >= steps.length;
  const st = steps[Math.min(current, steps.length - 1)];
  return (
    <Page label="Cook Mode">
      <Row style={{ justifyContent: 'space-between' }}>
        <BackLink to={`/recipe/${r.id}`} label="Recipe" />
        <Eyebrow>{done ? 'Finished' : `Step ${current + 1} of ${steps.length}`}</Eyebrow>
      </Row>
      <H2 style={{ marginTop: 8 }}>{r.title}</H2>
      {done ? (
        <Stack gap={12} style={{ marginTop: 20 }}>
          <div style={{ fontFamily: F.display, fontSize: 34, color: C.ivory }}>Enjoy it.</div>
          <P>When you have eaten, tell Paliato how it went. It takes a few seconds and it is how your profile learns.</P>
          <Button onClick={() => setLogOpen(true)}>Log this meal</Button>
          <Button variant="secondary" onClick={() => nav('/home')}>Later</Button>
        </Stack>
      ) : (
        <div aria-live="polite" style={{ marginTop: 20 }}>
          <div style={{ fontFamily: F.body, fontSize: 'clamp(20px, 5vw, 26px)', lineHeight: 1.5, color: C.ivory }}>{st.instruction}</div>
          {st.cue ? <P muted style={{ marginTop: 12 }}>Look for: {st.cue}</P> : null}
          {st.minutes ? <P muted small>About {st.minutes} min</P> : null}
        </div>
      )}
      <div style={{ position: 'sticky', bottom: 0, paddingTop: 20, paddingBottom: 12, background: `linear-gradient(transparent, ${C.bg} 30%)` }}>
        <Row wrap={false}>
          <Button variant="secondary" disabled={current === 0} onClick={() => setStep(Math.max(0, current - 1))}>Previous</Button>
          {!done && <Button full onClick={() => setStep(current + 1)}>{current + 1 === steps.length ? 'Finish' : 'Next step'}</Button>}
        </Row>
      </div>
      <LogMealSheet open={logOpen} onClose={() => setLogOpen(false)} target={{ kind: 'cooked', recipeId: r.id, name: r.title }} />
    </Page>
  );
};
