import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import api, { newKey, problem } from '../lib/api';
import { BackLink, Button, C, Chip, Eyebrow, F, Field, H1, inputStyle, Loading, Notice, P, Page, Row, Sheet, Stack, LinkButton } from '../ui/kit';

interface Change { id: string; text: string; direction: string; dimension: string }
interface EvidenceItem { id: string; text: string; direction: string }

const REACTIONS = [
  { v: 'loved', l: 'Loved it' },
  { v: 'liked', l: 'Liked it' },
  { v: 'ok', l: 'It was OK' },
  { v: 'disliked', l: 'Not for me' },
];

/** The one skippable follow-up, then a plain account of what changed, with undo. */
const FollowUp: React.FC<{ logId: string; question: string; onDone: () => void }> = ({ logId, question, onDone }) => {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ changes: Change[]; evidence: EvidenceItem[]; nothingLearned: string | null } | null>(null);
  const [undone, setUndone] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const send = async (skip: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post(`/meal-log/${logId}/feedback`, skip ? { skip: true } : { text });
      qc.invalidateQueries({ queryKey: ['home'] });
      qc.invalidateQueries({ queryKey: ['taste'] });
      if (skip) return onDone();
      setResult(r.data);
    } catch (e) {
      setError(problem(e).message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (id: string) => {
    await api.post(`/taste/evidence/${id}/${undone[id] ? 'restore' : 'revoke'}`).catch(() => {});
    setUndone({ ...undone, [id]: !undone[id] });
    qc.invalidateQueries({ queryKey: ['home'] });
    qc.invalidateQueries({ queryKey: ['taste'] });
  };

  if (result) {
    return (
      <Stack gap={10}>
        <Eyebrow color={C.bronze}>What Paliato noticed</Eyebrow>
        {result.nothingLearned ? <P>{result.nothingLearned}</P> : null}
        {result.evidence.map((e) => (
          <Row key={e.id} wrap={false} style={{ justifyContent: 'space-between' }}>
            <P style={{ margin: 0, textDecoration: undone[e.id] ? 'line-through' : 'none' }}>{e.direction === 'up' ? '↑' : e.direction === 'down' ? '↓' : '•'} {e.text}</P>
            <Button variant="ghost" onClick={() => toggle(e.id)}>{undone[e.id] ? 'Restore' : 'Undo'}</Button>
          </Row>
        ))}
        <P muted small>Your Flavour Genome moves slowly: one meal is a small step, and a pattern across meals shapes it more.</P>
        <Button onClick={onDone}>Done</Button>
      </Stack>
    );
  }
  return (
    <Stack gap={10}>
      <Field label={question} htmlFor="fb" hint="One sentence is plenty, for example: “loved the char but the sauce was too sweet”.">
        <textarea id="fb" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} style={{ ...inputStyle, resize: 'vertical' }} />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Row>
        <Button loading={busy} disabled={!text.trim()} onClick={() => send(false)}>Tell Paliato</Button>
        <Button variant="secondary" disabled={busy} onClick={() => send(true)}>Skip</Button>
      </Row>
    </Stack>
  );
};

const FOOD_TAGS: [string, string][] = [['too_salty', 'Too salty'], ['too_sweet', 'Too sweet'], ['too_spicy', 'Too spicy'], ['too_rich', 'Too rich'], ['not_spicy_enough', 'Wanted more heat'], ['loved_the_char', 'Loved the char'], ['fresh_and_bright', 'Fresh and bright']];
const EXPERIENCE_TAGS: [string, string][] = [['great_value', 'Great value'], ['too_expensive', 'Too expensive'], ['great_service', 'Great service'], ['slow_service', 'Slow service'], ['lovely_setting', 'Lovely setting'], ['noisy', 'Noisy']];
const OCCASIONS: [string, string][] = [['everyday', 'Everyday'], ['date', 'Date'], ['friends', 'Friends'], ['family', 'Family'], ['celebration', 'Celebration'], ['business', 'Business']];

