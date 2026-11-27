"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[hexade] render error", error);
  }, [error]);

  return (
    <div className="py-12">
      <p className="eyebrow">Unhandled fault</p>
      <h1 className="display mt-3 text-3xl text-heading">This page hit an unexpected error</h1>
      <p className="mt-3 max-w-lg text-muted">
        The failure was logged on the server. Retry, or head back to the dashboard while the rest
        of the instrument keeps running.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={reset} className="btn btn-primary">
          Try again
        </button>
        <Link href="/" className="btn btn-ghost">
          Dashboard
        </Link>
      </div>
    </div>
  );
}
