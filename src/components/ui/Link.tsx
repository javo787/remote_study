import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * `next/link` with viewport prefetching switched off by default.
 *
 * Every route here is session-dependent (`force-dynamic`), so a prefetch cannot cache anything useful
 * and only costs a server render per visible link. Pass `prefetch` explicitly to opt in.
 *
 * NOTE: do not add a segment-level `loading.tsx` to `(portal)` — on Next 15.5.x it made ~40% of client
 * navigations stall silently (RSC response 200, URL never updated). Use <Suspense> around slow parts instead.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
