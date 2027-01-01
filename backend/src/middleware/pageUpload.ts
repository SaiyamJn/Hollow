import multer from "multer";

// Any type is accepted. What browsers may show in place is decided when the
// file is served (routes/uploads.ts).
export const pageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  defParamCharset: "utf8",
} as multer.Options);
