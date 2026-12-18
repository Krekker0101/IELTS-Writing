import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileText,
  Gamepad2,
  Lock,
  Mail,
  Mic,
  PenTool,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AppleLogoIcon, GithubLogoIcon, GoogleLogoIcon } from './AuthModal';
import { trackFunnelEvent } from '../utils/funnelClient';

interface PublicOverviewPayload {
  writingTasksCount: number;
  writingMocksCount: number;
  speakingTopicsCount: number;
  speakingMocksCount: number;
  toeflWordsCount: number;
  modules: string[];
}

export interface LandingTrialCheckDraft {
  mode: 'writing' | 'speaking';
  promptText: string;
  text: string;
}

interface PublicLandingViewProps {
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignInGoogle: () => void;
  onSignInApple: () => void;
  onSignInGithub: () => void;
  onStartTrialCheckWithGoogle?: (draft: LandingTrialCheckDraft) => void;
  highlightGateNotice?: boolean;
}

type SpecimenTab = 'writing' | 'speaking' | 'outline';

function countWordsSimple(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export const PublicLandingView: React.FC<PublicLandingViewProps> = ({
  signingIn,
  authError,
  onSignIn,
  onSignInGoogle,
  onSignInApple,
  onSignInGithub,
  onStartTrialCheckWithGoogle,
  highlightGateNotice = false,
}) => {
  const { t, i18n } = useTranslation();
  const [overview, setOverview] = useState<PublicOverviewPayload | null>(null);
  const [trialMode, setTrialMode] = useState<'writing' | 'speaking'>('writing');
  const [trialPromptIdx, setTrialPromptIdx] = useState(0);
  const [trialText, setTrialText] = useState('');
  const [trialValidationError, setTrialValidationError] = useState<string | null>(null);

  // Interactive Hero Examiner Specimen state
  const [specimenTab, setSpecimenTab] = useState<SpecimenTab>('writing');
  const [specimenUpgraded, setSpecimenUpgraded] = useState(false);
  const [activePhraseIdx, setActivePhraseIdx] = useState<0 | 1>(0);
  const trialTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const trialPrompts = useMemo<
    Record<'writing' | 'speaking', Array<{ label: string; prompt: string; sample: string }>>
  >(
    () => ({
      writing: [
        {
          label: t('landing.promptLabelTech'),
          prompt:
            'Some people believe that artificial intelligence will replace teachers in schools, while others argue that human educators remain irreplaceable. Discuss both views and give your own opinion.',
          sample:
            'Nowadays, artificial intelligence is developing very fast and many peoples think it can replace human teachers in school. From one hand, AI programs can give students instant feedback and work 24 hours without getting tired. Also, digital platforms is cheaper than hiring many teachers in poor regions. On the other hand, human teachers can understand emotions of children and motivate them when they feel stressed. For example, a good teacher notice when a student lose confidence and help them to keep learning. In my opinion, technology should assist teachers in classroom, not completely replace them, because real education requires both knowledge and human empathy.',
        },
        {
          label: t('landing.promptLabelRemote'),
          prompt:
            'In many countries, more employees are choosing to work from home instead of commuting to offices. Do the advantages of this trend outweigh the disadvantages?',
          sample:
            'Remote work has become very common in recent years because of fast internet and online meeting tools. There are clear benefits for workers, such as saving time on daily transport and having more flexible schedule for family life. However, working from home can also make employees feel isolated and reduce teamwork inside companies. In conclusion, although remote work create some communication challenges, I believe its advantages outweigh the disadvantages when companies organize regular team meetings.',
        },
      ],
      speaking: [
        {
          label: 'Part 1 · Work & Studies',
          prompt: 'Do you prefer studying or working alone, or with other people? Why?',
          sample:
            'Well, honestly I prefer studying alone most of the time because I can focus better without distractions. When I am preparing for important exams like IELTS, quiet environment helps me to remember new vocabulary faster. However, sometimes discussing ideas with a friend is also useful for speaking practice.',
        },
        {
          label: 'Part 1 · Daily Routine',
          prompt: 'What part of your day do you enjoy the most, and why?',
          sample:
            'Actually, I really enjoy early mornings before everyone wakes up. I usually make a cup of coffee and review my study plan for thirty minutes, which makes me feel calm and productive for the whole day.',
        },
      ],
    }),
    [t, i18n.language]
  );

  useEffect(() => {
    void trackFunnelEvent('landing_view', { source: 'public_landing' });
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/public/overview')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setOverview(data as PublicOverviewPayload);
      })
      .catch(() => {
        // fallback numbers already handled cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const currentPrompts = trialPrompts[trialMode];
  const activeTrialPrompt = currentPrompts[trialPromptIdx] ?? currentPrompts[0];
  const trialWordCount = useMemo(() => countWordsSimple(trialText), [trialText]);
  const minWords = trialMode === 'writing' ? 40 : 15;

  const scrollToTrialWorkbench = () => {
    const el = document.getElementById('free-trial-check');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.setTimeout(() => {
        trialTextareaRef.current?.focus();
      }, 360);
    }
  };

  const handleSubmitTrialWithGoogle = () => {
    setTrialValidationError(null);
    if (trialWordCount < minWords) {
      setTrialValidationError(
        trialMode === 'writing'
          ? t('landing.trialMinErrWriting', { min: minWords, count: trialWordCount })
          : t('landing.trialMinErrSpeaking', { min: minWords, count: trialWordCount })
      );
      return;
    }
    const draft: LandingTrialCheckDraft = {
      mode: trialMode,
      promptText: activeTrialPrompt.prompt,
      text: trialText.trim(),
    };
    if (onStartTrialCheckWithGoogle) {
      onStartTrialCheckWithGoogle(draft);
    } else {
      onSignInGoogle();
    }
  };

  const stepTexts = t('landing.steps', { returnObjects: true }) as Array<{
    num: string;
    title: string;
    desc: string;
  }>;

  const lockedModules = [
    {
      title: t('landing.modules.writingTitle'),
      stat: t('landing.modules.writingStat', {
        tasks: overview?.writingTasksCount ?? 18,
        mocks: overview?.writingMocksCount ?? 4,
      }),
      desc: t('landing.modules.writingDesc'),
      icon: PenTool,
      spanClass: 'md:col-span-7',
      footnote: 'TA / TR · CC · LR · GRA',
    },
    {
      title: t('landing.modules.speakingTitle'),
      stat: t('landing.modules.speakingStat', {
        topics: overview?.speakingTopicsCount ?? 14,
      }),
      desc: t('landing.modules.speakingDesc'),
      icon: Mic,
      spanClass: 'md:col-span-5',
      footnote: 'Parts 1–3 · WPM & TTR',
    },
    {
      title: t('landing.modules.planTitle'),
      stat: t('landing.modules.planStat'),
      desc: t('landing.modules.planDesc'),
      icon: Target,
      spanClass: 'md:col-span-5',
      footnote: 'L · R · W · S',
    },
    {
      title: t('landing.modules.vocabTitle'),
      stat: t('landing.modules.vocabStat', {
        words: overview?.toeflWordsCount ?? 1800,
      }),
      desc: t('landing.modules.vocabDesc'),
      icon: Gamepad2,
      spanClass: 'md:col-span-7',
      footnote: 'AWL · Education · Environment · Tech · Health',
    },
  ];

  const activeWritingNote =
    activePhraseIdx === 0
      ? t('landing.specimenItems.writingPhrase1Note')
      : t('landing.specimenItems.writingPhrase2Note');

  const activeWritingPair =
    activePhraseIdx === 0
      ? {
          weak: t('landing.specimenItems.writingPhrase1Weak'),
          fix: t('landing.specimenItems.writingPhrase1Fix'),
        }
      : {
          weak: t('landing.specimenItems.writingPhrase2Weak'),
          fix: t('landing.specimenItems.writingPhrase2Fix'),
        };

  return (
    <div className="max-w-[1180px] mx-auto px-3.5 sm:px-6 py-6 sm:py-10 space-y-12 sm:space-y-16">
      {highlightGateNotice && (
        <div
          role="status"
          className="bg-slate-950 text-white rounded-xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-slate-800"
        >
          <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium">
            <Lock className="w-4 h-4 text-[#FF4B3A] shrink-0" />
            {t('landing.gateNotice')}
          </span>
          <button
            type="button"
            disabled={signingIn}
            onClick={onSignIn}
            className="px-4 py-2 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {signingIn ? t('nav.connecting') : t('landing.gateLoginNow')}
          </button>
        </div>
      )}

      {/* Hero Section: Architectural Split with Interactive Examiner Specimen */}
      <section className="editorial-hero-stage rounded-2xl relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 editorial-grid-rule opacity-55"
        />

        <div className="relative z-10 px-5 py-7 sm:px-10 sm:py-11 lg:px-12 lg:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Editorial Proposition */}
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div className="space-y-5">
                <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-600">
                  <span className="w-5 h-[2px] bg-[var(--color-action)] shrink-0" aria-hidden="true" />
                  <span>{t('landing.heroKicker')}</span>
                </div>

                <h1 className="text-[clamp(2rem,3.5vw,3.15rem)] font-extrabold text-slate-950 tracking-[-0.028em] leading-[1.09] text-balance">
                  {t('landing.heroHeadlineStart')}{' '}
                  <span className="font-editorial italic font-semibold text-[var(--color-action-text)]">
                    {t('landing.heroHeadlineAccent')}
                  </span>{' '}
                  {t('landing.heroHeadlineEnd')}
                </h1>

                <p className="text-sm sm:text-[15.5px] text-slate-600 leading-[1.65] max-w-xl">
                  {t('landing.heroSubcopy')}
                </p>

                {authError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                    {authError}
                  </div>
                )}

                {/* Clear Visual Hierarchy: 1 Primary CTA + 1 Trial Scroll CTA + Compact OAuth Row */}
                <div className="space-y-3.5 pt-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={onSignIn}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <Mail className="w-4 h-4 shrink-0" />
                      <span>{signingIn ? t('landing.signingInBtn') : t('landing.emailLoginBtn')}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={scrollToTrialWorkbench}
                      className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <PenTool className="w-4 h-4 text-slate-600 shrink-0" />
                      <span>{t('landing.primaryTrialCta')}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="text-xs text-slate-500 mr-1">
                      {t('landing.quickAuthLabel')}
                    </span>
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={onSignInGoogle}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <GoogleLogoIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Google</span>
                    </button>
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={onSignInApple}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <AppleLogoIcon className="w-3.5 h-3.5 shrink-0 text-slate-900" />
                      <span>Apple</span>
                    </button>
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={onSignInGithub}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <GithubLogoIcon className="w-3.5 h-3.5 shrink-0 text-slate-900" />
                      <span>GitHub</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Grounded Metric Strip */}
              <div className="pt-4 border-t border-slate-200/90 space-y-3">
                <div className="grid grid-cols-3 gap-4 max-w-md">
                  <div>
                    <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-950">
                      {t('landing.statSkillsValue')}
                    </p>
                    <p className="text-[11px] text-slate-600">{t('landing.statSkillsLabel')}</p>
                  </div>
                  <div>
                    <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-950">
                      {overview ? `${overview.writingTasksCount + overview.speakingTopicsCount}+` : '32+'}
                    </p>
                    <p className="text-[11px] text-slate-600">{t('landing.statTasksLabel')}</p>
                  </div>
                  <div>
                    <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-950">
                      {overview?.toeflWordsCount ?? 1800}
                    </p>
                    <p className="text-[11px] text-slate-600">{t('landing.statWordsLabel')}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{t('landing.cloudAccountNote')}</span>
                </p>
              </div>
            </div>

            {/* Right Interactive Product Specimen: Live Band 6.0 -> Band 8.0 Examiner Bench */}
            <div className="lg:col-span-6 flex flex-col">
              <div className="liquid-solid-paper bg-white border border-slate-200/90 rounded-xl overflow-hidden flex flex-col h-full shadow-xs">
                {/* Specimen Workbench Header */}
                <div className="bg-slate-50/90 border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                    {t('landing.specimenHeader')}
                  </span>

                  <div
                    className="inline-flex items-center bg-slate-200/70 p-0.5 rounded-lg"
                    role="tablist"
                    aria-label={t('landing.specimenHeader')}
                  >
                    {(
                      [
                        { id: 'writing' as SpecimenTab, label: t('landing.specimenTabWriting') },
                        { id: 'speaking' as SpecimenTab, label: t('landing.specimenTabSpeaking') },
                        { id: 'outline' as SpecimenTab, label: t('landing.specimenTabOutline') },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={specimenTab === tab.id}
                        onClick={() => {
                          setSpecimenTab(tab.id);
                          setActivePhraseIdx(0);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          specimenTab === tab.id
                            ? 'bg-white text-slate-950 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Specimen Content Canvas */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  {specimenTab === 'writing' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            specimenUpgraded ? 'text-emerald-800' : 'text-amber-800'
                          }`}
                        >
                          {specimenUpgraded ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                          {specimenUpgraded
                            ? t('landing.specimenUpgradeBadge')
                            : t('landing.specimenDraftBadge')}
                        </span>

                        <button
                          type="button"
                          onClick={() => setSpecimenUpgraded((v) => !v)}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-4 whitespace-nowrap cursor-pointer"
                        >
                          {specimenUpgraded
                            ? t('landing.specimenShowDraft')
                            : t('landing.specimenSwitchMode')}
                        </button>
                      </div>

                      <p className="text-[11px] font-mono text-slate-500 border-b border-slate-100 pb-2">
                        {t('landing.specimenItems.writingPrompt')}
                      </p>

                      {/* Editorial Serif Specimen Text */}
                      <div className="font-editorial text-[15px] sm:text-[16px] leading-[1.7] text-slate-800">
                        <button
                          type="button"
                          onClick={() => setActivePhraseIdx(0)}
                          className={`text-left inline rounded px-1 py-0.5 transition-colors cursor-pointer underline underline-offset-4 ${
                            specimenUpgraded
                              ? 'bg-emerald-50 text-emerald-950 decoration-emerald-600 font-medium'
                              : activePhraseIdx === 0
                              ? 'bg-amber-100/90 text-slate-950 decoration-dashed decoration-amber-700 font-medium'
                              : 'bg-amber-50/70 text-slate-900 decoration-dashed decoration-amber-600 hover:bg-amber-100/70'
                          }`}
                        >
                          {specimenUpgraded
                            ? t('landing.specimenItems.writingPhrase1Fix')
                            : t('landing.specimenItems.writingPhrase1Weak')}
                        </button>{' '}
                        <span>that artificial intelligence</span>{' '}
                        <button
                          type="button"
                          onClick={() => setActivePhraseIdx(1)}
                          className={`text-left inline rounded px-1 py-0.5 transition-colors cursor-pointer underline underline-offset-4 ${
                            specimenUpgraded
                              ? 'bg-emerald-50 text-emerald-950 decoration-emerald-600 font-medium'
                              : activePhraseIdx === 1
                              ? 'bg-amber-100/90 text-slate-950 decoration-dashed decoration-amber-700 font-medium'
                              : 'bg-amber-50/70 text-slate-900 decoration-dashed decoration-amber-600 hover:bg-amber-100/70'
                          }`}
                        >
                          {specimenUpgraded
                            ? t('landing.specimenItems.writingPhrase2Fix')
                            : t('landing.specimenItems.writingPhrase2Weak')}
                        </button>{' '}
                        <span>compared with traditional classrooms.</span>
                      </div>

                      {/* Examiner Annotation Readout */}
                      <div className="border-t border-slate-200 pt-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>
                            TR 6.5 → <strong className="text-slate-900">7.5</strong> · LR 6.0 →{' '}
                            <strong className="text-emerald-800">8.0</strong> · GRA 6.5 →{' '}
                            <strong className="text-slate-900">7.5</strong>
                          </span>
                          <span className="font-semibold text-slate-900">Overall 6.5 → 8.0</span>
                        </div>
                        <div className="text-xs text-slate-700 space-y-1 bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                          <p className="font-mono text-[11px] leading-snug">
                            <span className="line-through text-slate-500">{activeWritingPair.weak}</span>
                            <span className="mx-1.5 text-slate-400">→</span>
                            <span className="font-semibold text-emerald-800">{activeWritingPair.fix}</span>
                          </p>
                          <p className="text-slate-600 leading-relaxed">{activeWritingNote}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {specimenTab === 'speaking' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            specimenUpgraded ? 'text-emerald-800' : 'text-amber-800'
                          }`}
                        >
                          {specimenUpgraded ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                          {specimenUpgraded
                            ? t('landing.specimenUpgradeBadge')
                            : t('landing.specimenDraftBadge')}
                        </span>

                        <button
                          type="button"
                          onClick={() => setSpecimenUpgraded((v) => !v)}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-4 whitespace-nowrap cursor-pointer"
                        >
                          {specimenUpgraded
                            ? t('landing.specimenShowDraft')
                            : t('landing.specimenSwitchMode')}
                        </button>
                      </div>

                      <p className="text-[11px] font-mono text-slate-500 border-b border-slate-100 pb-2">
                        {t('landing.specimenItems.speakingPrompt')}
                      </p>

                      <blockquote className="font-editorial text-[15px] sm:text-[16px] leading-[1.7] text-slate-800">
                        “
                        <span
                          className={`px-1 py-0.5 rounded underline underline-offset-4 ${
                            specimenUpgraded
                              ? 'bg-emerald-50 text-emerald-950 decoration-emerald-600 font-medium'
                              : 'bg-amber-50 text-slate-950 decoration-dashed decoration-amber-700'
                          }`}
                        >
                          {specimenUpgraded
                            ? t('landing.specimenItems.speakingPhrase1Fix')
                            : t('landing.specimenItems.speakingPhrase1Weak')}
                        </span>
                        , and walking along the central boulevard felt effortless.”
                      </blockquote>

                      <div className="border-t border-slate-200 pt-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>Fluency 6.5 → 8.0 · WPM 118 · Fillers 2 → 0</span>
                          <span className="font-semibold text-slate-900">Speaking 6.0 → 8.0</span>
                        </div>
                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg p-3 leading-relaxed">
                          {t('landing.specimenItems.speakingPhrase1Note')}
                        </p>
                      </div>
                    </div>
                  )}

                  {specimenTab === 'outline' && (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-slate-800">
                        {t('landing.specimenItems.outlineGoal')}
                      </p>

                      <div className="divide-y divide-slate-200 border-y border-slate-200">
                        {[
                          {
                            role: t('landing.specimenItems.outlineSlot1Role'),
                            frame: t('landing.specimenItems.outlineSlot1Frame'),
                          },
                          {
                            role: t('landing.specimenItems.outlineSlot2Role'),
                            frame: t('landing.specimenItems.outlineSlot2Frame'),
                          },
                          {
                            role: t('landing.specimenItems.outlineSlot3Role'),
                            frame: t('landing.specimenItems.outlineSlot3Frame'),
                          },
                        ].map((slot) => (
                          <div key={slot.role} className="py-2.5 flex items-start gap-3">
                            <span className="font-mono tabular-nums text-[11px] font-semibold text-[var(--color-action-text)] w-24 shrink-0 pt-0.5">
                              {slot.role}
                            </span>
                            <p className="text-xs text-slate-700 leading-relaxed">{slot.frame}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Footer action inside specimen */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500">
                      {t('landing.specimenClickHint')}
                    </span>
                    <button
                      type="button"
                      onClick={scrollToTrialWorkbench}
                      className="text-xs font-semibold text-[var(--color-action-text)] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      {t('landing.specimenTryOwnBtn')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Free Trial Check Workbench: Paper-and-Ink Diagnostic Bench */}
      <section
        id="free-trial-check"
        className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left Interactive Essay / Speaking Input */}
          <div className="lg:col-span-7 p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--color-action-text)]">
                  {t('landing.trialBadge')}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                  {t('landing.trialTitle')}
                </h2>
              </div>

              <div className="inline-flex bg-slate-100 p-1 rounded-lg shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setTrialMode('writing');
                    setTrialPromptIdx(0);
                    setTrialValidationError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                    trialMode === 'writing'
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  {t('landing.trialModeWriting')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrialMode('speaking');
                    setTrialPromptIdx(0);
                    setTrialValidationError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                    trialMode === 'speaking'
                      ? 'bg-white text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  {t('landing.trialModeSpeaking')}
                </button>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {t('landing.trialSubtitle')}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                {currentPrompts.map((item, idx) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => setTrialPromptIdx(idx)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      trialPromptIdx === idx
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setTrialText(activeTrialPrompt.sample);
                  setTrialValidationError(null);
                }}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
              >
                {t('landing.fillSampleBtn')}
              </button>
            </div>

            <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-[11px] font-mono font-semibold text-slate-500">
                {trialMode === 'writing'
                  ? t('landing.topicLabelWriting')
                  : t('landing.topicLabelSpeaking')}
              </p>
              <p className="font-editorial text-sm sm:text-[15px] text-slate-900 leading-relaxed">
                {activeTrialPrompt.prompt}
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="trial-check-textarea" className="sr-only">
                {trialMode === 'writing'
                  ? t('landing.textareaAriaWriting')
                  : t('landing.textareaAriaSpeaking')}
              </label>
              <textarea
                ref={trialTextareaRef}
                id="trial-check-textarea"
                value={trialText}
                onChange={(e) => {
                  setTrialText(e.target.value);
                  if (trialValidationError) setTrialValidationError(null);
                }}
                rows={7}
                placeholder={
                  trialMode === 'writing'
                    ? t('landing.textareaPlaceholderWriting')
                    : t('landing.textareaPlaceholderSpeaking')
                }
                className="liquid-solid-paper w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-[var(--color-action)]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  {t('landing.wordCountDisplay')}{' '}
                  <strong className="text-slate-900">{trialWordCount}</strong>{' '}
                  {t('landing.minWordsNote', { min: minWords })}
                </span>
                <span>{t('landing.googleRunsCheckHint')}</span>
              </div>
            </div>

            {trialValidationError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                {trialValidationError}
              </div>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={handleSubmitTrialWithGoogle}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <GoogleLogoIcon className="w-4 h-4 shrink-0" />
              <span>
                {signingIn ? t('landing.trialGoogleConnecting') : t('landing.trialGoogleBtn')}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Right High-Contrast Examiner Output Preview */}
          <div className="lg:col-span-5 bg-slate-950 text-white p-6 sm:p-8 flex flex-col justify-between gap-6 border-t lg:border-t-0 lg:border-l border-slate-800">
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-emerald-400">
                  {t('landing.trialFreeColKicker')}
                </p>
                <h3 className="text-lg font-bold text-white">{t('landing.trialFreeColTitle')}</h3>
              </div>

              <ul className="space-y-3 text-xs text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">{t('landing.trialFreePoint1Bold')}</strong>{' '}
                    {t('landing.trialFreePoint1Rest')}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">{t('landing.trialFreePoint2Bold')}</strong>{' '}
                    {t('landing.trialFreePoint2Rest')}
                  </span>
                </li>
              </ul>
            </div>

            <div className="pt-5 border-t border-slate-800 space-y-3">
              <p className="text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                {t('landing.trialVipPreviewTitle')}
              </p>
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 space-y-2">
                <div className="space-y-2 blur-[3px] select-none pointer-events-none text-xs text-slate-300">
                  <p className="font-mono font-semibold text-white">
                    {t('landing.trialVipPreviewBlur1')}
                  </p>
                  <p>{t('landing.trialVipPreviewBlur2')}</p>
                  <p>{t('landing.trialVipPreviewBlur3')}</p>
                </div>
                <p className="pt-1 text-[11px] text-slate-400">
                  {t('landing.trialVipPreviewCaption')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial 2-Column Methodology (replaces generic 4-card clone row) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <div className="lg:col-span-5 space-y-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-action-text)]">
            <span className="w-4 h-[2px] bg-[var(--color-action)]" aria-hidden="true" />
            <span>{t('landing.methodologyKicker')}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight text-balance">
            {t('landing.methodologyTitle')}
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {t('landing.methodologyLead')}
          </p>
          <div className="pt-2 flex items-center gap-2 text-xs font-mono text-slate-600">
            <BarChart3 className="w-4 h-4 text-slate-800 shrink-0" />
            <span>{t('landing.modulesProofStat')}</span>
          </div>
        </div>

        <div className="lg:col-span-7 divide-y divide-slate-200 border-y border-slate-200">
          {stepTexts.map((s) => (
            <div key={s.num} className="py-5 flex items-start gap-5">
              <span className="font-mono tabular-nums text-xs font-bold text-[var(--color-action-text)] pt-1 shrink-0">
                {s.num}.
              </span>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-950">{s.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Asymmetric Studios Showcase Bento */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold text-blue-700">{t('landing.modulesKicker')}</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight mt-1">
              {t('landing.modulesTitle')}
            </h2>
          </div>
          <button
            type="button"
            disabled={signingIn}
            onClick={onSignIn}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-action-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            {t('landing.unlockAllBtn')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          {lockedModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.title}
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className={`${mod.spanClass} group text-left bg-white/95 border border-slate-200/90 hover:border-slate-300 rounded-2xl p-6 flex flex-col justify-between gap-5 transition-colors cursor-pointer`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-mono font-semibold text-slate-500">
                      {mod.stat}
                    </span>
                    <div className="flex items-center gap-2 text-slate-400 group-hover:text-slate-700 transition-colors">
                      <Icon className="w-4 h-4" />
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                  </div>
                  <h3 className="text-lg font-bold text-slate-950 group-hover:text-[var(--color-action-text)] transition-colors">
                    {mod.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{mod.desc}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                  <span>{mod.footnote}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[var(--color-action-text)] group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bottom Conversion Strip */}
      <section className="bg-slate-950 text-white rounded-2xl p-7 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-slate-800">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" />
            {t('landing.bottomCtaKicker')}
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {t('landing.bottomCtaTitle')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {t('landing.bottomCtaSubtitle')}
          </p>
        </div>
        <button
          type="button"
          disabled={signingIn}
          onClick={onSignIn}
          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <span>{signingIn ? t('landing.bottomCtaBusy') : t('landing.bottomCtaBtn')}</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </section>
    </div>
  );
};
