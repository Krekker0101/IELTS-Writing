import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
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
  t: TFunction;
}): { label: string; toneClass: string } {
  const { phase, emotion, mistakeStreak, isMuted, t } = params;

  if (phase === 'idle') {
    return {
      label: t('coach.captionIdle'),
      toneClass: 'text-slate-700 bg-white/80 border-slate-200',
    };
  }
  if (phase === 'error') {
    return {
      label: t('coach.captionError'),
      toneClass: 'text-red-700 bg-red-50 border-red-200',
    };
  }
  if (phase === 'coach_thinking') {
    return {
      label: t('coach.captionThinking'),
      toneClass: 'text-sky-800 bg-sky-50 border-sky-200',
    };
  }
  if (emotion === 'angry_fire') {
    return {
      label:
        phase === 'coach_speaking'
          ? t('coach.captionAngrySpeaking', { streak: mistakeStreak })
          : t('coach.captionAngryWaiting', { streak: mistakeStreak }),
      toneClass: 'text-red-700 bg-red-50 border-red-200',
    };
  }
  if (emotion === 'teasing') {
    return {
      label:
        phase === 'coach_speaking'
          ? t('coach.captionTeasingSpeaking')
          : t('coach.captionTeasingWaiting'),
      toneClass: 'text-purple-700 bg-purple-50 border-purple-200',
    };
  }
  if (emotion === 'calming_down') {
    return {
      label:
        phase === 'coach_speaking'
          ? t('coach.captionCalmingSpeaking')
          : t('coach.captionCalmingWaiting'),
      toneClass: 'text-teal-700 bg-teal-50 border-teal-200',
    };
  }
  if (phase === 'coach_speaking') {
    return {
      label: t('coach.captionCoachSpeaking'),
      toneClass: 'text-[var(--color-action-text)] bg-red-50 border-red-200',
    };
  }
  if (isMuted) {
    return {
      label: t('coach.captionMuted'),
      toneClass: 'text-amber-800 bg-amber-50 border-amber-200',
    };
  }
  return {
    label: t('coach.captionUserTurn'),
    toneClass: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  };
}

export const AICoachView: React.FC<AICoachViewProps> = ({
  userProfile,
  onUpdateProfile,
  hasVipAccess = true,
  onOpenPricing,
}) => {
  const { t } = useTranslation();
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
      ? t('coach.ariaIdle')
      : phase === 'coach_thinking'
      ? t('coach.ariaThinking')
      : phase === 'coach_speaking'
      ? t('coach.ariaSpeaking')
      : t('coach.ariaWaiting');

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
    t,
  });

  const vipHighlights = t('coach.vipHighlights', { returnObjects: true }) as string[];

  return (
    <div className="max-w-[980px] mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Header & Persona Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--color-action-text)] inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#FF4B3A]" />
            {t('coach.kickerSubtitle')}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">{t('coach.pageTitle')}</h1>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0 self-start sm:self-auto border border-white/75 liquid-glass-interactive">
          {(
            [
              { id: 'strict', label: t('coach.personaStrict') },
              { id: 'classic', label: t('coach.personaClassic') },
              { id: 'supportive', label: t('coach.personaSupportive') },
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
          featureTitle={t('coach.vipTitle')}
          featureDescription={t('coach.vipDesc')}
          highlights={Array.isArray(vipHighlights) ? vipHighlights : []}
          onOpenPricing={() => onOpenPricing?.()}
        />
      ) : (
      <>
      {/* Topic Starters */}
      <div className="flex flex-wrap items-center gap-2">
        {STARTER_TOPICS.map((starterTopic) => (
          <button
            key={starterTopic}
            type="button"
            onClick={() => handleSelectTopic(starterTopic)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl border cursor-pointer transition-colors liquid-glass-interactive liquid-glass-clickable ${
              topic === starterTopic
                ? 'bg-slate-900 text-white border-slate-900 liquid-glass-tinted shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            <span>{starterTopic}</span>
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
                  ? t('coach.micOff')
                  : isWaitingUser
                  ? t('coach.micRecording')
                  : t('coach.micStandby')}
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
                  ? 'bg-[var(--color-action)] text-white shadow-xs group-hover:bg-[var(--color-action-hover)]'
                  : phase === 'coach_thinking'
                  ? 'bg-sky-700 text-white'
                  : 'bg-slate-900 text-white shadow-xs group-hover:bg-slate-800'
              }`}
            >
              {phase === 'idle' && (
                <>
                  <PhoneCall className="w-3 h-3" />
                  {t('coach.pressToStart')}
                </>
              )}
              {phase === 'error' && (
                <>
                  <RefreshCw className="w-3 h-3" />
                  {t('coach.pressToRetry')}
                </>
              )}
              {phase === 'coach_thinking' && (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {t('coach.thinkingBtn')}
                </>
              )}
              {phase === 'coach_speaking' && (
                <>
                  <Volume2 className="w-3 h-3" />
                  {t('coach.speakingTapToAnswer')}
                </>
              )}
              {phase === 'waiting_user' && (
                <>
                  <Send className="w-3 h-3" />
                  {t('coach.doneSpeakingTap')}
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
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                {phase === 'error' ? t('coach.reconnectBtn') : t('coach.startTalkBtn')}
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
                  {t('coach.repeatQuestionBtn')}
                </button>

                {isWaitingUser && isMicActive && !isMuted && (
                  <button
                    type="button"
                    onClick={() => void restartUserRecording()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border bg-white/85 border-slate-200 text-slate-800 hover:bg-white cursor-pointer transition-colors whitespace-nowrap shrink-0 liquid-glass-interactive"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-slate-700" />
                    {t('coach.rerecordBtn')}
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
                        {t('coach.unmuteBtn')}
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-emerald-600" />
                        {t('coach.muteBtn')}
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
                  {t('coach.endBtn')}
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
                ? t('coach.guideWaiting')
                : phase === 'coach_thinking'
                ? t('coach.guideThinking')
                : phase === 'coach_speaking'
                ? t('coach.guideSpeaking')
                : t('coach.guideIdle')}
            </p>
          )}
        </div>
      </section>

      {/* Latest Live Mistake Feedback Banner */}
      {latestGentleFix && (
        <div className="px-4 py-3 rounded-2xl bg-amber-50/80 backdrop-blur-xl border border-amber-200/80 shadow-sm text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 liquid-glass-interactive">
          <div>
            <span className="font-bold">{t('coach.instantFixLabel')}</span>
            <span className="line-through text-red-700 mr-1.5">{latestGentleFix.original}</span>
            →{' '}
            <span className="font-semibold text-emerald-800 ml-1">{latestGentleFix.better}</span>
            <span className="block text-[11px] text-amber-800 mt-0.5">{latestGentleFix.reasonRu}</span>
          </div>
          <span className="text-[11px] font-mono text-amber-800 tabular-nums">
            {t('coach.mistakeStreakCount', { count: mistakeStreak })}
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
            placeholder={t('coach.textFallbackPlaceholder')}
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
            {t('coach.sendTextAction')}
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
            <span>{t('coach.historyToggleCount', { count: history.length })}</span>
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
                      {t('coach.fixInlineLabel')} <span className="line-through">{m.gentleFix.original}</span> →{' '}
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
