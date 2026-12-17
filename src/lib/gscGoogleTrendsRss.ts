import type {
  GscConnectorDefinition,
  GscConnectorDocument,
  GscConnectorRequest
} from './gscResearchConnectors.ts';

export interface GscHttpTextResponse {
  status: number;
  body: string;
}

/** Inject the application's HTTP client; it must enforce a finite timeout and response-size limit. */
export type GscHttpTextGet = (url: string, timeoutMs: number) => Promise<GscHttpTextResponse>;

const GOOGLE_TRENDS_HOST = 'trends.google.com';
const GOOGLE_TRENDS_FEED = 'https://trends.google.com/trending/rss';
const MAX_FEED_CHARS = 512_000;
const DEFAULT_TIMEOUT_MS = 12_000;

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const point = Number(code);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => {
      const point = Number.parseInt(code, 16);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
    })
    .trim();
}

function xmlTag(block: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^{}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp('<(?:[\\w.-]+:)?' + escaped + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?' + escaped + '\\s*>', 'i'));
  return match ? decodeXml(match[1]) : '';
}

function parseGoogleTrendsRss(xml: string): Array<{ title: string; link: string; summary: string; publishedAt?: string }> {
  if (xml.length > MAX_FEED_CHARS || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new Error('Google Trends feed is oversized or contains a forbidden declaration.');
  }
  const channel = xml.match(/<channel(?:\s[^>]*)?>([\s\S]*?)<\/channel>/i)?.[1];
  if (!channel) throw new Error('Google Trends returned an invalid RSS channel.');
  return [...channel.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map(([, block]) => {
    const title = xmlTag(block, 'title');
    const link = xmlTag(block, 'link');
    const traffic = xmlTag(block, 'approx_traffic');
    const description = xmlTag(block, 'description');
    const pubDate = xmlTag(block, 'pubDate');
    const parsedDate = pubDate ? new Date(pubDate) : null;
    return {
      title,
      link,
      summary: [description, traffic ? 'Approximate search traffic: ' + traffic : ''].filter(Boolean).join(' '),
      ...(parsedDate && Number.isFinite(parsedDate.getTime()) ? { publishedAt: parsedDate.toISOString() } : {})
    };
  }).filter(item => item.title && item.link);
}

/**
 * Google Trends Trending Now RSS adapter.
 * This is a country-scoped trend discovery feed, not keyword history, exact search volume,
 * market demand proof, or a keyword-filtered query endpoint. It produces unreviewed evidence.
 */
export function createGoogleTrendsRssConnector(
  getText: GscHttpTextGet,
  options: { timeoutMs?: number } = {}
): GscConnectorDefinition {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 30_000) {
    throw new Error('Google Trends connector timeout must be between 1 and 30 seconds.');
  }

  return {
    id: 'google-trends-trending-now-rss',
    publisher: 'Google Trends',
    kind: 'official_platform',
    allowedHosts: [GOOGLE_TRENDS_HOST],
    retrieve: async (request: GscConnectorRequest): Promise<readonly GscConnectorDocument[]> => {
      const countries = [...new Set(request.countryCodes)];
      const settledFeeds = await Promise.allSettled(countries.map(async countryCode => {
        if (!/^[A-Z]{2}$/.test(countryCode)) throw new Error('Google Trends RSS requires ISO alpha-2 country codes.');
        const url = new URL(GOOGLE_TRENDS_FEED);
        url.searchParams.set('geo', countryCode);
        const response = await getText(url.toString(), timeoutMs);
        if (response.status !== 200 || typeof response.body !== 'string') {
          throw new Error('Google Trends RSS request failed.');
        }
        return { countryCode, items: parseGoogleTrendsRss(response.body).slice(0, request.limit) };
      }));

      const feeds = settledFeeds.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      if (feeds.length === 0 && countries.length > 0) {
        throw new Error('Google Trends RSS was unavailable for every requested country.');
      }
      const accessedAt = new Date().toISOString();
      return feeds.flatMap(feed => feed.items.map((item, index) => ({
        id: feed.countryCode + ':' + index + ':' + encodeURIComponent(item.title.toLowerCase()),
        url: item.link,
        title: item.title,
        summary: item.summary || 'Google Trends Trending Now search topic.',
        accessedAt,
        ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
        countryCodes: [feed.countryCode]
      })));
    }
  };
}
