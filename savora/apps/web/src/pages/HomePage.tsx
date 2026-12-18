import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import api, { problem } from '../lib/api';
import { Brand } from '../ui/Brand';
import { FlavorCard, IdentityCard } from '../ui/Genome';
import { Button, C, Card, Eyebrow, F, H2, LinkButton, Loading, Notice, P, Page, Row, Stack } from '../ui/kit';
import { MOODS } from './cookShared';

interface HomeSummary {
  needsOnboarding: boolean;
  name: string;
  identity: { title: string; portrait: string; secondary: { slug: string; title: string } | null };
  flavor: { dominant: string[]; personality: string; axes: { dim: string; label: string; score: number | null; confidence: number }[] };
  tonight: { suggested: string; label: string; line: string };
  reflection: { title: string; text: string };
  journey: { meals: number; recipes: number; saved: number; searches: number };
  learned: { id: string; text: string; direction: string; createdAt: string }[];
  resume: { cooking: { recipeId: string; title: string; step: number } | null; discover: { sessionId: string; city: string } | null; followUp: { logId: string; name: string } | null };
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const HomePage: React.FC = () => {
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery<HomeSummary>({ queryKey: ['home'], queryFn: async () => (await api.get('/home/summary', { params: { hour: new Date().getHours() } })).data });

  if (q.isLoading) return <Loading label="Opening Paliato" />;
  if (q.isError) return <Page><Notice tone="error" title="Home could not load" action={<Button variant="secondary" onClick={() => q.refetch()}>Try again</Button>}>{problem(q.error).message}</Notice></Page>;
  const h = q.data!;
  if (h.needsOnboarding) return <Navigate to="/onboarding" replace />;

  const undo = async (id: string) => {
    await api.post(`/taste/evidence/${id}/revoke`).catch(() => {});
    qc.invalidateQueries({ queryKey: ['home'] });
    qc.invalidateQueries({ queryKey: ['taste'] });
  };

  return (
    <>
      <Brand compact greeting={`${greeting()}, ${h.name}`} tagline="What does tonight taste like?" />
      <Page wide>
        <Stack gap={20}>
          {(h.resume.followUp || h.resume.cooking) && (
            <Stack gap={8}>
              {h.resume.followUp && (
                <Notice title={`How was ${h.resume.followUp.name}?`} action={<LinkButton variant="secondary" to={`/log/${h.resume.followUp.logId}`}>Answer one question</LinkButton>}>
                  One answer helps Paliato learn. You can skip it.
                </Notice>
              )}
              {h.resume.cooking && (
                <Notice title={`Continue cooking ${h.resume.cooking.title}`} action={<LinkButton variant="secondary" to={`/recipe/${h.resume.cooking.recipeId}/cook`}>Resume at step {h.resume.cooking.step + 1}</LinkButton>} />
              )}
            </Stack>
          )}

          <section aria-labelledby="genome-h">
            <H2 id="genome-h" style={{ position: 'absolute', left: -9999 }}>Your Taste Genome</H2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
              <IdentityCard compact profile={{ identity: { ...h.identity, slug: '', traits: [], cuisineAffinity: [], settings: [], why: [] } }} onOpen={() => nav('/genome/identity')} />
              <FlavorCard compact profile={{ flavor: h.flavor as never }} onOpen={() => nav('/genome/flavor')} />
            </div>
          </section>

          <section aria-labelledby="tonight-h">
            <Eyebrow>Tonight feels like</Eyebrow>
            <H2 id="tonight-h" style={{ marginTop: 4 }}>Choose a mood</H2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
              {MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => nav(`/cook?mood=${m.id}`)}
                  style={{ minHeight: 76, textAlign: 'left', background: m.id === h.tonight.suggested ? 'rgba(201,169,110,0.12)' : C.elevated, border: `1px solid ${m.id === h.tonight.suggested ? C.bronzeBorder : C.border}`, borderRadius: 14, padding: 12, cursor: 'pointer', color: C.ivory }}
                >
                  <div style={{ fontFamily: F.display, fontSize: 20 }}>{m.label}</div>
                  <div style={{ fontFamily: F.body, fontSize: 12, color: C.muted, marginTop: 2 }}>{m.id === h.tonight.suggested ? 'Suggested for you · ' : ''}{m.line}</div>
                </button>
              ))}
            </div>
          </section>

          <section aria-label="Actions">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <Button onClick={() => nav('/cook')}>Cook</Button>
              <Button variant="secondary" onClick={() => nav('/discover')}>Eat out</Button>
              <Button variant="secondary" onClick={() => nav('/fridge')}>Fridge</Button>
            </div>
          </section>

          <Card accent as="article" label="Today's Taste Reflection">
            <Eyebrow color={C.bronze}>Today’s Taste Reflection</Eyebrow>
            <div style={{ fontFamily: F.display, fontSize: 22, color: C.ivory, margin: '6px 0' }}>{h.reflection.title}</div>
            <P style={{ margin: 0 }}>{h.reflection.text}</P>
          </Card>

          {h.learned.length > 0 && (
            <Card label="What Paliato learned">
              <Eyebrow>What Paliato learned this week</Eyebrow>
              <Stack gap={6} style={{ marginTop: 8 }}>
                {h.learned.slice(0, 4).map((l) => (
                  <Row key={l.id} wrap={false} style={{ justifyContent: 'space-between' }}>
                    <P small style={{ margin: 0 }}>{l.direction === 'up' ? '↑' : l.direction === 'down' ? '↓' : '•'} {l.text}</P>
                    <Button variant="ghost" style={{ fontSize: 13, padding: '6px 8px' }} onClick={() => undo(l.id)} aria-label={`Undo: ${l.text}`}>Undo</Button>
                  </Row>
                ))}
              </Stack>
              <Link to="/profile/learned" style={{ color: C.bronze, fontFamily: F.body, fontSize: 14, display: 'inline-block', marginTop: 8, minHeight: 24 }}>See everything and correct it</Link>
            </Card>
          )}

          <section aria-label="Your journey">
            <Eyebrow>Your journey</Eyebrow>
            <Row gap={16} style={{ marginTop: 8, fontFamily: F.body, color: C.text2, fontSize: 14 }}>
              <span><b style={{ color: C.ivory }}>{h.journey.meals}</b> meals logged</span>
              <span><b style={{ color: C.ivory }}>{h.journey.recipes}</b> recipes</span>
              <span><b style={{ color: C.ivory }}>{h.journey.saved}</b> saved</span>
              <span><b style={{ color: C.ivory }}>{h.journey.searches}</b> city searches</span>
            </Row>
          </section>
        </Stack>
      </Page>
    </>
  );
};

export default HomePage;
