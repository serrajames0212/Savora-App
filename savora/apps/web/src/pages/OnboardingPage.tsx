import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ALLERGY_CHOICES, CONTRASTS, CUISINE_CHOICES, DIETARY_CHOICES, EMPTY_ANSWERS, FOOD_ITEMS, onboardingIsSufficient,
  type ContrastAnswer, type FoodReaction, type OnboardingAnswers, type StyleAnswers, type TasteProfileView,
} from '@paliato/shared-types';
import api, { problem, track } from '../lib/api';
import { useUserStore } from '../stores/useUserStore';
import { Button, C, Chip, Eyebrow, F, Field, H1, H2, inputStyle, Loading, Notice, P, Page, Row, Stack } from '../ui/kit';
import { FlavorCard, IdentityCard } from '../ui/Genome';

const label = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const REACTIONS: { v: FoodReaction; l: string }[] = [
  { v: 'love', l: 'Love' }, { v: 'like', l: 'Like' }, { v: 'meh', l: 'Meh' }, { v: 'dislike', l: 'Dislike' }, { v: 'untried', l: 'Not tried' },
];
const STEPS = ['Boundaries', 'Foods', 'Contrasts', 'Cuisines', 'How you eat', 'Cooking'];

const OptionGroup: React.FC<{ legend: string; options: { v: string; l: string }[]; value: string | null | undefined; onChange: (v: string) => void }> = ({ legend, options, value, onChange }) => (
  <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
    <legend style={{ fontFamily: F.body, fontSize: 15, color: C.ivory, marginBottom: 8 }}>{legend}</legend>
    <Row role="radiogroup">
      {options.map((o) => (
        <Chip key={o.v} role="radio" selected={value === o.v} onClick={() => onChange(o.v)}>{o.l}</Chip>
      ))}
    </Row>
  </fieldset>
);

