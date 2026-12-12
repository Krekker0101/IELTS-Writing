import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileEdit,
  Layers,
  Loader2,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { DraftEntry, VocabularyFlashcard } from '../types/ielts';
import { useAIStatus } from '../contexts/AIStatusContext';
import { authorizedFetch } from '../utils/apiFetch';
import { VipUpgradePrompt } from './SubscriptionPricingView';
import {
  scanDraftsForComplexVocabulary,
  type LiveDraftInput,
} from '../utils/draftVocabularyScanner';

interface VocabularyBuilderProps {
  drafts: Record<string, DraftEntry>;
  flashcards: VocabularyFlashcard[];
  onFlashcardsUpdated: (flashcards: VocabularyFlashcard[]) => void;
  liveDraft?: LiveDraftInput;
  compact?: boolean;
  onStartWriting?: () => void;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

type BuilderFilter = 'drafts' | 'all_writing' | 'to_review';

const AUTO_EXTRACT_STORAGE_KEY = 'ielts_vocab_builder_auto_v1';
const LAST_SIG_STORAGE_KEY = 'ielts_vocab_builder_last_sig_v1';

function isDraftCard(card: VocabularyFlashcard): boolean {
  return (
    card.id.startsWith('fc-draft-') ||
    card.sourceCategory.toLowerCase().startsWith('draft')
  );
}

export const VocabularyBuilder: React.FC<VocabularyBuilderProps> = ({
  drafts,
  flashcards,
  onFlashcardsUpdated,
  liveDraft,
  compact = false,
  onStartWriting,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const { beginProcessing, endProcessing } = useAIStatus();

  const [autoExtract, setAutoExtract] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_EXTRACT_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [filter, setFilter] = useState<BuilderFilter>('drafts');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const lastAttemptedSigRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const existingTerms = useMemo(
    () => flashcards.map((c) => c.term.trim().toLowerCase()),
    [flashcards]
  );

  const existingTermsSet = useMemo(() => new Set(existingTerms), [existingTerms]);

  const scan = useMemo(
    () =>
      scanDraftsForComplexVocabulary({
        drafts,
        liveDraft,
        existingTerms,
      }),
    [drafts, liveDraft, existingTerms]
  );

  const draftFlashcards = useMemo(
    () => flashcards.filter(isDraftCard),
    [flashcards]
  );

  const writingFlashcards = useMemo(
    () => flashcards.filter((c) => c.sourceModule === 'writing'),
    [flashcards]
  );

  const activeDeck = useMemo(() => {
    if (filter === 'drafts') {
      return draftFlashcards.length > 0 ? draftFlashcards : writingFlashcards;
    }
    if (filter === 'to_review') {
      const base = draftFlashcards.length > 0 ? draftFlashcards : writingFlashcards;
      return base.filter((c) => !c.mastered);
    }
    return writingFlashcards;
  }, [filter, draftFlashcards, writingFlashcards]);

  const safeIndex =
    activeDeck.length > 0 ? Math.min(activeIndex, activeDeck.length - 1) : 0;
  const currentCard = activeDeck[safeIndex] ?? null;

  const runExtraction = useCallback(
    async (triggeredAutomatically: boolean) => {
      if (!hasVipAccess) {
        if (!triggeredAutomatically) {
          onOpenPricing?.();
        }
        return;
      }
      if (isExtracting || scan.totalWords < 8) return;

      lastAttemptedSigRef.current = scan.signature;
      setIsExtracting(true);
      if (!triggeredAutomatically) {
        setStatusMessage(null);
      }

      beginProcessing(
        `Vocabulary Builder: анализ ${scan.sources.length} черн. (${scan.totalWords} сл.)`,
        35
      );

      try {
        const res = await authorizedFetch('/api/flashcards/from-drafts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            liveDraft,
            maxCards: 6,
          }),
        });
        const data = (await res.json()) as {
          flashcards?: VocabularyFlashcard[];
          addedCount?: number;
          error?: string;
          code?: string;
        };
        if (!res.ok) {
          if (res.status === 403 && data?.code === 'VIP_REQUIRED') {
            onOpenPricing?.();
            return;
          }
          throw new Error(data.error || 'Не удалось извлечь лексику из черновиков.');
        }

        try {
          localStorage.setItem(LAST_SIG_STORAGE_KEY, scan.signature);
        } catch {
          // Ignore storage errors
        }

        if (!isMountedRef.current) return;

        if (Array.isArray(data.flashcards)) {
          onFlashcardsUpdated(data.flashcards);
          setActiveIndex(0);
          setIsFlipped(false);
        }

        const added = data.addedCount ?? 0;
        if (added > 0) {
          setStatusMessage({
            ok: true,
            text: `Добавлено новых карточек из черновиков: ${added} (с определениями и примерами использования).`,
          });
        } else if (!triggeredAutomatically) {
          setStatusMessage({
            ok: true,
            text: 'Все ключевые сложные слова из текущих черновиков уже добавлены в вашу колоду.',
          });
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        setStatusMessage({
          ok: false,
          text:
            err instanceof Error
              ? err.message
              : 'Ошибка при автоматическом извлечении лексики.',
        });
      } finally {
        endProcessing();
        if (isMountedRef.current) {
          setIsExtracting(false);
        }
      }
    },
    [
      isExtracting,
      scan.totalWords,
      scan.sources.length,
      scan.signature,
      liveDraft,
      beginProcessing,
      endProcessing,
      onFlashcardsUpdated,
    ]
  );

