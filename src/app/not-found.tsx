import Link from "next/link";

export default function NotFound() {
  return (
    <main className="paper-grid grid min-h-dvh place-items-center px-5">
      <div className="card max-w-md p-8 text-center">
        <p className="label">Error 404 · return to sender</p>
        <h1 className="display mt-3 text-4xl min-[22.5rem]:text-5xl">Lost in transit.</h1>
        <p className="mt-4 text-ink-2">That page doesn&apos;t exist, or you don&apos;t have access to it.</p>
        <Link href="/" className="btn btn-signal mt-8">Back to home</Link>
      </div>
    </main>
  );
}
