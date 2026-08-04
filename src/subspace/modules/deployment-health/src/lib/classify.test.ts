import { describe, expect, it } from 'vitest';
import {
  classifyAuthState,
  classifyDiscoveryOutcome,
  computeSchemaFingerprint
} from './classify';

let now = new Date('2026-07-01T12:00:00.000Z');

describe('classifyDiscoveryOutcome', () => {
  it('fails the handshake when the provider has no usable version', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: false,
      pairVersion: null
    });

    expect(outcome.handshake.status).toBe('failed');
    expect(outcome.handshake.errorCode).toBe('no_usable_version');
    expect(outcome.toolsStatus).toBe('failed');
  });

  it('fails the handshake when the pair could not be resolved', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: true,
      pairVersion: null
    });

    expect(outcome.handshake.status).toBe('failed');
    expect(outcome.handshake.errorCode).toBe('pair_resolution_failed');
  });

  it('maps discovery timeouts to a failed handshake', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: true,
      pairVersion: {
        specificationDiscoveryStatus: 'failed',
        specificationOid: null,
        latestDiscoveryRecord: {
          status: 'failed',
          error: { type: 'timeout_error', message: 'took too long' } as any,
          warnings: []
        }
      }
    });

    expect(outcome.handshake).toEqual({
      status: 'failed',
      errorCode: 'discovery_timeout',
      errorMessage: 'took too long'
    });
    expect(outcome.toolsStatus).toBe('failed');
  });

  it('maps mcp errors to a failed handshake with the mcp code', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: true,
      pairVersion: {
        specificationDiscoveryStatus: 'failed',
        specificationOid: null,
        latestDiscoveryRecord: {
          status: 'failed',
          error: {
            type: 'mcp_error',
            error: { code: -32000, message: 'server exploded' }
          } as any,
          warnings: []
        }
      }
    });

    expect(outcome.handshake.status).toBe('failed');
    expect(outcome.handshake.errorCode).toBe('-32000');
    expect(outcome.handshake.errorMessage).toBe('server exploded');
  });

  it('degrades instead of failing when a stale specification is still served', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: true,
      pairVersion: {
        specificationDiscoveryStatus: 'failed',
        specificationOid: BigInt(9),
        latestDiscoveryRecord: {
          status: 'failed',
          error: { type: 'timeout_error', message: 'took too long' } as any,
          warnings: []
        }
      }
    });

    expect(outcome.handshake.status).toBe('warning');
    expect(outcome.toolsStatus).toBe('ok');
  });

  it('warns while discovery is still pending', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: true,
      pairVersion: {
        specificationDiscoveryStatus: 'discovering',
        specificationOid: null,
        latestDiscoveryRecord: null
      }
    });

    expect(outcome.handshake.status).toBe('warning');
    expect(outcome.handshake.errorCode).toBe('discovery_pending');
  });

  it('warns when discovery succeeded with warnings', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: true,
      pairVersion: {
        specificationDiscoveryStatus: 'discovered',
        specificationOid: BigInt(9),
        latestDiscoveryRecord: {
          status: 'succeeded_with_warnings',
          error: null as any,
          warnings: [{ code: 'empty_tools_discovery_result', message: 'no tools' } as any]
        }
      }
    });

    expect(outcome.handshake.status).toBe('warning');
    expect(outcome.handshake.errorCode).toBe('empty_tools_discovery_result');
    expect(outcome.toolsStatus).toBe('ok');
  });

  it('reports ok for a clean discovery', () => {
    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: true,
      pairVersion: {
        specificationDiscoveryStatus: 'discovered',
        specificationOid: BigInt(9),
        latestDiscoveryRecord: null
      }
    });

    expect(outcome.handshake).toEqual({ status: 'ok' });
    expect(outcome.toolsStatus).toBe('ok');
  });
});

describe('classifyAuthState', () => {
  it('skips deployments without an auth config', () => {
    expect(
      classifyAuthState({
        authConfigStatus: null,
        credentialsExpireAt: null,
        recentErrorCode: null,
        recentErrorMessage: null,
        now
      })
    ).toEqual({ status: 'skipped' });
  });

  it('fails when the auth config is not active', () => {
    let outcome = classifyAuthState({
      authConfigStatus: 'archived',
      credentialsExpireAt: null,
      recentErrorCode: null,
      recentErrorMessage: null,
      now
    });

    expect(outcome.status).toBe('failed');
    expect(outcome.errorCode).toBe('auth_config_archived');
  });

  it('fails when recent auth errors were recorded', () => {
    let outcome = classifyAuthState({
      authConfigStatus: 'active',
      credentialsExpireAt: null,
      recentErrorCode: 'invalid_grant',
      recentErrorMessage: 'token revoked',
      now
    });

    expect(outcome.status).toBe('failed');
    expect(outcome.errorCode).toBe('invalid_grant');
    expect(outcome.errorMessage).toBe('token revoked');
  });

  it('fails when the credentials have expired', () => {
    let expiredAt = new Date('2026-06-30T12:00:00.000Z');

    let outcome = classifyAuthState({
      authConfigStatus: 'active',
      credentialsExpireAt: expiredAt,
      recentErrorCode: null,
      recentErrorMessage: null,
      now
    });

    expect(outcome.status).toBe('failed');
    expect(outcome.errorCode).toBe('auth_credentials_expired');
    expect(outcome.expiresAt).toEqual(expiredAt);
  });

  it('warns when the credentials expire within the warning window', () => {
    let expiresSoon = new Date('2026-07-02T12:00:00.000Z');

    let outcome = classifyAuthState({
      authConfigStatus: 'active',
      credentialsExpireAt: expiresSoon,
      recentErrorCode: null,
      recentErrorMessage: null,
      now
    });

    expect(outcome.status).toBe('warning');
    expect(outcome.errorCode).toBe('auth_credentials_expiring');
  });

  it('is ok when the credentials expire far in the future', () => {
    let outcome = classifyAuthState({
      authConfigStatus: 'active',
      credentialsExpireAt: new Date('2026-08-01T12:00:00.000Z'),
      recentErrorCode: null,
      recentErrorMessage: null,
      now
    });

    expect(outcome.status).toBe('ok');
  });

  it('is ok when no expiry information is available', () => {
    expect(
      classifyAuthState({
        authConfigStatus: 'active',
        credentialsExpireAt: null,
        recentErrorCode: null,
        recentErrorMessage: null,
        now
      })
    ).toEqual({ status: 'ok' });
  });
});

describe('computeSchemaFingerprint', () => {
  it('is stable across tool ordering', async () => {
    let a = await computeSchemaFingerprint([
      { key: 'tool-a', hash: 'h1' },
      { key: 'tool-b', hash: 'h2' }
    ]);
    let b = await computeSchemaFingerprint([
      { key: 'tool-b', hash: 'h2' },
      { key: 'tool-a', hash: 'h1' }
    ]);

    expect(a).toBe(b);
  });

  it('changes when a tool schema hash changes', async () => {
    let a = await computeSchemaFingerprint([{ key: 'tool-a', hash: 'h1' }]);
    let b = await computeSchemaFingerprint([{ key: 'tool-a', hash: 'h2' }]);

    expect(a).not.toBe(b);
  });
});
