export interface PartRules {
  includedModIds: string[]
  excludedModIds: string[]
  includedCategories: string[]
  excludedCategories: string[]
}

export interface KnownParts {
  modIds: ReadonlySet<string>
  categoryIds: ReadonlySet<string>
}

export const NO_RULES: Readonly<PartRules> = { includedModIds: [], excludedModIds: [], includedCategories: [], excludedCategories: [] }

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
  }
}

export function editRules(rules: PartRules, shown: PartRules, patch: Partial<PartRules>): PartRules {
  const next = { ...rules }
  for (const key of Object.keys(patch) as (keyof PartRules)[]) {
    next[key] = [...rules[key].filter(id => !shown[key].includes(id)), ...(patch[key] ?? [])]
  }
  return next
}
