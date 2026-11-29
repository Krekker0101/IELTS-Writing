import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Search, Volume2 } from 'lucide-react';
import type { ToeflWordRecord, WordProgressRecord } from '../../types/toefl';
import { speakEnglishWord } from '../../utils/gameAudio';
import { fetchToeflWords } from './toeflApi';

interface ToeflDictionaryExplorerProps {
  regions: Array<{ regionIndex: number; topic: string }>;
}

const STATE_STYLES: Record<string, string> = {
  new: 'bg-slate-800 text-slate-300 border-white/10',
  learning: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
  recognized: 'bg-sky-500/15 text-sky-300 border-sky-400/35',
  recalled: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35',
  contextual: 'bg-teal-500/15 text-teal-300 border-teal-400/35',
  mastered: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
  needs_revision: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
};

export const ToeflDictionaryExplorer: React.FC<ToeflDictionaryExplorerProps> = ({ regions }) => {
  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<Array<ToeflWordRecord & { progress: WordProgressRecord | null }>>([]);
  const [loading, setLoading] = useState(false);

  const pageSize = 24;

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchToeflWords({
      q: query,
      region: regionFilter,
      state: stateFilter,
      difficulty: difficultyFilter,
      limit: pageSize,
      offset: page * pageSize,
    })
      .then((res) => {
        if (!active) return;
        setTotal(res.total);
        setItems(res.items);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, regionFilter, stateFilter, difficultyFilter, page]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <div className="rounded-3xl bg-slate-900/90 border border-white/10 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="relative md:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Search English word, Tajik/Russian translation, or definition…"
            className="w-full min-h-11 pl-10 pr-4 rounded-xl bg-slate-950 border border-white/15 focus:border-cyan-400 focus:outline-none text-sm text-white"
          />
        </div>

        <select
          value={regionFilter}
          onChange={(e) => {
            setRegionFilter(e.target.value);
            setPage(0);
          }}
          className="min-h-11 px-3 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
        >
          <option value="all">All 18 Regions (1,800 Words)</option>
          {regions.map((r) => (
            <option key={r.regionIndex} value={String(r.regionIndex)}>
              R{r.regionIndex}: {r.topic}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            value={stateFilter}
            onChange={(e) => {
              setStateFilter(e.target.value);
              setPage(0);
            }}
            className="flex-1 min-h-11 px-3 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          >
            <option value="all">All States</option>
            <option value="new">New</option>
            <option value="learning">Learning</option>
            <option value="recognized">Recognized</option>
            <option value="recalled">Recalled</option>
            <option value="contextual">Contextual</option>
            <option value="mastered">Mastered</option>
            <option value="needs_revision">Needs Revision</option>
          </select>

          <select
            value={difficultyFilter}
            onChange={(e) => {
              setDifficultyFilter(e.target.value);
              setPage(0);
            }}
            className="w-28 min-h-11 px-2.5 rounded-xl bg-slate-950 border border-white/15 text-sm text-white"
          >
            <option value="all">Tier All</option>
            <option value="1">Tier 1</option>
            <option value="2">Tier 2</option>
            <option value="3">Tier 3</option>
            <option value="4">Tier 4</option>
            <option value="5">Tier 5</option>
          </select>
        </div>
      </div>

      {/* Count & Pagination Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 font-mono">
        <span className="inline-flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-cyan-300" />
          Showing {items.length} of {total.toLocaleString()} matching words
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-white disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="tabular-nums">
            Page {page + 1} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-white disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Dictionary Cards Grid */}
      {loading ? (
        <div className="py-16 text-center text-sm text-cyan-300">Loading verified TOEFL records…</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((w) => {
            const st = w.progress?.state ?? 'new';
            return (
              <div
                key={w.id}
                className="rounded-2xl bg-slate-900/90 border border-white/10 p-4 space-y-2.5 hover:border-cyan-400/35 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-lg font-extrabold text-white">{w.word}</h4>
                      <span className="text-xs font-mono text-cyan-300">{w.ipa}</span>
                      <span className="text-[11px] font-mono text-slate-400">{w.partOfSpeech}</span>
                    </div>
                    <p className="text-xs text-slate-400 font-mono">
                      {w.id} · Region {w.regionIndex} · Tier {w.difficulty}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                        STATE_STYLES[st] ?? STATE_STYLES.new
                      }`}
                    >
                      {st.replace('_', ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakEnglishWord(w.word)}
                      className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-cyan-300 cursor-pointer"
                      aria-label={`Pronounce ${w.word}`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-200 leading-relaxed">{w.definition}</p>

                <div className="rounded-xl bg-slate-950/75 border border-white/5 px-3 py-2 text-xs space-y-0.5">
                  <p className="text-emerald-300">TJ: {w.tajikTranslation}</p>
                  <p className="text-sky-300">RU: {w.russianTranslation}</p>
                </div>

                <p className="text-xs text-slate-300 italic">“{w.exampleSentence}”</p>

                <div className="text-[11px] text-slate-400 space-y-0.5 pt-1 border-t border-white/5">
                  {w.synonyms.length > 0 && (
                    <p>
                      <strong className="text-slate-300">Synonyms:</strong> {w.synonyms.join(', ')}
                    </p>
                  )}
                  {w.collocations.length > 0 && (
                    <p>
                      <strong className="text-slate-300">Collocations:</strong>{' '}
                      {w.collocations.join(' · ')}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
