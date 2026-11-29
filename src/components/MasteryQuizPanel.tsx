import React, { useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Cpu,
  GraduationCap,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { MasteryQuizPayload, MasteryQuizQuestion } from '../types/ielts';

interface MasteryQuizPanelProps {
  quiz: MasteryQuizPayload | null;
  isLoading: boolean;
  error: string | null;
  engine: 'internal' | 'external';
  onEngineChange: (engine: 'internal' | 'external') => void;
  onRegenerate: (engine?: 'internal' | 'external') => void;
  onAnswerQuestion: (question: MasteryQuizQuestion, isCorrect: boolean) => void;
  onClose: () => void;
  sectionRef?: React.RefObject<HTMLDivElement | null>;
}

const QUESTION_TYPE_LABELS: Record<MasteryQuizQuestion['questionType'], string> = {
  context_replacement: 'Замена в контексте',
  academic_upgrade: 'Академический регистр',
  error_identification: 'Поиск ошибки',
  precision_match: 'Точность лексики',
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const MasteryQuizPanel: React.FC<MasteryQuizPanelProps> = ({
  quiz,
  isLoading,
  error,
  engine,
  onEngineChange,
  onRegenerate,
  onAnswerQuestion,
  onClose,
  sectionRef,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answersByQuestionId, setAnswersByQuestionId] = useState<Record<string, number>>({});
  const [showSummary, setShowSummary] = useState(false);

  // Reset local step state whenever a new quiz ID arrives
  const [trackedQuizId, setTrackedQuizId] = useState<string | null>(quiz?.id ?? null);
  if ((quiz?.id ?? null) !== trackedQuizId) {
    setTrackedQuizId(quiz?.id ?? null);
    setCurrentIndex(0);
    setAnswersByQuestionId({});
    setShowSummary(false);
  }

  const questions = quiz?.questions ?? [];
  const totalCount = questions.length;
  const activeQuestion = questions[currentIndex] ?? null;

  const answeredCount = questions.filter((q) => answersByQuestionId[q.id] !== undefined).length;
  const correctCount = questions.filter(
    (q) => answersByQuestionId[q.id] === q.correctIndex
  ).length;
  const accuracyPercent =
    totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;

  const handleSelectOption = (question: MasteryQuizQuestion, optionIdx: number) => {
    if (answersByQuestionId[question.id] !== undefined) return;
    setAnswersByQuestionId((prev) => ({ ...prev, [question.id]: optionIdx }));
    onAnswerQuestion(question, optionIdx === question.correctIndex);
  };

  return (
    <div
      ref={sectionRef}
      aria-label="Mastery Quiz по словам из журнала ошибок"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 liquid-glass-interactive"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <GraduationCap className="w-4 h-4 text-blue-700 shrink-0" />
            <span>Mastery Quiz</span>
            <span aria-hidden="true">·</span>
            <span>5 вопросов по словам из вашего журнала ошибок</span>
            {quiz && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {correctCount}/{totalCount} верно
                </span>
              </>
            )}
          </div>
          <h3 className="text-lg font-semibold text-slate-900">
            Проверка усвоения проблемной лексики
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              aria-pressed={engine === 'internal'}
              onClick={() => {
                onEngineChange('internal');
                if (quiz && engine !== 'internal') onRegenerate('internal');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                engine === 'internal'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Internal
            </button>
            <button
              type="button"
              aria-pressed={engine === 'external'}
              onClick={() => {
                onEngineChange('external');
                if (quiz && engine !== 'external') onRegenerate('external');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                engine === 'external'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              External AI
            </button>
          </div>

          <button
            type="button"
            onClick={() => onRegenerate(engine)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            Новый квиз
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть Mastery Quiz"
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => onRegenerate(engine)}
            className="font-semibold text-red-900 underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Повторить
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
          <Loader2 className="w-6 h-6 text-blue-700 animate-spin" />
          <p className="text-sm font-medium text-slate-800">
            Формируем 5 вопросов по словам из вашего журнала ошибок…
          </p>
          <p className="text-xs text-slate-500">
            Подбираем реальные фразы и точные академические замены уровня IELTS Band 7.5+.
          </p>
        </div>
      ) : !quiz || totalCount === 0 ? null : showSummary ? (
        /* Completion Summary */
        <div className="space-y-5">
          <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Award className="w-6 h-6 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-base font-semibold text-slate-900">
                  Результат Mastery Quiz:{' '}
                  <span className="font-mono tabular-nums">
                    {correctCount}/{totalCount} ({accuracyPercent}%)
                  </span>
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  {correctCount === totalCount
                    ? 'Отлично! Все 5 слов из журнала ошибок выбраны безошибочно — серия закрепления обновлена.'
                    : correctCount >= 3
                    ? 'Хороший результат! Повторите оставшиеся слова ниже и закрепите их следующим квизом.'
                    : 'Рекомендуем ещё раз просмотреть объяснения и пройти новый набор вопросов.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowSummary(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Разбор вопросов
              </button>
              <button
                type="button"
                onClick={() => onRegenerate(engine)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Пройти новый квиз
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {questions.map((q, idx) => {
              const userChoice = answersByQuestionId[q.id];
              const isRight = userChoice === q.correctIndex;
              return (
                <div
                  key={q.id}
                  className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500">
                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                        #{idx + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{q.subRule}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-900">
                      <span className="text-red-700 line-through">{q.targetWord}</span>
                      <span className="mx-2 text-slate-400">→</span>
                      <span className="text-emerald-800 font-semibold">{q.expectedCorrection}</span>
                    </p>
                    <p className="text-slate-600 leading-relaxed">{q.explanation}</p>
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5 font-semibold whitespace-nowrap">
                    {isRight ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        Верно
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <XCircle className="w-4 h-4" />
                        Повторить
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : activeQuestion ? (
        /* Active Question Step */
        <div className="space-y-5">
          {/* 5-step progress stepper */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
              {questions.map((q, idx) => {
                const chosen = answersByQuestionId[q.id];
                const isDone = chosen !== undefined;
                const isCorrect = isDone && chosen === q.correctIndex;
                const isActive = idx === currentIndex;

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    aria-label={`Вопрос ${idx + 1}${
                      isDone ? (isCorrect ? ' — верно' : ' — ошибка') : ''
                    }`}
                    className={`flex-1 h-8 rounded-lg border text-xs font-mono tabular-nums font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : isDone && isCorrect
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : isDone
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    <span>{idx + 1}</span>
                    {isDone &&
                      (isCorrect ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                      ))}
                  </button>
                );
              })}
            </div>

            <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
              Вопрос {currentIndex + 1} из {totalCount} · Отвечено {answeredCount}/{totalCount}
            </span>
          </div>

          {/* Unboxed word metadata */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-800">
              Слово из журнала: «{activeQuestion.targetWord}»
            </span>
            <span aria-hidden="true">·</span>
            <span>{QUESTION_TYPE_LABELS[activeQuestion.questionType]}</span>
            <span aria-hidden="true">·</span>
            <span>{activeQuestion.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Повторений: ×{activeQuestion.occurrences}
            </span>
          </div>

          {/* Question prompt & context */}
          <div className="space-y-3">
            <p className="text-base font-semibold text-slate-900 leading-snug">
              {activeQuestion.prompt}
            </p>
            {activeQuestion.contextSentence && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed">
                {activeQuestion.contextSentence}
              </div>
            )}
          </div>

          {/* 4 Options */}
          {(() => {
            const chosen = answersByQuestionId[activeQuestion.id];
            const isAnswered = chosen !== undefined;

            return (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeQuestion.options.map((opt, idx) => {
                    const isCorrectOpt = idx === activeQuestion.correctIndex;
                    const isPicked = chosen === idx;

                    let optionStyle =
                      'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-800';
                    if (isAnswered) {
                      if (isCorrectOpt) {
                        optionStyle =
                          'border-emerald-300 bg-emerald-50 text-emerald-950 font-semibold';
                      } else if (isPicked) {
                        optionStyle = 'border-red-300 bg-red-50 text-red-950';
                      } else {
                        optionStyle = 'border-slate-200 bg-slate-50/50 text-slate-500';
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isAnswered}
                        onClick={() => handleSelectOption(activeQuestion, idx)}
                        className={`min-h-[44px] w-full text-left px-4 py-3 text-sm rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                          isAnswered ? 'cursor-default' : 'cursor-pointer'
                        } ${optionStyle}`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono tabular-nums text-xs font-semibold text-slate-500 shrink-0">
                            {OPTION_LETTERS[idx]}.
                          </span>
                          <span className="break-words">{opt}</span>
                        </span>

                        {isAnswered && isCorrectOpt && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                            <CheckCircle2 className="w-4 h-4" />
                            Верно
                          </span>
                        )}
                        {isAnswered && isPicked && !isCorrectOpt && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
                            <XCircle className="w-4 h-4" />
                            Ошибка
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {isAnswered && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-slate-900">
                        <span className="text-red-700 line-through">
                          {activeQuestion.targetWord}
                        </span>
                        <span className="mx-2 text-slate-400">→</span>
                        <span className="text-emerald-800">
                          {activeQuestion.expectedCorrection}
                        </span>
                      </p>
                      <p className="text-slate-600 leading-relaxed">
                        {activeQuestion.explanation}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {currentIndex < totalCount - 1 ? (
                        <button
                          type="button"
                          onClick={() => setCurrentIndex((prev) => prev + 1)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Следующий вопрос
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowSummary(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Award className="w-3.5 h-3.5" />
                          {answeredCount === totalCount ? 'Итоги квиза' : 'Завершить просмотр'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
};
