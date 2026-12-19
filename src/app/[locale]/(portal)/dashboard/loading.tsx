import { PageSkeleton } from "@/features/student/Skeletons";

/** Navigation inside the student area shows this at once, while the next page is read on the server. */
export default function Loading() {
  return <PageSkeleton />;
}
