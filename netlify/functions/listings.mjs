const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (message, status) => json({ error: { message } }, status);

const SOURCES = ['copart', 'iaai', 'cargurus', 'autotrader', 'cars', 'other'];

const PROMPT = `Use web search to find CURRENT, still-available Tesla Model Y listings (model years 2020-2023) for sale in the United States, favoring underpriced deals: salvage/auction lots (Copart, IAAI) and retail listings (CarGurus, AutoTrader, Cars.com). Skip anything marked sold, expired, or ended.

Return ONLY a JSON array (no prose, no code fences) of up to 15 objects with exactly these keys:
title (string), year (number), trim (string: Standard Range, Long Range, Performance, AWD, or RWD), price (number, current asking/bid in USD), market (number, your estimate of typical market value in USD for that year/trim/mileage), miles (number), color (string), source (one of: ${SOURCES.join(', ')}), url (string, direct link to the listing page you found), location (string, "City, ST"), days (number of days listed, 0 if unknown).
Only include listings whose url you actually found in search results. Never invent listings.`;

export default async (req) => {
  const apiKey = Netlify.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return fail('ANTHROPIC_API_KEY is not set in Netlify environment variables.', 500);

  let response;
  try {
    response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 4000,
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }],
        messages: [{ role: 'user', content: PROMPT }],
      }),
    });
  } catch {
    return fail('Could not reach the Anthropic API.', 502);
  }

  const data = await response.json().catch(() => null);
  if (!data) return fail(`Unexpected response from Anthropic API (HTTP ${response.status}).`, 502);
  if (!response.ok) return json(data, response.status);

  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const match = text.match(/\[[\s\S]*\]/);
  let rows;
  try {
    rows = JSON.parse(match ? match[0] : '');
  } catch {
    return fail('Could not parse listings from search results. Try Refresh again.', 502);
  }

  const listings = rows
    .filter(r => r && /^https?:\/\//.test(r.url || '') && r.price > 0 && r.market > 0)
    .map((r, i) => ({
      id: i + 1,
      title: String(r.title || `${r.year} Tesla Model Y`),
      year: Number(r.year),
      trim: String(r.trim || ''),
      price: Number(r.price),
      market: Number(r.market),
      miles: Number(r.miles) || 0,
      color: String(r.color || ''),
      source: SOURCES.includes(r.source) ? r.source : 'other',
      url: r.url,
      location: String(r.location || ''),
      days: Number(r.days) || 0,
      img: null,
    }));

  return json({ listings, fetchedAt: new Date().toISOString() });
};

export const config = { path: '/api/listings' };
