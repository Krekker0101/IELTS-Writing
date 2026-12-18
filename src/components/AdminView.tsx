import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  FileSpreadsheet,
  Gift,
  Globe2,
  ImagePlus,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Ticket,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ToeflImportReport } from '../types/toefl';
import type {
  AdminFunnelAnalyticsResponse,
  AdminPromoCodesResponse,
  AdminUserRow,
  AdminUsersAnalyticsResponse,
  AiUsageRecord,
  AssessmentEngineMode,
  CalibrationReport,
  ComplaintRecord,
  EvaluationSettings,
  IeltsFormat,
  MockTest,
  PromoCodeRow,
  SpeakingMockTest,
  SpeakingTopic,
  Submission,
  TaskNumber,
  TaskTypeLabel,
  WritingTask,
} from '../types/ielts';
import { authorizedFetch } from '../utils/apiFetch';
import {
  getCountryConfig,
  getPeriodDisplayLabel,
  getTierDisplayLabel,
  type BillingPeriod,
  type PaidSubscriptionTier,
  type SubscriptionTier,
} from '../utils/pricing';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../i18n';

type StaffRoleChoice = 'user' | 'manager' | 'admin';

interface AdminViewProps {
  tasks: WritingTask[];
  mockTests: MockTest[];
  speakingTopics?: SpeakingTopic[];
  speakingMockTests?: SpeakingMockTest[];
  submissions: Submission[];
  complaints: ComplaintRecord[];
  settings: EvaluationSettings;
  onTaskCreated: (task: WritingTask) => void;
  onTaskDeleted: (taskId: string) => void;
  onMockCreated: (mock: MockTest) => void;
  onMockDeleted: (mockId: string) => void;
  onSpeakingTopicDeleted?: (id: string) => void;
  onSpeakingMockCreated?: (mock: SpeakingMockTest) => void;
  onSpeakingMockDeleted?: (id: string) => void;
  onComplaintUpdated: (complaint: ComplaintRecord) => void;
  onSettingsUpdated: (settings: EvaluationSettings) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  tasks,
  mockTests,
  speakingTopics = [],
  speakingMockTests = [],
  submissions,
  complaints,
  settings,
  onTaskCreated,
  onTaskDeleted,
  onMockCreated,
  onMockDeleted,
  onSpeakingTopicDeleted,
  onSpeakingMockCreated,
  onSpeakingMockDeleted,
  onComplaintUpdated,
  onSettingsUpdated,
}) => {
  const { t, i18n } = useTranslation();
  const intlLocale = getIntlLocale(i18n.language);
  const [activeTab, setActiveTab] = useState<
    | 'users'
    | 'staff'
    | 'promos'
    | 'funnel'
    | 'tasks'
    | 'mocks'
    | 'speaking'
    | 'complaints'
    | 'calibration'
    | 'toefl-vocab'
    | 'settings'
  >('users');
  const [funnelDays, setFunnelDays] = useState<7 | 30 | 90 | 365>(30);
  const [funnelData, setFunnelData] = useState<AdminFunnelAnalyticsResponse | null>(null);
  const [loadingFunnel, setLoadingFunnel] = useState(false);
  const [funnelError, setFunnelError] = useState<string | null>(null);
  const [usersAnalytics, setUsersAnalytics] = useState<AdminUsersAnalyticsResponse | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [giftTarget, setGiftTarget] = useState<AdminUserRow | null>(null);
  const [giftTier, setGiftTier] = useState<PaidSubscriptionTier>('pro');
  const [giftPeriod, setGiftPeriod] = useState<BillingPeriod>('month');
  const [giftDays, setGiftDays] = useState<number>(14);
  const [giftNote, setGiftNote] = useState('');
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftBanner, setGiftBanner] = useState<string | null>(null);
  const [revokingUserId, setRevokingUserId] = useState<number | null>(null);

  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRoleChoice>('manager');
  const [staffNote, setStaffNote] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffFeedback, setStaffFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [promoData, setPromoData] = useState<AdminPromoCodesResponse | null>(null);
  const [loadingPromos, setLoadingPromos] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoBanner, setPromoBanner] = useState<string | null>(null);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoTier, setPromoTier] = useState<PaidSubscriptionTier>('pro');
  const [promoPeriod, setPromoPeriod] = useState<BillingPeriod>('month');
  const [promoDays, setPromoDays] = useState<number>(7);
  const [promoUnlimited, setPromoUnlimited] = useState(false);
  const [promoMaxUses, setPromoMaxUses] = useState<number>(25);
  const [promoExpiresAt, setPromoExpiresAt] = useState('');
  const [promoNote, setPromoNote] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [togglingPromoId, setTogglingPromoId] = useState<number | null>(null);
  const [deletingPromoId, setDeletingPromoId] = useState<number | null>(null);
  const [copiedPromoId, setCopiedPromoId] = useState<number | null>(null);
  const [promoSearch, setPromoSearch] = useState('');
  const [promoStatusFilter, setPromoStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [toeflFormat, setToeflFormat] = useState<'csv' | 'xlsx' | 'json'>('csv');
  const [toeflReplaceCatalog, setToeflReplaceCatalog] = useState(true);
  const [toeflImporting, setToeflImporting] = useState(false);
  const [toeflReport, setToeflReport] = useState<ToeflImportReport | null>(null);
  const [toeflError, setToeflError] = useState<string | null>(null);
  const [toeflFileName, setToeflFileName] = useState<string | null>(null);
  const [toeflStats, setToeflStats] = useState<{ totalWords: number; regionCount: number } | null>(null);
  const [spkMockTitle, setSpkMockTitle] = useState('');
  const [spkP1Id, setSpkP1Id] = useState(
    speakingTopics.find((t) => t.part === 1)?.id ?? ''
  );
  const [spkP2Id, setSpkP2Id] = useState(
    speakingTopics.find((t) => t.part === 2)?.id ?? ''
  );
  const [spkP3Id, setSpkP3Id] = useState(
    speakingTopics.find((t) => t.part === 3)?.id ?? ''
  );

  // New Library Task form
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState<IeltsFormat>('academic');
  const [taskNumber, setTaskNumber] = useState<TaskNumber>(1);
  const [taskType, setTaskType] = useState<TaskTypeLabel>('Bar Chart');
  const [difficulty, setDifficulty] = useState<WritingTask['difficulty']>('Band 7.0');
  const [promptText, setPromptText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [taskError, setTaskError] = useState<string | null>(null);

  // New Mock Test form
  const [mockTitle, setMockTitle] = useState('');
  const [mockFormat, setMockFormat] = useState<IeltsFormat>('academic');
  const [mockDesc, setMockDesc] = useState('');
  const [task1Id, setTask1Id] = useState(
    tasks.find((t) => t.taskNumber === 1 && t.format === 'academic')?.id ?? ''
  );
  const [task2Id, setTask2Id] = useState(
    tasks.find((t) => t.taskNumber === 2 && t.format === 'academic')?.id ?? ''
  );

  // Settings state
  const [feedbackLanguage, setFeedbackLanguage] = useState<'ru' | 'en'>(settings.feedbackLanguage);
  const [strictness, setStrictness] = useState<'standard' | 'strict'>(settings.strictness);
  const [customExaminerNote, setCustomExaminerNote] = useState(settings.customExaminerNote);
  const [preferredEngine, setPreferredEngine] = useState<AssessmentEngineMode>(
    settings.preferredEngine ?? 'internal'
  );
  const [externalModel, setExternalModel] = useState<'primary' | 'fast'>(
    settings.externalModel === 'fast' ? 'fast' : 'primary'
  );
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Calibration & AI telemetry state
  const [calibration, setCalibration] = useState<CalibrationReport | null>(null);
  const [loadingCal, setLoadingCal] = useState(false);
  const [aiUsage, setAiUsage] = useState<{
    records: AiUsageRecord[];
    summary: {
      totalRequests: number;
      totalTokens: number;
      estimatedCostUsd: number;
      avgLatencyMs: number;
      successRate: number;
    };
  } | null>(null);
  const [systemHealth, setSystemHealth] = useState<{
    readiness: {
      status: 'ok' | 'degraded';
      timestamp: string;
      uptimeSec: number;
      checks: {
        database: { ok: boolean; latencyMs: number; error?: string };
        geminiConfigured: boolean;
        audioStorageDriver: string;
      };
    };
    metrics: {
      uptimeSec: number;
      requests: {
        total: number;
        status2xx: number;
        status4xx: number;
        status5xx: number;
        avgLatencyMs: number;
      };
      aiErrors: number;
      memoryMb: { rss: number; heapUsed: number };
      recentAlerts: Array<{
        id: string;
        severity: 'warning' | 'critical';
        code: string;
        message: string;
        createdAt: string;
      }>;
    };
  } | null>(null);

  const loadToeflSummary = async () => {
    try {
      const res = await authorizedFetch('/api/toefl/bootstrap');
      if (res.ok) {
        const data = (await res.json()) as { totalWords: number; regions: unknown[] };
        setToeflStats({ totalWords: data.totalWords, regionCount: data.regions.length });
      }
    } catch {
      // ignore summary fetch errors
    }
  };

  useEffect(() => {
    if (activeTab === 'toefl-vocab' && !toeflStats) {
      void loadToeflSummary();
    }
  }, [activeTab, toeflStats]);

  const handleToeflFileUpload = async (file: File | null) => {
    if (!file) return;
    setToeflError(null);
    setToeflReport(null);
    setToeflFileName(file.name);
    setToeflImporting(true);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase();
      const detectedFormat: 'csv' | 'xlsx' | 'json' =
        ext === 'xlsx' ? 'xlsx' : ext === 'json' ? 'json' : ext === 'csv' ? 'csv' : toeflFormat;
      setToeflFormat(detectedFormat);

      let content = '';
      if (detectedFormat === 'xlsx') {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const chunks: string[] = [];
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
        }
        content = btoa(chunks.join(''));
      } else {
        content = await file.text();
      }

      const res = await authorizedFetch('/api/toefl/admin/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: detectedFormat,
          content,
          replaceCatalog: toeflReplaceCatalog,
        }),
      });
      const report = (await res.json()) as ToeflImportReport;
      setToeflReport(report);
      if (res.ok && report.ok) {
        await loadToeflSummary();
      }
    } catch (err) {
      setToeflError(err instanceof Error ? err.message : t('admin.errFileUpload'));
    } finally {
      setToeflImporting(false);
    }
  };

  const loadCalibrationAndUsage = async () => {
    setLoadingCal(true);
    try {
      const [calRes, usageRes, healthRes] = await Promise.all([
        authorizedFetch('/api/calibration/run'),
        authorizedFetch('/api/ai/usage'),
        authorizedFetch('/api/admin/system-health'),
      ]);
      if (calRes.ok) {
        const calData = await calRes.json();
        setCalibration(calData.report as CalibrationReport);
      }
      if (usageRes.ok) {
        const usageData = await usageRes.json();
        setAiUsage(usageData);
      }
      if (healthRes.ok) {
        const healthData = await healthRes.json();
        setSystemHealth(healthData);
      }
    } finally {
      setLoadingCal(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'calibration' && !calibration && !loadingCal) {
      void loadCalibrationAndUsage();
    }
  }, [activeTab]);

  const loadUsersAnalytics = async () => {
    setLoadingUsers(true);
    setUsersError(null);
    try {
      const res = await authorizedFetch('/api/admin/users');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('admin.errLoadUsers'));
      }
      setUsersAnalytics(data as AdminUsersAnalyticsResponse);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : t('admin.errLoadUsers')
      );
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if ((activeTab === 'users' || activeTab === 'staff') && !usersAnalytics && !loadingUsers) {
      void loadUsersAnalytics();
    }
  }, [activeTab, usersAnalytics, loadingUsers]);

  const loadPromoCodes = async () => {
    setLoadingPromos(true);
    setPromoError(null);
    try {
      const res = await authorizedFetch('/api/admin/promo-codes');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('admin.errLoadPromos'));
      }
      setPromoData(data as AdminPromoCodesResponse);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : t('admin.errLoadPromos'));
    } finally {
      setLoadingPromos(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'promos' && !promoData && !loadingPromos && !promoError) {
      void loadPromoCodes();
    }
  }, [activeTab, promoData, loadingPromos, promoError]);

  const loadFunnelAnalytics = async (days = funnelDays) => {
    setLoadingFunnel(true);
    setFunnelError(null);
    try {
      const res = await authorizedFetch(`/api/admin/funnel?days=${days}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('admin.errLoadFunnel'));
      }
      setFunnelData(data as AdminFunnelAnalyticsResponse);
    } catch (err) {
      setFunnelError(err instanceof Error ? err.message : t('admin.errLoadFunnel'));
    } finally {
      setLoadingFunnel(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'funnel' && !funnelData && !loadingFunnel && !funnelError) {
      void loadFunnelAnalytics(funnelDays);
    }
  }, [activeTab, funnelData, loadingFunnel, funnelError, funnelDays]);

  const handleGenerateRandomPromo = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const prefix = promoTier === 'pro' ? 'PRO' : promoTier === 'sprint' ? 'SPRINT' : 'VIP';
    let part1 = '';
    let part2 = '';
    for (let i = 0; i < 4; i += 1) {
      part1 += alphabet[Math.floor(Math.random() * alphabet.length)];
      part2 += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    setPromoCodeInput(`${prefix}-${part1}-${part2}`);
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (promoBusy) return;
    setPromoBusy(true);
    setPromoError(null);
    setPromoBanner(null);

    const effectivePeriod: BillingPeriod = promoTier === 'sprint' ? 'days' : promoPeriod === 'days' ? 'month' : promoPeriod;

    try {
      const res = await authorizedFetch('/api/admin/promo-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: promoCodeInput.trim() || undefined,
          tier: promoTier,
          period: effectivePeriod,
          durationDays: effectivePeriod === 'days' ? promoDays : undefined,
          maxUses: promoUnlimited ? null : promoMaxUses,
          expiresAt: promoExpiresAt || null,
          note: promoNote.trim() || null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        promo?: PromoCodeRow;
        data?: AdminPromoCodesResponse;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || t('admin.errCreatePromo'));
      }
      if (data.data) setPromoData(data.data);
      else await loadPromoCodes();

      setPromoBanner(
        t('admin.promoCreatedBanner', {
          code: data.promo?.code ?? '',
          tier: getTierDisplayLabel(promoTier),
          period: getPeriodDisplayLabel(effectivePeriod, promoDays),
        })
      );
      setPromoCodeInput('');
      setPromoNote('');
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : t('admin.errCreatePromo'));
    } finally {
      setPromoBusy(false);
    }
  };

  const handleTogglePromo = async (promo: PromoCodeRow) => {
    setTogglingPromoId(promo.id);
    setPromoError(null);
    try {
      const res = await authorizedFetch(`/api/admin/promo-codes/${promo.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !promo.isActive }),
      });
      const data = (await res.json()) as { data?: AdminPromoCodesResponse; error?: string };
      if (!res.ok) {
        throw new Error(data.error || t('admin.errTogglePromo'));
      }
      if (data.data) setPromoData(data.data);
      else await loadPromoCodes();
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : t('admin.errTogglePromo'));
    } finally {
      setTogglingPromoId(null);
    }
  };

  const handleDeletePromo = async (promo: PromoCodeRow) => {
    setDeletingPromoId(promo.id);
    setPromoError(null);
    try {
      const res = await authorizedFetch(`/api/admin/promo-codes/${promo.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { data?: AdminPromoCodesResponse; error?: string };
      if (!res.ok) {
        throw new Error(data.error || t('admin.errDeletePromo'));
      }
      if (data.data) setPromoData(data.data);
      else await loadPromoCodes();
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : t('admin.errDeletePromo'));
    } finally {
      setDeletingPromoId(null);
    }
  };

  const handleCopyPromoCode = async (promo: PromoCodeRow) => {
    try {
      await navigator.clipboard.writeText(promo.code);
      setCopiedPromoId(promo.id);
      setTimeout(() => {
        setCopiedPromoId((prev) => (prev === promo.id ? null : prev));
      }, 1800);
    } catch {
      setPromoBanner(t('admin.copyManualBanner', { code: promo.code }));
    }
  };

  const filteredPromoCodes = useMemo(() => {
    if (!promoData) return [];
    const nowMs = Date.now();
    const q = promoSearch.trim().toLowerCase();
    return promoData.promoCodes.filter((p) => {
      const isExpired = Boolean(p.expiresAt && new Date(p.expiresAt).getTime() <= nowMs);
      const isExhausted = p.maxUses !== null && p.usedCount >= p.maxUses;
      const effectivelyActive = p.isActive && !isExpired && !isExhausted;

      if (promoStatusFilter === 'active' && !effectivelyActive) return false;
      if (promoStatusFilter === 'inactive' && effectivelyActive) return false;

      if (!q) return true;
      const hay = `${p.code} ${p.note ?? ''} ${p.createdByEmail} ${getTierDisplayLabel(p.tier)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [promoData, promoSearch, promoStatusFilter]);

  const filteredUsers = useMemo(() => {
    if (!usersAnalytics) return [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersAnalytics.users;
    return usersAnalytics.users.filter((u) => {
      const cfg = getCountryConfig(u.countryCode);
      const localizedCountry = t(`pricing.countries.${u.countryCode}`, {
        defaultValue: cfg.countryNameEn,
      });
      const hay = `${u.displayName ?? ''} ${u.email} ${u.countryCode} ${localizedCountry} ${cfg.countryNameRu} ${cfg.countryNameEn} ${u.currencyCode} ${u.role} ${u.subscription.tier}`.toLowerCase();
      return hay.includes(q);
    });
  }, [usersAnalytics, userSearch, t]);

  const handleOpenGiftModal = (targetUser: AdminUserRow) => {
    setGiftTarget(targetUser);
    setGiftTier('pro');
    setGiftPeriod('month');
    setGiftDays(14);
    setGiftNote('');
  };

  const handleConfirmGift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!giftTarget || giftBusy) return;
    setGiftBusy(true);
    setUsersError(null);
    try {
      const res = await authorizedFetch(`/api/admin/users/${giftTarget.id}/gift`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier: giftTier,
          period: giftPeriod,
          durationDays: giftPeriod === 'days' ? giftDays : undefined,
          giftNote: giftNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('admin.errGiftVip'));
      }
      setGiftBanner(
        t('admin.giftSentBanner', {
          tier: getTierDisplayLabel(giftTier),
          period: getPeriodDisplayLabel(giftPeriod, giftDays),
          email: giftTarget.email,
        })
      );
      setGiftTarget(null);
      await loadUsersAnalytics();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : t('admin.errGiftVip'));
    } finally {
      setGiftBusy(false);
    }
  };

  const handleRevokeVip = async (userId: number) => {
    setRevokingUserId(userId);
    setUsersError(null);
    try {
      const res = await authorizedFetch(`/api/admin/users/${userId}/subscription`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('admin.errRevokeVip'));
      }
      await loadUsersAnalytics();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : t('admin.errRevokeVip'));
    } finally {
      setRevokingUserId(null);
    }
  };

  const handleAssignStaff = async (
    emailInput: string,
    roleInput: StaffRoleChoice,
    noteInput?: string
  ) => {
    if (!emailInput.trim() || staffBusy) return;
    setStaffBusy(true);
    setStaffFeedback(null);
    try {
      const res = await authorizedFetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim(),
          role: roleInput,
          note: noteInput?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('admin.errStaffUpdate'));
      }
      setStaffFeedback({
        ok: true,
        text:
          roleInput === 'user'
            ? t('admin.roleRevokedMsg', { email: emailInput.trim() })
            : t('admin.roleAssignedMsg', {
                role: roleInput === 'admin' ? t('admin.roleNameAdmin') : t('admin.roleNameManager'),
                email: emailInput.trim(),
              }),
      });
      setStaffEmail('');
      setStaffNote('');
      await loadUsersAnalytics();
    } catch (err) {
      setStaffFeedback({
        ok: false,
        text: err instanceof Error ? err.message : t('admin.errStaffUpdate'),
      });
    } finally {
      setStaffBusy(false);
    }
  };

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setTaskError(t('admin.errImageSize'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateLibraryTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setTaskError(null);
    if (!title.trim() || !promptText.trim()) {
      setTaskError(t('admin.errTaskFields'));
      return;
    }
    const res = await authorizedFetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        format,
        taskNumber,
        taskType,
        difficulty,
        promptText,
        imageUrl: imageUrl || undefined,
        isCustom: false,
        tags: ['Official Library'],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setTaskError(data.error || t('admin.errCreateTask'));
      return;
    }
    onTaskCreated(data as WritingTask);
    setTitle('');
    setPromptText('');
    setImageUrl('');
  };

  const handleCreateMock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mockTitle.trim() || !task1Id || !task2Id) return;
    const res = await authorizedFetch('/api/mock-tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: mockTitle,
        format: mockFormat,
        description: mockDesc,
        task1Id,
        task2Id,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onMockCreated(data as MockTest);
      setMockTitle('');
      setMockDesc('');
    }
  };

  const handleComplaintStatus = async (
    id: string,
    status: ComplaintRecord['status']
  ) => {
    const res = await authorizedFetch(`/api/complaints/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onComplaintUpdated((await res.json()) as ComplaintRecord);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authorizedFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        feedbackLanguage,
        strictness,
        customExaminerNote,
        preferredEngine,
        externalModel,
        timerMode: settings.timerMode ?? 'timed',
      }),
    });
    if (res.ok) {
      onSettingsUpdated((await res.json()) as EvaluationSettings);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    }
  };

  const avgBand = (() => {
    const bands: number[] = [];
    for (const s of submissions) {
      if (s.overallWritingBand !== undefined) bands.push(s.overallWritingBand);
      else if (s.task2) bands.push(s.task2.revisions[0].evaluation.taskBand);
      else if (s.task1) bands.push(s.task1.revisions[0].evaluation.taskBand);
    }
    if (bands.length === 0) return '—';
    return (bands.reduce((a, b) => a + b, 0) / bands.length).toFixed(1);
  })();

  const openComplaintsCount = complaints.filter((c) => c.status === 'open').length;

  return (
    <div className="max-w-[1240px] mx-auto px-3.5 sm:px-6 py-6 sm:py-10 space-y-8">
      <div>
        <p className="text-xs font-medium text-slate-500">
          {t('admin.kicker')}
        </p>
        <h1 className="text-3xl font-semibold text-slate-900 mt-1">
          {t('admin.heading')}
        </h1>
      </div>

      {/* Aggregated Platform Stats (Section 19) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t('admin.statTasks')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {tasks.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t('admin.statMocks')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {mockTests.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t('admin.statAvgBand')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {avgBand}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t('admin.statOpenComplaints')}</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {openComplaintsCount}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
        {(
          [
            {
              id: 'users',
              label: usersAnalytics
                ? t('admin.tabs.usersCount', { count: usersAnalytics.totalUsers })
                : t('admin.tabs.users'),
            },
            {
              id: 'staff',
              label: usersAnalytics
                ? t('admin.tabs.staffCount', {
                    count: usersAnalytics.adminUsersCount + usersAnalytics.managerUsersCount,
                  })
                : t('admin.tabs.staff'),
            },
            {
              id: 'promos',
              label: promoData
                ? t('admin.tabs.promosCount', { count: promoData.activeCodesCount })
                : t('admin.tabs.promos'),
            },
            { id: 'funnel', label: t('admin.tabs.funnel') },
            { id: 'tasks', label: t('admin.tabs.tasks') },
            { id: 'mocks', label: t('admin.tabs.mocks') },
            { id: 'speaking', label: t('admin.tabs.speaking', { count: speakingTopics.length }) },
            { id: 'complaints', label: t('admin.tabs.complaints', { count: openComplaintsCount }) },
            { id: 'calibration', label: t('admin.tabs.calibration') },
            { id: 'toefl-vocab', label: t('admin.tabs.toeflVocab') },
            { id: 'settings', label: t('admin.tabs.settings') },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setActiveTab(tabItem.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              activeTab === tabItem.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {t('admin.usersHeading')}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('admin.usersSub')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadUsersAnalytics()}
              disabled={loadingUsers}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              {t('admin.refreshDataBtn')}
            </button>
          </div>

          {giftBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-medium">
                <Gift className="w-4 h-4 text-emerald-700 shrink-0" />
                {giftBanner}
              </span>
              <button
                type="button"
                onClick={() => setGiftBanner(null)}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {usersError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {usersError}
            </div>
          )}

          {loadingUsers && !usersAnalytics ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              {t('admin.loadingUsers')}
            </div>
          ) : usersAnalytics ? (
            <>
              {/* Users KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{t('admin.kpiTotalUsers')}</span>
                    <Users className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {usersAnalytics.totalUsers}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{t('admin.kpiActiveVip')}</span>
                    <Crown className="w-4 h-4 text-amber-700" />
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {usersAnalytics.vipUsersCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{t('admin.kpiGiftedVip')}</span>
                    <Gift className="w-4 h-4 text-emerald-700" />
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {usersAnalytics.giftedUsersCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{t('admin.kpiStaff')}</span>
                    <Shield className="w-4 h-4 text-blue-700" />
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {usersAnalytics.adminUsersCount + usersAnalytics.managerUsersCount}
                  </p>
                </div>
              </div>

              {/* Country & Tariff Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <Globe2 className="w-4 h-4 text-blue-700" />
                      {t('admin.countriesTitle')}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {t('admin.countriesCount', { count: usersAnalytics.byCountry.length })}
                    </span>
                  </div>

                  {usersAnalytics.byCountry.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('admin.noCountryData')}</p>
                  ) : (
                    <div className="space-y-3">
                      {usersAnalytics.byCountry.map((row) => {
                        const pct =
                          usersAnalytics.totalUsers > 0
                            ? Math.round((row.count / usersAnalytics.totalUsers) * 100)
                            : 0;
                        const localizedCountryName = t(`pricing.countries.${row.countryCode}`, {
                          defaultValue: row.countryNameRu,
                        });
                        return (
                          <div key={`${row.countryCode}-${row.currencyCode}`} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-900">
                                {row.countryCode} · {localizedCountryName}{' '}
                                <span className="text-slate-500 font-mono">({row.currencyCode})</span>
                              </span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {t('admin.countryRowMeta', {
                                  count: row.count,
                                  vip: row.vipCount,
                                  pct,
                                })}
                              </span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-700 rounded-full transition-all"
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <Crown className="w-4 h-4 text-amber-700" />
                      {t('admin.tariffsTitle')}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {t('admin.tariffsCount', { count: usersAnalytics.byTariff.length })}
                    </span>
                  </div>

                  {usersAnalytics.byTariff.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('admin.noUsersYet')}</p>
                  ) : (
                    <div className="space-y-3">
                      {usersAnalytics.byTariff.map((row) => {
                        const pct =
                          usersAnalytics.totalUsers > 0
                            ? Math.round((row.count / usersAnalytics.totalUsers) * 100)
                            : 0;
                        const tierLabel =
                          row.tierKey === 'admin_free'
                            ? t('admin.tierAdminFree')
                            : row.tierKey === 'free' ||
                              row.tierKey === 'sprint' ||
                              row.tierKey === 'standard' ||
                              row.tierKey === 'pro'
                            ? getTierDisplayLabel(row.tierKey as SubscriptionTier)
                            : row.labelRu;
                        return (
                          <div key={row.tierKey} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-900">{tierLabel}</span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {t('admin.tariffRowCount', { count: row.count, pct })}
                              </span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  row.tierKey === 'free' ? 'bg-slate-400' : 'bg-amber-500'
                                }`}
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Users Directory Table */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-slate-900">
                    {t('admin.allAccountsTitle', { count: filteredUsers.length })}
                  </h3>
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder={t('admin.userSearchPlaceholder')}
                      className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="text-left py-2.5 px-4 font-semibold">{t('admin.colUser')}</th>
                        <th className="text-left py-2.5 px-4 font-semibold">{t('admin.colCountryCurrency')}</th>
                        <th className="text-left py-2.5 px-4 font-semibold">{t('admin.colRole')}</th>
                        <th className="text-left py-2.5 px-4 font-semibold">{t('admin.colCurrentPlan')}</th>
                        <th className="text-right py-2.5 px-4 font-semibold">{t('admin.colActions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => {
                        const sub = u.subscription;
                        const hasPaidOrGift =
                          sub.tier !== 'free' && (sub.status === 'active' || sub.status === 'gifted');
                        const cfg = getCountryConfig(u.countryCode);
                        const countryName = t(`pricing.countries.${u.countryCode}`, {
                          defaultValue: cfg.countryNameEn,
                        });
                        const displayName = u.displayName || u.email.split('@')[0];
                        return (
                          <tr key={u.id} className="border-b border-slate-100 last:border-0">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900">{displayName}</p>
                              <p className="text-[11px] text-slate-500">{u.email}</p>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="font-medium text-slate-800">
                                {u.countryCode} · {countryName}
                              </span>
                              <span className="block text-[11px] font-mono text-slate-500">
                                {t('admin.currencyLine', { currency: u.currencyCode })}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {u.role === 'admin' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-[var(--color-action-text)]">
                                  <Shield className="w-3.5 h-3.5" />
                                  {u.isPrimaryAdmin ? t('admin.rolePrimaryAdmin') : t('admin.roleAdmin')}
                                </span>
                              ) : u.role === 'manager' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                                  <Shield className="w-3.5 h-3.5" />
                                  {t('admin.roleManager')}
                                </span>
                              ) : (
                                <span className="text-slate-600">{t('admin.roleUser')}</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {u.role === 'admin' || u.role === 'manager' ? (
                                <div>
                                  <p className="font-semibold text-emerald-700">
                                    {t('admin.staffFreeVip')}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    {t('admin.staffFreeVipSub')}
                                  </p>
                                </div>
                              ) : hasPaidOrGift ? (
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    {getTierDisplayLabel(sub.tier)} ·{' '}
                                    {getPeriodDisplayLabel(sub.period, sub.durationDays)}
                                  </p>
                                  <p className="text-[11px] text-emerald-700 font-mono tabular-nums">
                                    {sub.status === 'gifted'
                                      ? t('admin.giftedByPrefix', {
                                          email: sub.giftedByEmail || t('admin.adminFallback'),
                                        })
                                      : ''}
                                    {t('admin.daysLeft', { days: sub.daysLeft ?? 0 })}
                                  </p>
                                  {sub.giftNote && (
                                    <p className="text-[11px] text-slate-500 italic">
                                      «{sub.giftNote}»
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-500">{t('admin.freeBasicAccess')}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenGiftModal(u)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                                >
                                  <Gift className="w-3.5 h-3.5 text-amber-400" />
                                  {t('admin.giftVipBtn')}
                                </button>
                                {hasPaidOrGift && (
                                  <button
                                    type="button"
                                    disabled={revokingUserId === u.id}
                                    onClick={() => void handleRevokeVip(u.id)}
                                    title={t('admin.revokeVipTitle')}
                                    className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer disabled:opacity-50"
                                  >
                                    {revokingUserId === u.id ? t('admin.revokingShort') : t('admin.revokeBtn')}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-500">
                            {t('admin.noUsersMatch')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {activeTab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAssignStaff(staffEmail, staffRole, staffNote);
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-blue-700" />
                {t('admin.staffFormTitle')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('admin.staffFormDesc')}
              </p>
            </div>

            {staffFeedback && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  staffFeedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {staffFeedback.text}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('admin.emailLabel')}
              </label>
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="colleague@gmail.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('admin.accessRoleLabel')}
              </label>
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as StaffRoleChoice)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="manager">{t('admin.roleOptManager')}</option>
                <option value="admin">{t('admin.roleOptAdmin')}</option>
                <option value="user">{t('admin.roleOptUser')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('admin.noteOptionalLabel')}
              </label>
              <input
                type="text"
                value={staffNote}
                onChange={(e) => setStaffNote(e.target.value)}
                placeholder={t('admin.notePlaceholder')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <p>
                <span className="font-semibold text-slate-800">{t('admin.adminPermHintBold')}</span>{' '}
                {t('admin.adminPermHint')}
              </p>
              <p>
                <span className="font-semibold text-slate-800">{t('admin.managerPermHintBold')}</span>{' '}
                {t('admin.managerPermHint')}
              </p>
            </div>

            <button
              type="submit"
              disabled={staffBusy || !staffEmail.trim()}
              className="w-full py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {staffBusy ? t('admin.savingBtn') : t('admin.saveStaffRoleBtn')}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {t('admin.teamListTitle')}
              </h2>
              <button
                type="button"
                onClick={() => void loadUsersAnalytics()}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                {t('admin.refreshBtn')}
              </button>
            </div>

            {usersAnalytics ? (
              <div className="space-y-3">
                {usersAnalytics.users
                  .filter((u) => u.role === 'admin' || u.role === 'manager')
                  .map((u) => (
                    <div
                      key={u.id}
                      className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <Shield
                            className={`w-4 h-4 ${
                              u.role === 'admin' ? 'text-[#FF4B3A]' : 'text-blue-700'
                            }`}
                          />
                          <span>{u.displayName || u.email.split('@')[0]}</span>
                          <span className="text-xs font-medium text-slate-500">
                            · {u.role === 'admin' ? t('admin.roleAdmin') : t('admin.roleManager')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{u.email}</p>
                        <p className="text-[11px] text-emerald-700 mt-1">
                          {t('admin.staffFreeVip')}
                        </p>
                      </div>

                      {u.isPrimaryAdmin ? (
                        <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                          {t('admin.primaryAdminLock')}
                        </span>
                      ) : (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={staffBusy}
                            onClick={() =>
                              void handleAssignStaff(
                                u.email,
                                u.role === 'admin' ? 'manager' : 'admin'
                              )
                            }
                            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            {u.role === 'admin' ? t('admin.makeManagerBtn') : t('admin.makeAdminBtn')}
                          </button>
                          <button
                            type="button"
                            disabled={staffBusy}
                            onClick={() => void handleAssignStaff(u.email, 'user')}
                            className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                          >
                            {t('admin.removeAccessBtn')}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                {usersAnalytics.staffAssignments.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      {t('admin.staffAssignmentsTitle')}
                    </p>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {usersAnalytics.staffAssignments.map((sa) => (
                          <div
                            key={sa.id}
                            className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-slate-900">{sa.email}</span>
                              <span className="text-slate-500">
                                {' '}
                                · {sa.role === 'admin' ? t('admin.roleAdmin') : t('admin.roleManager')}
                              </span>
                              {sa.note && <span className="text-slate-500"> · {sa.note}</span>}
                            </div>
                            <button
                              type="button"
                              disabled={staffBusy}
                              onClick={() => void handleAssignStaff(sa.email, 'user')}
                              className="text-red-700 hover:underline font-medium cursor-pointer"
                            >
                              {t('admin.removeAssignmentBtn')}
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">{t('admin.loadingTeam')}</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'promos' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {t('admin.promosHeading')}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('admin.promosSub')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadPromoCodes()}
              disabled={loadingPromos}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPromos ? 'animate-spin' : ''}`} />
              {t('admin.refreshPromosBtn')}
            </button>
          </div>

          {promoBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-medium">
                <Ticket className="w-4 h-4 text-emerald-700 shrink-0" />
                {promoBanner}
              </span>
              <button
                type="button"
                onClick={() => setPromoBanner(null)}
                aria-label={t('admin.closePromoNoticeAria')}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {promoError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {promoError}
            </div>
          )}

          {/* Promo KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('admin.kpiTotalPromos')}</span>
                <Ticket className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {promoData ? promoData.totalCodes : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('admin.kpiActivePromos')}</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {promoData ? promoData.activeCodesCount : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('admin.kpiTotalRedemptions')}</span>
                <Crown className="w-4 h-4 text-amber-700" />
              </div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {promoData ? promoData.totalRedemptionsCount : '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Create Promo Form */}
            <form
              onSubmit={(e) => void handleCreatePromo(e)}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#FF4B3A]" />
                  {t('admin.createPromoTitle')}
                </h3>
                <button
                  type="button"
                  onClick={handleGenerateRandomPromo}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {t('admin.generateCodeBtn')}
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('admin.codeLabel')}
                </label>
                <input
                  type="text"
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                  placeholder="VIP-2026-IELTS"
                  maxLength={32}
                  className="w-full px-3 py-2 text-sm font-mono font-semibold uppercase border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('admin.tierVipLabel')}
                  </label>
                  <select
                    value={promoTier}
                    onChange={(e) => {
                      const next = e.target.value as PaidSubscriptionTier;
                      setPromoTier(next);
                      if (next === 'sprint') setPromoPeriod('days');
                      else if (promoPeriod === 'days') setPromoPeriod('month');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="pro">{t('admin.tierOptPro')}</option>
                    <option value="standard">{t('admin.tierOptStandard')}</option>
                    <option value="sprint">{t('admin.tierOptSprint')}</option>
                  </select>
                </div>

                {promoTier === 'sprint' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('admin.daysToExamLabel')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={promoDays}
                      onChange={(e) =>
                        setPromoDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('admin.durationLabel')}
                    </label>
                    <select
                      value={promoPeriod === 'days' ? 'month' : promoPeriod}
                      onChange={(e) => setPromoPeriod(e.target.value as BillingPeriod)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="week">{t('admin.periodOptWeek')}</option>
                      <option value="month">{t('admin.periodOptMonth')}</option>
                      <option value="year">{t('admin.periodOptYear')}</option>
                    </select>
                  </div>
                )}
              </div>

              {promoTier === 'sprint' && (
                <div className="flex flex-wrap gap-1.5">
                  {[3, 5, 7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setPromoDays(d)}
                      className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border cursor-pointer ${
                        promoDays === d
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {t('admin.daysChip', { days: d })}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      {t('admin.redemptionLimitLabel')}
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={promoUnlimited}
                        onChange={(e) => setPromoUnlimited(e.target.checked)}
                        className="accent-[#FF4B3A]"
                      />
                      {t('admin.unlimitedLabel')}
                    </label>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    disabled={promoUnlimited}
                    value={promoUnlimited ? '' : promoMaxUses}
                    onChange={(e) =>
                      setPromoMaxUses(Math.max(1, Math.min(100000, Number(e.target.value) || 1)))
                    }
                    placeholder={promoUnlimited ? t('admin.unlimitedPlaceholder') : '25'}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('admin.expiresAtLabel')}
                  </label>
                  <input
                    type="date"
                    value={promoExpiresAt}
                    onChange={(e) => setPromoExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('admin.noteOptionalLabel')}
                </label>
                <input
                  type="text"
                  value={promoNote}
                  onChange={(e) => setPromoNote(e.target.value)}
                  maxLength={220}
                  placeholder={t('admin.promoNotePlaceholder')}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={promoBusy}
                className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                {promoBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('admin.creatingPromoBtn')}
                  </>
                ) : (
                  <>
                    <Ticket className="w-4 h-4" />
                    {t('admin.createPromoBtn')}
                  </>
                )}
              </button>
            </form>

            {/* Right: Promo Codes List */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={promoSearch}
                    onChange={(e) => setPromoSearch(e.target.value)}
                    placeholder={t('admin.promoSearchPlaceholder')}
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs">
                  {(
                    [
                      { id: 'all', label: t('admin.filterAll') },
                      { id: 'active', label: t('admin.filterActive') },
                      { id: 'inactive', label: t('admin.filterInactive') },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPromoStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                        promoStatusFilter === f.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {loadingPromos && !promoData ? (
                <div className="py-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  {t('admin.loadingPromos')}
                </div>
              ) : filteredPromoCodes.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Ticket className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">
                    {promoData && promoData.promoCodes.length > 0
                      ? t('admin.promosEmptyFilter')
                      : t('admin.promosEmptyAll')}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t('admin.promosEmptyHint')}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {filteredPromoCodes.map((promo) => {
                    const isExpired = Boolean(
                      promo.expiresAt && new Date(promo.expiresAt).getTime() <= Date.now()
                    );
                    const isExhausted = promo.maxUses !== null && promo.usedCount >= promo.maxUses;
                    const isUsable = promo.isActive && !isExpired && !isExhausted;

                    return (
                      <div
                        key={promo.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-sm font-mono font-bold tracking-wider text-slate-900">
                              {promo.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyPromoCode(promo)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                              title={t('admin.copyCodeTitle')}
                            >
                              {copiedPromoId === promo.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                  <span className="text-emerald-700">{t('admin.copiedBtn')}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>{t('admin.copyBtn')}</span>
                                </>
                              )}
                            </button>

                            <span className="text-slate-300">·</span>

                            {isUsable ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {t('admin.statusActive')}
                              </span>
                            ) : !promo.isActive ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                                <PauseCircle className="w-3.5 h-3.5" />
                                {t('admin.statusDisabled')}
                              </span>
                            ) : isExpired ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                                <Clock className="w-3.5 h-3.5" />
                                {t('admin.statusExpired')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {t('admin.statusExhausted')}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-700 font-mono tabular-nums">
                            {getTierDisplayLabel(promo.tier)} ·{' '}
                            {getPeriodDisplayLabel(promo.period, promo.durationDays)} ·{' '}
                            {t('admin.usedCountLabel')}{' '}
                            <span className="font-semibold text-slate-900">
                              {promo.usedCount} / {promo.maxUses ?? '∞'}
                            </span>
                            {promo.expiresAt
                              ? t('admin.untilDate', {
                                  date: new Date(promo.expiresAt).toLocaleDateString(intlLocale),
                                })
                              : t('admin.noExpiry')}
                          </p>

                          {promo.note && (
                            <p className="text-xs text-slate-500 truncate">{promo.note}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={togglingPromoId === promo.id}
                            onClick={() => void handleTogglePromo(promo)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                              promo.isActive
                                ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {promo.isActive ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5" />
                                {t('admin.disableBtn')}
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5" />
                                {t('admin.enableBtn')}
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={deletingPromoId === promo.id}
                            onClick={() => void handleDeletePromo(promo)}
                            aria-label={t('admin.deletePromoAria', { code: promo.code })}
                            className="p-2 text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                          >
                            {deletingPromoId === promo.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateLibraryTask}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">{t('admin.createTaskTitle')}</h2>
            {taskError && <p className="text-xs text-red-700">{taskError}</p>}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('admin.taskTitlePlaceholder')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as IeltsFormat)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="academic">Academic</option>
                <option value="general">General Training</option>
              </select>
              <select
                value={taskNumber}
                onChange={(e) => setTaskNumber(Number(e.target.value) as TaskNumber)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value={1}>Task 1</option>
                <option value={2}>Task 2</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as TaskTypeLabel)}
                placeholder={t('admin.typePlaceholder')}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as WritingTask['difficulty'])}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Band 6.0">Band 6.0</option>
                <option value="Band 7.0">Band 7.0</option>
                <option value="Band 8.0+">Band 8.0+</option>
              </select>
            </div>
            <textarea
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              rows={4}
              placeholder={t('admin.promptPlaceholder')}
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
            {taskNumber === 1 && (
              <div>
                {!imageUrl ? (
                  <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 cursor-pointer hover:bg-slate-50">
                    <ImagePlus className="w-4 h-4" /> {t('admin.attachImageLabel')}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <span>{t('admin.imageAttached')}</span>
                    <button type="button" onClick={() => setImageUrl('')} className="text-red-700 cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {t('admin.addToLibraryBtn')}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="px-5 py-3.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">
                    {task.format === 'academic' ? 'Academic' : 'GT'} · Task {task.taskNumber} ·{' '}
                    {task.taskType} · {task.difficulty} ·{' '}
                    {task.isCustom ? t('admin.taskCustomTag') : t('admin.taskLibraryTag')}
                  </p>
                  <p className="text-sm font-medium text-slate-900 truncate">{task.title}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await authorizedFetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
                    if (res.ok) onTaskDeleted(task.id);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  aria-label={t('admin.deleteBtnAria')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'mocks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateMock}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">{t('admin.createMockTitle')}</h2>
            <input
              type="text"
              value={mockTitle}
              onChange={(e) => setMockTitle(e.target.value)}
              placeholder={t('admin.mockTitlePlaceholder')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={mockFormat}
              onChange={(e) => {
                const next = e.target.value as IeltsFormat;
                setMockFormat(next);
                setTask1Id(tasks.find((task) => task.taskNumber === 1 && task.format === next)?.id ?? '');
                setTask2Id(tasks.find((task) => task.taskNumber === 2 && task.format === next)?.id ?? '');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="academic">Academic</option>
              <option value="general">General Training</option>
            </select>
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t('admin.task1SelectLabel')}</label>
              <select
                value={task1Id}
                onChange={(e) => setTask1Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {tasks
                  .filter((task) => task.taskNumber === 1 && task.format === mockFormat)
                  .map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">{t('admin.task2SelectLabel')}</label>
              <select
                value={task2Id}
                onChange={(e) => setTask2Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {tasks
                  .filter((task) => task.taskNumber === 2 && task.format === mockFormat)
                  .map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                    </option>
                  ))}
              </select>
            </div>
            <textarea
              value={mockDesc}
              onChange={(e) => setMockDesc(e.target.value)}
              rows={2}
              placeholder={t('admin.mockDescPlaceholder')}
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {t('admin.createMockBtn')}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {mockTests.map((m) => (
              <div
                key={m.id}
                className="px-5 py-4 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-slate-500">
                    {m.format === 'academic' ? 'Academic' : 'General Training'} ·{' '}
                    {t('admin.minsShort', { mins: m.totalMinutes })}
                  </p>
                  <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{m.description}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await authorizedFetch(`/api/mock-tests/${m.id}`, { method: 'DELETE' });
                    if (res.ok) onMockDeleted(m.id);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  aria-label={t('admin.deleteMockAria')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'speaking' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!spkMockTitle.trim() || !spkP1Id || !spkP2Id || !spkP3Id) return;
              const res = await authorizedFetch('/api/speaking/mock-tests', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  title: spkMockTitle,
                  part1TopicId: spkP1Id,
                  part2TopicId: spkP2Id,
                  part3TopicId: spkP3Id,
                }),
              });
              const data = await res.json();
              if (res.ok) {
                onSpeakingMockCreated?.(data as SpeakingMockTest);
                setSpkMockTitle('');
              }
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">{t('admin.createSpeakingTitle')}</h2>
            <input
              type="text"
              value={spkMockTitle}
              onChange={(e) => setSpkMockTitle(e.target.value)}
              placeholder={t('admin.speakingMockTitlePlaceholder')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={spkP1Id}
              onChange={(e) => setSpkP1Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((topic) => topic.part === 1).map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {t('admin.partPrefix', { part: 1, title: topic.title })}
                </option>
              ))}
            </select>
            <select
              value={spkP2Id}
              onChange={(e) => setSpkP2Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((topic) => topic.part === 2).map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {t('admin.partPrefix', { part: 2, title: topic.title })}
                </option>
              ))}
            </select>
            <select
              value={spkP3Id}
              onChange={(e) => setSpkP3Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((topic) => topic.part === 3).map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {t('admin.partPrefix', { part: 3, title: topic.title })}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[var(--color-action)] rounded-lg hover:bg-[var(--color-action-hover)] cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {t('admin.createMockSpeakingBtn')}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <p className="px-5 py-3 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-100">
                {t('admin.speakingMocksList', { count: speakingMockTests.length })}
              </p>
              {speakingMockTests.map((m) => (
                <div
                  key={m.id}
                  className="px-5 py-3.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                    <p className="text-xs text-slate-500">
                      {m.difficulty} · ~{t('admin.minsShort', { mins: m.totalMinutes })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await authorizedFetch(`/api/speaking/mock-tests/${m.id}`, { method: 'DELETE' });
                      if (res.ok) onSpeakingMockDeleted?.(m.id);
                    }}
                    aria-label={t('admin.deleteSpeakingMockAria', { title: m.title })}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <p className="px-5 py-3 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-100">
                {t('admin.speakingTopicsList', { count: speakingTopics.length })}
              </p>
              {speakingTopics.map((topic) => (
                <div
                  key={topic.id}
                  className="px-5 py-3 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Part {topic.part} · {topic.sourceLabel}</p>
                    <p className="text-sm font-medium text-slate-900 truncate">{topic.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await authorizedFetch(`/api/speaking/topics/${topic.id}`, { method: 'DELETE' });
                      if (res.ok) onSpeakingTopicDeleted?.(topic.id);
                    }}
                    aria-label={t('admin.deleteSpeakingTopicAria', { title: topic.title })}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'complaints' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {complaints.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              {t('admin.complaintsEmpty')}
            </p>
          ) : (
            complaints.map((c) => (
              <div
                key={c.id}
                className="p-5 border-b border-slate-100 last:border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="text-slate-500">
                    {c.category} · {t('admin.complaintStatus')}{' '}
                    <span className="font-semibold text-slate-800">{c.status}</span>
                  </p>
                  <p className="text-sm font-medium text-slate-900">
                    «{c.originalPhrase}» → «{c.correction}»
                  </p>
                  <p className="text-slate-700">{t('admin.complaintReason', { reason: c.reason })}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleComplaintStatus(c.id, 'resolved')}
                    className="px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer"
                  >
                    {t('admin.complaintConfirm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleComplaintStatus(c.id, 'dismissed')}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-50 text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {t('admin.complaintDismiss')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'calibration' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  {t('admin.calibrationSubtitle')}
                </p>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                  {t('admin.calibrationTitle')}
                </h2>
              </div>
              <button
                type="button"
                onClick={loadCalibrationAndUsage}
                disabled={loadingCal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {loadingCal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                {t('admin.recalculateCalibration')}
              </button>
            </div>

            {calibration ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.maeLabel')}</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {calibration.meanAbsoluteError.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.qwkLabel')}</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {calibration.quadraticWeightedKappa.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.agreementLabel')}</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {Math.round(calibration.withinHalfBandRate * 100)}% /{' '}
                      {Math.round(calibration.exactAgreementRate * 100)}%
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.prfLabel')}</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {Math.round(calibration.errorPrecision * 100)}% /{' '}
                      {Math.round(calibration.errorRecall * 100)}% /{' '}
                      {Math.round(calibration.falsePositiveRate * 100)}%
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  {calibration.byCategory.map((cat) => (
                    <div
                      key={cat.group}
                      className="p-4 rounded-lg border border-slate-200 bg-white flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{cat.group}</p>
                        <p className="text-slate-500 mt-0.5">
                          {t('admin.samplesCount', {
                            count: cat.sampleCount,
                            rate: Math.round(cat.withinHalfBandRate * 100),
                          })}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        MAE {cat.mae.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="text-left py-2.5 px-4 font-semibold">{t('admin.sampleCol')}</th>
                        <th className="text-left py-2.5 px-4 font-semibold">{t('admin.formatTypeCol')}</th>
                        <th className="text-right py-2.5 px-4 font-semibold">{t('admin.expectedBandCol')}</th>
                        <th className="text-right py-2.5 px-4 font-semibold">{t('admin.internalBandCol')}</th>
                        <th className="text-right py-2.5 px-4 font-semibold">{t('admin.diffCol')}</th>
                        <th className="text-right py-2.5 px-4 font-semibold">{t('admin.errorsFoundCol')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calibration.samples.map((s) => (
                        <tr key={s.id} className="border-b border-slate-100 last:border-0">
                          <td className="py-2.5 px-4 font-mono text-slate-700">{s.id}</td>
                          <td className="py-2.5 px-4 text-slate-800">
                            {s.format === 'academic' ? 'Academic' : 'GT'} · Task {s.taskNumber} ·{' '}
                            {s.taskType}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {s.expectedBand.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {s.predictedBand.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {s.absoluteError.toFixed(1)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {s.detectedErrorCount} / {s.expectedErrorCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {t('admin.modelAndRepeat', {
                    model: calibration.modelVersion,
                    consistency: Math.round(calibration.repeatRunConsistency * 100),
                  })}
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500">{t('admin.loadingCalReport')}</p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-700" />
              <h2 className="text-lg font-semibold text-slate-900">
                {t('admin.aiMonitoringTitle')}
              </h2>
            </div>
            {aiUsage ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.aiReqCount')}</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.totalRequests}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.aiTotalTokens')}</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.totalTokens}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.aiEstCost')}</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      ${aiUsage.summary.estimatedCostUsd.toFixed(4)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.aiAvgLatency')}</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {t('admin.msUnit', { ms: aiUsage.summary.avgLatencyMs })}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.aiSuccessRate')}</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {Math.round(aiUsage.summary.successRate * 100)}%
                    </p>
                  </div>
                </div>
                {aiUsage.records.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="text-left py-2 px-3 font-semibold">{t('admin.colEndpoint')}</th>
                          <th className="text-left py-2 px-3 font-semibold">{t('admin.colModelPrompt')}</th>
                          <th className="text-right py-2 px-3 font-semibold">{t('admin.colTokensAudio')}</th>
                          <th className="text-right py-2 px-3 font-semibold">{t('admin.colCost')}</th>
                          <th className="text-right py-2 px-3 font-semibold">{t('admin.colLatency')}</th>
                          <th className="text-right py-2 px-3 font-semibold">{t('admin.colStatus')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {aiUsage.records.slice(0, 12).map((r) => (
                          <tr key={r.id} className="border-b border-slate-100 last:border-0">
                            <td className="py-2 px-3 font-mono text-slate-800">{r.endpoint}</td>
                            <td className="py-2 px-3 text-slate-600">
                              <span>{r.model}</span>
                              {r.promptVersion && (
                                <span className="ml-1.5 text-[11px] font-mono text-slate-400">
                                  ({r.promptVersion})
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {r.totalTokens}
                              {typeof r.audioSeconds === 'number' && r.audioSeconds > 0 && (
                                <span className="text-slate-400 ml-1">
                                  ({t('admin.secShort', { sec: r.audioSeconds })})
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              ${r.estimatedCostUsd.toFixed(5)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {t('admin.msUnit', { ms: r.latencyMs })}
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-semibold ${
                                r.status === 'success' ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {r.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">{t('admin.loadingAiUsage')}</p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-700" />
                <h2 className="text-lg font-semibold text-slate-900">
                  {t('admin.sysHealthTitle')}
                </h2>
              </div>
              {systemHealth && (
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`px-2.5 py-1 rounded-full font-semibold ${
                      systemHealth.readiness.status === 'ok'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                  >
                    {systemHealth.readiness.status === 'ok'
                      ? t('admin.sysHealthStatusOk')
                      : t('admin.sysHealthStatusDegraded')}
                  </span>
                  <span className="font-mono text-slate-500">
                    {t('admin.sysHealthUptimeLabel', { sec: systemHealth.metrics.uptimeSec })}
                  </span>
                </div>
              )}
            </div>

            {systemHealth ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.sysHealthDbLabel')}</p>
                    <p
                      className={`text-sm font-semibold font-mono tabular-nums mt-1 ${
                        systemHealth.readiness.checks.database.ok ? 'text-emerald-800' : 'text-red-700'
                      }`}
                    >
                      {systemHealth.readiness.checks.database.ok
                        ? t('admin.sysHealthDbOk', {
                            ms: systemHealth.readiness.checks.database.latencyMs,
                          })
                        : t('admin.sysHealthDbErr')}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.sysHealthGeminiLabel')}</p>
                    <p className="text-sm font-semibold mt-1 text-slate-900">
                      {systemHealth.readiness.checks.geminiConfigured
                        ? t('admin.sysHealthConfigured')
                        : t('admin.sysHealthMissing')}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.sysHealthStorageLabel')}</p>
                    <p className="text-sm font-semibold font-mono mt-1 text-slate-900 uppercase">
                      {systemHealth.readiness.checks.audioStorageDriver}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.sysHealthHttpLabel')}</p>
                    <p className="text-sm font-semibold font-mono tabular-nums mt-1 text-slate-900">
                      {systemHealth.metrics.requests.status2xx} /{' '}
                      {systemHealth.metrics.requests.status4xx} /{' '}
                      <span
                        className={
                          systemHealth.metrics.requests.status5xx > 0
                            ? 'text-red-700'
                            : 'text-slate-900'
                        }
                      >
                        {systemHealth.metrics.requests.status5xx}
                      </span>
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.sysHealthAvgLatency')}</p>
                    <p className="text-sm font-semibold font-mono tabular-nums mt-1 text-slate-900">
                      {t('admin.msUnit', { ms: systemHealth.metrics.requests.avgLatencyMs })}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">{t('admin.sysHealthMemoryLabel')}</p>
                    <p className="text-sm font-semibold font-mono tabular-nums mt-1 text-slate-900">
                      {systemHealth.metrics.memoryMb.heapUsed} / {systemHealth.metrics.memoryMb.rss} MB
                    </p>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{t('admin.sysHealthAlertsTitle')}</span>
                    <span className="font-mono text-slate-500">
                      {t('admin.sysHealthAiErrorsLabel')}: {systemHealth.metrics.aiErrors}
                    </span>
                  </div>
                  {systemHealth.metrics.recentAlerts.length === 0 ? (
                    <p className="px-4 py-4 text-xs text-slate-500">{t('admin.sysHealthNoAlerts')}</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {systemHealth.metrics.recentAlerts.slice(0, 8).map((alert) => (
                        <div key={alert.id} className="px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded font-mono font-semibold ${
                                alert.severity === 'critical'
                                  ? 'bg-red-50 text-red-800 border border-red-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {alert.code}
                            </span>
                            <span className="text-slate-800">{alert.message}</span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400">
                            {new Date(alert.createdAt).toLocaleString(intlLocale)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">{t('admin.sysHealthLoading')}</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <h2 className="text-base font-semibold text-slate-900">
            {t('admin.settingsTitle')}
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('admin.defaultEngineLabel')}
            </label>
            <select
              value={preferredEngine}
              onChange={(e) => setPreferredEngine(e.target.value as AssessmentEngineMode)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="internal">{t('admin.engineOptInternal')}</option>
              <option value="external">{t('admin.engineOptExternal')}</option>
              <option value="compare">{t('admin.engineOptCompare')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('admin.externalModelLabel')}
            </label>
            <select
              value={externalModel}
              onChange={(e) =>
                setExternalModel(
                  e.target.value as 'primary' | 'fast'
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="primary">{t('admin.modelOptPrimary')}</option>
              <option value="fast">{t('admin.modelOptFast')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('admin.feedbackLangLabel')}
            </label>
            <select
              value={feedbackLanguage}
              onChange={(e) => setFeedbackLanguage(e.target.value as 'ru' | 'en')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="ru">{t('admin.langOptRu')}</option>
              <option value="en">{t('admin.langOptEn')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('admin.strictnessLabel')}
            </label>
            <select
              value={strictness}
              onChange={(e) => setStrictness(e.target.value as 'standard' | 'strict')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="standard">{t('admin.strictOptStandard')}</option>
              <option value="strict">{t('admin.strictOptStrict')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('admin.customExaminerNoteLabel')}
            </label>
            <textarea
              value={customExaminerNote}
              onChange={(e) => setCustomExaminerNote(e.target.value)}
              rows={3}
              placeholder={t('admin.customNotePlaceholder')}
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              {t('admin.saveSettingsBtn')}
            </button>
            {settingsSaved && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                <Check className="w-3.5 h-3.5" /> {t('admin.savedLabel')}
              </span>
            )}
          </div>
        </form>
      )}

      {activeTab === 'funnel' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-blue-700" />
                {t('admin.funnelTitle')}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('admin.funnelSub')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {([7, 30, 90, 365] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setFunnelDays(d);
                    void loadFunnelAnalytics(d);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
                    funnelDays === d
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t('admin.daysChip', { days: d })}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void loadFunnelAnalytics(funnelDays)}
                disabled={loadingFunnel}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingFunnel ? 'animate-spin' : ''}`} />
                {t('admin.refreshBtn')}
              </button>
            </div>
          </div>

          {funnelError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {funnelError}
            </div>
          )}

          {loadingFunnel && !funnelData ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              {t('admin.loadingFunnel')}
            </div>
          ) : funnelData ? (
            <>
              {/* KPI Summary Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">{t('admin.landingViewsLabel')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {funnelData.totals.landingViews.toLocaleString(intlLocale)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {t('admin.lastDaysLabel', { days: funnelData.days })}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">{t('admin.signupsLabel')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {funnelData.totals.signups.toLocaleString(intlLocale)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {t('admin.trialChecksLabel', {
                      count: funnelData.totals.trialChecksDone.toLocaleString(intlLocale),
                    })}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">{t('admin.paywallCheckoutLabel')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {funnelData.totals.paywallViews.toLocaleString(intlLocale)} /{' '}
                    {funnelData.totals.checkoutStarts.toLocaleString(intlLocale)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {t('admin.paymentsLabel', {
                      count: funnelData.totals.paymentSuccesses.toLocaleString(intlLocale),
                    })}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-500">{t('admin.overallConvLabel')}</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {funnelData.totals.overallConversionPercent}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {t('admin.trialToPayLabel', { pct: funnelData.totals.trialToPaymentPercent })}
                  </p>
                </div>
              </div>

              {/* 6-Stage Funnel Visualization & Table */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{t('admin.funnelStagesTitle')}</h3>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {t('admin.sinceDatePrefix', { date: funnelData.sinceIso.slice(0, 10) })}
                  </span>
                </div>

                <div className="space-y-3">
                  {funnelData.stages.map((st, idx) => {
                    const maxCount = Math.max(
                      1,
                      ...funnelData.stages.map((s) => s.count)
                    );
                    const widthPct = Math.max(
                      st.count > 0 ? 4 : 0,
                      Math.round((st.count / maxCount) * 100)
                    );
                    const stageLabel = t(`admin.funnelStages.${st.eventName}`, {
                      defaultValue: st.labelRu,
                    });
                    return (
                      <div
                        key={st.eventName}
                        className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums font-bold text-slate-500">
                              0{idx + 1}
                            </span>
                            <span className="font-semibold text-slate-900">{stageLabel}</span>
                            <span className="font-mono text-[11px] text-slate-400">
                              ({st.eventName})
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
                            <span className="font-bold text-slate-900 text-xs">
                              {t('admin.eventsCount', { count: st.count.toLocaleString(intlLocale) })}
                            </span>
                            <span className="text-slate-600">
                              {t('admin.uniqueActors', {
                                count: st.uniqueActors.toLocaleString(intlLocale),
                              })}
                            </span>
                            <span className="text-blue-700 font-semibold">
                              {t('admin.stepConv', { pct: st.conversionFromPrevPercent })}
                            </span>
                            <span className="text-emerald-700 font-semibold">
                              {t('admin.fromStartConv', { pct: st.conversionFromLandingPercent })}
                            </span>
                            {idx > 0 && st.dropOffPercent > 0 && (
                              <span className="text-rose-600">
                                {t('admin.dropOff', { pct: st.dropOffPercent })}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-700 rounded-full transition-all duration-300"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Funnel Events */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('admin.recentEventsTitle', { count: funnelData.recentEvents.length })}
                </h3>
                {funnelData.recentEvents.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {t('admin.recentEventsEmpty')}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-medium">{t('admin.colStage')}</th>
                          <th className="py-2 pr-3 font-medium">{t('admin.colActor')}</th>
                          <th className="py-2 pr-3 font-medium">{t('admin.colSource')}</th>
                          <th className="py-2 font-medium text-right">{t('admin.colTimeUtc')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {funnelData.recentEvents.map((ev) => {
                          const fallbackLabel =
                            funnelData.stages.find((s) => s.eventName === ev.eventName)?.labelRu ??
                            ev.eventName;
                          const stageLabel = t(`admin.funnelStages.${ev.eventName}`, {
                            defaultValue: fallbackLabel,
                          });
                          return (
                            <tr key={ev.id}>
                              <td className="py-2 pr-3 font-medium text-slate-900">
                                {stageLabel}{' '}
                                <span className="font-mono text-[10px] text-slate-400">
                                  ({ev.eventName})
                                </span>
                              </td>
                              <td className="py-2 pr-3 text-slate-600">
                                {ev.userEmail ||
                                  (ev.userId
                                    ? t('admin.userActor', { id: ev.userId })
                                    : t('admin.guestActor'))}
                              </td>
                              <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">
                                {ev.source || '—'}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-slate-500">
                                {new Date(ev.createdAt).toLocaleString(intlLocale, {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}

      {activeTab === 'toefl-vocab' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                {t('admin.vocabTitle')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('admin.vocabSub')}
              </p>
            </div>
            {toeflStats && (
              <div className="flex items-center gap-3 shrink-0 text-xs font-mono tabular-nums">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                  {t('admin.vocabWordsCount', { count: toeflStats.totalWords })}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                  {t('admin.vocabRegionsCount', { count: toeflStats.regionCount })}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-medium text-slate-700">{t('admin.defaultFormatLabel')}</label>
                {(['csv', 'xlsx', 'json'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setToeflFormat(fmt)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer uppercase ${
                      toeflFormat === fmt
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={toeflReplaceCatalog}
                  onChange={(e) => setToeflReplaceCatalog(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>{t('admin.replaceCatalogLabel')}</span>
              </label>

              <label className="block border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/50">
                <input
                  type="file"
                  accept=".csv,.xlsx,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    void handleToeflFileUpload(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-2">
                  {toeflImporting ? (
                    <Loader2 className="w-6 h-6 text-blue-700 animate-spin" />
                  ) : (
                    <Upload className="w-6 h-6 text-slate-400" />
                  )}
                  <span className="text-sm font-semibold text-slate-800">
                    {toeflImporting
                      ? t('admin.importingDict')
                      : t('admin.chooseFileLabel')}
                  </span>
                  <span className="text-xs text-slate-500">
                    {toeflFileName
                      ? t('admin.lastFileLabel', { name: toeflFileName })
                      : t('admin.supportedFormatsHint')}
                  </span>
                </div>
              </label>

              {toeflError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {toeflError}
                </div>
              )}

              {toeflReport && (
                <div
                  className={`p-4 rounded-xl border space-y-3 ${
                    toeflReport.ok
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-red-50 border-red-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-slate-900">
                      {toeflReport.ok ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-700" />
                          {t('admin.validationPassed', { count: toeflReport.importedCount })}
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-red-700" />
                          {t('admin.importRejected', { count: toeflReport.errors.length })}
                        </>
                      )}
                    </span>
                  </div>

                  {toeflReport.errors.length > 0 && (
                    <div className="max-h-56 overflow-y-auto bg-white border border-red-200 rounded-lg divide-y divide-slate-100">
                      {toeflReport.errors.slice(0, 50).map((err, idx) => (
                        <div key={idx} className="px-3 py-2 text-xs flex items-start gap-3">
                          <span className="font-mono tabular-nums font-semibold text-red-700 shrink-0">
                            {t('admin.rowShort', { row: err.row })}
                          </span>
                          <span className="font-mono text-slate-600 shrink-0">{err.field}</span>
                          <span className="text-slate-800">{err.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Download className="w-4 h-4 text-slate-600" />
                {t('admin.exportTitle')}
              </h3>
              <p className="text-xs text-slate-600">
                {t('admin.exportDesc')}
              </p>
              <div className="flex flex-col gap-2">
                {(['xlsx', 'csv', 'json'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={async () => {
                      const res = await authorizedFetch(`/api/toefl/admin/export?format=${fmt}`);
                      if (!res.ok) return;
                      const blob = await res.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `toefl-1800-vocabulary.${fmt}`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                    }}
                    className={
                      fmt === 'xlsx'
                        ? 'px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 text-center cursor-pointer'
                        : 'px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 text-center cursor-pointer'
                    }
                  >
                    {fmt === 'xlsx'
                      ? t('admin.downloadXlsx')
                      : fmt === 'csv'
                      ? t('admin.downloadCsv')
                      : t('admin.downloadJson')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Gift VIP Modal */}
      {giftTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !giftBusy && setGiftTarget(null)}
        >
          <form
            onSubmit={handleConfirmGift}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                  <Gift className="w-4 h-4 text-amber-700" />
                  <span>{t('admin.giftModalTitle')}</span>
                </div>
                <h3 className="text-lg font-semibold text-slate-900 mt-1">
                  {giftTarget.displayName || giftTarget.email.split('@')[0]}
                </h3>
                <p className="text-xs text-slate-500">
                  {giftTarget.email} · {giftTarget.countryCode} ({giftTarget.currencyCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => !giftBusy && setGiftTarget(null)}
                aria-label={t('admin.closeGiftAria')}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">{t('admin.tierVipLabel')}</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'sprint', label: t('admin.tierSprintLabel') },
                    { id: 'standard', label: t('admin.tierStandardLabel') },
                    { id: 'pro', label: t('admin.tierProLabel') },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setGiftTier(item.id);
                      if (item.id === 'sprint') setGiftPeriod('days');
                    }}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border cursor-pointer transition-colors ${
                      giftTier === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">{t('admin.durationTitle')}</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'days', label: t('admin.periodDays30') },
                    { id: 'week', label: t('admin.periodWeek') },
                    { id: 'month', label: t('admin.periodMonth') },
                    { id: 'year', label: t('admin.periodYear') },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setGiftPeriod(p.id)}
                    className={`px-3 py-2 text-xs font-semibold rounded-xl border cursor-pointer transition-colors ${
                      giftPeriod === p.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {giftPeriod === 'days' && (
                <div className="pt-2 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>{t('admin.daysCountLabel')}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {t('admin.daysChip', { days: giftDays })}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={30}
                    value={giftDays}
                    onChange={(e) => setGiftDays(Number(e.target.value))}
                    className="w-full accent-blue-700"
                  />
                  <div className="flex items-center gap-1.5">
                    {[3, 7, 14, 30].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGiftDays(preset)}
                        className={`px-2.5 py-1 text-xs font-mono rounded-lg border cursor-pointer ${
                          giftDays === preset
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {t('admin.daysChip', { days: preset })}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t('admin.giftReasonLabel')}
              </label>
              <input
                type="text"
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder={t('admin.giftReasonPlaceholder')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
              <span>{t('admin.costZeroLabel', { currency: giftTarget.currencyCode })}</span>
              <span className="font-semibold">{t('admin.instantActivation')}</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={giftBusy}
                onClick={() => setGiftTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                {t('admin.cancelBtn')}
              </button>
              <button
                type="submit"
                disabled={giftBusy}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[var(--color-action)] hover:bg-[var(--color-action-hover)] rounded-xl cursor-pointer disabled:opacity-60"
              >
                {giftBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gift className="w-3.5 h-3.5" />}
                {giftBusy ? t('admin.activatingGiftBtn') : t('admin.sendGiftVipBtn')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
