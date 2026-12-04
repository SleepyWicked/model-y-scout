const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// Errors use the same shape the Anthropic API returns ({ error: { message } })
// so the page can show them the same way.
const fail = (message, status) => json({ error: { message } }, status);

export default async (req) => {
  if (req.method !== 'POST') {
    return fail('Method not allowed', 405);
  }

  const apiKey = Netlify.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) {
    return fail('ANTHROPIC_API_KEY is not set in Netlify environment variables.', 500);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return fail('Request body must be valid JSON.', 400);
  }

  const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  if (messages.length === 0) {
    return fail('No messages provided.', 400);
  }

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
        max_tokens: 800,
        system: typeof body.system === 'string' ? body.system : '',
        messages,
      }),
    });
  } catch {
    return fail('Could not reach the Anthropic API.', 502);
  }

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return fail(`Unexpected response from Anthropic API (HTTP ${response.status}).`, 502);
  }
  return json(data, response.status);
};

export const config = { path: '/api/scout' };
