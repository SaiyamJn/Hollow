import { printable, safeName } from "@/lib/exportFile";
import { post } from "../bridge";

/** Hand text to the share sheet as a file. */
export async function downloadText(name: string, extension: string, text: string, type: string) {
  post({ type: "share", name: `${safeName(name)}.${extension}`, mime: type, text });
}

/** Open the phone's print screen, which can also save a PDF. */
export async function printHtml(title: string, body: string) {
  post({ type: "print", html: printable(title, body) });
}