export const LogMealSheet: React.FC<{ open: boolean; onClose: () => void; target: { kind: 'cooked' | 'ordered'; recipeId?: string; placeId?: string; name: string }; checkInId?: string; onLogged?: () => void }> = ({ open, onClose, target, checkInId, onLogged }) => {
  const qc = useQueryClient();
  const ordered = target.kind === 'ordered';
  const [reaction, setReaction] = useState<string | null>(null);
  const [again, setAgain] = useState<boolean | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [notMine, setNotMine] = useState(false);
  const [occasion, setOccasion] = useState<string | null>(null);
  const [memory, setMemory] = useState('');
  const [dish, setDish] = useState('');
  const [details, setDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logged, setLogged] = useState<{ id: string; followUp: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(newKey);

  const reset = () => {
    setReaction(null); setAgain(null); setTags([]); setNotMine(false); setOccasion(null); setLogged(null); setMemory(''); setDish(''); setDetails(false);
  };
  const close = () => {
    reset();
    onClose();
  };
  const toggleTag = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post('/meal-log', {
        kind: target.kind, recipeId: target.recipeId, placeId: target.placeId, name: ordered ? (dish.trim() ? `${dish.trim()} at ${target.name}` : target.name) : target.name,
        dish: ordered ? dish.trim() || null : null, reaction, wouldHaveAgain: again, tags, chosenByMe: !notMine, occasion, memory: memory || null, checkInId: checkInId ?? null, idempotencyKey: key,
      });
      qc.invalidateQueries({ queryKey: ['home'] });
      qc.invalidateQueries({ queryKey: ['vault'] });
      onLogged?.();
      setLogged({ id: r.data.log.id, followUp: r.data.followUp });
    } catch (e) {
      setError(problem(e).message);
    } finally {
      setBusy(false);
    }
  };
  const legend = { fontFamily: F.body, color: C.ivory, fontSize: 15, marginBottom: 8 } as const;
  return (
    <Sheet open={open} onClose={close} title={logged ? 'One question' : ordered ? 'How was it?' : 'Log this meal'}>
      {logged ? (
        <FollowUp logId={logged.id} question={logged.followUp} onDone={close} />
      ) : (
        <Stack gap={14}>
          <P muted small>{ordered ? `At ${target.name}` : target.name}</P>
          {ordered && (
            <Field label="What did you have?" htmlFor="dish" hint="The dish or dishes, in your own words.">
              <input id="dish" value={dish} onChange={(e) => setDish(e.target.value)} style={inputStyle} maxLength={120} placeholder="e.g. grilled sea bass with lemon" />
            </Field>
          )}
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={legend}>Did you enjoy it?</legend>
            <Row role="radiogroup">{REACTIONS.map((r) => <Chip key={r.v} role="radio" selected={reaction === r.v} onClick={() => setReaction(r.v)}>{r.l}</Chip>)}</Row>
          </fieldset>
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={legend}>{ordered ? 'Would you order it again?' : 'Would you make it again?'}</legend>
            <Row role="radiogroup">
              <Chip role="radio" selected={again === true} onClick={() => setAgain(again === true ? null : true)}>Yes</Chip>
              <Chip role="radio" selected={again === false} onClick={() => setAgain(again === false ? null : false)}>No</Chip>
            </Row>
          </fieldset>
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={legend}>Anything stand out? (optional)</legend>
            <Row gap={6}>{FOOD_TAGS.map(([v, l]) => <Chip key={v} selected={tags.includes(v)} onClick={() => toggleTag(v)}>{l}</Chip>)}</Row>
          </fieldset>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontFamily: F.body, color: C.text2 }}>
            <input type="checkbox" checked={notMine} onChange={(e) => setNotMine(e.target.checked)} style={{ width: 22, height: 22, accentColor: C.bronze }} />
            {ordered ? 'Someone else chose this place' : 'Someone else chose this dish'}
          </label>
          {details ? (
            <>
              {ordered && (
                <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                  <legend style={legend}>The experience (doesn’t change your taste)</legend>
                  <Row gap={6}>{EXPERIENCE_TAGS.map(([v, l]) => <Chip key={v} selected={tags.includes(v)} onClick={() => toggleTag(v)}>{l}</Chip>)}</Row>
                </fieldset>
              )}
              <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                <legend style={legend}>Occasion</legend>
                <Row gap={6}>{OCCASIONS.map(([v, l]) => <Chip key={v} role="radio" selected={occasion === v} onClick={() => setOccasion(occasion === v ? null : v)}>{l}</Chip>)}</Row>
              </fieldset>
              <Field label="A memory to keep (optional, private)" htmlFor="mem">
                <input id="mem" value={memory} onChange={(e) => setMemory(e.target.value)} style={inputStyle} maxLength={500} />
              </Field>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setDetails(true)}>Add more details</Button>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <Button full loading={busy} disabled={!reaction || (ordered && !dish.trim())} onClick={submit}>{ordered && !dish.trim() ? 'Tell us what you had' : 'Log meal'}</Button>
        </Stack>
      )}
    </Sheet>
  );
};

/** Deep link from Home: answer the follow-up for a recent meal. */
export const LogFollowUpPage: React.FC = () => {
  const { logId } = useParams();
  const q = useQuery({ queryKey: ['log', logId], queryFn: async () => (await api.get(`/meal-log/${logId}`)).data });
  const [done, setDone] = useState(false);
  if (q.isLoading) return <Loading />;
  if (q.isError) return <Page><BackLink /><Notice tone="error">That meal was not found.</Notice></Page>;
  const log = q.data.log;
  const question = log.reaction === 'disliked' ? 'What put you off?' : log.reaction === 'loved' ? 'What made it work for you?' : 'What would you change?';
  return (
    <Page>
      <BackLink to="/home" label="Home" />
      <Eyebrow>{log.kind === 'ordered' ? 'Eaten out' : 'Cooked'}</Eyebrow>
      <H1>{log.name}</H1>
      {done ? <Stack gap={10}><P>Thanks.</P><LinkButton to="/home">Back to Home</LinkButton></Stack> : <FollowUp logId={log.id} question={question} onDone={() => setDone(true)} />}
    </Page>
  );
};
