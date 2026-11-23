export type ShareRecapOutcome = "shared_image" | "shared_text" | "copied" | "cancelled" | "failed";

async function tryShareFile(input: {
  readonly blob: Blob | null;
  readonly filename: string;
  readonly title: string;
  readonly text: string;
}): Promise<boolean> {
  if (input.blob === null || typeof File === "undefined") return false;
  const file = new File([input.blob], input.filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] }) !== true) return false;
  await navigator.share({ title: input.title, text: input.text, files: [file] });
  return true;
}

async function tryShareText(title: string, text: string): Promise<boolean> {
  if (navigator.share === undefined) return false;
  await navigator.share({ title, text });
  return true;
}

async function tryCopyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText === undefined) return false;
  await navigator.clipboard.writeText(text);
  return true;
}

/** Shares a rendered PNG recap card via Web Share API, falling back to text share or clipboard. */
export async function shareRecapCard(input: {
  readonly blob: Blob | null;
  readonly filename: string;
  readonly title: string;
  readonly text: string;
}): Promise<ShareRecapOutcome> {
  if (typeof navigator === "undefined") return "failed";
  try {
    if (await tryShareFile(input)) return "shared_image";
    if (await tryShareText(input.title, input.text)) return "shared_text";
    if (await tryCopyText(input.text)) return "copied";
    return "failed";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    return "failed";
  }
}

/** Triggers a browser PNG download for a rendered recap card Blob. */
export function downloadRecapPng(blob: Blob | null, filename: string): boolean {
  if (blob === null || typeof document === "undefined") return false;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return true;
}
