export const oddsMarkets = ['h2h', 'spreads', 'totals'] as const
export type OddsMarket = (typeof oddsMarkets)[number]

export interface OddsQuote {
  market: OddsMarket
  updatedAt: string
  outcomes: { price: number; line?: number }[]
}

export type MatchOdds =
  | { status: 'unconfigured' | 'unavailable' | 'empty' }
  | { status: 'available'; bookmaker: string; quotes: OddsQuote[] }

export function isMatchOdds(value: unknown): value is MatchOdds {
  if (!value || typeof value !== 'object' || !('status' in value)) return false
  if (value.status === 'unconfigured' || value.status === 'unavailable' || value.status === 'empty')
    return true
  if (value.status !== 'available') return false
  const { bookmaker, quotes } = value as Extract<MatchOdds, { status: 'available' }>
  return (
    typeof bookmaker === 'string' &&
    bookmaker.length > 0 &&
    Array.isArray(quotes) &&
    quotes.length > 0 &&
    quotes.length <= oddsMarkets.length &&
    new Set(quotes.map((quote) => quote?.market)).size === quotes.length &&
    quotes.every(
      (quote) =>
        quote &&
        oddsMarkets.includes(quote.market) &&
        typeof quote.updatedAt === 'string' &&
        Number.isFinite(Date.parse(quote.updatedAt)) &&
        Array.isArray(quote.outcomes) &&
        quote.outcomes.length === (quote.market === 'h2h' ? 3 : 2) &&
        quote.outcomes.every(
          (outcome) =>
            outcome &&
            Number.isFinite(outcome.price) &&
            outcome.price > 1 &&
            (quote.market === 'h2h' ? outcome.line === undefined : Number.isFinite(outcome.line)),
        ),
    )
  )
}
