"use client";

import type { ErrorInfo } from "next/error";
import { Crashed } from "@/features/shell/Crash";

export default function Broken(info: ErrorInfo) {
  return (
    <main className="h-dvh">
      <Crashed {...info} />
    </main>
  );
}