  // Automatic extraction when new/updated draft content appears (with debounce for live writing)
  useEffect(() => {
    if (!hasVipAccess || !autoExtract || isExtracting) return;
    if (scan.sources.length === 0 || scan.totalWords < 20) return;

    const needsInitialCards =
      draftFlashcards.length === 0 && scan.candidates.length > 0;
    let lastSavedSig: string | null = null;
    try {
      lastSavedSig = localStorage.getItem(LAST_SIG_STORAGE_KEY);
    } catch {
      lastSavedSig = null;
    }

    const alreadyProcessed =
      lastAttemptedSigRef.current === scan.signature ||
      (lastSavedSig === scan.signature && !needsInitialCards);

    if (alreadyProcessed) return;
    if (scan.candidates.length === 0 && draftFlashcards.length > 0) return;

    const delayMs = liveDraft ? 3500 : 450;
    const timer = window.setTimeout(() => {
      void runExtraction(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    autoExtract,
    isExtracting,
    scan.sources.length,
    scan.totalWords,
    scan.candidates.length,
    scan.signature,
    draftFlashcards.length,
    liveDraft,
    runExtraction,
  ]);

  const handleToggleAutoExtract = () => {
    setAutoExtract((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTO_EXTRACT_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleToggleMastered = async (card: VocabularyFlashcard) => {
    setBusyCardId(card.id);
    try {
      const res = await authorizedFetch(`/api/flashcards/${card.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mastered: !card.mastered }),
      });
      const data = (await res.json()) as {
        flashcards?: VocabularyFlashcard[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Не удалось обновить карточку.');
      if (data.flashcards) onFlashcardsUpdated(data.flashcards);
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Ошибка обновления карточки.',
      });
    } finally {
      setBusyCardId(null);
    }
  };

  const handleDeleteCard = async (id: string) => {
    setBusyCardId(id);
    try {
      const res = await authorizedFetch(`/api/flashcards/${id}`, { method: 'DELETE' });
      const data = (await res.json()) as {
        flashcards?: VocabularyFlashcard[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Не удалось удалить карточку.');
      if (data.flashcards) {
        onFlashcardsUpdated(data.flashcards);
        setIsFlipped(false);
      }
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Ошибка удаления карточки.',
      });
    } finally {
      setBusyCardId(null);
    }
  };

  const goPrev = () => {
    if (activeDeck.length === 0) return;
    setIsFlipped(false);
    setActiveIndex((prev) => (prev - 1 + activeDeck.length) % activeDeck.length);
  };

  const goNext = () => {
    if (activeDeck.length === 0) return;
    setIsFlipped(false);
    setActiveIndex((prev) => (prev + 1) % activeDeck.length);
  };

  const reviewedCount = draftFlashcards.filter((c) => c.mastered).length;

  return (
    <section
      className={`bg-white border border-slate-200 rounded-xl liquid-glass-interactive ${
        compact ? 'p-4 sm:p-5 space-y-4' : 'p-6 space-y-5'
      }`}
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
            <BookOpen className="w-4 h-4 text-blue-700 shrink-0" />
            <span>Vocabulary Builder · Черновики Writing Workspace</span>
            <span className="font-mono tabular-nums text-slate-500">
              · {scan.sources.length} черн. / {scan.totalWords} сл.
            </span>
          </div>
          <h2 className={`${compact ? 'text-base' : 'text-lg'} font-semibold text-slate-900`}>
            Конструктор лексики из ваших черновиков
          </h2>
          <p className="text-xs text-slate-600 max-w-2xl">
            Автоматически находит новые и сложные академические слова в черновиках Writing и превращает их в карточки с определениями и примерами Band 8.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasVipAccess && (
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={autoExtract}
                onChange={handleToggleAutoExtract}
                className="accent-blue-700 cursor-pointer"
              />
              <span>Авто-извлечение</span>
            </label>
          )}

          <button
            type="button"
            onClick={() => void runExtraction(false)}
            disabled={hasVipAccess && (isExtracting || scan.totalWords < 8)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isExtracting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {!hasVipAccess
              ? 'Открыть ИИ-извлечение (VIP)'
              : isExtracting
              ? 'Анализируем черновики…'
              : 'Извлечь из черновиков'}
          </button>
        </div>
      </div>

      {!hasVipAccess && (
        <VipUpgradePrompt
          compact
          featureTitle="ИИ-конструктор словаря из черновиков (VIP)"
          featureDescription="Автоматическое извлечение сложных C1–C2 слов из ваших черновиков с переводами и примерами Band 8 доступно по VIP-подписке."
          onOpenPricing={() => onOpenPricing?.()}
        />
      )}

      {/* Candidate Preview Strip from Live/Saved Drafts */}
      {scan.sources.length > 0 && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <FileEdit className="w-3.5 h-3.5 text-amber-700" />
              Обнаруженная сложная лексика в черновиках
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {scan.candidates.length > 0
                ? `Найдено новых кандидатов: ${scan.candidates.length}`
                : 'Новые сложные слова ещё не найдены'}
            </span>
          </div>

          {scan.candidates.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {scan.candidates.slice(0, 10).map((cand) => {
                const alreadySaved = existingTermsSet.has(cand.word.toLowerCase());
                return (
                  <span
                    key={cand.word}
                    title={cand.contextSentence || cand.draftTitle}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border ${
                      alreadySaved
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-800'
                    }`}
                  >
                    {alreadySaved && <CheckCircle2 className="w-3 h-3 text-emerald-700" />}
                    <span>{cand.word}</span>
                    {cand.count > 1 && (
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">
                        ×{cand.count}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {scan.totalWords < 20
                ? 'Продолжайте писать эссе — при объёме от 20 слов конструктор автоматически выделит сложные слова и академические выражения.'
                : 'Все распознанные сложные слова из черновиков уже сохранены, либо можно нажать «Извлечь из черновиков» для подбора новых C1–C2 альтернатив по теме вашего текста.'}
            </p>
          )}
        </div>
      )}

      {statusMessage && (
        <div
          className={`text-xs rounded-xl px-3.5 py-2.5 border ${
            statusMessage.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Deck Filter Bar */}
      {(draftFlashcards.length > 0 || writingFlashcards.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                {
                  id: 'drafts',
                  label: `Из черновиков (${draftFlashcards.length})`,
                },
                {
                  id: 'to_review',
                  label: `Повторить (${Math.max(0, draftFlashcards.length - reviewedCount)})`,
                },
                {
                  id: 'all_writing',
                  label: `Все карточки Writing (${writingFlashcards.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setActiveIndex(0);
                  setIsFlipped(false);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeDeck.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Карточка {safeIndex + 1} из {activeDeck.length}
            </span>
          )}
        </div>
      )}

      {/* Empty State vs Interactive Flashcard View */}
      {scan.sources.length === 0 && activeDeck.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-2.5">
          <Layers className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            Активных черновиков Writing Workspace пока нет
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Начните любое задание Task 1 или Task 2, и Vocabulary Builder автоматически соберёт сложную лексику из вашего текста в карточки с определениями и примерами.
          </p>
          {onStartWriting && (
            <button
              type="button"
              onClick={onStartWriting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Открыть задание Writing
            </button>
          )}
        </div>
      ) : activeDeck.length === 0 ? (
        <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
          <Layers className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            {isExtracting
              ? 'Формируем карточки с определениями и примерами…'
              : filter === 'to_review'
              ? 'Все карточки из черновиков уже отмечены как изученные!'
              : 'Карточек из черновиков пока нет'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Нажмите «Извлечь из черновиков», чтобы создать персональные карточки для обнаруженных слов.
          </p>
        </div>
      ) : (
        currentCard && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Interactive Flip Card */}
              <div className="lg:col-span-7">
                <div className="flip-card-scene">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setIsFlipped((f) => !f)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        setIsFlipped((f) => !f);
                      } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        goPrev();
                      } else if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        goNext();
                      }
                    }}
                    aria-label={`Карточка ${currentCard.term}. Нажмите, чтобы перевернуть`}
                    className={`flip-card-inner ${
                      compact ? 'min-h-[240px]' : 'min-h-[270px]'
                    } cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-2xl ${
                      isFlipped ? 'is-flipped' : ''
                    }`}
                  >
                    {/* FRONT */}
                    <div
                      className={`flip-card-face bg-white border border-slate-200 rounded-2xl p-6 ${
                        compact ? 'min-h-[240px]' : 'min-h-[270px]'
                      } flex flex-col justify-between ${
                        isFlipped ? 'pointer-events-none' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                        <span className="font-medium text-blue-700">
                          {currentCard.sourceCategory || 'Draft Vocabulary'}
                        </span>
                        <span
                          className={`font-semibold ${
                            currentCard.mastered ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {currentCard.mastered ? 'Изучено' : 'К повторению'}
                        </span>
                      </div>

                      <div className="py-4 text-center space-y-2">
                        <p className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
                          {currentCard.term}
                        </p>
                        {currentCard.originalMistake && (
                          <p className="text-xs text-slate-600">
                            Вместо:{' '}
                            <span className="line-through text-red-700 font-medium">
                              {currentCard.originalMistake}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500">
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>Нажмите, чтобы увидеть определение и пример</span>
                      </div>
                    </div>

                    {/* BACK */}
                    <div
                      className={`flip-card-face flip-card-face-back absolute inset-0 bg-slate-900 text-white border border-slate-800 rounded-2xl p-6 flex flex-col justify-between overflow-y-auto ${
                        !isFlipped ? 'pointer-events-none' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                        <span className="font-semibold text-white">{currentCard.term}</span>
                        <span className="font-mono tabular-nums">
                          Повторений: {currentCard.reviewCount}
                        </span>
                      </div>

                      <div className="space-y-3 my-auto py-2">
                        <div>
                          <p className="text-[11px] font-semibold text-slate-400">
                            Определение и значение
                          </p>
                          <p className="text-sm sm:text-base font-semibold text-white mt-0.5 leading-snug">
                            {currentCard.translationOrMeaning}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-white/10">
                          <p className="text-[11px] font-semibold text-slate-400">
                            Пример использования (IELTS Band 8)
                          </p>
                          <p className="text-xs sm:text-sm text-emerald-200 mt-0.5 leading-relaxed">
                            «{currentCard.exampleSentence}»
                          </p>
                        </div>

                        {currentCard.correctionTip && (
                          <div className="pt-2 border-t border-white/10">
                            <p className="text-xs text-slate-300 leading-relaxed">
                              {currentCard.correctionTip}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 pt-1">
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>Нажмите, чтобы перевернуть обратно</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Deck Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 mt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={goPrev}
                      disabled={activeDeck.length <= 1}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Назад
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsFlipped((f) => !f)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Перевернуть
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      disabled={activeDeck.length <= 1}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      Вперёд
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyCardId === currentCard.id}
                      onClick={() => void handleToggleMastered(currentCard)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        currentCard.mastered
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {currentCard.mastered ? 'На повторение' : 'Знаю слово'}
                    </button>

                    <button
                      type="button"
                      disabled={busyCardId === currentCard.id}
                      onClick={() => void handleDeleteCard(currentCard.id)}
                      aria-label="Удалить карточку"
                      title="Удалить карточку"
                      className="p-1.5 text-slate-400 hover:text-red-700 bg-white border border-slate-200 rounded-lg hover:border-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Word List + Instant Definition/Example Summary */}
              <div className="lg:col-span-5 flex flex-col gap-2 max-h-[320px] overflow-y-auto pr-1">
                {activeDeck.map((card, idx) => {
                  const isActive = idx === safeIndex;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        setIsFlipped(false);
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">{card.term}</span>
                        {card.mastered && (
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive ? 'text-emerald-400' : 'text-emerald-600'
                            }`}
                          />
                        )}
                      </div>
                      <p
                        className={`text-[11px] line-clamp-1 ${
                          isActive ? 'text-slate-200' : 'text-slate-600'
                        }`}
                      >
                        {card.translationOrMeaning}
                      </p>
                      <p
                        className={`text-[11px] line-clamp-1 italic ${
                          isActive ? 'text-emerald-200' : 'text-slate-500'
                        }`}
                      >
                        «{card.exampleSentence}»
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )
      )}
    </section>
  );
};
