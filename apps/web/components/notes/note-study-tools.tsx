'use client';

import { useState } from 'react';

type Flashcard = { id: string; front: string; back: string; status: 'new' | 'got_it' | 'review_again' };
type Extras = { noteId: string; userId: string; flashcards: Flashcard[]; mnemonics: string[]; updatedAt: string } | null;

export function NoteStudyTools({ noteId, initialExtras }: { noteId: string; initialExtras: Extras }) {
  const [extras, setExtras] = useState<Extras>(initialExtras);
  const [showCards, setShowCards] = useState(false);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [cards, setCards] = useState<Flashcard[]>(initialExtras?.flashcards ?? []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mnemonics, setMnemonics] = useState<string[]>(initialExtras?.mnemonics ?? []);
  const [showMnemonics, setShowMnemonics] = useState(false);
  const [loadingMn, setLoadingMn] = useState(false);

  async function generateFlashcards() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/notes/${noteId}/flashcards/generate`, { method: 'POST' });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.data?.extras) {
        setError(payload?.error?.message ?? 'Could not make flashcards.');
        return;
      }
      setExtras(payload.data.extras);
      setCards(payload.data.extras.flashcards ?? []);
      setShowCards(true);
      setIndex(0);
      setFlipped(false);
    } catch {
      setError('Could not make flashcards.');
    } finally {
      setLoading(false);
    }
  }

  async function generateMnemonics() {
    setLoadingMn(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/notes/${noteId}/mnemonics/generate`, { method: 'POST' });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.data?.extras) {
        setError(payload?.error?.message ?? 'Could not make mnemonics.');
        return;
      }
      setExtras(payload.data.extras);
      setMnemonics(payload.data.extras.mnemonics ?? []);
      setShowMnemonics(true);
    } catch {
      setError('Could not make mnemonics.');
    } finally {
      setLoadingMn(false);
    }
  }

  async function saveCards(next: Flashcard[]) {
    setCards(next);
    await fetch(`/api/v1/notes/${noteId}/study-extras`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ flashcards: next }),
    });
  }

  function mark(status: 'got_it' | 'review_again') {
    if (!cards[index]) return;
    const next = cards.map((c, i) => (i === index ? { ...c, status } : c));
    void saveCards(next);
  }

  function shuffle() {
    const next = [...cards].sort(() => Math.random() - 0.5);
    setCards(next);
    setIndex(0);
    setFlipped(false);
  }

  const current = cards[index];

  return (
    <section className="rounded-md border border-slate-200 bg-white p-4 space-y-3">
      <h2 className="text-base font-semibold text-slate-900">Study tools (AI)</h2>
      <p className="text-xs text-slate-500">AI-made content. Review it before you trust it.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => (cards.length ? setShowCards((v) => !v) : void generateFlashcards())} disabled={loading} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900">
          {loading ? 'Making…' : cards.length ? (showCards ? 'Hide flashcards' : 'Flashcards') : 'Flashcards'}
        </button>
        {cards.length ? (
          <button type="button" onClick={() => void generateFlashcards()} disabled={loading} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900">
            Regenerate flashcards
          </button>
        ) : null}
        <button type="button" onClick={() => (mnemonics.length ? setShowMnemonics((v) => !v) : void generateMnemonics())} disabled={loadingMn} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900">
          {loadingMn ? 'Making…' : mnemonics.length ? (showMnemonics ? 'Hide mnemonics' : 'Mnemonics') : 'Mnemonics'}
        </button>
        {mnemonics.length ? (
          <button type="button" onClick={() => void generateMnemonics()} disabled={loadingMn} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900">
            Regenerate mnemonics
          </button>
        ) : null}
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      {showCards && cards.length > 0 ? (
        <div className="space-y-3">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 min-h-[8rem]">
            <p className="text-sm font-medium text-slate-900">{current ? (flipped ? current.back : current.front) : ''}</p>
            <button type="button" onClick={() => setFlipped((v) => !v)} className="mt-2 text-xs text-slate-600 underline">Flip</button>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <button type="button" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} className="rounded-md border border-slate-300 px-3 py-1">Previous</button>
            <button type="button" onClick={() => setIndex((i) => Math.min(cards.length - 1, i + 1))} disabled={index === cards.length - 1} className="rounded-md border border-slate-300 px-3 py-1">Next</button>
            <button type="button" onClick={shuffle} className="rounded-md border border-slate-300 px-3 py-1">Shuffle</button>
            <button type="button" onClick={() => mark('got_it')} className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1 text-emerald-900">Got it</button>
            <button type="button" onClick={() => mark('review_again')} className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1 text-amber-900">Review again</button>
          </div>
          <p className="text-xs text-slate-500">Card {index + 1} of {cards.length} · {current?.status ?? 'new'}</p>
        </div>
      ) : null}

      {showMnemonics && mnemonics.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-800">
          {mnemonics.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
