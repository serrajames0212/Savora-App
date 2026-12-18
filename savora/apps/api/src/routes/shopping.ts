/**
 * Shopping list: scaled to servings, stock subtracted once, compatible units
 * merged, grouped by aisle. Adding the same recipe twice with the same request
 * key is a no-op.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { aisleFor, isStaple, mergeIntoList, scaleQuantity, subtractStock, type PantryItem } from '../services/recipe/pantry';

const router = Router();
router.use(authMiddleware);

async function listFor(userId: string) {
  return (await prisma.shoppingList.findUnique({ where: { userId }, include: { items: { orderBy: { createdAt: 'asc' } } } })) ??
    prisma.shoppingList.create({ data: { userId }, include: { items: true } });
}

const COUNT_UNITS: Record<string, string> = { slice: 'slices', clove: 'cloves', sprig: 'sprigs', pinch: 'pinches' };
const fmt = (q: number | null, unit: string | null) => {
  if (q === null) return 'to taste';
  const n = Math.round(q * 100) / 100;
  if (!unit || unit === 'whole') return `${n}`;
  return `${n} ${n > 1 && COUNT_UNITS[unit] ? COUNT_UNITS[unit] : unit}`;
};

function present(list: Awaited<ReturnType<typeof listFor>>) {
  const items = list.items.map((i) => ({
    id: i.id, name: i.name, quantity: i.quantity, unit: i.unit, amount: i.amount, aisle: i.aisle ?? aisleFor(i.name),
    checked: i.isChecked, manual: i.manual, sourceRecipeId: i.sourceRecipeId, sourceTitle: i.sourceTitle,
  }));
  const aisles: Record<string, typeof items> = {};
  for (const it of items) (aisles[it.aisle] ??= []).push(it);
  return { id: list.id, items, aisles: Object.entries(aisles).map(([aisle, rows]) => ({ aisle, items: rows })) };
}

router.get('/', async (req: AuthRequest, res: Response) => {
  res.json({ list: present(await listFor(req.userId!)) });
});

router.post('/items', async (req: AuthRequest, res: Response) => {
  const body = z.object({ name: z.string().min(1).max(80), quantity: z.number().min(0).max(100000).nullable().optional(), unit: z.string().max(12).nullable().optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Name the item' });
  const list = await listFor(req.userId!);
  const q = body.data.quantity ?? null;
  const unit = body.data.unit ?? '';
  await prisma.shoppingItem.create({ data: { listId: list.id, name: body.data.name.trim(), quantity: q, unit, amount: fmt(q, unit), aisle: aisleFor(body.data.name), manual: true } });
  res.status(201).json({ list: present(await listFor(req.userId!)) });
});

router.patch('/items/:id', async (req: AuthRequest, res: Response) => {
  const body = z.object({ checked: z.boolean().optional(), quantity: z.number().min(0).nullable().optional(), name: z.string().min(1).max(80).optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid update' });
  const list = await listFor(req.userId!);
  const item = list.items.find((i) => i.id === req.params.id);
  if (!item) return void res.status(404).json({ error: 'Not found' });
  await prisma.shoppingItem.update({
    where: { id: item.id },
    data: {
      ...(body.data.checked !== undefined ? { isChecked: body.data.checked } : {}),
      ...(body.data.name ? { name: body.data.name } : {}),
      ...(body.data.quantity !== undefined ? { quantity: body.data.quantity, amount: fmt(body.data.quantity, item.unit) } : {}),
    },
  });
  res.json({ list: present(await listFor(req.userId!)) });
});

router.delete('/items/:id', async (req: AuthRequest, res: Response) => {
  const list = await listFor(req.userId!);
  await prisma.shoppingItem.deleteMany({ where: { id: req.params.id, listId: list.id } });
  res.json({ list: present(await listFor(req.userId!)) });
});

router.delete('/checked', async (req: AuthRequest, res: Response) => {
  const list = await listFor(req.userId!);
  await prisma.shoppingItem.deleteMany({ where: { listId: list.id, isChecked: true } });
  res.json({ list: present(await listFor(req.userId!)) });
});

router.delete('/', async (req: AuthRequest, res: Response) => {
  const list = await listFor(req.userId!);
  await prisma.shoppingItem.deleteMany({ where: { listId: list.id } });
  res.json({ list: present(await listFor(req.userId!)) });
});

const fromRecipeSchema = z.object({
  recipeId: z.string().min(1).max(40),
  servings: z.number().int().min(1).max(24).optional(),
  /** ingredient names to include; default all non-staple, non-optional */
  selected: z.array(z.string().max(80)).max(80).optional(),
  stock: z.array(z.object({ name: z.string().max(60), quantity: z.number().nullable().optional(), unit: z.string().max(12).nullable().optional() })).max(60).default([]),
  requestKey: z.string().max(80).optional(),
});

const fromRecipe = async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = fromRecipeSchema.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid request' });
  const recipe = await prisma.generatedRecipe.findFirst({ where: { id: body.data.recipeId, userId } });
  if (!recipe) return void res.status(404).json({ error: 'Recipe not found' });

  if (body.data.requestKey) {
    const key = `shop:${userId}:${body.data.requestKey}`;
    if (await prisma.requestKey.findUnique({ where: { key } })) return void res.json({ list: present(await listFor(userId)), repeated: true, added: 0 });
    await prisma.requestKey.create({ data: { key, userId } });
  }

  const servings = body.data.servings ?? recipe.servings;
  const ings = (recipe.ingredients as unknown as { name: string; quantity: number | null; unit: string; optional?: boolean }[]) ?? [];
  const selected = body.data.selected?.map((s) => s.toLowerCase());
  const stock: PantryItem[] = body.data.stock.map((s) => ({ name: s.name, quantity: s.quantity ?? null, unit: s.unit ?? null }));
  const list = await listFor(userId);
  const lines = list.items.filter((i) => !i.isChecked).map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, unit: i.unit ?? '' }));
  let added = 0;
  let merged = 0;
  const skipped: string[] = [];
  for (const ing of ings) {
    const chosen = selected ? selected.includes(ing.name.toLowerCase()) : !ing.optional && !isStaple(ing.name);
    if (!chosen) continue;
    const need = subtractStock({ name: ing.name, quantity: scaleQuantity(ing.quantity, recipe.servings, servings), unit: ing.unit ?? '' }, stock);
    if (!need) {
      skipped.push(ing.name);
      continue;
    }
    const m = mergeIntoList(lines, need);
    if (m.merged) {
      const target = lines[m.index];
      lines[m.index] = { ...target, ...m.line };
      await prisma.shoppingItem.update({ where: { id: target.id }, data: { quantity: m.line.quantity, unit: m.line.unit, amount: fmt(m.line.quantity, m.line.unit), sourceTitle: 'Several recipes' } });
      merged++;
    } else {
      const created = await prisma.shoppingItem.create({
        data: { listId: list.id, name: need.name, quantity: need.quantity, unit: need.unit, amount: fmt(need.quantity, need.unit), aisle: aisleFor(need.name), sourceRecipeId: recipe.id, sourceTitle: recipe.title, category: aisleFor(need.name) },
      });
      lines.push({ id: created.id, name: need.name, quantity: need.quantity, unit: need.unit });
      added++;
    }
  }
  res.json({ list: present(await listFor(userId)), added, merged, skipped });
};
router.post('/from-recipe', fromRecipe);

router.post('/add-from-recipe', fromRecipe); // legacy path

export default router;
