import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { CoachPersona, CoachVisualState, UserProfile } from '../types/ielts';
import { CoachMascot } from './CoachMascot';
import { VipUpgradePrompt } from './SubscriptionPricingView';
import { useTurnCoachSession, type TurnCoachPhase } from '../hooks/useTurnCoachSession';

interface AICoachViewProps {
  userProfile: UserProfile;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  hasVipAccess?: boolean;
  onOpenPricing?: () => void;
}

const STARTER_TOPICS = [
  'Everyday Routines & Work-Life Balance',
  'Technology, AI & Future Skills',
  'Travel, Cities & Cultural Heritage',
  'Books, Films & Creative Hobbies',
];

function formatRecTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getTurnStatusCaption(params: {
  phase: TurnCoachPhase;
  emotion: CoachVisualState;
  mistakeStreak: number;
  isMuted: boolean;
}): { label: string; toneClass: string } {
  const { phase, emotion, mistakeStreak, isMuted } = params;

  if (phase === 'idle') {
    return {
      label: 'Нажмите на тренера или кнопку ниже — он начнёт диалог и задаст первый вопрос',
      toneClass: 'text-slate-700 bg-white/80 border-slate-200',
    };
  }
  if (phase === 'error') {
    return {
      label: 'Сбой связи с тренером · Нажмите на тренера, чтобы попробовать снова',
      toneClass: 'text-red-700 bg-red-50 border-red-200',
    };
  }
  if (phase === 'coach_thinking') {
    return {
      label: 'Тренер обдумывает ответ и готовит следующий вопрос…',
      toneClass: 'text-sky-800 bg-sky-50 border-sky-200',
    };
  }
  if (emotion === 'angry_fire') {
    return {
      label:
        phase === 'coach_speaking'
          ? `Разозлился (${mistakeStreak} ошибки подряд) · Разбирает ошибку голосом`
          : `Горит голова (${mistakeStreak} подряд) · Ответьте и нажмите на тренера`,
      toneClass: 'text-red-700 bg-red-50 border-red-200',
    };
  }
  if (emotion === 'teasing') {
    return {
      label:
        phase === 'coach_speaking'
          ? 'Подшучивает и объясняет нюанс в речи…'
          : 'Ждёт ваш ответ · Когда закончите — нажмите на тренера',
      toneClass: 'text-purple-700 bg-purple-50 border-purple-200',
    };
  }
  if (emotion === 'calming_down') {
    return {
      label:
        phase === 'coach_speaking'
          ? 'Хвалит за точное исправление!'
          : 'Отличный темп · Отвечайте и нажмите на тренера',
      toneClass: 'text-teal-700 bg-teal-50 border-teal-200',
    };
  }
  if (phase === 'coach_speaking') {
    return {
      label: 'Тренер говорит вопрос · Дослушайте или нажмите на него, чтобы ответить сразу',
      toneClass: 'text-[#FF4B3A] bg-red-50 border-red-200',
    };
  }
  if (isMuted) {
    return {
      label: 'Микрофон выключен · Включите звук или напишите ответ текстом ниже',
      toneClass: 'text-amber-800 bg-amber-50 border-amber-200',
    };
  }
  return {
    label: 'Ваш ход · Отвечайте вслух спокойно, затем нажмите на тренера',
    toneClass: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  };
}

