const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

export function safeUrl(value: string): string {
  const url = new URL(value);
  const allowed =
    url.protocol === "https:" ||
    (process.env.NODE_ENV !== "production" && url.protocol === "http:");
  if (!allowed) throw new Error(`Unsafe URL in email: ${url.protocol}`);
  return url.toString();
}
