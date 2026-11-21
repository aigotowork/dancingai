import { WorkItemList } from "./WorkItemList";

export function WorkQueuePage() {
  return (
    <section className="work-queue-page" aria-label="Readiness queue">
      <header className="queue-header">
        <p className="eyebrow">Release R-204</p>
        <h2>Readiness queue</h2>
        <p className="queue-description">Resolve two checks before the release window.</p>
      </header>

      <div className="queue-grid">
        <QueueSummary />
        <WorkItemList />
      </div>
    </section>
  );
}

export function QueueSummary() {
  return (
    <section className="queue-summary" aria-label="Queue summary">
      <p className="section-label">At a glance</p>
      <dl>
        <div>
          <dt>Open items</dt>
          <dd>2</dd>
        </div>
        <div>
          <dt>Owners</dt>
          <dd>2</dd>
        </div>
        <div>
          <dt>Evidence checks</dt>
          <dd>120</dd>
        </div>
      </dl>
    </section>
  );
}