export const AICoachView: React.FC<AICoachViewProps> = ({
  userProfile,
  onUpdateProfile,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const [topic, setTopic] = useState(STARTER_TOPICS[0]);
  const [inputText, setInputText] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const {
    phase,
    isMicActive,
    isMuted,
    isSpeaking,
    isThinking,
    isWaitingUser,
    speechLevel,
    micLevel,
    recordingSec,
    coachEmotion,
    mistakeStreak,
    liveSubtitle,
    isSubtitleVisible,
    latestGentleFix,
    history,
    errorMsg,
    canReplayLast,
    startSession,
    stopSession,
    finishUserTurn,
    skipCoachSpeaking,
    replayLastQuestion,
    restartUserRecording,
    toggleMute,
    sendTextTurn,
    changeTopic,
  } = useTurnCoachSession();

  const isSessionActive = phase !== 'idle' && phase !== 'error';

  const handleStartSession = () => {
    void startSession({
      topic,
      persona: userProfile.coachPersona,
      voiceName: userProfile.coachVoice,
      speed: userProfile.coachSpeed,
      onProfileXp: (xp, streakDays) => {
        void onUpdateProfile({ xp, streakDays });
      },
    });
  };

  const handleSelectTopic = (nextTopic: string) => {
    setTopic(nextTopic);
    if (isSessionActive) {
      void changeTopic(nextTopic);
    }
  };

  const handleSwitchPersona = async (persona: CoachPersona) => {
    await onUpdateProfile({ coachPersona: persona });
    if (isSessionActive) {
      void startSession({
        topic,
        persona,
        voiceName: userProfile.coachVoice,
        speed: userProfile.coachSpeed,
        onProfileXp: (xp, streakDays) => {
          void onUpdateProfile({ xp, streakDays });
        },
      });
    }
  };

  const handleMascotPress = () => {
    if (isThinking) return;
    if (phase === 'idle' || phase === 'error') {
      handleStartSession();
      return;
    }
    if (phase === 'coach_speaking') {
      skipCoachSpeaking();
      return;
    }
    if (phase === 'waiting_user') {
      void finishUserTurn();
    }
  };

  const mascotAriaLabel =
    phase === 'idle' || phase === 'error'
      ? 'Начать голосовой диалог с AI Coach'
      : phase === 'coach_thinking'
      ? 'Тренер готовит ответ'
      : phase === 'coach_speaking'
      ? 'Пропустить речь тренера и перейти к ответу'
      : 'Закончить ответ и отправить его тренеру';

  const mascotRingClasses =
    phase === 'waiting_user'
      ? 'border-emerald-400/90 bg-emerald-50/75 shadow-[0_0_0_6px_rgba(16,185,129,0.14),0_18px_38px_-14px_rgba(16,185,129,0.42)] hover:border-emerald-500'
      : phase === 'coach_speaking'
      ? 'border-[#FF4B3A]/75 bg-rose-50/70 shadow-[0_0_0_6px_rgba(255,75,58,0.12),0_18px_38px_-14px_rgba(255,75,58,0.35)] hover:border-[#FF4B3A]'
      : phase === 'coach_thinking'
      ? 'border-sky-300/90 bg-sky-50/75 shadow-[0_14px_30px_-14px_rgba(14,165,233,0.3)] cursor-wait'
      : 'border-white/90 bg-white/80 shadow-[0_16px_36px_-14px_rgba(15,23,42,0.22)] hover:border-[#FF4B3A]/60';

  const caption = getTurnStatusCaption({
    phase,
    emotion: coachEmotion,
    mistakeStreak,
    isMuted,
  });

  return (
    <div className="max-w-[980px] mx-auto px-6 py-8 space-y-6">
      {/* Header & Persona Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#FF4B3A] inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Пошаговый голосовой диалог · Вопрос тренера → Ваш ответ → Нажатие на него
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">AI Coach Voice Practice</h1>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0 self-start sm:self-auto border border-white/75 liquid-glass-interactive">
          {(
            [
              { id: 'strict', label: 'Требовательный' },
              { id: 'classic', label: 'Классический' },
              { id: 'supportive', label: 'Поддерживающий' },
            ] as Array<{ id: CoachPersona; label: string }>
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => void handleSwitchPersona(p.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                userProfile.coachPersona === p.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {!hasVipAccess ? (
        <VipUpgradePrompt
          featureTitle="AI Coach Voice Practice — только для VIP"
          featureDescription="Живой пошаговый голосовой наставник с мгновенным исправлением ошибок, выбором строгости экзаменатора и потоковой озвучкой доступен по VIP-подписке или бесплатно для администраторов."
          highlights={[
            'Голосовой диалог без задержек и обрывов пауз',
            'Мгновенные грамматические и лексические правки в реальном времени',
            'Выбор характера тренера: строгий, классический, поддерживающий',
            'Доступ на несколько дней перед экзаменом, неделю, месяц или год',
          ]}
          onOpenPricing={() => onOpenPricing?.()}
        />
      ) : (
      <>
      {/* Topic Starters */}
      <div className="flex flex-wrap items-center gap-2">
        {STARTER_TOPICS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => handleSelectTopic(t)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl border cursor-pointer transition-colors liquid-glass-interactive liquid-glass-clickable ${
              topic === t
                ? 'bg-slate-900 text-white border-slate-900 liquid-glass-tinted shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            <span>{t}</span>
          </button>
        ))}
      </div>

      {/* Interactive Turn-Based Mascot Stage + Subtitles */}
      <section className="hero-pastel-mesh border border-slate-200 rounded-3xl p-6 sm:p-10 flex flex-col items-center justify-between min-h-[410px] relative overflow-hidden liquid-glass-interactive">
        {/* Top Status & Active Mic Level Strip */}
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold ${caption.toneClass}`}
          >
            {coachEmotion === 'angry_fire' && <Flame className="w-3.5 h-3.5 text-red-600 shrink-0" />}
            {isThinking && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
            {isSpeaking && <Volume2 className="w-3.5 h-3.5 shrink-0" />}
            {isWaitingUser && !isMuted && <Mic className="w-3.5 h-3.5 shrink-0" />}
            {caption.label}
          </span>

          {isSessionActive && isMicActive && (
            <div className="flex items-center gap-2.5 bg-white/85 backdrop-blur-md border border-white/80 shadow-xs px-3 py-1 rounded-lg liquid-glass-interactive shrink-0">
              <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                {isMuted
                  ? 'Микрофон выкл.'
                  : isWaitingUser
                  ? 'Запись ответа'
                  : 'Микрофон в ожидании'}
              </span>
              {isWaitingUser && !isMuted && (
                <>
                  <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-75"
                      style={{ width: `${Math.max(8, micLevel)}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-emerald-700 tabular-nums">
                    {formatRecTime(recordingSec)}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Center Interactive Push-to-Turn Mascot Button */}
        <div className="my-6 flex flex-col items-center justify-center gap-4">
          <button
            type="button"
            onClick={handleMascotPress}
            disabled={isThinking}
            aria-label={mascotAriaLabel}
            className={`group relative inline-flex flex-col items-center justify-center rounded-full px-8 py-7 border-2 backdrop-blur-xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-900/20 liquid-glass-interactive ${
              isThinking ? '' : 'cursor-pointer hover:scale-[1.03] active:scale-[0.97]'
            } ${mascotRingClasses}`}
          >
            <CoachMascot
              state={coachEmotion}
              persona={userProfile.coachPersona}
              size="lg"
              reducedMotion={userProfile.reducedMotion}
              speaking={isSpeaking}
              speechLevel={speechLevel}
            />

            <span
              className={`mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-tight transition-colors whitespace-nowrap ${
                phase === 'waiting_user'
                  ? 'bg-emerald-600 text-white shadow-xs group-hover:bg-emerald-700'
                  : phase === 'coach_speaking'
                  ? 'bg-[#FF4B3A] text-white shadow-xs group-hover:bg-[#e84232]'
                  : phase === 'coach_thinking'
                  ? 'bg-sky-700 text-white'
                  : 'bg-slate-900 text-white shadow-xs group-hover:bg-slate-800'
              }`}
            >
              {phase === 'idle' && (
                <>
                  <PhoneCall className="w-3 h-3" />
                  Нажмите, чтобы начать
                </>
              )}
              {phase === 'error' && (
                <>
                  <RefreshCw className="w-3 h-3" />
                  Нажмите, чтобы повторить
                </>
              )}
              {phase === 'coach_thinking' && (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Думает над ответом…
                </>
              )}
              {phase === 'coach_speaking' && (
                <>
                  <Volume2 className="w-3 h-3" />
                  Говорит · Нажмите, чтобы ответить
                </>
              )}
              {phase === 'waiting_user' && (
                <>
                  <Send className="w-3 h-3" />
                  Закончил ответ — нажать
                </>
              )}
            </span>
          </button>

          {/* Secondary Utility Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {!isSessionActive ? (
              <button
                type="button"
                onClick={handleStartSession}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                {phase === 'error' ? 'Подключить заново' : 'Начать разговор'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={replayLastQuestion}
                  disabled={!canReplayLast || isThinking}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border bg-white/85 border-slate-200 text-slate-800 hover:bg-white disabled:opacity-45 cursor-pointer transition-colors whitespace-nowrap shrink-0 liquid-glass-interactive"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-700" />
                  Повторить вопрос
                </button>

                {isWaitingUser && isMicActive && !isMuted && (
                  <button
                    type="button"
                    onClick={() => void restartUserRecording()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border bg-white/85 border-slate-200 text-slate-800 hover:bg-white cursor-pointer transition-colors whitespace-nowrap shrink-0 liquid-glass-interactive"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-700" />
                    Перезаписать
                  </button>
                )}

                {isMicActive && (
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 liquid-glass-interactive ${
                      isMuted
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white/85 border-slate-200 text-slate-800 hover:bg-white'
                    }`}
                  >
                    {isMuted ? (
                      <>
                        <MicOff className="w-3.5 h-3.5 text-amber-700" />
                        Включить звук
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-emerald-600" />
                        Выкл. микрофон
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={stopSession}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer whitespace-nowrap shrink-0"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  Завершить
                </button>
              </>
            )}
          </div>
        </div>

        {/* Subtitles & Contextual Turn Guidance */}
        <div className="w-full max-w-2xl min-h-[64px] flex items-end justify-center">
          {isSubtitleVisible && liveSubtitle ? (
            <div
              className="w-full px-5 py-3 rounded-2xl bg-slate-950/85 backdrop-blur-xl text-white text-center shadow-lg border border-white/15 transition-opacity duration-300 liquid-glass-interactive liquid-glass-tinted"
              aria-live="polite"
            >
              <p className="text-sm sm:text-base font-medium leading-relaxed">{liveSubtitle}</p>
            </div>
          ) : (
            <p className="text-xs text-slate-600 text-center leading-relaxed">
              {phase === 'waiting_user'
                ? 'Тренер не перебивает даже на длинных паузах. Скажите ответ и нажмите прямо на тренера, чтобы передать слово.'
                : phase === 'coach_thinking'
                ? 'Быстрый анализ вашей речи и потоковая озвучка следующего вопроса…'
                : phase === 'coach_speaking'
                ? 'Озвучка вопроса идёт потоком без задержек. Нажмите на тренера, если хотите ответить сразу.'
                : 'Сначала тренер задаст вопрос, затем вы спокойно ответите и нажмёте прямо на него — без лагов и случайных обрывов.'}
            </p>
          )}
        </div>
      </section>

      {/* Latest Live Mistake Feedback Banner */}
      {latestGentleFix && (
        <div className="px-4 py-3 rounded-2xl bg-amber-50/80 backdrop-blur-xl border border-amber-200/80 shadow-sm text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 liquid-glass-interactive">
          <div>
            <span className="font-bold">Моментальная правка речи: </span>
            <span className="line-through text-red-700 mr-1.5">{latestGentleFix.original}</span>
            →{' '}
            <span className="font-semibold text-emerald-800 ml-1">{latestGentleFix.better}</span>
            <span className="block text-[11px] text-amber-800 mt-0.5">{latestGentleFix.reasonRu}</span>
          </div>
          <span className="text-[11px] font-mono text-amber-800 tabular-nums">
            Ошибок подряд: {mistakeStreak}
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50/85 backdrop-blur-xl border border-red-200/80 shadow-sm rounded-xl p-3 liquid-glass-interactive">
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Optional Text Input for No-Mic Accessibility During Active Session */}
      {isSessionActive && (
        <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center gap-3 liquid-glass-interactive">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={isThinking}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && inputText.trim() && !isThinking) {
                void sendTextTurn(inputText.trim());
                setInputText('');
              }
            }}
            placeholder="Если неудобно говорить вслух — отправьте ответ текстом…"
            className="flex-1 min-w-[200px] px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => {
              if (!inputText.trim() || isThinking) return;
              void sendTextTurn(inputText.trim());
              setInputText('');
            }}
            disabled={!inputText.trim() || isThinking}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Сказать текстом
          </button>
        </div>
      )}

      {/* Collapsible Transcript & Correction History */}
      {history.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden liquid-glass-interactive">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="w-full px-5 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <span>История диалога и разобранные правки ({history.length})</span>
            {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showHistory && (
            <div className="p-5 pt-2 border-t border-slate-100 space-y-3 max-h-[340px] overflow-y-auto">
              {history.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed liquid-glass-interactive ${
                      m.role === 'user'
                        ? 'bg-blue-700 text-white liquid-glass-tinted shadow-sm'
                        : 'bg-white/75 backdrop-blur-md border border-white/80 text-slate-900 shadow-xs'
                    }`}
                  >
                    <p>{m.text}</p>
                  </div>
                  {m.gentleFix && (
                    <p className="mt-1 text-[11px] text-amber-800">
                      Правка: <span className="line-through">{m.gentleFix.original}</span> →{' '}
                      <span className="font-semibold text-emerald-700">{m.gentleFix.better}</span> (
                      {m.gentleFix.reasonRu})
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </>
      )}
    </div>
  );
};
