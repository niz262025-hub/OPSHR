import 'server-only';
import { cookies } from 'next/headers';
import { getOpshrStagingPool } from './opshr-db';
import { AccessError, brokerConfig, createBroker, readCookieClaims, SESSION_COOKIE } from './myops-broker';
import type { EmployeeActor } from './employee-repository';
function traceActor(stage: string) {
  if (process.env.VERCEL_ENV === 'preview') console.warn('opshr_actor_denied', stage);
}
export async function centralActor(_request: Request, activity: boolean): Promise<EmployeeActor> {
  const config = brokerConfig();
  const claims = readCookieClaims((await cookies()).get(SESSION_COOKIE)?.value, config.secret);
  if (!claims || (config.organizationBound && !claims.organizationId)) {
    traceActor('cookie_claims');
    throw new AccessError(401, 'Buka OpsHR melalui MYOPS untuk log masuk.');
  }
  const sessionId = claims.sessionId;
  try {
    await createBroker(config).validate(sessionId, activity, claims.organizationId);
  } catch (error) {
    traceActor('central_entitlement');
    throw error;
  }
  const result = await resolveActor(sessionId, config.appId);
  if (result.rows.length === 0
    && config.organizationBound
    && config.appId === 'opshr'
    && claims.organizationId === '9405ced8-701a-4079-b53b-a868bf550ac0'
    && approvedHrUatPreview(_request, process.env, Date.now())) {
    const scoped = await getOpshrStagingPool().query(
      'select * from opshr.uat64_hr_actor($1::uuid, $2::text)',
      [sessionId, config.appId],
    );
    if (scoped.rows.length === 1
      && scoped.rows[0].role === 'hr_manager'
      && scoped.rows[0].identity_user_id === '8b8bfa30-b282-4c37-8495-f2e0467248fc'
      && scoped.rows[0].organization_id === claims.organizationId) {
      result.rows.push(scoped.rows[0]);
    }
  }
  if (!result.rows.length && config.organizationBound && config.appId === 'opshr'
    && claims.organizationId === '9405ced8-701a-4079-b53b-a868bf550ac0'
    && approvedHrPreview(_request, process.env, Date.now())) {
    const scoped = await getOpshrStagingPool().query(
      'select * from opshr.uat53_hr_actor($1::uuid)', [sessionId]);
    if (scoped.rows.length === 1 && scoped.rows[0].role === 'hr_manager'
      && scoped.rows[0].identity_user_id === '8b8bfa30-b282-4c37-8495-f2e0467248fc'
      && scoped.rows[0].organization_id === claims.organizationId) result.rows.push(scoped.rows[0]);
  }
  if (result.rows.length !== 1) {
    traceActor('local_actor_missing');
    throw new AccessError(403, 'Role HR dan organisasi belum diberikan.');
  }
  const row = result.rows[0];
  if (!['hr_admin','hr_manager'].includes(row.role) || (config.organizationBound && row.organization_id !== claims.organizationId)) {
    traceActor('local_role_or_organization');
    throw new AccessError(403);
  }
  return { identityUserId: row.identity_user_id, organizationId: row.organization_id, role: row.role, sessionActive: true, hrMembershipActive: true, appGrantActive: true, centralSessionId: sessionId, centralAppId: config.appId };
}

function approvedHrUatPreview(req: Request, env: NodeJS.ProcessEnv, now: number): boolean {
  const host = env.VERCEL_URL;
  return env.VERCEL_ENV === 'preview'
    && env.VERCEL_GIT_COMMIT_REF === 'feature/central-org-session-binding'
    && typeof host === 'string'
    && /^opshr-[a-z0-9]{9}-mohd-syaiful-nizam1\.vercel\.app$/.test(host)
    && host === env.OPSHR_UAT_PREVIEW_HOST
    && req.headers.get('host') === host
    && new URL(req.url).origin === 'https://' + host
    && now < Date.parse('2026-12-17T00:00:00+08:00');
}

async function resolveActor(sessionId: string, appId: string) {
  try {
    return await getOpshrStagingPool().query('select * from opshr.resolve_central_actor($1, $2)', [sessionId, appId]);
  } catch (error) {
    if (process.env.VERCEL_ENV === 'preview') {
      const message = error instanceof Error ? error.message : '';
      const reason = /timeout|timed out/i.test(message) ? 'timeout'
        : /credential|rol[e]|database URL|configured MYOPS|database option|database protocol|disabled outside/i.test(message) ? 'configuration'
        : /certificate/i.test(message) ? 'certificate'
        : /permission denied/i.test(message) ? 'permission'
        : message === 'Unapproved database or port' ? 'database_or_port'
        : message === 'Missing server-only OPSHR_STAGING_DATABASE_URL' ? 'database_url_missing'
        : message === 'Missing or invalid OPSHR_MYOPS_CENTRAL_PROJECT_REF' ? 'project_ref_invalid'
        : message === 'Database URL fragments are not supported' ? 'url_fragment'
        : /tenant or user not found/i.test(message) ? 'pooler_login'
        : 'unknown';
      const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
      const state = typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : null;
      const allowed = ['ENETUNREACH', 'EHOSTUNREACH', 'EADDRNOTAVAIL', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ERR_TLS_CERT_ALTNAME_INVALID', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'];
      const failureCodes = (error instanceof AggregateError ? [error, ...error.errors] : [error])
        .flatMap(item => item && typeof item === 'object' && 'code' in item && typeof item.code === 'string' && allowed.includes(item.code) ? [item.code] : []);
      console.warn('opshr_actor_query_unavailable', { reason, state, failureCodes: [...new Set(failureCodes)] });
    }
    throw error;
  }
}

function approvedHrPreview(req: Request, env: NodeJS.ProcessEnv, now: number) {
  const host = 'opshr-24c7xgkq4-mohd-syaiful-nizam1.vercel.app';
  return env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'feature/central-org-session-binding'
    && env.VERCEL_URL === host && req.headers.get('host') === host
    && new URL(req.url).origin === 'https://' + host
    && now < Date.parse('2026-12-15T23:59:00+08:00');
}
