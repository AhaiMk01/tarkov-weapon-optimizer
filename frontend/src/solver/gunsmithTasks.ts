/**
 * The Gunsmith task list: every `buildWeapon` quest objective of the tarkov.dev tasks document, as constraints the optimizer can be asked about.
 *
 * `dataService.loadGunsmithTasks` serves the live list; `public/tasks.json` is a saved copy of it in this same shape, shown when the live document
 * cannot be read. `npm run update:tasks` rewrites the copy with this parser, so the two can only differ by age.
 *
 * One quest can ask for several weapons (each is an objective), so a task is identified by its objective, never by the quest name.
 */

import type { GunsmithConstraints, GunsmithTaskRecord, UncheckedRequirement } from './types.ts';
import { apiModeOf, fetchDoc } from './jsonApiAdapter.ts';

/** The saved copy stands in for a failed request, so one attempt with a short deadline is enough: retrying would only hold up the whole app. */
const TASKS_FETCH = { attempts: 1, timeoutMs: 20_000 };

interface RawObjective {
  id?: unknown;
  type?: unknown;
  item?: unknown;
  containsAll?: unknown;
  containsCategory?: unknown;
  buildAttributes?: Record<string, { value?: unknown; compareMethod?: unknown } | null> | null;
}
interface RawTask { name?: unknown; objectives?: RawObjective[] | null }
export interface RawTasksDocument { tasks?: Record<string, RawTask> | null }

/** The requirements the optimizer enforces. `recoil` is vertical plus horizontal, `effectiveDistance` is the sighting range. */
const CHECKED: Readonly<Record<string, keyof GunsmithConstraints>> = {
  'ergonomics >=': 'min_ergonomics',
  'recoil <=': 'max_recoil_sum',
  'magazineCapacity >=': 'min_mag_capacity',
  'magazineCapacity <=': 'max_mag_capacity',
  'effectiveDistance >=': 'min_sighting_range',
  'weight <=': 'max_weight',
};

const isId = (v: unknown): v is string => typeof v === 'string' && v !== '';

function idList(value: unknown, what: string): string[] {
  if (!Array.isArray(value) || !value.every(isId)) throw new Error(`Malformed ${what}`);
  return value;
}

function requirementsOf(raw: RawObjective, what: string): { constraints: GunsmithConstraints; unchecked: UncheckedRequirement[] } {
  const constraints: GunsmithConstraints = {};
  const unchecked: UncheckedRequirement[] = [];
  const attributes = raw.buildAttributes;
  // Missing requirements must not read as "none": the task would be cached and solved as if any build passed.
  if (typeof attributes !== 'object' || attributes === null || Array.isArray(attributes)) throw new Error(`Malformed requirements of ${what}`);
  for (const [attribute, rule] of Object.entries(attributes)) {
    const value = rule?.value;
    const compare = rule?.compareMethod;
    if (typeof value !== 'number' || !Number.isFinite(value) || (compare !== '>=' && compare !== '<=')) throw new Error(`Malformed ${attribute} of ${what}`);
    // 0 is how the source writes "no requirement". Durability is about the wear of the player's own gun, not about the build.
    if (value === 0 || attribute === 'durability') continue;
    const field = CHECKED[`${attribute} ${compare}`];
    if (field !== undefined) constraints[field] = value;
    else unchecked.push({ attribute, compare, value });
  }
  return { constraints, unchecked };
}

/** The Gunsmith tasks of a tasks document, sorted by name with "Part 2" before "Part 10". A malformed or empty document throws. */
export function parseGunsmithTasks(doc: RawTasksDocument, nameOf: (key: string) => string, lang: string): GunsmithTaskRecord[] {
  const out: GunsmithTaskRecord[] = [];
  for (const task of Object.values(doc.tasks ?? {})) {
    for (const objective of task.objectives ?? []) {
      if (objective.type !== 'buildWeapon') continue;
      const { id, item } = objective;
      if (!isId(id) || !isId(item) || !isId(task.name)) throw new Error('Malformed Gunsmith task');
      const what = `Gunsmith task ${id}`;
      out.push({
        id,
        task_name: nameOf(task.name),
        weapon_id: item,
        ...requirementsOf(objective, what),
        required_item_ids: idList(objective.containsAll, `parts of ${what}`),
        // The quest wants a part of EVERY category it lists; a group is one "any of these" requirement.
        required_category_group_ids: idList(objective.containsCategory, `categories of ${what}`).map(category => [category]),
      });
    }
  }
  if (out.length === 0) throw new Error('The tasks document has no Gunsmith tasks');
  return out.sort((a, b) => a.task_name.localeCompare(b.task_name, lang, { numeric: true }));
}

/** The live Gunsmith tasks of a game mode. Names fall back to English, then to the translation key. `lang` is a bare 2-letter code. */
export async function fetchGunsmithTasksFromJsonApi(lang: string, gameMode: string): Promise<GunsmithTaskRecord[]> {
  const mode = apiModeOf(gameMode);
  const names = (code: string) => fetchDoc<Record<string, string>>(`${mode}/tasks_${code}`, TASKS_FETCH);
  const [doc, primary, english] = await Promise.all([
    fetchDoc<RawTasksDocument>(`${mode}/tasks`, TASKS_FETCH),
    lang === 'en' ? {} as Record<string, string> : names(lang).catch(() => ({}) as Record<string, string>),
    names('en'),
  ]);
  return parseGunsmithTasks(doc, key => primary[key] ?? english[key] ?? key, lang);
}
