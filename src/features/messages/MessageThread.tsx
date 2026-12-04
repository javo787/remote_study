"use client";

import { SendHorizonal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { markReadAction, sendMessageAction } from "./actions";

export interface ThreadMessage {
  id: string;
  mine: boolean;
  text: string;
  time: string;
}

/** Scrollable bubbles + composer. Marks the conversation read once and keeps the view pinned to the newest message. */
export function MessageThread({ conversationId, messages, unread }: { conversationId: string; messages: ThreadMessage[]; unread: number }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(sendMessageAction.bind(null, conversationId, locale), null);

  useEffect(() => {
    if (unread > 0) void markReadAction(conversationId).then(() => router.refresh());
  }, [conversationId, unread, router]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, conversationId]);

  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);

  const failed = state && !state.ok ? state : null;

  return (
    <>
      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-6" role="log" aria-live="polite" aria-label={t.nav.items.messages}>
        {messages.map((m) => (
          <div key={m.id} className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5 text-sm sm:max-w-[70%]", m.mine ? "rounded-ee-md bg-brand text-[var(--on-primary)]" : "rounded-es-md bg-raised text-ink")}>
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
              <p className={cn("mt-1 text-[11px]", m.mine ? "text-white/75" : "text-muted")}>{m.time}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form ref={form} action={action} className="border-t border-line/70 p-3 sm:p-4">
        <label htmlFor="message-text" className="sr-only">
          {t.messages.write}
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="message-text"
            name="text"
            rows={1}
            required
            maxLength={2000}
            placeholder={t.messages.write}
            aria-invalid={failed ? true : undefined}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                form.current?.requestSubmit();
              }
            }}
            className="max-h-32 min-h-11 flex-1 resize-none rounded-xl bg-field px-3.5 py-2.5 text-sm text-ink outline-none ring-1 ring-inset ring-line placeholder:text-muted focus:ring-2 focus:ring-brand aria-[invalid=true]:ring-[var(--bad)]"
          />
          <Button type="submit" size="md" className="h-11 shrink-0">
            <SendHorizonal className="size-4 flip-rtl" aria-hidden="true" />
            <span className="hidden sm:inline">{t.messages.send}</span>
          </Button>
        </div>
        {failed && failed.error !== "invalid" && (
          <p role="alert" className="mt-2 text-xs font-medium text-[var(--st-bad-fg)]">
            {t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}
          </p>
        )}
      </form>
    </>
  );
}
