import "server-only";
import { cache } from "react";
import { getStore } from "@/server/db";
import type { Category, Course, CourseRecord, UserRecord } from "@/server/db/schema";

/** A user as the DAL may expose it: never carries the password hash. */
export type PublicUser = Omit<UserRecord, "passwordHash" | "firebaseUid">;
/** A course without its heavy `modules` array — counters are denormalised on the document. */
export type CourseCard = Omit<CourseRecord, "modules">;

/** Projections: explicit include-lists keep secrets and large arrays off the wire. */
export const USER_FIELDS = ["id", "name", "email", "role", "phone", "country", "verified", "status", "joinedAt", "hue", "avatar", "headline", "bio", "introVideo", "experienceYears", "languages", "categoryId", "rating", "reviewsCount"] as const;
export const COURSE_CARD_FIELDS = [
  "id", "title", "summary", "categoryId", "format", "status", "level", "instructorId", "price", "compareAtPrice",
  "rating", "reviewsCount", "studentsCount", "badge", "hue", "cover", "createdAt", "submittedAt", "rejectionReason", "lessonsCount", "minutes", "resaleOf", "resellerId",
] as const;

/** Users by id in one `$in` query. */
export async function loadUsers(ids: Iterable<string>): Promise<Map<string, PublicUser>> {
  const list = [...new Set(ids)];
  if (!list.length) return new Map();
  const { users } = await getStore();
  const rows = (await users.find({ id: { $in: list } }, { fields: USER_FIELDS })) as unknown as PublicUser[];
  return new Map(rows.map((u) => [u.id, u]));
}

/** Seven tiny documents — loaded once per request. */
export const loadCategories = cache(async (): Promise<Map<string, Category>> => {
  const { categories } = await getStore();
  return new Map((await categories.find()).map((c) => [c.id, c]));
});

export interface Lookup {
  users: Map<string, PublicUser>;
  categories: Map<string, Category>;
}

/** Everything `toCourseDto` needs for a batch of courses (plus any extra user ids), in two queries. */
export async function lookupFor(courses: Iterable<Pick<CourseCard, "instructorId">>, extraUserIds: Iterable<string> = []): Promise<Lookup> {
  const ids = new Set<string>(extraUserIds);
  for (const c of courses) ids.add(c.instructorId);
  const [users, categories] = await Promise.all([loadUsers(ids), loadCategories()]);
  return { users, categories };
}

export interface PersonDto {
  id: string;
  name: string;
  hue: number;
  avatar?: string;
  headline?: string;
}

export interface UserDto extends PersonDto {
  email: string;
  role: UserRecord["role"];
  phone?: string;
  country?: string;
  verified: boolean;
  status: UserRecord["status"];
  joinedAt: string;
  bio?: string;
  introVideo?: string;
  experienceYears?: number;
  languages?: string[];
  rating?: number;
  reviewsCount?: number;
  categoryId?: string;
}

export interface CourseDto {
  id: string;
  title: string;
  summary: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: Category["icon"];
  format: Course["format"];
  status: Course["status"];
  level: Course["level"];
  price: number;
  compareAtPrice?: number;
  rating: number;
  reviewsCount: number;
  studentsCount: number;
  badge?: Course["badge"];
  hue: number;
  cover?: string;
  avatar?: string;
  lessons: number;
  minutes: number;
  createdAt: string;
  submittedAt?: string;
  rejectionReason?: string;
  instructor: PersonDto;
}

export const toPerson = (u: Pick<UserRecord, "id" | "name" | "hue" | "avatar" | "headline">): PersonDto => ({ id: u.id, name: u.name, hue: u.hue, avatar: u.avatar, headline: u.headline });

export function toUserDto(u: PublicUser): UserDto {
  return {
    id: u.id,
    name: u.name,
    hue: u.hue,
    avatar: u.avatar,
    headline: u.headline,
    email: u.email,
    role: u.role,
    phone: u.phone,
    country: u.country,
    verified: u.verified,
    status: u.status,
    joinedAt: u.joinedAt,
    bio: u.bio,
    introVideo: u.introVideo,
    experienceYears: u.experienceYears,
    languages: u.languages,
    rating: u.rating,
    reviewsCount: u.reviewsCount,
    categoryId: u.categoryId,
  };
}

export function toCourseDto(c: CourseCard, lk: Lookup): CourseDto {
  const cat = lk.categories.get(c.categoryId);
  return {
    id: c.id,
    title: c.title,
    summary: c.summary,
    categoryId: c.categoryId,
    categoryName: cat?.name ?? c.categoryId,
    categoryIcon: cat?.icon ?? "briefcase",
    format: c.format,
    status: c.status,
    level: c.level,
    price: c.price,
    compareAtPrice: c.compareAtPrice,
    rating: c.rating,
    reviewsCount: c.reviewsCount,
    studentsCount: c.studentsCount,
    badge: c.badge,
    hue: c.hue,
    cover: c.cover,
    lessons: c.lessonsCount,
    minutes: c.minutes,
    createdAt: c.createdAt,
    submittedAt: c.submittedAt,
    rejectionReason: c.rejectionReason,
    instructor: toPerson(lk.users.get(c.instructorId) ?? { id: c.instructorId, name: "—", hue: 0 }),
  };
}

export const progressOf = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));
