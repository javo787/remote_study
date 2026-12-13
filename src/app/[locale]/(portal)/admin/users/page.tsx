import { CircleCheck, CircleHelp, Search, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import { Field, Input, Select } from "@/components/ui/Form";
import { FilterForm } from "@/components/ui/FilterForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination, paginate } from "@/components/ui/Pagination";
import { KpiStatCard } from "@/features/analytics/KpiStatCard";
import { UsersTable } from "@/features/users/UsersTable";
import { isValidKey } from "@/lib/date";
import { fmt, getDictionary, withLocale } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { listCountries, listUsers } from "@/server/dal/users.dal";
import { resolveLocale } from "@/server/locale";
import type { Role } from "@/types";

const ROLES: Role[] = ["student", "teacher", "mentor", "admin"];

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).admin.users.title };
}

export default async function AdminUsersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const locale = await resolveLocale(params);
  const sp = await searchParams;
  const t = getDictionary(locale);
  const u = t.admin.users;
  const me = await verifySession(locale);

  const q = sp.q?.trim() || undefined;
  const role = ROLES.find((r) => r === sp.role);
  const status = sp.status === "active" || sp.status === "suspended" ? sp.status : undefined;
  const countries = await listCountries();
  const country = countries.find((c) => c === sp.country);
  const from = isValidKey(sp.from) ? sp.from : undefined;
  const to = isValidKey(sp.to) ? sp.to : undefined;

  const [all, filtered] = await Promise.all([listUsers(), listUsers({ q, role, status, country, from, to })]);
  const { rows, page, pageCount } = paginate(filtered, Number(sp.page) || 1, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const basePath = withLocale(locale, "/admin/users");

  return (
    <>
      <PageHeader title={u.title} subtitle={u.subtitle} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiStatCard label={u.kpi.total} value={all.length} icon={<Users />} />
        <KpiStatCard label={u.kpi.verified} value={all.filter((x) => x.verified).length} icon={<CircleCheck />} />
        <KpiStatCard label={u.kpi.unverified} value={all.filter((x) => !x.verified).length} icon={<CircleHelp />} />
        <KpiStatCard label={u.kpi.newWeek} value={all.filter((x) => x.joinedAt >= weekAgo).length} icon={<UserPlus />} />
      </div>
      <FilterForm action={basePath} applyLabel={t.common.filter} resetLabel={t.common.reset}>
        <Field label={u.filters.name} htmlFor="q">
          <Input id="q" name="q" type="search" icon={<Search />} placeholder={u.filters.namePlaceholder} defaultValue={q ?? ""} />
        </Field>
        <Field label={u.filters.role} htmlFor="role">
          <Select id="role" name="role" defaultValue={role ?? ""}>
            <option value="">{u.filters.anyRole}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t.common.roles[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={u.filters.status} htmlFor="status">
          <Select id="status" name="status" defaultValue={status ?? ""}>
            <option value="">{u.filters.anyStatus}</option>
            <option value="active">{t.status.active}</option>
            <option value="suspended">{t.status.suspended}</option>
          </Select>
        </Field>
        <Field label={u.filters.country} htmlFor="country">
          <Select id="country" name="country" defaultValue={country ?? ""}>
            <option value="">{u.filters.country}</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={u.filters.from} htmlFor="from">
          <Input id="from" name="from" type="date" defaultValue={from ?? ""} />
        </Field>
        <Field label={u.filters.to} htmlFor="to">
          <Input id="to" name="to" type="date" defaultValue={to ?? ""} />
        </Field>
      </FilterForm>
      <UsersTable
        users={rows}
        locale={locale}
        currentUserId={me.id}
        footer={<Pagination page={page} pageCount={pageCount} basePath={basePath} params={{ q, role, status, country, from, to }} labels={{ previous: t.common.previous, next: t.common.next, page: (n) => fmt(t.common.page, { n }) }} />}
      />
    </>
  );
}
