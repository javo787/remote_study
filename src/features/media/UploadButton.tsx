"use client";

import { Upload } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import type { UploadKind } from "@/server/cloudinary";
import { saveUploadAction, signUploadAction } from "./actions";

const TEXT = {
  en: { avatar: "Upload photo", cover: "Upload cover", video: "Upload video", work: "Add a photo", big: "The file is too large", fail: "Upload failed. Try again", off: "Uploads are not set up yet" },
  ru: { avatar: "Загрузить фото", cover: "Загрузить обложку", video: "Загрузить видео", work: "Добавить фото", big: "Файл слишком большой", fail: "Не удалось загрузить. Попробуйте ещё раз", off: "Загрузка пока не подключена" },
  tg: { avatar: "Боргузории сурат", cover: "Боргузории муқова", video: "Боргузории видео", work: "Илова кардани сурат", big: "Файл аз ҳад калон аст", fail: "Боргузорӣ нашуд. Аз нав кӯшиш кунед", off: "Боргузорӣ ҳоло пайваст нашудааст" },
  uz: { avatar: "Rasm yuklash", cover: "Muqova yuklash", video: "Video yuklash", work: "Rasm qo‘shish", big: "Fayl juda katta", fail: "Yuklab bo‘lmadi. Qayta urinib ko‘ring", off: "Yuklash hali ulanmagan" },
};

/** Shrinks a photo in the browser before upload: saves mobile traffic on a weak connection. */
async function shrink(file: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: img.width * k, height: img.height * k });
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // e.g. HEIC the browser cannot decode: Cloudinary converts it
  }
}

export function UploadButton({ kind, courseId, onDone }: { kind: UploadKind; courseId?: string; onDone?: (url: string) => void }) {
  const { locale } = useI18n();
  const t = TEXT[locale as keyof typeof TEXT] ?? TEXT.ru;
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function upload(file: File) {
    setError("");
    if (file.size > (kind === "video" ? 100 : 10) * 1024 * 1024) return setError(t.big);
    setPercent(0);
    try {
      const signed = await signUploadAction(kind);
      if (!signed) return setError(t.off);
      const body = new FormData();
      Object.entries(signed.fields).forEach(([k, v]) => body.append(k, v));
      body.append("file", kind === "video" ? file : await shrink(file));
      // XMLHttpRequest rather than fetch: it reports upload progress.
      const publicId = await new Promise<string>((done, fail) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", signed.url);
        xhr.upload.onprogress = (e) => e.lengthComputable && setPercent(Math.round((e.loaded / e.total) * 100));
        xhr.onload = () => (xhr.status === 200 ? done(JSON.parse(xhr.responseText).public_id) : fail());
        xhr.onerror = () => fail();
        xhr.send(body);
      });
      const url = await saveUploadAction(kind, publicId, courseId);
      if (!url) return setError(t.fail);
      onDone?.(url);
    } catch {
      setError(t.fail);
    } finally {
      setPercent(null);
    }
  }

  return (
    <div>
      <input
        id={`upload-${kind}-${courseId ?? ""}`}
        type="file"
        hidden
        accept={kind === "video" ? "video/mp4,video/quicktime,video/webm" : "image/*"}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      <Button type="button" variant="soft" disabled={percent !== null} onClick={(e) => (e.currentTarget.previousElementSibling as HTMLInputElement).click()}>
        <Upload className="size-4" aria-hidden="true" />
        {percent === null ? t[kind] : `${percent}%`}
      </Button>
      {error && <p role="alert" className="mt-1 text-sm text-red-500">{error}</p>}
    </div>
  );
}
