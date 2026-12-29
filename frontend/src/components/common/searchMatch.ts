/** tarkov.dev writes some model names with Cyrillic look-alikes: the Portuguese and Turkish "АК-74N" starts with a Cyrillic А and К. */
const LATIN_LOOKALIKE: Record<string, string> = { а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x' }

const letterAndNumberRuns = (text: string): string[] =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[авекмнорстух]/g, c => LATIN_LOOKALIKE[c]).match(/\p{L}+|\p{N}+/gu) ?? []

/**
 * Compiles a search text into a test over one record's fields. Case, spaces, accents and punctuation are ignored, and every word must be found in
 * some field, in any order. One or two Latin letters or digits have to begin a run of letters or a number, so "scar h" leaves the SCAR-L out and
 * "mp" is not in "company".
 */
export function searchMatcher(query: string): (...fields: (string | undefined)[]) => boolean {
  const words = query.split(/\s+/).map(word => letterAndNumberRuns(word).join('')).filter(Boolean)
  return (...fields) => {
    const texts = fields.map(field => letterAndNumberRuns(field ?? ''))
    return words.every(word => texts.some(runs =>
      /^[a-z0-9]{1,2}$/.test(word)
        ? runs.some((_, i) => runs.slice(i).join('').startsWith(word))
        : runs.join('').includes(word)))
  }
}

export function partMatcher(query: string): (part: { name: string; short_name?: string }) => boolean {
  const matches = searchMatcher(query)
  return ({ name, short_name }) => matches(name, short_name)
}
