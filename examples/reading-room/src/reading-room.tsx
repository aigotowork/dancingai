/** @aiPurpose Own a small reading queue and per-article notes as ordinary local React state. */
import {useState, type FormEvent} from 'react';

type Article = {id: string; category: string; minutes: number; title: string; description: string; paragraphs: readonly string[]};
type MarkSource = (element: Element, position: Pick<Error, 'stack'>) => void;
const articles: readonly Article[] = [
  {id: 'notice-the-small-things', category: 'Practice', minutes: 6, title: 'Notice the small things', description: 'A short field guide to observing the everyday details that shape a useful product.', paragraphs: [
    'Good product work often begins with a small observation: a label that makes someone pause, a form that forgets their place, or a confirmation that arrives too late. These moments are easy to overlook when we already know how everything works.',
    'Choose one ordinary task. Watch the sequence from the first question to the moment the person knows they are finished. Write down what happened before deciding what should change. An observation is more useful when another person can find the same moment.',
    'Then make one modest improvement. Keep the surrounding context, explain the expected effect, and return to the original task. The point is to learn whether the change helps someone continue with less effort.'
  ]},
  {id: 'make-room-for-focus', category: 'Rituals', minutes: 4, title: 'Make room for focus', description: 'Build a quieter start to a day of reading, thinking and making.', paragraphs: [
    'A useful reading ritual starts small. Put one piece of writing within reach, set aside a short block of time, and decide what you hope to learn. A clear question can be more helpful than an ambitious reading target.',
    'When an idea deserves attention, pause and write it in your own words. Connect it to something you are making. A note can be brief and unfinished; its value comes from helping you find the idea again.',
    'Leave a simple starting point for tomorrow. A sentence, a question or a bookmarked passage is enough. Continuity makes it easier to return without reconstructing your entire train of thought.'
  ]},
  {id: 'share-the-work-in-progress', category: 'Collaboration', minutes: 5, title: 'Share the work in progress', description: 'Invite specific feedback while an idea is still easy to change.', paragraphs: [
    'A work in progress can invite a better conversation than a polished presentation. Show a real decision and enough context to understand it. Tell the reader what is settled and where their perspective could help.',
    'Ask about the experience rather than asking whether everything looks good. Can they find the next action? Do they understand the result? What information did they expect to see? Concrete questions lead to concrete observations.',
    'Keep the response connected to the original work. Record the decision, make the change, and show what happened. The shared record helps the next conversation begin where this one ended.'
  ]}
];

/** @aiPurpose Present a searchable reading list with one selected article and independently owned notes.
 * @aiUsage Mount as the second ordinary example project; all business state lasts for this page visit.
 * @aiBehavior Filtering does not replace the selected article. Marking read and saving notes update only this page's React state.
 */
