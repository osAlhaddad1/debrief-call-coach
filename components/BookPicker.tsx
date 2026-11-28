'use client';
import { useMemo, useState } from 'react';
import { BOOKS } from '@/lib/books';
import { Cover, Icon } from './ui';

export interface BookSelection {
  bookIds: string[];
  customBooks: { title: string; author: string }[];
}

const MAX = 4;

export default function BookPicker({
  value,
  onChange,
  usedIds = [],
}: {
  value: BookSelection;
  onChange: (v: BookSelection) => void;
  usedIds?: string[];
}) {
  const [cat, setCat] = useState('All');
  const [customTitle, setCustomTitle] = useState('');
  const [customAuthor, setCustomAuthor] = useState('');
  const cats = useMemo(() => ['All', ...Array.from(new Set(BOOKS.map((b) => b.category)))], []);
  const count = value.bookIds.length + value.customBooks.length;

  function toggle(id: string) {
    const on = value.bookIds.includes(id);
    if (!on && count >= MAX) return;
    onChange({ ...value, bookIds: on ? value.bookIds.filter((x) => x !== id) : [...value.bookIds, id] });
  }

  function addCustom() {
    if (!customTitle.trim() || count >= MAX) return;
    onChange({ ...value, customBooks: [...value.customBooks, { title: customTitle.trim(), author: customAuthor.trim() }] });
    setCustomTitle('');
    setCustomAuthor('');
  }

  return (
    <div>
      <div className="spread" style={{ marginBottom: 24 }}>
        <div className="seg">
          {cats.map((c) => (
            <button key={c} type="button" className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>
        <span className={`chip ${count ? 'good' : ''}`}>
          <span className="mono">{count}/{MAX}</span> selected
        </span>
      </div>

      <div className="book-grid">
        {BOOKS.filter((b) => cat === 'All' || b.category === cat).map((b) => {
          const on = value.bookIds.includes(b.id);
          return (
            <button
              type="button"
              key={b.id}
              className={`book ${on ? 'on' : ''}`}
              onClick={() => toggle(b.id)}
              disabled={!on && count >= MAX}
              title={b.principles.join('\n')}
            >
              <Cover bookId={b.id} title={b.title} />
              <div className="body">
                <span className="check">
                  <Icon name="check" size={13} stroke={2} />
                </span>
                <div className="t">{b.title}</div>
                <div className="a">
                  {b.author} · {b.year}
                </div>
                <div className="d">{b.oneLiner}</div>
                <div className="meta">
                  <span className="chip" style={{ fontSize: 11 }}>{b.bestFor}</span>
                  {usedIds.includes(b.id) && <span className="chip violet" style={{ fontSize: 11 }}>Used on this call</span>}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {value.customBooks.length > 0 && (
        <div className="row" style={{ marginTop: 20 }}>
          {value.customBooks.map((c, i) => (
            <span key={i} className="book on" style={{ width: 'auto', gridTemplateColumns: '44px auto auto', alignItems: 'center', cursor: 'default' }}>
              <Cover title={c.title} author={c.author} size="sm" />
              <span className="small">{c.title}</span>
              <button
                type="button"
                className="btn ghost sm"
                style={{ padding: 6 }}
                onClick={() => onChange({ ...value, customBooks: value.customBooks.filter((_, j) => j !== i) })}
                aria-label="Remove"
              >
                <Icon name="x" size={14} />
              </button>
            </span>
          ))}
        </div>
      )}

      <details className="more" style={{ marginTop: 24 }}>
        <summary>Use a book that isn’t in the list</summary>
        <div className="row" style={{ alignItems: 'flex-end', marginTop: 14 }}>
          <label className="field" style={{ flex: 2, minWidth: 220 }}>
            <span>Title</span>
            <input className="input" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} placeholder="e.g. The Sales Bible" />
          </label>
          <label className="field" style={{ flex: 1, minWidth: 160 }}>
            <span>Author</span>
            <input className="input" value={customAuthor} onChange={(e) => setCustomAuthor(e.target.value)} placeholder="optional" />
          </label>
          <button type="button" className="btn" style={{ padding: '13px 20px' }} onClick={addCustom} disabled={!customTitle.trim() || count >= MAX}>
            <Icon name="plus" size={15} /> Add
          </button>
        </div>
        <p className="tiny faint" style={{ marginTop: 10 }}>
          The AI uses its own knowledge of the book, and says so when it isn’t confident.
        </p>
      </details>
      <p className="tiny faint" style={{ marginTop: 18 }}>
        1–2 books give the deepest feedback. You can re-run the call with other books anytime. The transcript is reused, so it’s fast.
      </p>
    </div>
  );
}
