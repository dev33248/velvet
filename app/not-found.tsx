import { Shell } from "@/components/Site";

export default function NotFound() {
  return (
    <Shell>
      <section className="market">
        <div className="empty">
          <h3>No signal on this channel.</h3>
          <p>That page doesn't exist. The GPUs are over in the marketplace.</p>
          <a className="pill" href="/market">
            Go to the marketplace
          </a>
        </div>
      </section>
    </Shell>
  );
}