export function ReadingRoom({markSource}: {markSource?: MarkSource} = {}) {
  const [selectedId, setSelectedId] = useState(articles[0].id);
  const [query, setQuery] = useState('');
  const [readIds, setReadIds] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const selected = articles.find(article => article.id === selectedId)!;
  const filtered = articles.filter(article => `${article.title} ${article.category}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="reading-room">
    <a className="skip-link" href="#article">Skip to reading</a>
    <header className="site-header"><a className="wordmark" href="/" aria-label="Reading Room home"><span className="brand-symbol" aria-hidden="true">rr.</span>Reading Room</a><span className="edition">A small library for curious people</span><a href="#notes">Your notes <span aria-hidden="true">↗</span></a></header>
    <main>
      <section className="intro" aria-labelledby="library-title"><div><p className="eyebrow">The quiet corner</p><h1 id="library-title">A little room<br />for a good idea.</h1><p className="intro-copy">Read something useful. Keep a thought.<br />Make a little space for what comes next.</p></div><div className="reading-progress"><span className="progress-number">{readIds.length}<small> / {articles.length}</small></span><p>essays read this visit</p><span className="progress-track" role="progressbar" aria-label="Reading progress" aria-valuemin={0} aria-valuemax={articles.length} aria-valuenow={readIds.length}><span style={{width: `${readIds.length / articles.length * 100}%`}} /></span></div></section>
      <div className="library-layout">
        <aside className="reading-list" aria-label="Reading list"><div className="section-heading"><h2>On the shelf</h2><span>{articles.length} essays</span></div><label className="search-label" htmlFor="reading-search">Find an essay</label><input id="reading-search" type="search" placeholder="Search title or topic…" value={query} onChange={event => setQuery(event.target.value)} />
          <div className="article-links">{filtered.map((article, index) => <button key={article.id} type="button" className="article-link" aria-pressed={article.id === selectedId} onClick={() => setSelectedId(article.id)}><span className="article-index">0{index + 1}</span><span><span className="article-category">{article.category} · {article.minutes} min</span><strong>{article.title}</strong><span className="article-description">{article.description}</span>{readIds.includes(article.id) && <span className="read-badge">Read ✓</span>}</span><span className="article-arrow" aria-hidden="true">↗</span></button>)}</div>
          {filtered.length === 0 && <p className="empty-list">No essays match “{query}”. Try another title or topic.</p>}
          <p className="local-note">An independent local example. Notes and reading progress stay in this page visit; refreshing starts a fresh shelf.</p>
        </aside>
        <ArticleReader key={selected.id} article={selected} read={readIds.includes(selected.id)} note={notes[selected.id] ?? ''} onRead={() => setReadIds(current => current.includes(selected.id) ? current.filter(id => id !== selected.id) : [...current, selected.id])} onSave={note => setNotes(current => ({...current, [selected.id]: note}))} markSource={markSource}/>
      </div>
    </main>
    <footer><span>Reading Room</span><p>Less noise. More room to think.</p><span>Local collection · 2026</span></footer>
  </div>;
}

/** @aiPurpose Render one essay, its read toggle and a real editable reading-note form.
 * @aiUsage Key by article.id so unsaved editor state cannot move to another article.
 * @aiBehavior Save commits a trimmed note to the parent and reports local success; switching articles resets the draft from its own saved note.
 */
export function ArticleReader({article, read, note, onRead, onSave, markSource}: {article: Article; read: boolean; note: string; onRead: () => void; onSave: (note: string) => void; markSource?: MarkSource}) {
  const [draft, setDraft] = useState(note);
  const [saved, setSaved] = useState(false);
  function save(event: FormEvent<HTMLFormElement>) {event.preventDefault(); const next = draft.trim(); onSave(next); setDraft(next); setSaved(true);}
  return <article className="article-reader" id="article" aria-labelledby="article-title"><div className="article-meta"><span>{article.category}</span><span>{article.minutes} minute read</span></div><h2 id="article-title">{article.title}</h2><p className="article-deck">{article.description}</p><div className="article-body">{article.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</div><button type="button" className="read-toggle" onClick={onRead} aria-pressed={read}>{read ? 'Read — mark unread' : 'Mark as read'} <span aria-hidden="true">{read ? '✓' : '→'}</span></button>
    <form className="notes-form" id="notes" onSubmit={save}><div className="section-heading"><label htmlFor="reading-note">A thought to keep</label><span>{draft.length}/600</span></div><p>What would you like to take from this essay?</p><textarea id="reading-note" ref={element => {if (element) markSource?.(element, new Error());}} rows={4} maxLength={600} value={draft} placeholder="An idea, a question, or something to try…" onChange={event => {setDraft(event.target.value); setSaved(false);}} aria-describedby="notes-lifetime" /><div className="note-actions"><p id="notes-lifetime">Saved for this visit. Switching essays discards unsaved edits.</p><button type="submit" className="save-note" disabled={draft.trim() === note}>Save note <span aria-hidden="true">↗</span></button></div><p className="save-status" role="status">{saved ? 'Note saved for this visit.' : ''}</p></form>
  </article>;
}
