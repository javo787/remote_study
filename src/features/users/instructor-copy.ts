import type { Locale } from "@/types";

type Copy = Record<"subtitle" | "fresh" | "students" | "courses" | "reviews" | "from" | "profile" | "about" | "teaches" | "noCourses" | "trust", string>;

export const instructorCopy: Record<Locale, Copy> = {
  ru: { subtitle: "ММТ и английский: выберите своего преподавателя", fresh: "Новый преподаватель", students: "Учеников", courses: "Курсов", reviews: "Отзывы", from: "от", profile: "Открыть профиль", about: "О преподавателе", teaches: "Курсы преподавателя", noCourses: "Курсы скоро появятся", trust: "Заявку каждого преподавателя проверяет Anvil Academy" },
  tg: { subtitle: "ММТ ва забони англисӣ: омӯзгори худро интихоб кунед", fresh: "Омӯзгори нав", students: "Хонандагон", courses: "Курсҳо", reviews: "Тақризҳо", from: "аз", profile: "Кушодани профил", about: "Дар бораи омӯзгор", teaches: "Курсҳои омӯзгор", noCourses: "Курсҳо ба зудӣ пайдо мешаванд", trust: "Дархости ҳар омӯзгорро Anvil Academy месанҷад" },
  uz: { subtitle: "MMT va ingliz tili: o‘qituvchingizni tanlang", fresh: "Yangi o‘qituvchi", students: "O‘quvchilar", courses: "Kurslar", reviews: "Sharhlar", from: "boshlab", profile: "Profilni ochish", about: "O‘qituvchi haqida", teaches: "O‘qituvchi kurslari", noCourses: "Kurslar tez orada paydo bo‘ladi", trust: "Har bir o‘qituvchi arizasini Anvil Academy tekshiradi" },
  en: { subtitle: "University entrance and English: choose your teacher", fresh: "New teacher", students: "Students", courses: "Courses", reviews: "Reviews", from: "from", profile: "View profile", about: "About the teacher", teaches: "Courses by this teacher", noCourses: "Courses are coming soon", trust: "Anvil Academy reviews every teacher application" },
};
