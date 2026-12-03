'use client';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="lost">
      <h1>The measurement <span className="it">collapsed.</span></h1>
      <div><p className="lead">This page could not be read. Nothing was sent and nothing was signed.</p><button type="button" className="btn" onClick={reset}>Measure again</button></div>
    </section>
  );
}
