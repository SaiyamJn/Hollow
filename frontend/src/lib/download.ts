import { printable, safeName } from "./exportFile";

/** Save text as a file. Phones get the share sheet, where "Save to Files" lives. */
export async function downloadText(name: string, extension: string, text: string, type: string) {
  const file = new File([text], `${safeName(name)}.${extension}`, { type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return; // closed on purpose
    }
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement("a"), { href: url, download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Open the print dialog (and with it "Save as PDF") for a piece of HTML. */
export async function printHtml(title: string, body: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = printable(title, body);
  await new Promise((ready) => {
    // Its load event also waits for the pictures.
    frame.addEventListener("load", ready, { once: true });
    document.body.append(frame);
  });
  const win = frame.contentWindow!;
  const done = () => frame.remove();
  win.addEventListener("afterprint", () => setTimeout(done, 500));
  setTimeout(done, 5 * 60_000);
  // The print dialog suggests the title of the top page as the file name.
  const before = document.title;
  document.title = safeName(title);
  win.focus();
  win.print();
  document.title = before;
}
