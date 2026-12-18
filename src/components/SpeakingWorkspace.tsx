import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Keyboard,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  PenLine,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  TrendingUp,
  Volume2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from 'recharts';
import type {
  CoachVisualState,
  CoachVoiceName,
  SpeakingMockTest,
  SpeakingMode,
  SpeakingPartNumber,
  SpeakingSessionRecord,
  SpeakingTopic,
  SpeakingTurnRecord,
  UserProfile,
} from '../types/ielts';
import { CoachMascot } from './CoachMascot';
import { AIStatusIndicator } from './AIStatusIndicator';
import { FocusLockOverlay } from './FocusLockOverlay';
import { useAIStatus } from '../contexts/AIStatusContext';
import { useCoachSpeech } from '../hooks/useCoachSpeech';
import { useScreenLock } from '../hooks/useScreenLock';
import {
  AudioInputStreamBuffer,
  readSseStream,
  type CapturedAudioPayload,
} from '../utils/audioStreamBuffer';
import { authorizedFetch } from '../utils/apiFetch';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';

export interface ActiveSpeakingConfig {
  title: string;
  mockTest?: SpeakingMockTest;
  topics: SpeakingTopic[];
  isFullMock: boolean;
  part?: SpeakingPartNumber;
  mode: SpeakingMode;
  enteredFullscreen: boolean;
}

interface SpeakingWorkspaceProps {
  config: ActiveSpeakingConfig;
  userProfile: UserProfile;
  speakingSessions?: SpeakingSessionRecord[];
  onUpdateProfile?: (patch: Partial<UserProfile>) => Promise<void>;
  onExit: () => void;
  onCompleted: (session: SpeakingSessionRecord, updatedProfile: UserProfile) => void;
}

interface QuestionStep {
  part: SpeakingPartNumber;
  topicTitle: string;
  questionText: string;
  cueCard?: SpeakingTopic['cueCard'];
}

const NEURAL_VOICE_PROFILES: Array<{
  id: CoachVoiceName;
  gender: 'female' | 'male';
}> = [
  { id: 'Kore', gender: 'female' },
  { id: 'Zephyr', gender: 'female' },
  { id: 'Charon', gender: 'male' },
  { id: 'Puck', gender: 'male' },
  { id: 'Fenrir', gender: 'male' },
];

function isMaleVoiceProfile(voice: CoachVoiceName): boolean {
  return voice === 'Charon' || voice === 'Puck' || voice === 'Fenrir';
}

