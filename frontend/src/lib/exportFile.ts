export const safeName = (name: string) =>
  name
    .trim()
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120) || "export";

const CSS = `
  body { font: 11pt/1.6 system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111; margin: 0 auto; max-width: 46rem; }
  h1 { font-size: 22pt; line-height: 1.2; letter-spacing: -0.02em; margin: 0 0 1.2em; }
  h2 { font-size: 15pt; } h3 { font-size: 12.5pt; }
  h1, h2, h3 { font-weight: 600; break-after: avoid; }
  img, svg { max-width: 100%; }
  blockquote { border-left: 2px solid #bbb; margin: 1em 0; padding-left: 1em; color: #444; }
  pre { background: #f4f4f4; padding: 1em; border-radius: 6px; white-space: pre-wrap; }
  code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 0.9em; }
  table { border-collapse: collapse; } td, th { border: 1px solid #ccc; padding: 0.35em 0.6em; text-align: left; }
  a { color: inherit; }
  ul, ol { padding-left: 1.4em; }
  @page { margin: 20mm; }`;

/** A page as a document of its own, for paper or a PDF. */
export function printable(title: string, body: string) {
  const heading = document.createElement("h1");
  heading.textContent = title;
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style>${heading.outerHTML}<main>${body}</main>`;
}
