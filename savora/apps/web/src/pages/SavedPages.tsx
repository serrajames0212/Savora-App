import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import { BackLink, Button, C, Card, Chip, DemoBadge, Eyebrow, F, Field, H1, H2, inputStyle, Loading, Notice, P, Page, Pill, Row, Stack } from '../ui/kit';

export const SavedPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const type = params.get('type') ?? 'all';
  const q = useQuery({ queryKey: ['saved'], queryFn: async () => (await api.get('/favorites')).data });
  if (q.isLoading) return <Loading label="Opening Saved" />;
  const favs = (q.data?.favorites ?? []).filter((f: { itemType: string }) => type === 'all' || f.itemType === type);
  return (
    <Page label="Saved">
      <Eyebrow>Saved</Eyebrow>
      <H1>Kept for later</H1>
      <P muted small>{q.data?.limit ? `${q.data.count} of ${q.data.limit} on the free plan.` : `${q.data?.count ?? 0} saved.`} Saved items open exactly as you saved them, without using a generation.</P>
      <Row role="radiogroup" style={{ margin: '10px 0 14px' }}>
        {[['all', 'All'], ['recipe', 'Recipes'], ['place', 'Places']].map(([v, l]) => <Chip key={v} role="radio" selected={type === v} onClick={() => setParams(v === 'all' ? {} : { type: v })}>{l}</Chip>)}
      </Row>
      {favs.length === 0 ? (
        <Notice title="Nothing saved yet">Save a recipe or a place and it will be here, even after you sign out and back in.</Notice>
      ) : (
        <Stack gap={10}>
          {favs.map((f: any) =>
            f.itemType === 'recipe' ? (
              <Card key={f.id} as="article" label={f.recipe.title} onClick={() => nav(`/recipe/${f.itemId}`)}>
                <Eyebrow>Recipe · {f.recipe.cookingTime.total} min</Eyebrow>
                <div style={{ fontFamily: F.display, fontSize: 21, color: C.ivory, marginTop: 4 }}>{f.recipe.title}</div>
                <P muted small style={{ margin: 0 }}>{f.recipe.cuisineInspiration}</P>
              </Card>
            ) : (
              <Card key={f.id} as="article" label={f.place.name} onClick={() => nav(`/place/${f.itemId}`)}>
                <Row><Eyebrow>Place</Eyebrow>{f.place.isDemo && <DemoBadge />}{f.place.closedPermanently && <Pill>Permanently closed</Pill>}</Row>
                <div style={{ fontFamily: F.display, fontSize: 21, color: C.ivory, marginTop: 4 }}>{f.place.name}</div>
                <P muted small style={{ margin: 0 }}>{[f.place.cuisine ? f.place.cuisine.charAt(0).toUpperCase() + f.place.cuisine.slice(1) : null, f.place.city].filter(Boolean).join(' · ')}</P>
              </Card>
            )
          )}
        </Stack>
      )}
      <Row style={{ marginTop: 16 }}><Link to="/shopping-list" style={{ color: C.bronze, fontFamily: F.body }}>Shopping list →</Link></Row>
    </Page>
  );
};

export const ShoppingListPage: React.FC = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['shopping'], queryFn: async () => (await api.get('/shopping')).data });
  const [name, setName] = React.useState('');
  const set = (data: unknown) => qc.setQueryData(['shopping'], data);
  if (q.isLoading) return <Loading label="Opening your list" />;
  const list = q.data.list;
  const act = async (fn: () => Promise<{ data: unknown }>) => set((await fn()).data);
  return (
    <Page label="Shopping list">
      <BackLink />
      <Eyebrow>Shopping list</Eyebrow>
      <H1>To buy</H1>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) act(() => api.post('/shopping/items', { name })).then(() => setName('')); }}>
        <Field label="Add an item" htmlFor="item"><Row wrap={false}><input id="item" value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} /><Button type="submit" variant="secondary">Add</Button></Row></Field>
      </form>
      {list.items.length === 0 ? <P muted style={{ marginTop: 14 }}>Your list is empty. Add ingredients from any recipe.</P> : (
        <Stack gap={16} style={{ marginTop: 16 }}>
          {list.aisles.map((a: { aisle: string; items: any[] }) => (
            <section key={a.aisle} aria-label={a.aisle}>
              <H2 style={{ fontSize: 20 }}>{a.aisle}</H2>
              {a.items.map((i) => (
                <Row key={i.id} wrap={false} style={{ justifyContent: 'space-between', borderBottom: `1px solid ${C.border}` }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, fontFamily: F.body, color: i.checked ? C.muted : C.text2, textDecoration: i.checked ? 'line-through' : 'none', flex: 1 }}>
                    <input type="checkbox" checked={i.checked} onChange={(e) => act(() => api.patch(`/shopping/items/${i.id}`, { checked: e.target.checked }))} style={{ width: 22, height: 22, flexShrink: 0, accentColor: C.bronze }} />
                    <span style={{ minWidth: 0 }}>
                      {i.name}{i.amount && i.amount !== 'to taste' ? ` · ${i.amount}` : ''}
                      {i.sourceTitle ? <span style={{ display: 'block', color: C.muted, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>For {i.sourceTitle}</span> : null}
                    </span>
                  </label>
                  <Button variant="ghost" aria-label={`Remove ${i.name}`} onClick={() => act(() => api.delete(`/shopping/items/${i.id}`))}>×</Button>
                </Row>
              ))}
            </section>
          ))}
          <Row><Button variant="secondary" onClick={() => act(() => api.delete('/shopping/checked'))}>Clear ticked items</Button></Row>
        </Stack>
      )}
    </Page>
  );
};
