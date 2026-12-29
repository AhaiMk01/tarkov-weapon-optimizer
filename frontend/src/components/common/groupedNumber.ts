/** The text of a whole-number input with the language's thousands separators; text without a digit parses to NaN, which keeps the last value. */
export function groupedNumber(language: string) {
  const grouped = new Intl.NumberFormat(language || 'en')
  return {
    format: (value: number | string | undefined): string => (value ? grouped.format(Number(value)) : ''),
    parse: (text: string | undefined): number => Number(text?.replace(/\D/g, '') || Number.NaN),
  }
}
