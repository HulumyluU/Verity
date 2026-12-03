import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { expect, describe, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const utilsDir = path.resolve(__dirname, '../../extension/utils');

function loadClaudeClient() {
  const context = vm.createContext({ console, JSON, Date, Math, Error });
  for (const file of ['claudeJsonParse.js', 'claudeClient.js']) {
    const filename = path.join(utilsDir, file);
    new vm.Script(fs.readFileSync(filename, 'utf8'), { filename }).runInContext(context);
  }
  return context;
}

function fakeFetch(status, body, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText: '',
      json: async () => body
    };
  };
}

describe('extension: claudeClient', () => {
  it('sends the key in x-api-key and returns the text block', async () => {
    const ctx = loadClaudeClient();
    const calls = [];
    const text = await ctx.callClaude({
      apiKey: '  sk-ant-usr-test  ',
      prompt: 'hi',
      fetchImpl: fakeFetch(200, { content: [{ type: 'text', text: 'OK' }] }, calls)
    });

    expect(text).toBe('OK');
    expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(calls[0].init.headers['x-api-key']).toBe('sk-ant-usr-test');
    expect(calls[0].init.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
  });

  it('surfaces a readable message for invalid or expired keys', async () => {
    const ctx = loadClaudeClient();
    const body = { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } };

    await expect(
      ctx.testClaudeApiKey('sk-ant-usr-bad', { fetchImpl: fakeFetch(401, body) })
    ).rejects.toMatchObject({ status: 401, type: 'authentication_error' });

    await expect(
      ctx.testClaudeApiKey('sk-ant-usr-bad', { fetchImpl: fakeFetch(401, body) })
    ).rejects.toThrow(/invalid, revoked, or expired.*invalid x-api-key/);
  });

  it('passes through Anthropic error messages such as low credit balance', async () => {
    const ctx = loadClaudeClient();
    const body = {
      type: 'error',
      error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Claude API.' }
    };

    await expect(
      ctx.testClaudeApiKey('sk-ant-usr-test', { fetchImpl: fakeFetch(400, body) })
    ).rejects.toThrow(/credit balance is too low/);
  });

  it('rejects when no key is configured', async () => {
    const ctx = loadClaudeClient();
    await expect(ctx.callClaude({ apiKey: '', prompt: 'hi' })).rejects.toThrow(/not configured/);
  });

  it('maps a claim verification response', async () => {
    const ctx = loadClaudeClient();
    const reply = '```json\n{ "rating": "false", "confidence": 12, "explanation": "Debunked." }\n```';
    const result = await ctx.verifyClaimWithClaudeApi('sk-ant-usr-test', 'The moon is cheese', {
      fetchImpl: fakeFetch(200, { content: [{ type: 'text', text: reply }] })
    });

    expect(result).toMatchObject({ verified: true, rating: 'false', color: 'red', confidence: 12, reason: 'Debunked.' });
  });

  it('maps a trust analysis response', async () => {
    const ctx = loadClaudeClient();
    const reply = '{ "score": 91, "category": "news", "reason": "Reputable outlet", "confidence": 80 }';
    const result = await ctx.analyzeTrustWithClaudeApi(
      'sk-ant-usr-test',
      { url: 'https://example.com', domain: 'example.com', pageText: 'Hello' },
      { fetchImpl: fakeFetch(200, { content: [{ type: 'text', text: reply }] }) }
    );

    expect(result).toMatchObject({ score: 91, status: 'trusted', color: 'green', hasHttps: true, aiAnalyzed: true });
  });
});
