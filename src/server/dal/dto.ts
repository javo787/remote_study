import "server-only";
import { lessonCount, courseMinutes, type Category, type Course, type UserRecord } from "@/server/db/schema";
import { db } from "@/server/db";

export interface PersonDto {
  id: string;
  name: string;
  hue: number;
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
  lessons: number;
  minutes: number;
  createdAt: string;
  submittedAt?: string;
  rejectionReason?: string;
  instructor: PersonDto;
}

export const toPerson = (u: UserRecord): PersonDto => ({ id: u.id, name: u.name, hue: u.hue, headline: u.headline });

export function toUserDto(u: UserRecord): UserDto {
  return {
    id: u.id,
    name: u.name,
    hue: u.hue,
    headline: u.headline,
    email: u.email,
    role: u.role,
    phone: u.phone,
    country: u.country,
    verified: u.verified,
    status: u.status,
    joinedAt: u.joinedAt,
    bio: u.bio,
    rating: u.rating,
    reviewsCount: u.reviewsCount,
    categoryId: u.categoryId,
  };
}

export function userById(id: string): UserRecord {
  const u = db.users.find((x) => x.id === id);
  if (!u) throw new Error(`Unknown user ${id}`);
  return u;
}

export function toCourseDto(c: Course): CourseDto {
  const cat = db.categories.find((x) => x.id === c.categoryId);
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
    lessons: lessonCount(c),
    minutes: courseMinutes(c),
    createdAt: c.createdAt,
    submittedAt: c.submittedAt,
    rejectionReason: c.rejectionReason,
    instructor: toPerson(userById(c.instructorId)),
  };
}

export const progressOf = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));
