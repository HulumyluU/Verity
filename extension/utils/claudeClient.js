/**
 * Shared Claude Messages API client. Loaded in the background service worker
 * (importScripts) so every Claude call goes through one place and errors are readable.
 */

const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages';
const CLAUDE_API_VERSION = '2023-06-01';
const CLAUDE_DEFAULT_MODEL = 'claude-haiku-4-5';

class ClaudeApiError extends Error {
  constructor(message, { status = 0, type = 'network_error' } = {}) {
    super(message);
    this.name = 'ClaudeApiError';
    this.status = status;
    this.type = type;
  }
}

function describeClaudeError(status, errorType, apiMessage) {
  const detail = apiMessage ? ` (${apiMessage})` : '';
  if (status === 401) {
    return `Claude API key is invalid, revoked, or expired. Create a new key in the Claude Console.${detail}`;
  }
  if (status === 403) return `Claude API key does not have permission for this request.${detail}`;
  if (status === 404) return `Claude model or endpoint not found.${detail}`;
  if (status === 429) return `Claude rate limit reached. Try again shortly.${detail}`;
  if (status === 529 || errorType === 'overloaded_error') return `Claude API is temporarily overloaded.${detail}`;
  if (status >= 500) return `Claude API server error (${status}).${detail}`;
  if (apiMessage) return `Claude API error ${status}: ${apiMessage}`;
  return `Claude API error ${status}.`;
}

async function callClaude({ apiKey, prompt, maxTokens = 256, model = CLAUDE_DEFAULT_MODEL, fetchImpl }) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new ClaudeApiError('Claude API key not configured. Add it in Verity Settings.', { type: 'missing_key' });
  }

  const doFetch = fetchImpl || fetch;
  let response;
  try {
    response = await doFetch(CLAUDE_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': trimmedKey,
        'anthropic-version': CLAUDE_API_VERSION,
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }]
      })
    });
  } catch (error) {
    throw new ClaudeApiError(`Could not reach the Claude API: ${error?.message || error}`);
  }

  let data = null;
  try {
    data = await response.json();
  } catch (_) {}

  if (!response.ok) {
    const errorType = data?.error?.type || 'api_error';
    const apiMessage = data?.error?.message || response.statusText || '';
    throw new ClaudeApiError(describeClaudeError(response.status, errorType, apiMessage), {
      status: response.status,
      type: errorType
    });
  }

  const textBlock = (data?.content || []).find((b) => b.type === 'text');
  return textBlock?.text || '';
}

function buildClaimPrompt(claimText) {
  return (
    'You are a careful fact-checking assistant. ' +
    'You will be given a single claim. ' +
    'Estimate how likely it is that the claim is factually true RIGHT NOW, ' +
    'based on reliable public knowledge. ' +
    'Return a single JSON object with exactly these fields: ' +
    '{ "rating": "verified|questionable|false", "confidence": <0-100 integer>, "explanation": "<short explanation>" }. ' +
    'rating = "verified" if the claim is very likely true, ' +
    '"false" if it is very likely false, ' +
    'and "questionable" if there is mixed, weak, or insufficient evidence. ' +
    'confidence is your best guess at P(claim is true) * 100 and must be between 0 and 100. ' +
    'Do not include any extra text, only valid JSON.\n\n' +
    `Claim: ${claimText}`
  );
}

function buildTrustPrompt({ url, domain, pageText }) {
  return (
    'You are a web trust analyst. ' +
    'Given a website URL, domain, and page excerpt, estimate how trustworthy the page is. ' +
    'Return only valid JSON with exactly these keys: ' +
    '{ "score": <0-100 integer>, "category": "<one short label>", "reason": "<short reason <= 160 chars>", "confidence": <0-100 integer> }. ' +
    'Score guidance: >=80 trusted, 50-79 caution, <50 high risk. ' +
    'Do not include markdown, explanations, or extra keys.\n\n' +
    `URL: ${url || ''}\n` +
    `Domain: ${domain || ''}\n` +
    `Page excerpt:\n${(pageText || '').slice(0, 6000)}`
  );
}

function clampPercent(value) {
  const n = typeof value === 'number' ? value : 50;
  return Math.max(0, Math.min(100, Math.round(n)));
}

async function verifyClaimWithClaudeApi(apiKey, claimText, options = {}) {
  const rawText = await callClaude({ apiKey, prompt: buildClaimPrompt(claimText), maxTokens: 256, ...options });
  const parsed = parseClaudeJsonObject(rawText);
  if (!parsed) {
    throw new ClaudeApiError('Claude returned a response that is not valid JSON.', { type: 'parse_error' });
  }

  const rating = ['verified', 'false', 'questionable'].includes(parsed.rating) ? parsed.rating : 'questionable';
  let color = 'yellow';
  if (rating === 'verified') color = 'green';
  if (rating === 'false') color = 'red';

  return {
    verified: true,
    rating,
    color,
    confidence: clampPercent(parsed.confidence),
    reason: parsed.explanation || 'AI-generated estimate based on public information.',
    claim: claimText,
    claimant: 'Unknown',
    sources: [],
    reviewDate: new Date().toISOString()
  };
}

async function analyzeTrustWithClaudeApi(apiKey, payload, options = {}) {
  const url = payload?.url || '';
  const rawText = await callClaude({ apiKey, prompt: buildTrustPrompt(payload || {}), maxTokens: 350, ...options });
  const parsed = parseClaudeJsonObject(rawText);
  if (!parsed) {
    throw new ClaudeApiError('Claude returned a response that is not valid JSON.', { type: 'parse_error' });
  }

  const score = clampPercent(parsed.score);
  let color = 'yellow';
  let status = 'neutral';
  if (score >= 80) {
    color = 'green';
    status = 'trusted';
  } else if (score < 50) {
    color = 'red';
    status = 'untrusted';
  }

  return {
    score,
    category: typeof parsed.category === 'string' && parsed.category.trim() ? parsed.category.trim() : 'ai-analysis',
    reason:
      typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim()
        : 'AI trust estimate based on domain and visible page content.',
    confidence: clampPercent(parsed.confidence),
    color,
    status,
    hasHttps: url.startsWith('https://'),
    apiVerified: true,
    aiAnalyzed: true,
    analyzedAt: new Date().toISOString()
  };
}

async function testClaudeApiKey(apiKey, options = {}) {
  await callClaude({ apiKey, prompt: 'Reply with OK.', maxTokens: 5, ...options });
  return true;
}
