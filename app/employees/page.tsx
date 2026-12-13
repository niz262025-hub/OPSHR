import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  AccessError,
  brokerConfig,
  createBroker,
  readCookieClaims,
  SESSION_COOKIE,
} from "../../lib/myops-broker";
import EmployeeDirectory from "./employee-directory";

const MYOPS_HOME = "/api/myops-return";

export default async function EmployeesPage() {
  const sessionCookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!sessionCookie) {
    if (process.env.VERCEL_ENV === 'preview') console.warn('opshr_employees_auth', 'cookie_missing');
    redirect(MYOPS_HOME);
  }
  let stage = 'broker_config';

  try {
    const config = brokerConfig();
    stage = 'cookie_claims';
    const claims = readCookieClaims(sessionCookie, config.secret);
    if (!claims || (config.organizationBound && !claims.organizationId)) throw new AccessError(401);

    stage = 'central_entitlement';
    await createBroker(config).validate(claims.sessionId, false, claims.organizationId);
  } catch (error) {
    if (process.env.VERCEL_ENV === 'preview') console.warn('opshr_employees_auth', stage, error instanceof AccessError ? error.status : 'unexpected');
    if (error instanceof AccessError && error.status === 401) redirect(MYOPS_HOME);
    throw error;
  }

  return <EmployeeDirectory />;
}
