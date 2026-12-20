import { isUploadedVideo, youTubeEmbedUrl } from "@/lib/media";

/** Responsive YouTube (unlisted) player. Lazy-loaded; only rendered for enrolled students. */
export function LessonPlayer({ id, title }: { id: string; title: string }) {
  if (isUploadedVideo(id)) return <video src={id} title={title} controls playsInline preload="none" className="aspect-video w-full bg-black" />;
  return (
    <div className="aspect-video w-full bg-black">
      <iframe
        src={youTubeEmbedUrl(id)}
        title={title}
        loading="lazy"
        allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="size-full border-0"
      />
    </div>
  );
}
