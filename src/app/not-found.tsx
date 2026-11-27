import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16">
      <p className="label-mono text-accent">404 · NOT FOUND</p>
      <h1 className="display mt-4 text-3xl text-heading">That build is not in the ledger</h1>
      <p className="mt-3 max-w-md text-muted">
        The id is not in the database. It may belong to a reset database or a mistyped link.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/runs" className="btn btn-ghost">
          Build history
        </Link>
        <Link href="/build/new" className="btn btn-primary">
          New build
        </Link>
      </div>
    </div>
  );
}
