import { fmt, getDictionary } from "@/lib/i18n";
import { workThumb } from "@/lib/media";
import type { Locale } from "@/types";

/** Photos of the notebook as small squares; a tap opens the full picture (readable handwriting) in a new tab. */
export function WorkPhotos({ images, locale }: { images: string[]; locale: Locale }) {
  if (!images.length) return null;
  const h = getDictionary(locale).homework;
  return (
    <ul className="flex flex-wrap gap-2">
      {images.map((src, i) => (
        <li key={src}>
          <a href={src} target="_blank" rel="noopener noreferrer nofollow" className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary already resizes and picks the format */}
            <img src={workThumb(src)} alt={fmt(h.photoN, { n: i + 1 })} loading="lazy" className="size-24 rounded-xl object-cover ring-1 ring-line" />
          </a>
        </li>
      ))}
    </ul>
  );
}