function formatTimer(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SpeakingWorkspace: React.FC<SpeakingWorkspaceProps> = ({
  config,
  userProfile,
  speakingSessions = [],
  onUpdateProfile,
  onExit,
  onCompleted,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);
  const isExamMode = config.mode === 'exam';
  const { beginProcessing, endProcessing } = useAIStatus();

  const steps: QuestionStep[] = useMemo(() => {
    const list: QuestionStep[] = [];
    for (const topic of config.topics) {
      if (topic.part === 2) {
        list.push({
          part: 2,
          topicTitle: topic.title,
          questionText:
            topic.cueCard?.prompt || topic.questions[0]?.text || `Describe ${topic.title}`,
          cueCard: topic.cueCard,
        });
      } else {
        const qs = topic.questions.slice(0, config.isFullMock ? 3 : 4);
        for (const q of qs) {
          list.push({
            part: topic.part,
            topicTitle: topic.title,
            questionText: q.text,
          });
        }
      }
    }
    return list;
  }, [config]);

  const recentBandTrend = useMemo(() => {
    const valid = speakingSessions.filter(
      (s) => s.evaluation && typeof s.evaluation.speakingBand === 'number'
    );
    const ordered = [...valid]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .slice(-10);

    return ordered.map((s, idx) => {
      const d = new Date(s.createdAt);
      const dateLabel = Number.isNaN(d.getTime())
        ? `#${idx + 1}`
        : d.toLocaleDateString(intlLocale, { day: '2-digit', month: 'short' });
      return {
        idx: idx + 1,
        dateLabel,
        title: s.title,
        band: Number(s.evaluation.speakingBand.toFixed(1)),
      };
    });
  }, [speakingSessions, intlLocale]);

  const trendStats = useMemo(() => {
    if (recentBandTrend.length === 0) return null;
    const bands = recentBandTrend.map((p) => p.band);
    const minBand = Math.min(...bands, userProfile.targetBand || 9);
    const maxBand = Math.max(...bands, userProfile.targetBand || 0);
    const latest = bands[bands.length - 1];
    const first = bands[0];
    const delta = bands.length >= 2 ? Number((latest - first).toFixed(1)) : 0;
    const avg = Number((bands.reduce((acc, b) => acc + b, 0) / bands.length).toFixed(1));
    return {
      latest,
      delta,
      avg,
      domainMin: Math.max(0, Math.floor((minBand - 0.5) * 2) / 2),
      domainMax: Math.min(9, Math.ceil((maxBand + 0.5) * 2) / 2),
    };
  }, [recentBandTrend, userProfile.targetBand]);

  const [stepIdx, setStepIdx] = useState(0);
  const currentStep = steps[stepIdx];

  const [turns, setTurns] = useState<SpeakingTurnRecord[]>([]);
  const [coachState, setCoachState] = useState<CoachVisualState>(
    config.mode === 'exam' ? 'neutral_examiner' : 'idle'
  );
  const [mistakeStreak, setMistakeStreak] = useState(0);
  const [coachTip, setCoachTip] = useState<string | null>(null);
  const [repeatNotice, setRepeatNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Part 2 1-min prep timer + scratchpad & persistent Quick Notes
  const [prepSecondsLeft, setPrepSecondsLeft] = useState<number>(0);
  const [part2Notes, setPart2Notes] = useState('');
  const [quickNotes, setQuickNotes] = useState('');
  const [showBand8Blueprint, setShowBand8Blueprint] = useState(false);
  const [blueprintAddedPhrase, setBlueprintAddedPhrase] = useState<string | null>(null);

  // Recording & Live Audio Meter
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [waveformLevel, setWaveformLevel] = useState(0);
  const [processingTurn, setProcessingTurn] = useState(false);
  const [evaluatingSession, setEvaluatingSession] = useState(false);

  // Accessible Text Fallback (only in Practice & Coaching modes)
  const [useTextFallback, setUseTextFallback] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [autoHandsFree, setAutoHandsFree] = useState(config.mode !== 'exam');

  // AI Voice Profile & Speech Rate controls
  const [selectedVoice, setSelectedVoice] = useState<CoachVoiceName>(
    userProfile.coachVoice || 'Kore'
  );
  const [speechRate, setSpeechRate] = useState<number>(
    userProfile.coachSpeed || 1.0
  );
  const selectedVoiceRef = useRef<CoachVoiceName>(selectedVoice);
  selectedVoiceRef.current = selectedVoice;
  const speechRateRef = useRef<number>(speechRate);
  speechRateRef.current = speechRate;

  // Real-time TTS stream buffer, lookahead prefetch & single-play subtitles
  const {
    isSpeaking,
    isTtsLoading,
    speechLevel,
    liveSubtitle,
    isSubtitleVisible,
    speak,
    prefetch: prefetchSpeech,
    hasCached: hasCachedSpeech,
    beginExternalStream,
    pushExternalChunk,
    finishExternalStream,
    stop: stopCoachSpeech,
  } = useCoachSpeech();

  // Screen Lock API & Academic Integrity monitoring
  const {
    isStrictEnabled: strictFocusEnabled,
    isLocked: isFocusLocked,
    lockReason: focusLockReason,
    focusEvents,
    lockStatus,
    engageScreenLock: engageStrictFocus,
    releaseScreenLock,
  } = useScreenLock({
    initialEnabled: Boolean(config.mode === 'exam' || config.enteredFullscreen),
    lockPromptCopy: true,
  });
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);

  const inputStreamBufferRef = useRef<AudioInputStreamBuffer | null>(null);
  if (!inputStreamBufferRef.current) {
    inputStreamBufferRef.current = new AudioInputStreamBuffer();
  }
  const analyserRafRef = useRef<number | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const isStoppingRef = useRef(false);
  const skipAutoSpeakStepRef = useRef<number | null>(null);
  const [isSpaceHoldActive, setIsSpaceHoldActive] = useState(false);

  const confidenceStats = useMemo(() => {
    const scoredTurns = turns
      .map((turn) => {
        const raw = turn.fluencySignals?.confidenceScore;
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          return Math.min(100, Math.max(0, Math.round(raw)));
        }
        return null;
      })
      .filter((v): v is number => v !== null);

    if (scoredTurns.length === 0) {
      return {
        hasData: false,
        score: 0,
        latestScore: null as number | null,
        totalPauses: 0,
        totalFillers: 0,
        latestNote: '',
        tierLabel: t('speakingWorkspace.tierWaiting'),
      };
    }

    const avg = Math.round(
      scoredTurns.reduce((sum, s) => sum + s, 0) / scoredTurns.length
    );
    const latestScore = scoredTurns[scoredTurns.length - 1];
    const latestTurn = turns[turns.length - 1];
    const totalPauses = turns.reduce(
      (sum, turn) => sum + (turn.fluencySignals?.longPausesCount ?? 0),
      0
    );
    const totalFillers = turns.reduce(
      (sum, turn) => sum + (turn.fluencySignals?.fillerWordsCount ?? 0),
      0
    );

    const tierLabel =
      avg >= 75
        ? t('speakingWorkspace.tierConfident')
        : avg >= 50
        ? t('speakingWorkspace.tierModerate')
        : t('speakingWorkspace.tierHesitant');

    return {
      hasData: true,
      score: avg,
      latestScore,
      totalPauses,
      totalFillers,
      latestNote: latestTurn?.fluencySignals?.confidenceNote || '',
      tierLabel,
    };
  }, [turns, t]);

  // Hands-free VAD, Push-to-Talk & Silence Nudge refs
  const autoHandsFreeRef = useRef(autoHandsFree);
  autoHandsFreeRef.current = autoHandsFree;
  const useTextFallbackRef = useRef(useTextFallback);
  useTextFallbackRef.current = useTextFallback;
  const processingTurnRef = useRef(processingTurn);
  processingTurnRef.current = processingTurn;
  const evaluatingSessionRef = useRef(evaluatingSession);
  evaluatingSessionRef.current = evaluatingSession;
  const prepSecondsLeftRef = useRef(prepSecondsLeft);
  prepSecondsLeftRef.current = prepSecondsLeft;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const isSpeakingRef = useRef(isSpeaking);
  isSpeakingRef.current = isSpeaking;
  const isTtsLoadingRef = useRef(isTtsLoading);
  isTtsLoadingRef.current = isTtsLoading;
  const isFocusLockedRef = useRef(isFocusLocked);
  isFocusLockedRef.current = isFocusLocked;
  const nudgeCountThisStepRef = useRef(0);
  const hasSpokenThisTurnRef = useRef(false);
  const speechAccumMsRef = useRef(0);
  const lastFrameMsRef = useRef(0);
  const lastVoiceActiveMsRef = useRef(0);
  const spaceDownAtRef = useRef<number | null>(null);
  const startedViaSpaceRef = useRef(false);
  const startRecordingRef = useRef<() => Promise<void>>(async () => {});
  const stopRecordingRef = useRef<() => Promise<void>>(async () => {});

  // Initialize Part 2 1-minute prep timer when entering a Part 2 step
  useEffect(() => {
    if (currentStep?.part === 2) {
      setPrepSecondsLeft(60);
    } else {
      setPrepSecondsLeft(0);
    }
  }, [stepIdx, currentStep?.part]);

  // Countdown ticks
  useEffect(() => {
    const id = window.setInterval(() => {
      setSessionElapsedSec((s) => s + 1);
      setPrepSecondsLeft((p) => (p > 0 ? p - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const stopMeterTimersOnly = () => {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (recordTimerRef.current !== null) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  const cleanupRecorderResources = () => {
    stopMeterTimersOnly();
    inputStreamBufferRef.current?.release();
  };

  useEffect(() => {
    return () => {
      cleanupRecorderResources();
      stopCoachSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopCoachSpeech]);

  const triggerNextStepPrefetch = (
    activeIdx: number,
    voiceOverride?: CoachVoiceName,
    rateOverride?: number
  ) => {
    const upcoming = steps[activeIdx + 1];
    if (!upcoming?.questionText) return;
    void prefetchSpeech(upcoming.questionText, {
      voiceName: voiceOverride ?? selectedVoiceRef.current,
      speed: rateOverride ?? speechRateRef.current,
      mode: config.mode,
      persona: userProfile.coachPersona,
    });
  };

  const handleVoiceProfileChange = (nextVoice: CoachVoiceName) => {
    setSelectedVoice(nextVoice);
    selectedVoiceRef.current = nextVoice;
    triggerNextStepPrefetch(stepIdx, nextVoice, speechRateRef.current);
    void onUpdateProfile?.({ coachVoice: nextVoice });
  };

  const handleVoiceGenderToggle = (gender: 'female' | 'male') => {
    const currentlyMale = isMaleVoiceProfile(selectedVoice);
    if (gender === 'male' && !currentlyMale) {
      handleVoiceProfileChange('Charon');
    } else if (gender === 'female' && currentlyMale) {
      handleVoiceProfileChange('Kore');
    }
  };

  const handleSpeechRateChange = (nextRate: number) => {
    const clamped = Math.max(0.8, Math.min(1.25, Number(nextRate.toFixed(2))));
    setSpeechRate(clamped);
    speechRateRef.current = clamped;
    void onUpdateProfile?.({ coachSpeed: clamped });
  };

  const handleVoicePromptEnded = () => {
    setCoachState(config.mode === 'exam' ? 'neutral_examiner' : 'idle');
    triggerNextStepPrefetch(stepIdx);
    if (
      config.mode !== 'exam' &&
      autoHandsFreeRef.current &&
      !useTextFallbackRef.current &&
      !processingTurnRef.current &&
      !evaluatingSessionRef.current &&
      prepSecondsLeftRef.current === 0
    ) {
      void startRecordingRef.current();
    }
  };

  const handlePlayExaminerVoice = async (
    text: string,
    overrideEmotion?: CoachVisualState
  ) => {
    if (!text) return;
    const baseState: CoachVisualState =
      config.mode === 'exam' ? 'neutral_examiner' : overrideEmotion || 'speaking';
    setCoachState(baseState);
    await speak(text, {
      voiceName: selectedVoiceRef.current,
      speed: speechRateRef.current,
      mode: config.mode,
      persona: userProfile.coachPersona,
      onEnded: handleVoicePromptEnded,
    });
  };

  // Auto-read prompt aloud on new step (unless already streamed directly by turn-stream)
  useEffect(() => {
    nudgeCountThisStepRef.current = 0;
    if (skipAutoSpeakStepRef.current === stepIdx) {
      skipAutoSpeakStepRef.current = null;
      triggerNextStepPrefetch(stepIdx);
      return;
    }
    if (currentStep) {
      void handlePlayExaminerVoice(
        currentStep.questionText,
        config.mode === 'exam'
          ? 'neutral_examiner'
          : coachState === 'angry_fire' || coachState === 'teasing' || coachState === 'calming_down'
          ? coachState
          : 'speaking'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIdx]);

  // If Part 2 prep timer finishes in hands-free mode while idle, start recording automatically
  useEffect(() => {
    if (
      currentStep?.part === 2 &&
      prepSecondsLeft === 0 &&
      config.mode !== 'exam' &&
      autoHandsFree &&
      !isRecording &&
      !isSpeaking &&
      !isTtsLoading &&
      !useTextFallback &&
      !processingTurn &&
      !evaluatingSession
    ) {
      void startRecordingRef.current();
    }
  }, [
    prepSecondsLeft,
    currentStep?.part,
    config.mode,
    autoHandsFree,
    isRecording,
    isSpeaking,
    isTtsLoading,
    useTextFallback,
    processingTurn,
    evaluatingSession,
  ]);

  const triggerSilenceNudge = async () => {
    stopMeterTimersOnly();
    await inputStreamBufferRef.current?.abortCapture();
    setIsRecording(false);
    setWaveformLevel(0);

    const nudgeCount = nudgeCountThisStepRef.current + 1;
    nudgeCountThisStepRef.current = nudgeCount;
    const nudgeText =
      nudgeCount >= 2
        ? 'Still quiet! Come on, give me at least two quick sentences — tell me your honest opinion right now!'
        : 'Go ahead, try starting with one simple idea or example!';

    setRepeatNotice(t('speakingWorkspace.silenceNudgeNotice'));
    void handlePlayExaminerVoice(nudgeText, nudgeCount >= 2 ? 'teasing' : 'encouraging');
  };

  const startRecording = async () => {
    const inputBuf = inputStreamBufferRef.current;
    if (!inputBuf || inputBuf.isCapturing() || isStoppingRef.current) return;
    stopCoachSpeech();
    setErrorMsg(null);
    setRepeatNotice(null);
    hasSpokenThisTurnRef.current = false;
    speechAccumMsRef.current = 0;
    const now = Date.now();
    recordStartMsRef.current = now;
    lastFrameMsRef.current = now;
    lastVoiceActiveMsRef.current = now;
    if (prepSecondsLeft > 0) setPrepSecondsLeft(0);

    try {
      await inputBuf.startCapture(200);
      // Warm up next question audio in background while candidate speaks
      triggerNextStepPrefetch(stepIdx);

      const draw = () => {
        const level = inputBuf.readMicLevel();
        setWaveformLevel(level);

        const frameNow = Date.now();
        const dt = Math.min(200, Math.max(0, frameNow - lastFrameMsRef.current));
        lastFrameMsRef.current = frameNow;

        if (autoHandsFreeRef.current && config.mode !== 'exam') {
          if (level > 14) {
            lastVoiceActiveMsRef.current = frameNow;
            speechAccumMsRef.current += dt;
            if (speechAccumMsRef.current >= 600) {
              hasSpokenThisTurnRef.current = true;
            }
          } else {
            if (!hasSpokenThisTurnRef.current) {
              const silentElapsed = frameNow - recordStartMsRef.current;
              if (silentElapsed >= 6500 && nudgeCountThisStepRef.current < 2) {
                void triggerSilenceNudge();
                return;
              }
            } else {
              const pauseAfterSpeech = frameNow - lastVoiceActiveMsRef.current;
              if (pauseAfterSpeech >= 2300) {
                void stopRecording();
                return;
              }
            }
          }
        }

        analyserRafRef.current = requestAnimationFrame(draw);
      };
      draw();

      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);

      setIsRecording(true);
      setCoachState('listening');
    } catch {
      setErrorMsg(t('speakingWorkspace.micAccessError'));
      setCoachState(config.mode === 'exam' ? 'neutral_examiner' : 'idle');
    }
  };
  startRecordingRef.current = startRecording;

  const stopRecording = async () => {
    const inputBuf = inputStreamBufferRef.current;
    if (!inputBuf || !inputBuf.isCapturing() || isStoppingRef.current) return;
    isStoppingRef.current = true;
    stopMeterTimersOnly();
    try {
      const captured = await inputBuf.stopAndFlush();
      setIsRecording(false);
      setWaveformLevel(0);
      await submitTurnAudio(captured);
    } finally {
      isStoppingRef.current = false;
    }
  };
  stopRecordingRef.current = stopRecording;

  // Global Spacebar Push-to-Talk hotkey when coach is waiting for input
  useEffect(() => {
    const isEditableElement = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (el.isContentEditable) return true;
      return Boolean(el.closest('[contenteditable="true"]'));
    };

    const isSpaceKey = (e: KeyboardEvent) =>
      (e.code === 'Space' || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSpaceKey(e)) return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
      if (useTextFallbackRef.current || isFocusLockedRef.current) return;
      if (processingTurnRef.current || evaluatingSessionRef.current) return;

      const isCoachWaitingForInput =
        !isSpeakingRef.current && !isTtsLoadingRef.current;

      if (!isRecordingRef.current && !isCoachWaitingForInput) return;

      e.preventDefault();
      if (e.repeat) return;

      if (isRecordingRef.current) {
        spaceDownAtRef.current = null;
        startedViaSpaceRef.current = false;
        setIsSpaceHoldActive(false);
        void stopRecordingRef.current();
        return;
      }

      spaceDownAtRef.current = Date.now();
      startedViaSpaceRef.current = true;
      setIsSpaceHoldActive(true);
      void startRecordingRef.current();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!isSpaceKey(e)) return;
      if (!startedViaSpaceRef.current) {
        setIsSpaceHoldActive(false);
        return;
      }

      e.preventDefault();
      const heldMs =
        spaceDownAtRef.current !== null ? Date.now() - spaceDownAtRef.current : 0;
      spaceDownAtRef.current = null;
      startedViaSpaceRef.current = false;
      setIsSpaceHoldActive(false);

      // Hold >= 450ms behaves as Push-to-Talk release-to-send; short tap toggles recording on
      if (heldMs >= 450 && isRecordingRef.current) {
        void stopRecordingRef.current();
      }
    };

    const onBlur = () => {
      spaceDownAtRef.current = null;
      startedViaSpaceRef.current = false;
      setIsSpaceHoldActive(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const submitTurnAudio = async (
    captured: CapturedAudioPayload | null,
    typedText?: string
  ) => {
    if (!currentStep) return;
    setProcessingTurn(true);
    setCoachState('thinking');
    beginProcessing(t('speakingWorkspace.processingTurnLabel'), 35);

    const nextStep = stepIdx < steps.length - 1 ? steps[stepIdx + 1] : undefined;
    const nextPromptText = nextStep?.questionText;
    const hasPrefetchedNext = nextPromptText
      ? hasCachedSpeech(nextPromptText, {
          voiceName: selectedVoiceRef.current,
          mode: config.mode,
          persona: userProfile.coachPersona,
        })
      : false;

    let externalStreamId: number | null = null;
    let shouldFinalizeAfterStream: SpeakingTurnRecord[] | null = null;
    const pendingChunkJobs: Promise<void>[] = [];

    try {
      const audioBase64 = captured?.audioBase64;
      const mimeType = captured?.mimeType;
      const dur = captured?.durationSec ?? 20;
      const audioDataUrl =
        captured && userProfile.storeAudioRecordings
          ? captured.buildDataUrl()
          : undefined;

      const res = await authorizedFetch('/api/speaking/turn-stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          topicTitle: currentStep.topicTitle,
          part: currentStep.part,
          questionText: currentStep.questionText,
          mode: config.mode,
          persona: userProfile.coachPersona,
          voiceName: selectedVoiceRef.current,
          durationSec: dur,
          history: turns.map((turn) => ({ question: turn.questionText, transcript: turn.transcript })),
          audioBase64,
          mimeType,
          typedFallbackText: typedText,
          nextQuestionText: nextPromptText,
          skipNextTts: hasPrefetchedNext,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || contentType.includes('application/json')) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || t('speakingWorkspace.turnAnalyzeError'));
      }

      let receivedResult = false;
      let turnData: {
        transcript: string;
        uncertainWords?: string[];
        clarityOk?: boolean;
        repeatPrompt?: string;
        fluencySignals: SpeakingTurnRecord['fluencySignals'];
        annotations?: SpeakingTurnRecord['annotations'];
        coachTip?: string;
      } | null = null;

      await readSseStream(res, (eventName, payload) => {
        if (eventName === 'turn_result') {
          receivedResult = true;
          const data = payload as NonNullable<typeof turnData>;
          turnData = data;

          if (data.clarityOk === false) {
            setRepeatNotice(
              data.repeatPrompt || t('speakingWorkspace.clarityRepeatFallback')
            );
            setCoachState(config.mode === 'exam' ? 'neutral_examiner' : 'encouraging');
            return;
          }

          const newTurn: SpeakingTurnRecord = {
            id: `turn-${Date.now()}`,
            part: currentStep.part,
            questionText: currentStep.questionText,
            audioDataUrl,
            durationSec: dur,
            transcript: data.transcript,
            uncertainWords: data.uncertainWords || [],
            fluencySignals: data.fluencySignals,
            annotations: data.annotations || [],
            examinerNote: data.coachTip,
          };

          const nextTurns = [...turns, newTurn];
          setTurns(nextTurns);
          setTypedAnswer('');
          setCoachTip(data.coachTip || null);

          let nextVisualState: CoachVisualState = 'neutral_examiner';
          if (config.mode !== 'exam') {
            const hasErrors = Array.isArray(data.annotations)
              ? data.annotations.some((a) => a.severity === 'error')
              : false;
            const prevStreak = mistakeStreak;
            const nextStreak = hasErrors ? prevStreak + 1 : 0;
            setMistakeStreak(nextStreak);
            if (hasErrors) {
              nextVisualState = nextStreak >= 2 ? 'angry_fire' : 'teasing';
            } else if (prevStreak >= 1) {
              nextVisualState = 'calming_down';
            } else {
              nextVisualState = 'encouraging';
            }
          }
          setCoachState(nextVisualState);

          if (stepIdx < steps.length - 1) {
            if (!hasPrefetchedNext) {
              skipAutoSpeakStepRef.current = stepIdx + 1;
            }
            setStepIdx((i) => i + 1);
          } else {
            shouldFinalizeAfterStream = nextTurns;
          }
        } else if (eventName === 'tts_start') {
          const ttsMeta = payload as { text?: string; isRepeatPrompt?: boolean };
          if (ttsMeta.text) {
            setProcessingTurn(false);
            endProcessing();
            externalStreamId = beginExternalStream(ttsMeta.text, {
              voiceName: selectedVoiceRef.current,
              speed: speechRateRef.current,
              mode: config.mode,
              persona: userProfile.coachPersona,
              onEnded: () => {
                setCoachState(config.mode === 'exam' ? 'neutral_examiner' : 'idle');
                if (
                  config.mode !== 'exam' &&
                  autoHandsFreeRef.current &&
                  !useTextFallbackRef.current &&
                  !processingTurnRef.current &&
                  !evaluatingSessionRef.current &&
                  prepSecondsLeftRef.current === 0
                ) {
                  void startRecordingRef.current();
                }
              },
            });
          }
        } else if (eventName === 'audio_chunk') {
          if (externalStreamId !== null) {
            const chunk = payload as { data?: string; format?: string };
            pendingChunkJobs.push(pushExternalChunk(externalStreamId, chunk));
          }
        } else if (eventName === 'error') {
          const errPayload = payload as { error?: string };
          throw new Error(errPayload.error || t('speakingWorkspace.turnAnalyzeError'));
        }
      });

      if (pendingChunkJobs.length > 0) {
        await Promise.allSettled(pendingChunkJobs);
      }
      if (externalStreamId !== null) {
        finishExternalStream(externalStreamId);
      }

      if (!receivedResult) {
        throw new Error(t('speakingWorkspace.turnStreamError'));
      }

      if (shouldFinalizeAfterStream) {
        await finalizeSession(shouldFinalizeAfterStream);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('speakingWorkspace.turnAnalyzeError'));
      setCoachState(config.mode === 'exam' ? 'neutral_examiner' : 'idle');
    } finally {
      setProcessingTurn(false);
      endProcessing();
    }
  };

  const finalizeSession = async (finalTurns: SpeakingTurnRecord[]) => {
    if (finalTurns.length === 0) {
      setErrorMsg(t('speakingWorkspace.noTurnsError'));
      return;
    }
    setEvaluatingSession(true);
    setCoachState('thinking');
    beginProcessing(t('speakingWorkspace.finalEvalLabel'), 70);
    try {
      const res = await authorizedFetch('/api/speaking/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicId: config.topics[0]?.id,
          mockTestId: config.mockTest?.id,
          title: config.title,
          part: config.isFullMock ? undefined : config.part,
          isFullMock: config.isFullMock,
          mode: config.mode,
          persona: userProfile.coachPersona,
          durationSec: sessionElapsedSec,
          turns: finalTurns,
          focusEvents,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('speakingWorkspace.finalReportError'));

      releaseScreenLock(true);
      onCompleted(data.session, data.userProfile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('speakingWorkspace.finalReportError'));
    } finally {
      setEvaluatingSession(false);
      endProcessing();
    }
  };

  if (!currentStep) return null;

  return (
    <div className="min-h-screen bg-[#F8F9FB] flex flex-col">
      {/* Top Studio Bar */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-3 sm:px-6 py-2.5 sm:py-3">
        <div className="max-w-[1160px] mx-auto flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                cleanupRecorderResources();
                stopCoachSpeech();
                releaseScreenLock(true);
                onExit();
              }}
              aria-label={t('speakingWorkspace.exitAria')}
              className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">{t('speakingWorkspace.exitBtn')}</span>
            </button>
            <div className="h-4 w-px bg-slate-200 hidden sm:block shrink-0" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate max-w-[175px] sm:max-w-xs md:max-w-md">
                {config.title}
              </p>
              <p className="text-[11px] sm:text-xs text-slate-600 truncate">
                {t('speakingWorkspace.questionOf', {
                  part: currentStep.part,
                  current: stepIdx + 1,
                  total: steps.length,
                })}
                {!isExamMode ? ` · ${config.mode}` : ` · ${t('speakingHub.examModeTitle')}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 ml-auto">
            {!isExamMode && <AIStatusIndicator compact />}
            {!isExamMode &&
              (!strictFocusEnabled ? (
                <button
                  type="button"
                  onClick={engageStrictFocus}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  {t('speakingWorkspace.screenLockBtn')}
                </button>
              ) : (
                <span
                  title={`Fullscreen: ${lockStatus.fullscreenActive ? 'ON' : 'OFF'} · Wake Lock: ${lockStatus.wakeLockActive ? 'ON' : 'OFF'} · Keyboard Lock: ${lockStatus.keyboardLocked ? 'ON' : 'Fallback'}`}
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {t('speakingWorkspace.screenLockActive')}
                </span>
              ))}
            <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap shrink-0">
              <Clock className="w-3.5 h-3.5" />
              {formatTimer(sessionElapsedSec)}
            </div>

            {/* AI Confidence Score Circular Gauge (hidden in Distraction-Free Exam/Mock Mode) */}
            {!isExamMode &&
              (() => {
                const radius = 12;
                const circumference = 2 * Math.PI * radius;
                const pct = confidenceStats.hasData ? confidenceStats.score : 0;
                const dashOffset = circumference - (pct / 100) * circumference;
                const strokeColor = !confidenceStats.hasData
                  ? '#CBD5E1'
                  : pct >= 75
                  ? '#059669'
                  : pct >= 50
                  ? '#D97706'
                  : '#DC2626';
                const textColor = !confidenceStats.hasData
                  ? 'text-slate-500'
                  : pct >= 75
                  ? 'text-emerald-700'
                  : pct >= 50
                  ? 'text-amber-700'
                  : 'text-red-700';

                const tooltipText = confidenceStats.hasData
                  ? t('speakingWorkspace.confidenceTooltip', {
                      pct,
                      latest: confidenceStats.latestScore ?? pct,
                      pauses: confidenceStats.totalPauses,
                      fillers: confidenceStats.totalFillers,
                      note: confidenceStats.latestNote ? ` — ${confidenceStats.latestNote}` : '',
                    })
                  : t('speakingWorkspace.confidenceTooltipPending');

                return (
                  <div
                    role="status"
                    aria-label={tooltipText}
                    title={tooltipText}
                    className="hidden md:inline-flex items-center gap-2 px-2.5 py-1 rounded-xl border border-slate-200 bg-white text-xs whitespace-nowrap shrink-0 liquid-glass-interactive"
                  >
                    <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
                      <svg
                        className="w-8 h-8 -rotate-90"
                        viewBox="0 0 32 32"
                        aria-hidden="true"
                      >
                        <circle
                          cx="16"
                          cy="16"
                          r={radius}
                          fill="none"
                          stroke="#E2E8F0"
                          strokeWidth="3"
                        />
                        <circle
                          cx="16"
                          cy="16"
                          r={radius}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={dashOffset}
                          className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
                        />
                      </svg>
                      <span
                        className={`absolute inset-0 flex items-center justify-center text-[9px] font-bold font-mono tabular-nums ${
                          confidenceStats.hasData ? 'text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {confidenceStats.hasData ? pct : '—'}
                      </span>
                    </div>
                    <div className="leading-tight pr-0.5">
                      <p className="text-[10px] font-semibold text-slate-600">
                        {t('speakingWorkspace.confidenceTitle')}
                      </p>
                      <p className={`text-[11px] font-bold tabular-nums ${textColor}`}>
                        {confidenceStats.hasData
                          ? `${confidenceStats.tierLabel} · ${pct}%`
                          : t('speakingWorkspace.confidencePending')}
                      </p>
                    </div>
                  </div>
                );
              })()}

            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => finalizeSession(turns)}
                disabled={evaluatingSession || processingTurn}
                className="min-h-[34px] px-3 sm:px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('speakingWorkspace.finishAndEvaluateShort')}
              </button>
            )}
          </div>
        </div>
      </div>

      <FocusLockOverlay
        visible={strictFocusEnabled && isFocusLocked}
        reason={focusLockReason}
        violationCount={focusEvents.length}
        sessionTitle={config.title}
        onUnlockAndReenterFullscreen={engageStrictFocus}
        onEmergencyExit={() => {
          cleanupRecorderResources();
          stopCoachSpeech();
          releaseScreenLock(true);
          onExit();
        }}
      />

      {!isExamMode && strictFocusEnabled && focusEvents.length > 0 && !isFocusLocked && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2">
          <div className="max-w-[1160px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <span className="inline-flex items-center gap-2 font-medium">
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              {t('speakingWorkspace.screenLockViolations', { count: focusEvents.length })}
            </span>
          </div>
        </div>
      )}

      {/* Main Studio Body */}
      <div className="flex-1 max-w-[1040px] w-full mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* Coach / Examiner Card */}
        <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-8 text-center space-y-4 sm:space-y-5 shadow-xs">
          <div className="flex flex-col items-center gap-3">
            <CoachMascot
              state={coachState}
              persona={config.mode === 'exam' ? 'classic' : userProfile.coachPersona}
              size="md"
              reducedMotion={userProfile.reducedMotion}
              speaking={isSpeaking}
              speechLevel={speechLevel}
            />

            {config.mode !== 'exam' && (
              <span className="text-[11px] font-semibold text-slate-500">
                {coachState === 'angry_fire'
                  ? t('speakingWorkspace.mascotAngry', { streak: mistakeStreak })
                  : coachState === 'teasing'
                  ? t('speakingWorkspace.mascotTeasing')
                  : coachState === 'calming_down'
                  ? t('speakingWorkspace.mascotCalming')
                  : isSpeaking
                  ? t('speakingWorkspace.mascotSpeaking')
                  : isRecording
                  ? t('speakingWorkspace.mascotListening')
                  : t('speakingWorkspace.mascotReady')}
              </span>
            )}

            {isSubtitleVisible && liveSubtitle && (
              <div
                className="max-w-xl w-full px-4 py-2.5 rounded-xl bg-slate-950/90 text-white text-xs sm:text-sm font-medium shadow-md transition-opacity duration-300"
                aria-live="polite"
              >
                {liveSubtitle}
              </div>
            )}
          </div>

          <div className="space-y-2 max-w-2xl mx-auto">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              {t('speakingWorkspace.partBadge', { part: currentStep.part })} · {currentStep.topicTitle}
            </p>
            <h2 className="text-lg sm:text-2xl font-bold text-slate-900 leading-snug">
              {currentStep.questionText}
            </h2>
          </div>

          {/* Cue Card Bullets for Part 2 */}
          {currentStep.part === 2 && currentStep.cueCard && (
            <div className="max-w-lg mx-auto text-left p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  {t('speakingWorkspace.cueCardSay')}
                </span>
                {prepSecondsLeft > 0 ? (
                  <span className="text-xs font-mono font-bold text-amber-700">
                    {t('speakingWorkspace.prepCountdown', { time: formatTimer(prepSecondsLeft) })}
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-emerald-700">
                    {t('speakingWorkspace.speakingWindow')}
                  </span>
                )}
              </div>
              <ul className="list-disc pl-5 text-sm text-slate-800 space-y-1">
                {currentStep.cueCard.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
              <textarea
                rows={2}
                value={part2Notes}
                onChange={(e) => setPart2Notes(e.target.value)}
                aria-label={t('speakingWorkspace.part2NotesAria')}
                placeholder={t('speakingWorkspace.part2NotesPlaceholder')}
                className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none"
              />
            </div>
          )}

          {/* AI Voice Toggle & Question Playback Controls */}
          <div className="flex flex-col items-center gap-3 pt-1">
            {!isExamMode && (
            <div className="w-full max-w-2xl bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-3 liquid-glass-interactive">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#FF4B3A]" />
                <span>{t('speakingWorkspace.aiVoiceLabel')}</span>
              </div>

              {/* Female / Male Neural Voice Profile Toggle */}
              <div
                role="group"
                aria-label={t('speakingWorkspace.voiceGenderAria')}
                className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/70"
              >
                <button
                  type="button"
                  onClick={() => handleVoiceGenderToggle('female')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    !isMaleVoiceProfile(selectedVoice)
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('speakingWorkspace.femaleVoice')}
                </button>
                <button
                  type="button"
                  onClick={() => handleVoiceGenderToggle('male')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isMaleVoiceProfile(selectedVoice)
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('speakingWorkspace.maleVoice')}
                </button>
              </div>

              {/* Specific Neural Voice Selector for Active Gender */}
              <select
                aria-label={t('speakingWorkspace.voiceProfileAria')}
                value={selectedVoice}
                onChange={(e) => handleVoiceProfileChange(e.target.value as CoachVoiceName)}
                className="px-2.5 py-1 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 cursor-pointer"
              >
                {NEURAL_VOICE_PROFILES.filter((v) =>
                  isMaleVoiceProfile(selectedVoice) ? v.gender === 'male' : v.gender === 'female'
                ).map((v) => (
                  <option key={v.id} value={v.id}>
                    {t(`speakingWorkspace.voices.${v.id}`)}
                  </option>
                ))}
              </select>

              <div className="h-4 w-px bg-slate-200 hidden sm:block" />

              {/* Speech Rate Adjustment */}
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 whitespace-nowrap">
                <span>{t('speakingWorkspace.speedLabel')}</span>
                <input
                  type="range"
                  aria-label={t('speakingWorkspace.speechRateAria')}
                  min={0.8}
                  max={1.25}
                  step={0.05}
                  value={speechRate}
                  onChange={(e) => handleSpeechRateChange(Number(e.target.value))}
                  className="w-24 accent-[#FF4B3A] cursor-pointer"
                />
                <span className="font-mono text-[11px] font-bold text-slate-900 tabular-nums w-11 text-right">
                  {speechRate.toFixed(2)}x
                </span>
              </label>
            </div>
            )}

            <button
              type="button"
              onClick={() => handlePlayExaminerVoice(currentStep.questionText)}
              disabled={isTtsLoading || isRecording}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isTtsLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-blue-700" />
              )}
              {config.mode === 'exam'
                ? t('speakingWorkspace.repeatExaminerQ')
                : t('speakingWorkspace.listenQuestion')}
            </button>
          </div>
        </div>

        {/* Notices & Errors */}
        {repeatNotice && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
            {repeatNotice}
          </div>
        )}
        {coachTip && config.mode === 'coaching' && (
          <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200 text-xs text-purple-950">
            <span className="font-bold">{t('speakingWorkspace.coachNotePrevTurn')}</span>
            {coachTip}
          </div>
        )}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        {/* Microphone Push-to-Talk Control + Persistent Quick Notes Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Microphone / Recording Control Card */}
          <div
            className={`${
              isExamMode ? 'lg:col-span-12' : 'lg:col-span-7'
            } bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 flex flex-col justify-center space-y-5 liquid-glass-interactive`}
          >
            {evaluatingSession ? (
              <div className="py-8 flex flex-col items-center gap-3 text-slate-700">
                <Loader2 className="w-7 h-7 animate-spin text-[#FF4B3A]" />
                <p className="text-sm font-semibold text-center">
                  {t('speakingWorkspace.evaluatingSessionText')}
                </p>
              </div>
            ) : processingTurn ? (
              <div className="py-6 flex flex-col items-center gap-3 text-slate-700">
                <Loader2 className="w-6 h-6 animate-spin text-blue-700" />
                <p className="text-sm font-medium text-center">
                  {t('speakingWorkspace.transcribingTurnText')}
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                {!useTextFallback ? (
                  <>
                    {isRecording ? (
                      <div className="w-full max-w-md space-y-3 text-center">
                        <div className="flex items-center justify-center gap-2 text-sm font-mono font-bold text-[var(--color-action-text)] tabular-nums">
                          <Mic className="w-4 h-4 text-[#FF4B3A]" />
                          {t('speakingWorkspace.recordingTimer', { time: formatTimer(recordSeconds) })}
                          {currentStep.part === 2 && ' / 02:00'}
                        </div>
                        <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#FF4B3A] transition-all duration-75"
                            style={{ width: `${Math.max(10, waveformLevel)}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          aria-keyshortcuts="Space"
                          onClick={() => void stopRecording()}
                          className={`inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 text-sm font-bold text-white rounded-2xl cursor-pointer transition-all ${
                            isSpaceHoldActive
                              ? 'bg-[var(--color-action)] ring-4 ring-red-200 scale-[0.99]'
                              : 'bg-slate-900 hover:bg-slate-800'
                          }`}
                        >
                          <Square className="w-4 h-4 fill-current" />
                          {t('speakingWorkspace.stopAndSend')}
                          <kbd className="ml-1 hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-white/15 text-white/90 rounded border border-white/25">
                            Space
                          </kbd>
                        </button>
                        <p className="text-[11px] text-slate-500">
                          {isSpaceHoldActive
                            ? t('speakingWorkspace.pttHoldHint')
                            : t('speakingWorkspace.pttPressHint')}
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2">
                        <button
                          type="button"
                          aria-keyshortcuts="Space"
                          onClick={() => void startRecording()}
                          className="inline-flex items-center justify-center gap-2.5 px-6 sm:px-7 py-3.5 text-sm font-bold text-white bg-[var(--color-action)] rounded-2xl hover:bg-[var(--color-action-hover)] shadow-sm cursor-pointer"
                        >
                          <Mic className="w-4 h-4" />
                          {prepSecondsLeft > 0
                            ? t('speakingWorkspace.startMonologueEarly')
                            : t('speakingWorkspace.recordVoiceAnswer')}
                          <kbd className="ml-1 hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-white/20 text-white rounded border border-white/30">
                            Space
                          </kbd>
                        </button>
                        <p className="text-[11px] text-slate-500 text-center">
                          {isSpeaking || isTtsLoading
                            ? t('speakingWorkspace.listenThenSpaceHint')
                            : t('speakingWorkspace.waitSpacePttHint')}
                        </p>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="w-full space-y-3">
                    <textarea
                      rows={3}
                      value={typedAnswer}
                      onChange={(e) => setTypedAnswer(e.target.value)}
                      placeholder={t('speakingWorkspace.textFallbackPlaceholder')}
                      className="w-full p-3.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void submitTurnAudio(null, typedAnswer.trim())}
                        disabled={!typedAnswer.trim()}
                        className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-40 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {t('speakingWorkspace.sendAnswerBtn')}
                      </button>
                    </div>
                  </div>
                )}

                {config.mode !== 'exam' && (
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    {!isRecording && (
                      <button
                        type="button"
                        onClick={() => setUseTextFallback((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <Keyboard className="w-3.5 h-3.5" />
                        {useTextFallback
                          ? t('speakingWorkspace.backToVoiceBtn')
                          : t('speakingWorkspace.noMicTextBtn')}
                      </button>
                    )}

                    {!useTextFallback && (
                      <button
                        type="button"
                        onClick={() => setAutoHandsFree((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                          autoHandsFree
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                        {autoHandsFree
                          ? t('speakingWorkspace.handsFreeOn')
                          : t('speakingWorkspace.handsFreeOff')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Persistent Quick Notes Card (hidden in Distraction-Free Exam Mode) */}
          {!isExamMode && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-3 liquid-glass-interactive">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="speaking-quick-notes"
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800"
              >
                <PenLine className="w-3.5 h-3.5 text-[#FF4B3A] shrink-0" />
                <span>{t('speakingWorkspace.quickNotesTitle')}</span>
              </label>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowBand8Blueprint((v) => !v)}
                  aria-expanded={showBand8Blueprint}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    showBand8Blueprint
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Compass className="w-3 h-3" />
                  <span>
                    {showBand8Blueprint
                      ? t('speakingBlueprint.toggleHide')
                      : t('speakingBlueprint.toggleShow')}
                  </span>
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {t('speakingWorkspace.wordsShort', {
                    count: quickNotes.trim() ? quickNotes.trim().split(/\s+/).length : 0,
                  })}
                </span>
                {quickNotes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickNotes('')}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    title={t('speakingWorkspace.clearTitle')}
                  >
                    <RotateCcw className="w-3 h-3" />
                    {t('speakingWorkspace.clearBtn')}
                  </button>
                )}
              </div>
            </div>

            {showBand8Blueprint && currentStep && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-900">
                    {currentStep.part === 1
                      ? t('speakingBlueprint.part1Label')
                      : currentStep.part === 2
                      ? t('speakingBlueprint.part2Label')
                      : t('speakingBlueprint.part3Label')}
                  </p>
                  <p className="font-medium text-blue-800">
                    {currentStep.part === 1
                      ? t('speakingBlueprint.part1Steps')
                      : currentStep.part === 2
                      ? t('speakingBlueprint.part2Steps')
                      : t('speakingBlueprint.part3Steps')}
                  </p>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    {currentStep.part === 1
                      ? t('speakingBlueprint.part1Tip')
                      : currentStep.part === 2
                      ? t('speakingBlueprint.part2Tip')
                      : t('speakingBlueprint.part3Tip')}
                  </p>
                </div>

                <div className="space-y-1 pt-1 border-t border-slate-200/80">
                  <p className="text-[11px] font-semibold text-slate-600">
                    {t('speakingBlueprint.insertToNotesHint')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(currentStep.part === 1
                      ? [
                          'To be completely honest, ...',
                          'What really appeals to me is ...',
                          'Having said that, ...',
                          'More often than not, ...',
                        ]
                      : currentStep.part === 2
                      ? [
                          'The moment that stands out most is ...',
                          'What struck me at the time was ...',
                          'Looking back on it now, ...',
                          'Had I not experienced that, ...',
                        ]
                      : [
                          'From a broader societal perspective, ...',
                          'The primary driver behind this shift is ...',
                          'While critics argue that ...,',
                          'Over the next decade, ...',
                        ]
                    ).map((phrase) => {
                      const added = blueprintAddedPhrase === phrase;
                      return (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => {
                            setQuickNotes((prev) =>
                              prev.trim() ? `${prev.trimEnd()}\n• ${phrase}` : `• ${phrase}`
                            );
                            setBlueprintAddedPhrase(phrase);
                            setTimeout(() => {
                              setBlueprintAddedPhrase((cur) => (cur === phrase ? null : cur));
                            }, 1200);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50/70 rounded-lg cursor-pointer transition-colors"
                        >
                          {added ? (
                            <Check className="w-3 h-3 text-emerald-700 shrink-0" />
                          ) : (
                            <Plus className="w-3 h-3 text-blue-700 shrink-0" />
                          )}
                          <span>{added ? t('speakingBlueprint.addedNotice') : phrase}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <textarea
              id="speaking-quick-notes"
              rows={4}
              value={quickNotes}
              onChange={(e) => setQuickNotes(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.currentTarget.blur();
                }
              }}
              placeholder={t('speakingWorkspace.quickNotesPlaceholder')}
              className="flex-1 w-full min-h-[108px] p-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-xl resize-y focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-action)] focus:border-slate-300 leading-relaxed"
            />

            <p className="text-[11px] text-slate-500 leading-snug">
              {t('speakingWorkspace.quickNotesEscHint')}{' '}
              <kbd className="px-1 py-0.5 font-mono text-[10px] bg-slate-100 border border-slate-200 rounded">Esc</kbd>{' '}
              {t('speakingWorkspace.quickNotesEscMid')}{' '}
              <kbd className="px-1 py-0.5 font-mono text-[10px] bg-slate-100 border border-slate-200 rounded">Space</kbd>{' '}
              {t('speakingWorkspace.quickNotesEscHintEnd')}
            </p>
          </div>
          )}
        </div>

        {/* History Log: Band Score Sparkline (Last 10 Sessions) + Recorded Turns */}
        {((!isExamMode && recentBandTrend.length > 0) || turns.length > 0) && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 liquid-glass-interactive">
            {!isExamMode && recentBandTrend.length > 0 && trendStats && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-[200px]">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#FF4B3A] shrink-0" />
                    <p className="text-xs font-bold text-slate-800">
                      {t('speakingWorkspace.bandTrendTitle', { count: recentBandTrend.length })}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span className="text-xl font-bold text-slate-900 tabular-nums">
                      Band {trendStats.latest.toFixed(1)}
                    </span>
                    {recentBandTrend.length >= 2 && (
                      <span
                        className={`text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md ${
                          trendStats.delta > 0
                            ? 'bg-emerald-50 text-emerald-700'
                            : trendStats.delta < 0
                            ? 'bg-red-50 text-red-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {trendStats.delta > 0 ? `+${trendStats.delta.toFixed(1)}` : trendStats.delta.toFixed(1)}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {t('speakingWorkspace.bandAvgTarget', {
                        avg: trendStats.avg.toFixed(1),
                        target: userProfile.targetBand.toFixed(1),
                      })}
                    </span>
                  </div>
                </div>

                <div className="w-full sm:w-[300px] h-[72px] shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={recentBandTrend}
                      margin={{ top: 6, right: 8, bottom: 4, left: 8 }}
                    >
                      <defs>
                        <linearGradient id="speakingBandSparkGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#FF4B3A" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="#FF4B3A" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <YAxis domain={[trendStats.domainMin, trendStats.domainMax]} hide />
                      {userProfile.targetBand > 0 && (
                        <ReferenceLine
                          y={userProfile.targetBand}
                          stroke="#94A3B8"
                          strokeDasharray="3 3"
                          strokeWidth={1}
                        />
                      )}
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || payload.length === 0) return null;
                          const item = payload[0].payload as {
                            dateLabel: string;
                            title: string;
                            band: number;
                          };
                          return (
                            <div className="rounded-xl bg-slate-900/95 text-white px-2.5 py-1.5 text-[11px] shadow-lg border border-white/10">
                              <p className="font-bold tabular-nums">Band {item.band.toFixed(1)}</p>
                              <p className="text-slate-300 truncate max-w-[180px]">{item.title}</p>
                              <p className="text-slate-400 text-[10px]">{item.dateLabel}</p>
                            </div>
                          );
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="band"
                        stroke="#FF4B3A"
                        strokeWidth={2.25}
                        fill="url(#speakingBandSparkGrad)"
                        dot={{ r: 3, fill: '#FF4B3A', stroke: '#ffffff', strokeWidth: 1.5 }}
                        activeDot={{ r: 5, fill: '#FF4B3A', stroke: '#ffffff', strokeWidth: 2 }}
                        isAnimationActive={!userProfile.reducedMotion}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {turns.length > 0 && (
              <div className={recentBandTrend.length > 0 ? 'pt-3 border-t border-slate-100 space-y-3' : 'space-y-3'}>
                <p className="text-xs font-semibold text-slate-500">
                  {t('speakingWorkspace.recordedTurnsCount', { count: turns.length })}
                </p>
                <div className="space-y-2">
                  {turns.map((turn, i) => (
                    <div
                      key={turn.id}
                      className="flex items-start gap-2.5 text-xs p-3 rounded-xl bg-slate-50 border border-slate-100"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800">
                          {t('speakingWorkspace.turnRowTitle', {
                            part: turn.part,
                            num: i + 1,
                            sec: turn.durationSec,
                          })}
                        </p>
                        <p className="text-slate-600 mt-0.5 line-clamp-2">{turn.transcript}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
