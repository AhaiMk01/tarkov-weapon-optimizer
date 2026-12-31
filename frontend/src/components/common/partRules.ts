export interface PartRules {
  includedModIds: string[]
  excludedModIds: string[]
  includedCategories: string[]
  excludedCategories: string[]
  ownedModIds: string[]
}

export interface KnownParts {
  modIds: ReadonlySet<string>
  categoryIds: ReadonlySet<string>
}

export const NO_RULES: Readonly<PartRules> = { includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [], ownedModIds: [] }

export const hasRules = (rules: PartRules): boolean => Object.values(rules).some(ids => ids.length > 0)

export function rulesThatApply(rules: PartRules, known: KnownParts | null): PartRules {
  if (known === null) return rules
  const mods = (ids: string[]) => ids.filter(id => known.modIds.has(id))
  const categories = (ids: string[]) => ids.filter(id => known.categoryIds.has(id))
  return {
    includedModIds: mods(rules.includedModIds),
    excludedModIds: mods(rules.excludedModIds),
    includedCategories: categories(rules.includedCategories),
    excludedCategories: categories(rules.excludedCategories),
    ownedModIds: mods(rules.ownedModIds),
  }
}

export function editRules(rules: PartRules, shown: PartRules, patch: Partial<PartRules>): PartRules {
  const next = { ...rules }
  for (const key of Object.keys(patch) as (keyof PartRules)[]) {
    next[key] = [...rules[key].filter(id => !shown[key].includes(id)), ...(patch[key] ?? [])]
  }
  return next
}

export const copiesOf = (ownedModIds: readonly string[], id: string): number => ownedModIds.filter(owned => owned === id).length

export function withCopies(ownedModIds: readonly string[], id: string, copies: number): string[] {
  const others = ownedModIds.filter(owned => owned !== id)
  const at = ownedModIds.indexOf(id)
  return others.toSpliced(at === -1 ? others.length : at, 0, ...Array<string>(copies).fill(id))
}
