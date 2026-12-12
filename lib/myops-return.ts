const productionOrigin = 'https://www.myops.com.my';
const defaultPreviewOrigin = 'https://southerndotcom-website-git-feat-myop-ca0019-mohd-syaiful-nizam1.vercel.app';
const trustedPreviewOrigins = new Set([
  defaultPreviewOrigin,
  'https://southerndotcom-website-git-uat-opsfi-fd6edd-mohd-syaiful-nizam1.vercel.app',
  'https://southerndotcom-website-git-fix-centr-db9115-mohd-syaiful-nizam1.vercel.app',
  'https://southerndotcom-website-git-fix-stagi-3dae88-mohd-syaiful-nizam1.vercel.app',
]);

export function myopsReturnUrl(env: Partial<NodeJS.ProcessEnv> = process.env): string {
  if (env.VERCEL_ENV !== 'preview') return productionOrigin + '/';

  const configuredOrigin = env.OPSHR_MYOPS_ORIGIN?.replace(/\/$/, '');
  if (configuredOrigin && trustedPreviewOrigins.has(configuredOrigin)) {
    return configuredOrigin + '/';
  }
  return defaultPreviewOrigin + '/';
}
