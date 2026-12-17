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
        <Eyebrow color={C.bronze}>What Paliato learned</Eyebrow>
        {result.nothingLearned ? <P>{result.nothingLearned}</P> : null}
        {result.evidence.map((e) => (
          <Row key={e.id} wrap={false} style={{ justifyContent: 'space-between' }}>
            <P style={{ margin: 0, textDecoration: undone[e.id] ? 'line-through' : 'none' }}>{e.direction === 'up' ? '↑' : e.direction === 'down' ? '↓' : '•'} {e.text}</P>
            <Button variant="ghost" onClick={() => toggle(e.id)}>{undone[e.id] ? 'Restore' : 'Undo'}</Button>
          </Row>
        ))}
        {result.changes.filter((c) => c.dimension.startsWith('flavor.')).length > 0 && (
          <P muted small>In your Flavour Genome: {result.changes.filter((c) => c.dimension.startsWith('flavor.')).map((c) => c.text).join('; ')}. Your next suggestions use this.</P>
        )}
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

export const LogMealSheet: React.FC<{ open: boolean; onClose: () => void; target: { kind: 'cooked' | 'ordered'; recipeId?: string; placeId?: string; name: string } }> = ({ open, onClose, target }) => {
  const qc = useQueryClient();
  const [reaction, setReaction] = useState<string | null>(null);
  const [memory, setMemory] = useState('');
  const [dish, setDish] = useState('');
  const [busy, setBusy] = useState(false);
  const [logged, setLogged] = useState<{ id: string; followUp: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(newKey);

  const close = () => {
    setReaction(null);
    setLogged(null);
    setMemory('');
    setDish('');
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post('/meal-log', { kind: target.kind, recipeId: target.recipeId, placeId: target.placeId, name: dish.trim() || target.name, reaction, memory: memory || null, idempotencyKey: key });
      qc.invalidateQueries({ queryKey: ['home'] });
      qc.invalidateQueries({ queryKey: ['vault'] });
      setLogged({ id: r.data.log.id, followUp: r.data.followUp });
    } catch (e) {
      setError(problem(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={close} title={logged ? 'One question' : 'Log this meal'}>
      {logged ? (
        <FollowUp logId={logged.id} question={logged.followUp} onDone={close} />
      ) : (
        <Stack gap={14}>
          <P muted small>{target.kind === 'ordered' ? `At ${target.name}` : target.name}</P>
          {target.kind === 'ordered' && (
            <Field label="What did you have? (optional)" htmlFor="dish">
              <input id="dish" value={dish} onChange={(e) => setDish(e.target.value)} style={inputStyle} maxLength={120} />
            </Field>
          )}
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontFamily: F.body, color: C.ivory, fontSize: 15, marginBottom: 8 }}>How was it?</legend>
            <Row role="radiogroup">{REACTIONS.map((r) => <Chip key={r.v} role="radio" selected={reaction === r.v} onClick={() => setReaction(r.v)}>{r.l}</Chip>)}</Row>
          </fieldset>
          <Field label="A memory to keep (optional, private)" htmlFor="mem">
            <input id="mem" value={memory} onChange={(e) => setMemory(e.target.value)} style={inputStyle} maxLength={500} />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button full loading={busy} disabled={!reaction} onClick={submit}>Log meal</Button>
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
