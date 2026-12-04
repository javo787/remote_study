import { notFound } from "next/navigation";

/** Unknown URLs under a valid locale render the localised not-found page inside the root layout. */
export default function CatchAll() {
  notFound();
}
