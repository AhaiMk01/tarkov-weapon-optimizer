/** Article titles as Wikipedia names them. A language without an entry has no article of its own and gets the English one. */
const ARTICLES = {
  mip: {
    en: 'Integer programming', cs: 'Celočíselné programování', de: 'Ganzzahlige lineare Optimierung', es: 'Programación en enteros', fr: 'Optimisation linéaire en nombres entiers', ja: '整数計画問題', ko: '정수 계획법', pt: 'Programação inteira', ru: 'Целочисленное программирование', sk: 'Celočíselné programovanie', zh: '整数规划',
  },
  dp: {
    en: 'Dynamic programming', cs: 'Dynamické programování', de: 'Dynamische Programmierung', es: 'Programación dinámica', fr: 'Programmation dynamique', it: 'Programmazione dinamica', ja: '動的計画法', ko: '동적 계획법', pl: 'Programowanie dynamiczne', pt: 'Programação dinâmica', ru: 'Динамическое программирование', tr: 'Dinamik programlama', zh: '动态规划',
  },
  wasm: {
    en: 'WebAssembly', cs: 'WebAssembly', de: 'WebAssembly', es: 'WebAssembly', fr: 'WebAssembly', hu: 'WebAssembly', it: 'WebAssembly', ja: 'WebAssembly', ko: '웹어셈블리', pl: 'WebAssembly', pt: 'WebAssembly', ru: 'WebAssembly', tr: 'WebAssembly', zh: 'WebAssembly',
  },
  bnb: {
    en: 'Branch and bound', cs: 'Metoda větví a mezí', de: 'Branch-and-Bound', es: 'Ramificación y poda', fr: 'Séparation et évaluation', hu: 'Elágazás és korlátozás', it: 'Branch and bound', ja: '分枝限定法', ko: '분기 한정법', pt: 'Ramificar e limitar', ru: 'Метод ветвей и границ', zh: '分支定界',
  },
  lpr: {
    en: 'Linear programming relaxation', de: 'LP-Relaxation', fr: 'Relaxation continue', zh: '线性规划的松弛',
  },
  pareto: {
    en: 'Pareto frontier', cs: 'Paretovo optimum', de: 'Pareto-Optimum', es: 'Frente de Pareto', fr: 'Optimum de Pareto', hu: 'Pareto-hatékonyság', it: 'Ottimo paretiano', ja: 'パレート効率性', ko: '파레토 최적', pl: 'Optimum w sensie Pareto', pt: 'Eficiência de Pareto', ro: 'Optimalitate Pareto', ru: 'Эффективность по Парето', tr: 'Pareto verimliliği', zh: '帕累托效率',
  },
} satisfies Record<string, { en: string; [lang: string]: string }>

export type WikiTerm = keyof typeof ARTICLES
export const WIKI_TERMS = Object.keys(ARTICLES) as WikiTerm[]

export function wikipediaUrl(term: WikiTerm, lang: string): string {
  const titles: { en: string; [lang: string]: string } = ARTICLES[term]
  const site = Object.hasOwn(titles, lang) ? lang : 'en'
  return `https://${site}.wikipedia.org/wiki/${encodeURIComponent(titles[site].replaceAll(' ', '_'))}`
}
