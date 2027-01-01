import { Router } from "express";
import { prisma } from "../lib/prisma";
import { HttpError, notFound } from "../lib/http";
import { verifyUploadToken } from "../lib/mediaToken";
import { readUpload } from "../lib/uploadStorage";

const router = Router();

// The type comes from whoever uploaded the file, so only formats that can't run
// script in our origin are shown in place. Everything else downloads.
const INLINE = /^(image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf|text\/plain)$/;

// Public on purpose: <img> can't send an Authorization header, so the signed
// token in the URL is what proves access.
router.get("/pages/uploads/:uploadId", async (req, res) => {
  const pageId = String(req.query.pageId ?? "");
  if (!pageId || !verifyUploadToken(req.params.uploadId, pageId, String(req.query.token ?? ""))) {
    throw new HttpError(401, "Invalid upload token");
  }
  const upload = await prisma.pageUpload.findFirst({
    where: { id: req.params.uploadId, pageId, page: { deletedAt: null } },
  });
  if (!upload) throw notFound();
  const data = await readUpload(upload.storageKey).catch((err) => {
    if (err?.code === "ENOENT") throw notFound("File missing");
    throw err;
  });

  const inline = INLINE.test(upload.mimeType);
  res.set({
    "Content-Type": inline ? upload.mimeType : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(upload.filename)}`,
    "Cache-Control": "private, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
  });
  // Chrome's PDF viewer doesn't load in a sandbox, and PDFs can't reach the origin anyway.
  if (upload.mimeType !== "application/pdf") {
    res.set("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  }

  // Safari refuses to play audio and video without range support.
  const range = req.range(data.length);
  if (range === -1) {
    res.status(416).set("Content-Range", `bytes */${data.length}`).end();
  } else if (Array.isArray(range) && range.type === "bytes" && range.length === 1) {
    const [{ start, end }] = range;
    res.status(206).set("Content-Range", `bytes ${start}-${end}/${data.length}`);
    res.end(data.subarray(start, end + 1));
  } else {
    res.end(data);
  }
});

export default router;
