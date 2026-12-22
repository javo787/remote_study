/**
 * Asks the server to throw away a package that was sent and will not be used. Meant to work while the page is going
 * away, so it is a request that is allowed to outlive the page (`keepalive`) and not a Server Action, which at that
 * moment would be posted to the page being moved to and go nowhere. Best effort: what is left is swept up later.
 */
export function discardStaged(deckId: string, key: string): void {
  try {
    void fetch("/api/cards/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deckId, key }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* nothing more can be done from here */
  }
}

/**
 * Sends a file straight to the bucket, to the address the server signed for it. `XMLHttpRequest` because `fetch` cannot
 * report how much has gone. `request` is where the caller can find the running request to abort it.
 */
export function sendFile(
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress: (percent: number) => void,
  request: { current: XMLHttpRequest | null },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    request.current = xhr;
    xhr.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.floor((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`status ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("aborted"));
    xhr.send(file);
  });
}
