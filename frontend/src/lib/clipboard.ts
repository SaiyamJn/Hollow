/** Copy text. Browsers only offer the clipboard on https, and home servers are often plain http. */
export async function copyText(text: string) {
  try {
    return await navigator.clipboard.writeText(text);
  } catch {
    // Not offered or not allowed: the old way still works.
  }
  const field = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
  field.style.cssText = "position:fixed;opacity:0";
  const focused = document.activeElement as HTMLElement | null;
  document.body.append(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  focused?.focus();
  if (!copied) throw new Error("Copying was refused");
}
