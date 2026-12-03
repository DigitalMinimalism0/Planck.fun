'use client';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="lost">
      <h1>The measurement collapsed.</h1>
      <div><p>This page could not be loaded. Nothing was sent and nothing was signed.</p><button type="button" className="btn btn--go" onClick={reset}>Try again</button></div>
    </section>
  );
}