const OnboardingPage: React.FC = () => {
  const nav = useNavigate();
  const { isAuthenticated, onboardingComplete, setOnboardingComplete } = useUserStore();
  const [answers, setAnswers] = useState<OnboardingAnswers>(EMPTY_ANSWERS);
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState<TasteProfileView | null>(null);
  const [dislikeText, setDislikeText] = useState('');
  const saveTimer = useRef<number | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    api
      .get('/taste/onboarding')
      .then((r) => {
        if (r.data.answers) {
          setAnswers({ ...EMPTY_ANSWERS, ...r.data.answers });
          setDislikeText((r.data.answers.dislikes ?? []).join(', '));
          setStep(Math.min(r.data.step ?? 0, STEPS.length - 1));
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [isAuthenticated]);

  // Server-side progress: save shortly after every change so another device can resume.
  useEffect(() => {
    if (!loaded || reveal) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      api.put('/taste/onboarding', { step, answers }).catch(() => {});
    }, 500);
  }, [answers, step, loaded, reveal]);

  useEffect(() => {
    topRef.current?.focus();
  }, [step]);

  if (!isAuthenticated) return <Navigate to="/" replace />;
  if (onboardingComplete && !reveal) return <Navigate to="/home" replace />;
  if (!loaded) return <Loading label="Loading your answers" />;

  const set = (patch: Partial<OnboardingAnswers>) => setAnswers((a) => ({ ...a, ...patch }));
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const reacted = Object.values(answers.foods).filter((r) => r !== 'untried').length;

  const canNext = (): string | null => {
    if (step === 0) {
      if (!answers.allergiesNone && !answers.allergies.length) return 'Choose your allergies, or confirm you have none.';
      if (!answers.dietaryNone && !answers.dietary.length) return 'Choose how you eat, or confirm there are no restrictions.';
    }
    if (step === 1 && reacted < 5) return `React to at least 5 foods you know (${reacted} so far).`;
    return null;
  };

  const finish = async () => {
    setBusy(true);
    setError(null);
    const final = { ...answers, dislikes: dislikeText.split(',').map((s) => s.trim()).filter(Boolean) };
    const check = onboardingIsSufficient(final);
    if (!check.ok) {
      setBusy(false);
      setError('A few answers are still needed.');
      setStep(check.missing.includes('foods') ? 1 : 0);
      return;
    }
    try {
      const r = await api.post('/taste/onboarding/complete', { answers: final });
      // The server has marked onboarding complete; the local flag flips when
      // the person leaves the reveal, so the reveal is always shown.
      setReveal(r.data.profile);
    } catch (e) {
      setError(problem(e).message);
    } finally {
      setBusy(false);
    }
  };

  if (reveal) {
    return (
      <Page label="Your Taste Genome">
        <Eyebrow color={C.bronze}>Your Taste Genome</Eyebrow>
        <H1>Here is what we heard.</H1>
        <P muted>Built only from your answers. It will sharpen as you log meals, and you can correct it at any time.</P>
        <Stack gap={14} style={{ marginTop: 12 }}>
          <IdentityCard profile={reveal} />
          {reveal.identity.why.length > 0 && (
            <Stack gap={4}>
              <Eyebrow>Why</Eyebrow>
              {reveal.identity.why.map((w) => <P key={w} small style={{ margin: 0 }}>• {w}</P>)}
            </Stack>
          )}
          <FlavorCard profile={reveal} />
          <Row>
            <Button onClick={() => { api.post('/taste/confirm').catch(() => {}); track('first_useful_choice', { from: 'reveal' }); setOnboardingComplete(true); nav('/home', { replace: true }); }}>That sounds right</Button>
            <Button variant="secondary" onClick={() => { setOnboardingComplete(true); nav('/genome/flavor', { replace: true }); }}>Doesn’t sound like me</Button>
          </Row>
        </Stack>
      </Page>
    );
  }

  const blocking = canNext();
  return (
    <Page label="Build your Taste Genome">
      <div ref={topRef} tabIndex={-1} style={{ outline: 'none' }}>
        <Eyebrow>Step {step + 1} of {STEPS.length} · {STEPS[step]}</Eyebrow>
        <div role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1} style={{ height: 3, background: C.border, borderRadius: 3, margin: '10px 0 16px' }}>
          <div style={{ width: `${((step + 1) / STEPS.length) * 100}%`, height: 3, background: C.bronze, borderRadius: 3 }} />
        </div>
      </div>

      {step === 0 && (
        <Stack gap={18}>
          <div>
            <H1>First, your boundaries.</H1>
            <P muted>These are never relaxed. Paliato will not suggest anything that conflicts with them, and will tell you when it cannot check.</P>
          </div>
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontFamily: F.body, color: C.ivory, fontSize: 15, marginBottom: 8 }}>Allergies and strict exclusions</legend>
            <Row>
              {ALLERGY_CHOICES.map((a) => (
                <Chip key={a} selected={answers.allergies.includes(a)} onClick={() => set({ allergies: toggle(answers.allergies, a), allergiesNone: false })}>{label(a)}</Chip>
              ))}
              <Chip selected={answers.allergiesNone} onClick={() => set({ allergiesNone: !answers.allergiesNone, allergies: [] })}>No allergies</Chip>
            </Row>
          </fieldset>
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontFamily: F.body, color: C.ivory, fontSize: 15, marginBottom: 8 }}>How you eat</legend>
            <Row>
              {DIETARY_CHOICES.map((d) => (
                <Chip key={d} selected={answers.dietary.includes(d)} onClick={() => set({ dietary: toggle(answers.dietary, d), dietaryNone: false })}>{label(d)}</Chip>
              ))}
              <Chip selected={answers.dietaryNone} onClick={() => set({ dietaryNone: !answers.dietaryNone, dietary: [] })}>No restrictions</Chip>
            </Row>
          </fieldset>
        </Stack>
      )}

      {step === 1 && (
        <Stack gap={14}>
          <div>
            <H1>Foods you know.</H1>
            <P muted>React to at least five. Choose “Not tried” for anything unfamiliar; it will not count against you.</P>
          </div>
          {FOOD_ITEMS.map((f) => (
            <fieldset key={f.id} style={{ border: `1px solid ${C.border}`, borderRadius: 14, padding: 12, margin: 0 }}>
              <legend style={{ fontFamily: F.body, color: C.ivory, fontSize: 15, padding: '0 4px' }}>
                {f.label}
                {f.hint ? <span style={{ color: C.muted, fontSize: 13 }}> · {f.hint}</span> : null}
              </legend>
              <div role="radiogroup" aria-label={f.label} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6 }}>
                {REACTIONS.map((r) => {
                  const on = answers.foods[f.id] === r.v;
                  return (
                    <button
                      key={r.v}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set({ foods: { ...answers.foods, [f.id]: r.v } })}
                      style={{ minHeight: 44, padding: '6px 2px', borderRadius: 999, fontFamily: F.body, fontSize: 13, lineHeight: 1.1, cursor: 'pointer', color: on ? C.ivory : C.text2, background: on ? 'rgba(201,169,110,0.16)' : 'transparent', border: `1px solid ${on ? C.bronze : C.borderStrong}` }}
                    >
                      {r.l}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </Stack>
      )}

      {step === 2 && (
        <Stack gap={14}>
          <div>
            <H1>A few contrasts.</H1>
            <P muted>Quick instincts are best. “Both” and “Depends” are real answers.</P>
          </div>
          {CONTRASTS.map((c) => (
            <OptionGroup
              key={c.id}
              legend={c.question}
              value={answers.contrasts[c.id]}
              onChange={(v) => set({ contrasts: { ...answers.contrasts, [c.id]: v as ContrastAnswer } })}
              options={[{ v: 'a', l: c.a.label }, { v: 'b', l: c.b.label }, { v: 'both', l: 'Both' }, { v: 'depends', l: 'Depends' }, { v: 'untried', l: 'Not sure' }]}
            />
          ))}
        </Stack>
      )}

      {step === 3 && (
        <Stack gap={18}>
          <div>
            <H1>Cuisines.</H1>
            <P muted>What you love, and what you would like to try. Skip either if nothing fits.</P>
          </div>
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontFamily: F.body, color: C.ivory, fontSize: 15, marginBottom: 8 }}>Love</legend>
            <Row>
              {CUISINE_CHOICES.map((c) => (
                <Chip key={c.slug} selected={answers.cuisinesLoved.includes(c.slug)} onClick={() => set({ cuisinesLoved: toggle(answers.cuisinesLoved, c.slug), cuisinesCurious: answers.cuisinesCurious.filter((x) => x !== c.slug) })}>{c.label}</Chip>
              ))}
            </Row>
          </fieldset>
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontFamily: F.body, color: C.ivory, fontSize: 15, marginBottom: 8 }}>Curious about</legend>
            <Row>
              {CUISINE_CHOICES.filter((c) => !answers.cuisinesLoved.includes(c.slug)).map((c) => (
                <Chip key={c.slug} selected={answers.cuisinesCurious.includes(c.slug)} onClick={() => set({ cuisinesCurious: toggle(answers.cuisinesCurious, c.slug) })}>{c.label}</Chip>
              ))}
            </Row>
          </fieldset>
          <Field label="Ingredients you would rather avoid (not allergies)" htmlFor="dislikes" hint="Separate with commas, for example: coriander, olives. Paliato avoids these where it can.">
            <input id="dislikes" value={dislikeText} onChange={(e) => setDislikeText(e.target.value)} style={inputStyle} />
          </Field>
        </Stack>
      )}

      {step === 4 && (
        <Stack gap={16}>
          <H1>How you like to eat.</H1>
          {(
            [
              ['adventurousness', 'Ordering at a new place, you…', [['familiar', 'Pick what I know I like'], ['one-new-thing', 'Want one new idea'], ['adventurous', 'Order the thing I have never heard of']]],
              ['refinement', 'Your kind of place', [['rustic', 'Simple and casual'], ['both', 'Either'], ['refined', 'Polished and formal']]],
              ['complexity', 'On the plate', [['simple', 'A few things done well'], ['balanced', 'Somewhere between'], ['layered', 'Layered and complex']]],
              ['social', 'Usually you eat', [['solo', 'Alone'], ['small', 'With one or two'], ['big', 'With a group']]],
              ['ritual', 'Meals are…', [['ritual', 'A ritual'], ['both', 'Both'], ['spontaneous', 'Spontaneous']]],
              ['pace', 'Pace', [['quick', 'Quick'], ['lingering', 'Long and lingering']]],
            ] as [keyof StyleAnswers, string, [string, string][]][]
          ).map(([k, legend, opts]) => (
            <OptionGroup key={k} legend={legend} value={answers.style[k] as string | undefined} onChange={(v) => set({ style: { ...answers.style, [k]: v } })} options={opts.map(([v, l]) => ({ v, l }))} />
          ))}
        </Stack>
      )}

      {step === 5 && (
        <Stack gap={16}>
          <H1>In your kitchen.</H1>
          <OptionGroup
            legend="Cooking confidence"
            value={answers.cooking.confidence}
            onChange={(v) => set({ cooking: { ...answers.cooking, confidence: v as OnboardingAnswers['cooking']['confidence'] } })}
            options={[{ v: 'beginner', l: 'Just starting' }, { v: 'comfortable', l: 'Comfortable' }, { v: 'confident', l: 'Confident' }, { v: 'expert', l: 'Very experienced' }]}
          />
          <OptionGroup
            legend="Time on a weeknight"
            value={answers.cooking.weeknightMinutes ? String(answers.cooking.weeknightMinutes) : null}
            onChange={(v) => set({ cooking: { ...answers.cooking, weeknightMinutes: Number(v) } })}
            options={[{ v: '15', l: '15 min' }, { v: '25', l: '25 min' }, { v: '40', l: '40 min' }, { v: '60', l: 'An hour or more' }]}
          />
          <H2 style={{ fontSize: 20, marginTop: 8 }}>Ready</H2>
          <P muted>We will build your Culinary Identity and a 12-part Flavour Genome from these answers. Nothing is guessed by a model.</P>
        </Stack>
      )}

      <div style={{ position: 'sticky', bottom: 0, background: `linear-gradient(transparent, ${C.bg} 30%)`, paddingTop: 24, paddingBottom: 12, marginTop: 16 }}>
        {error && <div style={{ marginBottom: 10 }}><Notice tone="error">{error}</Notice></div>}
        {blocking && step < STEPS.length - 1 ? <P muted small style={{ marginBottom: 8 }}>{blocking}</P> : null}
        <Row wrap={false} gap={10}>
          {step > 0 && <Button variant="secondary" onClick={() => setStep(step - 1)}>Back</Button>}
          {step < STEPS.length - 1 ? (
            <Button full disabled={!!blocking} onClick={() => { setError(null); setStep(step + 1); }}>Continue</Button>
          ) : (
            <Button full loading={busy} onClick={finish}>Build my Taste Genome</Button>
          )}
        </Row>
      </div>
    </Page>
  );
};

export default OnboardingPage;
