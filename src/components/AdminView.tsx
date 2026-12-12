import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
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
} from '../utils/pricing';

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
  const [activeTab, setActiveTab] = useState<
    | 'users'
    | 'staff'
    | 'promos'
    | 'tasks'
    | 'mocks'
    | 'speaking'
    | 'complaints'
    | 'calibration'
    | 'toefl-vocab'
    | 'settings'
  >('users');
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
      setToeflError(err instanceof Error ? err.message : 'Ошибка загрузки файла');
    } finally {
      setToeflImporting(false);
    }
  };

  const loadCalibrationAndUsage = async () => {
    setLoadingCal(true);
    try {
      const [calRes, usageRes] = await Promise.all([
        authorizedFetch('/api/calibration/run'),
        authorizedFetch('/api/ai/usage'),
      ]);
      if (calRes.ok) {
        const calData = await calRes.json();
        setCalibration(calData.report as CalibrationReport);
      }
      if (usageRes.ok) {
        const usageData = await usageRes.json();
        setAiUsage(usageData);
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
        throw new Error(data.error || 'Не удалось загрузить аналитику пользователей.');
      }
      setUsersAnalytics(data as AdminUsersAnalyticsResponse);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Ошибка загрузки списка пользователей.'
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
        throw new Error(data.error || 'Не удалось загрузить промокоды.');
      }
      setPromoData(data as AdminPromoCodesResponse);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Ошибка загрузки промокодов.');
    } finally {
      setLoadingPromos(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'promos' && !promoData && !loadingPromos && !promoError) {
      void loadPromoCodes();
    }
  }, [activeTab, promoData, loadingPromos, promoError]);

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
        throw new Error(data.error || 'Не удалось создать промокод.');
      }
      if (data.data) setPromoData(data.data);
      else await loadPromoCodes();

      setPromoBanner(
        `Промокод ${data.promo?.code ?? ''} создан (${getTierDisplayLabel(promoTier)} · ${getPeriodDisplayLabel(
          effectivePeriod,
          promoDays
        )}).`
      );
      setPromoCodeInput('');
      setPromoNote('');
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Ошибка создания промокода.');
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
        throw new Error(data.error || 'Не удалось обновить статус промокода.');
      }
      if (data.data) setPromoData(data.data);
      else await loadPromoCodes();
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Ошибка изменения статуса промокода.');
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
        throw new Error(data.error || 'Не удалось удалить промокод.');
      }
      if (data.data) setPromoData(data.data);
      else await loadPromoCodes();
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : 'Ошибка удаления промокода.');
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
      setPromoBanner(`Скопируйте промокод вручную: ${promo.code}`);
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
      const countryName = getCountryConfig(u.countryCode).countryNameRu;
      const hay = `${u.displayName ?? ''} ${u.email} ${u.countryCode} ${countryName} ${u.currencyCode} ${u.role} ${u.subscription.tier}`.toLowerCase();
      return hay.includes(q);
    });
  }, [usersAnalytics, userSearch]);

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
        throw new Error(data.error || 'Не удалось подарить подписку.');
      }
      setGiftBanner(
        `Подарок VIP (${getTierDisplayLabel(giftTier)} · ${getPeriodDisplayLabel(
          giftPeriod,
          giftDays
        )}) успешно отправлен пользователю ${giftTarget.email}.`
      );
      setGiftTarget(null);
      await loadUsersAnalytics();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Ошибка отправки подарка VIP.');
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
        throw new Error(data.error || 'Не удалось отменить подписку.');
      }
      await loadUsersAnalytics();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Ошибка отмены подписки.');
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
        throw new Error(data.error || 'Не удалось обновить права доступа.');
      }
      setStaffFeedback({
        ok: true,
        text:
          roleInput === 'user'
            ? `Права персонала для ${emailInput.trim()} сняты.`
            : `Роль «${roleInput === 'admin' ? 'Администратор' : 'Менеджер'}» назначена для ${emailInput.trim()}.`,
      });
      setStaffEmail('');
      setStaffNote('');
      await loadUsersAnalytics();
    } catch (err) {
      setStaffFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Ошибка назначения роли.',
      });
    } finally {
      setStaffBusy(false);
    }
  };

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setTaskError('Размер изображения не должен превышать 5 МБ.');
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
      setTaskError('Заполните название и текст задания.');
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
      setTaskError(data.error || 'Ошибка создания задания.');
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
    <div className="max-w-[1240px] mx-auto px-6 py-10 space-y-8">
      <div>
        <p className="text-xs font-medium text-slate-500">
          Управление библиотекой · Mock Tests · Настройки ИИ · Жалобы
        </p>
        <h1 className="text-3xl font-semibold text-slate-900 mt-1">
          Административная панель
        </h1>
      </div>

      {/* Aggregated Platform Stats (Section 19) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Заданий в базе</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {tasks.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Mock Tests</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {mockTests.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Средний Band (по работам)</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {avgBand}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Открытых жалоб на ИИ</p>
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
                ? `Юзеры, страны и подарки (${usersAnalytics.totalUsers})`
                : 'Юзеры, страны и подарки',
            },
            {
              id: 'staff',
              label: usersAnalytics
                ? `Админы и менеджеры (${usersAnalytics.adminUsersCount + usersAnalytics.managerUsersCount})`
                : 'Админы и менеджеры',
            },
            {
              id: 'promos',
              label: promoData
                ? `Промокоды VIP (${promoData.activeCodesCount})`
                : 'Промокоды VIP',
            },
            { id: 'tasks', label: 'Writing задания' },
            { id: 'mocks', label: 'Writing Mock Tests' },
            { id: 'speaking', label: `Speaking (${speakingTopics.length})` },
            { id: 'complaints', label: `Жалобы на ИИ (${openComplaintsCount})` },
            { id: 'calibration', label: 'Калибровка и AI Мониторинг' },
            { id: 'toefl-vocab', label: 'TOEFL 1,800 Словарь' },
            { id: 'settings', label: 'Настройки проверки' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              activeTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Пользователи, география, тарифы и подарки VIP
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Статистика регистраций по странам и валютам, активные тарифы и мгновенная выдача бесплатной VIP-подписки любому студенту.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadUsersAnalytics()}
              disabled={loadingUsers}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              Обновить данные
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
              Загружаем статистику пользователей…
            </div>
          ) : usersAnalytics ? (
            <>
              {/* Users KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Всего пользователей</span>
                    <Users className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {usersAnalytics.totalUsers}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>С активным VIP</span>
                    <Crown className="w-4 h-4 text-[#FF4B3A]" />
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {usersAnalytics.vipUsersCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Подаренных VIP</span>
                    <Gift className="w-4 h-4 text-emerald-700" />
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                    {usersAnalytics.giftedUsersCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Админы и менеджеры</span>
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
                      Страны и валюты пользователей
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      Стран: {usersAnalytics.byCountry.length}
                    </span>
                  </div>

                  {usersAnalytics.byCountry.length === 0 ? (
                    <p className="text-xs text-slate-500">Данных по странам пока нет.</p>
                  ) : (
                    <div className="space-y-3">
                      {usersAnalytics.byCountry.map((row) => {
                        const pct =
                          usersAnalytics.totalUsers > 0
                            ? Math.round((row.count / usersAnalytics.totalUsers) * 100)
                            : 0;
                        return (
                          <div key={`${row.countryCode}-${row.currencyCode}`} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-900">
                                {row.countryCode} · {row.countryNameRu}{' '}
                                <span className="text-slate-500 font-mono">({row.currencyCode})</span>
                              </span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {row.count} чел. · VIP: {row.vipCount} ({pct}%)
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
                      <Crown className="w-4 h-4 text-[#FF4B3A]" />
                      Распределение по тарифам
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      Тарифов: {usersAnalytics.byTariff.length}
                    </span>
                  </div>

                  {usersAnalytics.byTariff.length === 0 ? (
                    <p className="text-xs text-slate-500">Пользователей пока нет.</p>
                  ) : (
                    <div className="space-y-3">
                      {usersAnalytics.byTariff.map((row) => {
                        const pct =
                          usersAnalytics.totalUsers > 0
                            ? Math.round((row.count / usersAnalytics.totalUsers) * 100)
                            : 0;
                        return (
                          <div key={row.tierKey} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-900">{row.labelRu}</span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {row.count} чел. ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  row.tierKey === 'free' ? 'bg-slate-400' : 'bg-[#FF4B3A]'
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
                    Все аккаунты ({filteredUsers.length})
                  </h3>
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Поиск по имени, email, стране или тарифу…"
                      className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="text-left py-2.5 px-4 font-semibold">Пользователь</th>
                        <th className="text-left py-2.5 px-4 font-semibold">Страна · Валюта</th>
                        <th className="text-left py-2.5 px-4 font-semibold">Роль</th>
                        <th className="text-left py-2.5 px-4 font-semibold">Текущий тариф</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Подарок / Управление</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => {
                        const sub = u.subscription;
                        const hasPaidOrGift =
                          sub.tier !== 'free' && (sub.status === 'active' || sub.status === 'gifted');
                        const countryNameRu = getCountryConfig(u.countryCode).countryNameRu;
                        const displayName = u.displayName || u.email.split('@')[0];
                        return (
                          <tr key={u.id} className="border-b border-slate-100 last:border-0">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900">{displayName}</p>
                              <p className="text-[11px] text-slate-500">{u.email}</p>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="font-medium text-slate-800">
                                {u.countryCode} · {countryNameRu}
                              </span>
                              <span className="block text-[11px] font-mono text-slate-500">
                                Валюта: {u.currencyCode}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {u.role === 'admin' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-[#FF4B3A]">
                                  <Shield className="w-3.5 h-3.5" />
                                  {u.isPrimaryAdmin ? 'Единственный админ' : 'Админ'}
                                </span>
                              ) : u.role === 'manager' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                                  <Shield className="w-3.5 h-3.5" />
                                  Менеджер
                                </span>
                              ) : (
                                <span className="text-slate-600">Пользователь</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {u.role === 'admin' || u.role === 'manager' ? (
                                <div>
                                  <p className="font-semibold text-emerald-700">
                                    Полный VIP бесплатно
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    Без оплаты · Доступ персонала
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
                                      ? `Подарок от ${sub.giftedByEmail || 'админа'} · `
                                      : ''}
                                    осталось {sub.daysLeft ?? 0} дн.
                                  </p>
                                  {sub.giftNote && (
                                    <p className="text-[11px] text-slate-500 italic">
                                      «{sub.giftNote}»
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-500">Free (базовый доступ)</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenGiftModal(u)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                                >
                                  <Gift className="w-3.5 h-3.5 text-[#FF4B3A]" />
                                  Подарить VIP
                                </button>
                                {hasPaidOrGift && (
                                  <button
                                    type="button"
                                    disabled={revokingUserId === u.id}
                                    onClick={() => void handleRevokeVip(u.id)}
                                    title="Отозвать подписку"
                                    className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer disabled:opacity-50"
                                  >
                                    {revokingUserId === u.id ? '…' : 'Снять'}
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
                            Пользователи по вашему запросу не найдены.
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
                Назначить админа или менеджера
              </h2>
              <p className="text-xs text-slate-500">
                Укажите Google email сотрудника — если он ещё не входил, роль применится автоматически при первом входе.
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
                Google Email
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
                Роль доступа
              </label>
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as StaffRoleChoice)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="manager">Менеджер (бесплатный VIP + жалобы, без Админ-панели)</option>
                <option value="admin">Администратор (полная Админ-панель + подарки + VIP)</option>
                <option value="user">Обычный пользователь (снять права персонала)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Комментарий (необязательно)
              </label>
              <input
                type="text"
                value={staffNote}
                onChange={(e) => setStaffNote(e.target.value)}
                placeholder="Например: Куратор Writing / Партнёр"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <p>
                <span className="font-semibold text-slate-800">Админ:</span> видит кнопку «Админ-панель», управляет юзерами, дарит VIP, добавляет команду и пользуется всеми VIP-функциями бесплатно.
              </p>
              <p>
                <span className="font-semibold text-slate-800">Менеджер:</span> получает бесплатный доступ ко всем VIP-функциям, но кнопка «Админ-панель» для него скрыта.
              </p>
            </div>

            <button
              type="submit"
              disabled={staffBusy || !staffEmail.trim()}
              className="w-full py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {staffBusy ? 'Сохраняем…' : 'Сохранить роль сотрудника'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Команда админов и менеджеров
              </h2>
              <button
                type="button"
                onClick={() => void loadUsersAnalytics()}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Обновить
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
                            · {u.role === 'admin' ? 'Админ' : 'Менеджер'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{u.email}</p>
                        <p className="text-[11px] text-emerald-700 mt-1">
                          Все VIP-функции открыты бесплатно
                        </p>
                      </div>

                      {u.isPrimaryAdmin ? (
                        <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                          Последний админ (сначала назначьте другого)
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
                            {u.role === 'admin' ? 'Сделать менеджером' : 'Сделать админом'}
                          </button>
                          <button
                            type="button"
                            disabled={staffBusy}
                            onClick={() => void handleAssignStaff(u.email, 'user')}
                            className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                          >
                            Убрать права
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                {usersAnalytics.staffAssignments.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      Список назначений по Email (включая ещё не вошедших)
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
                                · {sa.role === 'admin' ? 'Админ' : 'Менеджер'}
                              </span>
                              {sa.note && <span className="text-slate-500"> · {sa.note}</span>}
                            </div>
                            <button
                              type="button"
                              disabled={staffBusy}
                              onClick={() => void handleAssignStaff(sa.email, 'user')}
                              className="text-red-700 hover:underline font-medium cursor-pointer"
                            >
                              Удалить
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Загрузка команды…</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'promos' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Промокоды для быстрой активации VIP
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Создавайте одноразовые или многоразовые промокоды с выбором тарифа и срока — студенты активируют VIP в 1 клик на странице тарифов.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadPromoCodes()}
              disabled={loadingPromos}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPromos ? 'animate-spin' : ''}`} />
              Обновить промокоды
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
                <span>Всего промокодов</span>
                <Ticket className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {promoData ? promoData.totalCodes : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Активных сейчас</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {promoData ? promoData.activeCodesCount : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Всего активаций по кодам</span>
                <Crown className="w-4 h-4 text-[#FF4B3A]" />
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
                  Создать промокод
                </h3>
                <button
                  type="button"
                  onClick={handleGenerateRandomPromo}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Сгенерировать
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Код (оставьте пустым для автогенерации)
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
                    Тариф VIP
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
                    <option value="pro">VIP Pro</option>
                    <option value="standard">VIP Стандарт</option>
                    <option value="sprint">Экспресс до экзамена</option>
                  </select>
                </div>

                {promoTier === 'sprint' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Дней до экзамена (1–30)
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
                      Длительность
                    </label>
                    <select
                      value={promoPeriod === 'days' ? 'month' : promoPeriod}
                      onChange={(e) => setPromoPeriod(e.target.value as BillingPeriod)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="week">На 1 неделю (7 дн.)</option>
                      <option value="month">На 1 месяц (30 дн.)</option>
                      <option value="year">На 1 год (365 дн.)</option>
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
                      {d} дн.
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      Лимит активаций
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={promoUnlimited}
                        onChange={(e) => setPromoUnlimited(e.target.checked)}
                        className="accent-[#FF4B3A]"
                      />
                      Безлимит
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
                    placeholder={promoUnlimited ? 'Не ограничено' : '25'}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Действует до (необязательно)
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
                  Комментарий (необязательно)
                </label>
                <input
                  type="text"
                  value={promoNote}
                  onChange={(e) => setPromoNote(e.target.value)}
                  maxLength={220}
                  placeholder="Например: Для группы IELTS 7.5+ или розыгрыш"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={promoBusy}
                className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                {promoBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Создаём промокод…
                  </>
                ) : (
                  <>
                    <Ticket className="w-4 h-4" />
                    Создать промокод VIP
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
                    placeholder="Поиск по коду, тарифу или заметке…"
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs">
                  {(
                    [
                      { id: 'all', label: 'Все' },
                      { id: 'active', label: 'Активные' },
                      { id: 'inactive', label: 'Неактивные' },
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
                  Загружаем промокоды…
                </div>
              ) : filteredPromoCodes.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Ticket className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">
                    {promoData && promoData.promoCodes.length > 0
                      ? 'По фильтру ничего не найдено'
                      : 'Промокодов пока нет'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Создайте первый промокод слева и отправьте его студентам для мгновенной активации VIP.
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
                              title="Скопировать код"
                            >
                              {copiedPromoId === promo.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                  <span className="text-emerald-700">Скопировано</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Копировать</span>
                                </>
                              )}
                            </button>

                            <span className="text-slate-300">·</span>

                            {isUsable ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Активен
                              </span>
                            ) : !promo.isActive ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                                <PauseCircle className="w-3.5 h-3.5" />
                                Отключён
                              </span>
                            ) : isExpired ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                                <Clock className="w-3.5 h-3.5" />
                                Истёк
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Лимит исчерпан
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-700 font-mono tabular-nums">
                            {getTierDisplayLabel(promo.tier)} ·{' '}
                            {getPeriodDisplayLabel(promo.period, promo.durationDays)} · Использовано:{' '}
                            <span className="font-semibold text-slate-900">
                              {promo.usedCount} / {promo.maxUses ?? '∞'}
                            </span>
                            {promo.expiresAt
                              ? ` · До ${new Date(promo.expiresAt).toLocaleDateString('ru-RU')}`
                              : ' · Бессрочный'}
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
                                Отключить
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5" />
                                Включить
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={deletingPromoId === promo.id}
                            onClick={() => void handleDeletePromo(promo)}
                            aria-label={`Удалить промокод ${promo.code}`}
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
            <h2 className="text-base font-semibold text-slate-900">Добавить задание в библиотеку</h2>
            {taskError && <p className="text-xs text-red-700">{taskError}</p>}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Название задания"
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
                placeholder="Тип (напр. Bar Chart)"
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
              placeholder="Текст условия на английском..."
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
            {taskNumber === 1 && (
              <div>
                {!imageUrl ? (
                  <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 cursor-pointer hover:bg-slate-50">
                    <ImagePlus className="w-4 h-4" /> Прикрепить схему/график
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <span>Изображение прикреплено</span>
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
              <Plus className="w-4 h-4" /> Добавить в библиотеку
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {tasks.map((t) => (
              <div
                key={t.id}
                className="px-5 py-3.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">
                    {t.format === 'academic' ? 'Academic' : 'GT'} · Task {t.taskNumber} ·{' '}
                    {t.taskType} · {t.difficulty} · {t.isCustom ? 'Личная' : 'Библиотека'}
                  </p>
                  <p className="text-sm font-medium text-slate-900 truncate">{t.title}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await authorizedFetch(`/api/tasks/${t.id}`, { method: 'DELETE' });
                    if (res.ok) onTaskDeleted(t.id);
                  }}
                  className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  aria-label="Удалить"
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
            <h2 className="text-base font-semibold text-slate-900">Создать Mock Test</h2>
            <input
              type="text"
              value={mockTitle}
              onChange={(e) => setMockTitle(e.target.value)}
              placeholder="Название Mock Test"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={mockFormat}
              onChange={(e) => {
                const next = e.target.value as IeltsFormat;
                setMockFormat(next);
                setTask1Id(tasks.find((t) => t.taskNumber === 1 && t.format === next)?.id ?? '');
                setTask2Id(tasks.find((t) => t.taskNumber === 2 && t.format === next)?.id ?? '');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="academic">Academic</option>
              <option value="general">General Training</option>
            </select>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Задание Task 1</label>
              <select
                value={task1Id}
                onChange={(e) => setTask1Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {tasks
                  .filter((t) => t.taskNumber === 1 && t.format === mockFormat)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Задание Task 2</label>
              <select
                value={task2Id}
                onChange={(e) => setTask2Id(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {tasks
                  .filter((t) => t.taskNumber === 2 && t.format === mockFormat)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>
            <textarea
              value={mockDesc}
              onChange={(e) => setMockDesc(e.target.value)}
              rows={2}
              placeholder="Краткое описание теста"
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Создать Mock Test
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
                    {m.format === 'academic' ? 'Academic' : 'General Training'} · {m.totalMinutes} мин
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
                  aria-label="Удалить Mock Test"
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
            <h2 className="text-base font-semibold text-slate-900">Создать Speaking Mock Test</h2>
            <input
              type="text"
              value={spkMockTitle}
              onChange={(e) => setSpkMockTitle(e.target.value)}
              placeholder="Название Speaking Mock Test"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={spkP1Id}
              onChange={(e) => setSpkP1Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((t) => t.part === 1).map((t) => (
                <option key={t.id} value={t.id}>Part 1: {t.title}</option>
              ))}
            </select>
            <select
              value={spkP2Id}
              onChange={(e) => setSpkP2Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((t) => t.part === 2).map((t) => (
                <option key={t.id} value={t.id}>Part 2: {t.title}</option>
              ))}
            </select>
            <select
              value={spkP3Id}
              onChange={(e) => setSpkP3Id(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {speakingTopics.filter((t) => t.part === 3).map((t) => (
                <option key={t.id} value={t.id}>Part 3: {t.title}</option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#FF4B3A] rounded-lg hover:bg-[#e84232] cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Создать Speaking Mock
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <p className="px-5 py-3 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-100">
                Speaking Mock Tests ({speakingMockTests.length})
              </p>
              {speakingMockTests.map((m) => (
                <div
                  key={m.id}
                  className="px-5 py-3.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                    <p className="text-xs text-slate-500">{m.difficulty} · ~{m.totalMinutes} мин</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await authorizedFetch(`/api/speaking/mock-tests/${m.id}`, { method: 'DELETE' });
                      if (res.ok) onSpeakingMockDeleted?.(m.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <p className="px-5 py-3 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-100">
                Speaking-темы ({speakingTopics.length})
              </p>
              {speakingTopics.map((t) => (
                <div
                  key={t.id}
                  className="px-5 py-3 border-b border-slate-100 last:border-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Part {t.part} · {t.sourceLabel}</p>
                    <p className="text-sm font-medium text-slate-900 truncate">{t.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await authorizedFetch(`/api/speaking/topics/${t.id}`, { method: 'DELETE' });
                      if (res.ok) onSpeakingTopicDeleted?.(t.id);
                    }}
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
              Жалоб на замечания ИИ пока не поступало.
            </p>
          ) : (
            complaints.map((c) => (
              <div
                key={c.id}
                className="p-5 border-b border-slate-100 last:border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="text-slate-500">
                    {c.category} · Статус: <span className="font-semibold text-slate-800">{c.status}</span>
                  </p>
                  <p className="text-sm font-medium text-slate-900">
                    «{c.originalPhrase}» → «{c.correction}»
                  </p>
                  <p className="text-slate-700">Причина: {c.reason}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleComplaintStatus(c.id, 'resolved')}
                    className="px-3 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer"
                  >
                    Подтвердить ошибку ИИ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleComplaintStatus(c.id, 'dismissed')}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-50 text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Отклонить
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
                  Эталонная валидация Internal IELTS Examiner (MAE, QWK, Precision/Recall/FPR, Repeatability)
                </p>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                  Калибровка внутреннего движка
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
                Пересчитать калибровку
              </button>
            </div>

            {calibration ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">MAE (Mean Absolute Error)</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {calibration.meanAbsoluteError.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Quadratic Weighted Kappa</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {calibration.quadraticWeightedKappa.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Согласие ±0.5 / Точное</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {Math.round(calibration.withinHalfBandRate * 100)}% /{' '}
                      {Math.round(calibration.exactAgreementRate * 100)}%
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Precision / Recall / FPR</p>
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
                          Образцов: {cat.sampleCount} · ±0.5: {Math.round(cat.withinHalfBandRate * 100)}%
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
                        <th className="text-left py-2.5 px-4 font-semibold">Образец</th>
                        <th className="text-left py-2.5 px-4 font-semibold">Формат / Тип</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Ожидаемый Band</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Internal Band</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Отклонение</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Найдено ошибок</th>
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
                  Модель: {calibration.modelVersion} · Повторяемость при повторном прогоне:{' '}
                  {Math.round(calibration.repeatRunConsistency * 100)}%
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500">Загрузка калибровочного отчёта…</p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-700" />
              <h2 className="text-lg font-semibold text-slate-900">
                Мониторинг External AI (токены, стоимость и задержка)
              </h2>
            </div>
            {aiUsage ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Запросов</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.totalRequests}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Всего токенов</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.totalTokens}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Оценка затрат</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      ${aiUsage.summary.estimatedCostUsd.toFixed(4)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Средняя задержка</p>
                    <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                      {aiUsage.summary.avgLatencyMs} мс
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-slate-500">Успешность</p>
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
                          <th className="text-left py-2 px-3 font-semibold">Эндпоинт</th>
                          <th className="text-left py-2 px-3 font-semibold">Модель / Промпт</th>
                          <th className="text-right py-2 px-3 font-semibold">Токены / Аудио</th>
                          <th className="text-right py-2 px-3 font-semibold">Стоимость</th>
                          <th className="text-right py-2 px-3 font-semibold">Задержка</th>
                          <th className="text-right py-2 px-3 font-semibold">Статус</th>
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
                                <span className="text-slate-400 ml-1">({r.audioSeconds}с)</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              ${r.estimatedCostUsd.toFixed(5)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {r.latencyMs} мс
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
              <p className="text-xs text-slate-500">Загрузка статистики AI…</p>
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
            Настройки калибровки и движка оценивания
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Движок оценивания по умолчанию
            </label>
            <select
              value={preferredEngine}
              onChange={(e) => setPreferredEngine(e.target.value as AssessmentEngineMode)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="internal">Internal IELTS Examiner (офлайн и мгновенно)</option>
              <option value="external">External AI Examiner (облачная модель Gemini)</option>
              <option value="compare">Compare Both Assessments (оба движка рядом)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Модель для External AI Examiner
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
              <option value="primary">Основная модель (высокая точность)</option>
              <option value="fast">Быстрая модель (сниженная задержка)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Язык объяснений и комментариев
            </label>
            <select
              value={feedbackLanguage}
              onChange={(e) => setFeedbackLanguage(e.target.value as 'ru' | 'en')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="ru">Русский (термины IELTS на английском)</option>
              <option value="en">English only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Строгость оценивания
            </label>
            <select
              value={strictness}
              onChange={(e) => setStrictness(e.target.value as 'standard' | 'strict')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="standard">Стандартная калибровка IELTS</option>
              <option value="strict">Повышенная строгость (Band 7.5+ фокус)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Дополнительная инструкция экзаменатору
            </label>
            <textarea
              value={customExaminerNote}
              onChange={(e) => setCustomExaminerNote(e.target.value)}
              rows={3}
              placeholder="Например: Особое внимание уделять артиклям и связкам между абзацами."
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              Сохранить настройки
            </button>
            {settingsSaved && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                <Check className="w-3.5 h-3.5" /> Сохранено
              </span>
            )}
          </div>
        </form>
      )}

      {activeTab === 'toefl-vocab' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                База 1,800 TOEFL слов · Импорт и Экспорт
              </h2>
              <p className="text-xs text-slate-500">
                Строгая валидация: отклоняются дубликаты слов/ID, пустые переводы (таджикский/английский), некорректные регионы и уровни сложности.
              </p>
            </div>
            {toeflStats && (
              <div className="flex items-center gap-3 shrink-0 text-xs font-mono tabular-nums">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                  Слов: {toeflStats.totalWords}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-semibold">
                  Регионов: {toeflStats.regionCount}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-medium text-slate-700">Формат по умолчанию:</label>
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
                <span>Заменить активный каталог при успешной валидации (иначе только проверка файла)</span>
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
                      ? 'Проверка и импорт словаря...'
                      : 'Выберите файл CSV, XLSX или JSON'}
                  </span>
                  <span className="text-xs text-slate-500">
                    {toeflFileName ? `Последний файл: ${toeflFileName}` : 'Поддерживаются таблицы 1,800 слов с таджикским и русским переводами'}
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
                          Валидация пройдена · {toeflReport.importedCount} уникальных слов
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-red-700" />
                          Импорт отклонён · найдено ошибок: {toeflReport.errors.length}
                        </>
                      )}
                    </span>
                  </div>

                  {toeflReport.errors.length > 0 && (
                    <div className="max-h-56 overflow-y-auto bg-white border border-red-200 rounded-lg divide-y divide-slate-100">
                      {toeflReport.errors.slice(0, 50).map((err, idx) => (
                        <div key={idx} className="px-3 py-2 text-xs flex items-start gap-3">
                          <span className="font-mono tabular-nums font-semibold text-red-700 shrink-0">
                            Стр. {err.row}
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
                Экспорт текущего словаря (1,800 слов)
              </h3>
              <p className="text-xs text-slate-600">
                Скачайте текущий словарь в качестве шаблона для редактирования и повторного импорта.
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
                      ? 'Скачать XLSX (Excel)'
                      : fmt === 'csv'
                      ? 'Скачать CSV (UTF-8)'
                      : 'Скачать JSON'}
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
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF4B3A]">
                  <Gift className="w-4 h-4" />
                  <span>Подарить VIP-подписку бесплатно</span>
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
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Тариф VIP</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'sprint', label: 'Спринт' },
                    { id: 'standard', label: 'Standard VIP' },
                    { id: 'pro', label: 'Pro Max VIP' },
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
              <label className="block text-xs font-semibold text-slate-700">Срок действия</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'days', label: 'Дни (до 30)' },
                    { id: 'week', label: '1 неделя' },
                    { id: 'month', label: '1 месяц' },
                    { id: 'year', label: '1 год' },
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
                    <span>Количество дней</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {giftDays} дн.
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
                        {preset} дн.
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Пожелание или причина подарка (необязательно)
              </label>
              <input
                type="text"
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder="Например: Подарок от админа к экзамену IELTS!"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
              <span>Стоимость для пользователя: 0 {giftTarget.currencyCode}</span>
              <span className="font-semibold">Активация сразу</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={giftBusy}
                onClick={() => setGiftTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={giftBusy}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#FF4B3A] hover:bg-[#e84232] rounded-xl cursor-pointer disabled:opacity-60"
              >
                {giftBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gift className="w-3.5 h-3.5" />}
                {giftBusy ? 'Активируем…' : 'Отправить подарок VIP'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
