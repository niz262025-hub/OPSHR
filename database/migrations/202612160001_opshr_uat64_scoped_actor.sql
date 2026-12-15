begin;

create function opshr.uat64_hr_actor(p_session uuid, p_app text)
returns table(identity_user_id text, organization_id text, role text)
language sql
stable
security definer
set search_path = '' as $$
  select s.user_id::text, s.organization_id::text, 'hr_manager'::text
  from public.myops_app_sessions s
  join public.myops_login_sessions l on l.id = s.login_session_id and l.user_id = s.user_id
  join public.myops_app_clients c on c.app_id = s.app_id and c.enabled and c.product_slug = s.product_slug
  join public.myops_products p on p.slug = c.product_slug and p.launch_status = 'live'
  join public.myops_memberships m on m.user_id = s.user_id and m.organization_id = s.organization_id and m.status = 'active'
  join public.myops_app_grants g on g.user_id = s.user_id and g.organization_id = s.organization_id and g.product_slug = 'opshr'
  where s.id = p_session
    and s.app_id = 'opshr'
    and p_app = 'opshr'
    and c.product_slug = 'opshr'
    and s.product_slug = 'opshr'
    and s.user_id = '8b8bfa30-b282-4c37-8495-f2e0467248fc'
    and s.organization_id = '9405ced8-701a-4079-b53b-a868bf550ac0'
    and m.role = 'staff'
    and s.revoked_at is null
    and l.revoked_at is null
    and s.last_activity_at > now() - interval '15 minutes'
    and l.last_activity_at > now() - interval '15 minutes'
    and s.created_at > now() - interval '12 hours'
    and l.created_at > now() - interval '12 hours'
    and now() < '2026-12-17 00:00:00+08'::timestamptz;
$$;

revoke all on function opshr.uat64_hr_actor(uuid, text) from public;
grant execute on function opshr.uat64_hr_actor(uuid, text) to opshr_app;

create function opshr.uat64_hr_member(target_organization text)
returns boolean
language sql
stable
security definer
set search_path = '' as $$
  select current_user = 'opshr_app'
    and current_setting('opshr.app_grant_active', true) = 'true'
    and current_setting('opshr.organization_id', true) = target_organization
    and exists (
      select from opshr.uat64_hr_actor(
        nullif(current_setting('opshr.central_session_id', true), '')::uuid,
        nullif(current_setting('opshr.central_app_id', true), '')
      )
    );
$$;

revoke all on function opshr.uat64_hr_member(text) from public;
grant execute on function opshr.uat64_hr_member(text) to opshr_app;

alter policy opshr_employees_hr_tenant_access on opshr.opshr_employees
  using (
    opshr.opshr_current_hr_member(organization_id)
    or opshr.uat64_hr_member(organization_id)
  )
  with check (
    opshr.opshr_current_hr_member(organization_id)
    or opshr.uat64_hr_member(organization_id)
  );

commit;
