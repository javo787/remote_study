import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UserDetailView } from "@/features/users/UserDetailView";
import { getDictionary } from "@/lib/i18n";
import { verifySession } from "@/server/auth";
import { getUserUsage } from "@/server/dal/usage.dal";
import { getUserDetail } from "@/server/dal/users.dal";
import { NotFoundError } from "@/server/errors";
import { resolveLocale } from "@/server/locale";

async function load(userId: string) {
  try {
    return await getUserDetail(userId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; userId: string }> }): Promise<Metadata> {
  const { userId } = await params;
  const locale = await resolveLocale(params);
  const detail = await load(userId).catch(() => null);
  return { title: detail?.user.name ?? getDictionary(locale).admin.users.title };
}

export default async function AdminUserPage({ params }: { params: Promise<{ locale: string; userId: string }> }) {
  const { userId } = await params;
  const locale = await resolveLocale(params);
  const [me, detail] = await Promise.all([verifySession(locale), load(userId)]);
  const usage = await getUserUsage(userId, 30);
  return <UserDetailView detail={detail} usage={usage} locale={locale} isSelf={me.id === userId} />;
}
