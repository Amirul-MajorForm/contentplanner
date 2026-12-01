import Link from "next/link";

export default function NotFound() {
  return (
    <main className="content content-narrow" style={{ margin: "40px auto" }}>
      <div className="card empty">
        That page doesn&apos;t exist, or the idea was deleted. <Link href="/" className="btn-link">Go to ideas</Link>
      </div>
    </main>
  );
}
