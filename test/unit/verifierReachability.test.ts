import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('vscode', () => ({
  window: { createOutputChannel: vi.fn(() => ({ appendLine: vi.fn() })) },
  workspace: { getConfiguration: vi.fn(() => ({ get: vi.fn() })) }
}));

vi.mock('../../src/util/http', () => ({
  httpRequest: vi.fn(),
  HttpError: class HttpError extends Error {
    constructor(
      public status: number,
      public statusText: string
    ) {
      super(`HTTP ${status}`);
    }
  }
}));

vi.mock('../../src/util/log', () => ({
  Logger: { getInstance: vi.fn(() => ({ warning: vi.fn(), debug: vi.fn(), info: vi.fn() })) }
}));

import { Verifier } from '../../src/core/orchestration/verifier';
import { httpRequest, HttpError } from '../../src/util/http';

const mockedHttpRequest = vi.mocked(httpRequest);

describe('EndpointVerifier.stepEndpointReachability', () => {
  let verifier: Verifier;

  beforeEach(() => {
    vi.clearAllMocks();
    verifier = new Verifier();
  });

  it('probes {base}/v1/models (not the bare base) for model-list dialects', async () => {
    mockedHttpRequest.mockResolvedValue({ status: 200, statusText: 'OK', body: undefined } as never);

    const step = await verifier['stepEndpointReachability'](
      'http://gateway.example:8100/v1',
      'openai.chat_completions',
      { Authorization: 'Bearer test' }
    );

    expect(step.status).toBe('passed');
    expect(step.message).toContain('/v1/models');
    const firstCall = mockedHttpRequest.mock.calls[0] as unknown as [string, unknown];
    expect(firstCall[0]).toBe('http://gateway.example:8100/v1/models');
  });

  it('reports 404 on the bare base as a failure only when the models endpoint itself 404s', async () => {
    mockedHttpRequest.mockRejectedValue(
      new HttpError(404, 'Not Found')
    );

    const step = await verifier['stepEndpointReachability'](
      'http://gateway.example:8100/v1',
      'openai.chat_completions',
      { Authorization: 'Bearer test' }
    );

    expect(step.status).toBe('failed');
    expect(step.message).toContain('/v1/models');
    expect(step.message).toContain('version root');
  });

  it('falls back to the bare base URL for dialects without a models list', async () => {
    mockedHttpRequest.mockResolvedValue({ status: 200, statusText: 'OK', body: undefined } as never);

    await verifier['stepEndpointReachability'](
      'http://gateway.example:8100/v1',
      'google.gemini.generate_content',
      {}
    );

    const firstCall = mockedHttpRequest.mock.calls[0] as unknown as [string, unknown];
    expect(firstCall[0]).toBe('http://gateway.example:8100/v1');
  });

  it('keeps the actionable 401 auth message when probing /v1/models', async () => {
    mockedHttpRequest.mockRejectedValue(new HttpError(401, 'Unauthorized'));

    const step = await verifier['stepEndpointReachability'](
      'http://gateway.example:8100/v1',
      'openai.chat_completions',
      { Authorization: 'Bearer bad' }
    );

    expect(step.status).toBe('failed');
    expect(step.message).toContain('401');
    expect(step.message).toContain('API key');
  });
});
