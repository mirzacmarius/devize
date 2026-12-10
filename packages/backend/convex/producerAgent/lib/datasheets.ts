// Which of the documents research found the agent reads for a sample norm:
// the first one that is a PDF, by its address. Pages that only link to the
// sheet are left out, so the model reads the sheet itself.

export function isPdfUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      parsed.pathname.toLowerCase().endsWith(".pdf")
    );
  } catch {
    return false;
  }
}

export function pickDatasheet(
  docs: readonly { title: string; url: string }[],
): { title: string; url: string } | undefined {
  const doc = docs.find((candidate) => isPdfUrl(candidate.url));
  return doc ? { title: doc.title.slice(0, 200), url: doc.url } : undefined;
}
