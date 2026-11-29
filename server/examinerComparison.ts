import type {
  ExaminerComparisonCriterionRow,
  ExaminerComparisonReport,
  ExaminerDisagreement,
  TaskEvaluation,
} from '../src/types/ielts.ts';

function normalizePhraseKey(phrase: string): string {
  return phrase.trim().toLowerCase().replace(/\s+/g, ' ');
}

function spansOverlap(
  a: { startIndex: number; endIndex: number; originalPhrase: string },
  b: { startIndex: number; endIndex: number; originalPhrase: string }
): boolean {
  if (a.startIndex >= 0 && b.startIndex >= 0 && !(a.endIndex <= b.startIndex || a.startIndex >= b.endIndex)) {
    return true;
  }
  const ka = normalizePhraseKey(a.originalPhrase);
  const kb = normalizePhraseKey(b.originalPhrase);
  return ka.length >= 3 && kb.length >= 3 && (ka.includes(kb) || kb.includes(ka));
}

export function buildExaminerComparison(
  internalEval: TaskEvaluation,
  externalEval: TaskEvaluation,
  feedbackLanguage: 'ru' | 'en'
): ExaminerComparisonReport {
  const isRu = feedbackLanguage !== 'en';
  const criteriaRows: ExaminerComparisonCriterionRow[] = [];
  const agreements: string[] = [];
  const disagreements: ExaminerDisagreement[] = [];
  const humanReviewRecommendations: string[] = [];

  for (let i = 0; i < 4; i++) {
    const intCrit = internalEval.criteria[i];
    const extCrit = externalEval.criteria[i];
    if (!intCrit || !extCrit) continue;

    const diff = Number((extCrit.band - intCrit.band).toFixed(1));
    const absDiff = Math.abs(diff);

    let explanation = '';
    if (absDiff === 0) {
      explanation = isRu
        ? `Оба экзаменатора выставили одинаковый балл (${intCrit.band.toFixed(1)}).`
        : `Both examiners assigned the exact same band (${intCrit.band.toFixed(1)}).`;
      agreements.push(
        isRu
          ? `${intCrit.name}: полное согласие на уровне Band ${intCrit.band.toFixed(1)}.`
          : `${intCrit.name}: exact agreement at Band ${intCrit.band.toFixed(1)}.`
      );
    } else if (absDiff <= 0.5) {
      explanation = isRu
        ? `Допустимое расхождение в пределах 0.5 балла (Internal ${intCrit.band.toFixed(1)} vs External AI ${extCrit.band.toFixed(1)}).`
        : `Close alignment within 0.5 band (Internal ${intCrit.band.toFixed(1)} vs External AI ${extCrit.band.toFixed(1)}).`;
      agreements.push(
        isRu
          ? `${intCrit.name}: близкая оценка (${intCrit.band.toFixed(1)} / ${extCrit.band.toFixed(1)}).`
          : `${intCrit.name}: close calibration (${intCrit.band.toFixed(1)} / ${extCrit.band.toFixed(1)}).`
      );
    } else {
      const reason =
        diff > 0
          ? isRu
            ? 'External AI оценил аспект выше за счёт смыслового контекста; Internal строже учёл плотность формальных правил, объём или механические маркеры.'
            : 'External AI rewarded semantic nuance more generously; Internal Examiner weighed rule violations, length, or cohesion metrics more strictly.'
          : isRu
            ? 'Internal Examiner оценил выше структурные/лексические метрики; External AI строже оценил аргументацию, естественность стиля или скрытые ошибки.'
            : 'Internal Examiner scored structural/lexical metrics higher; External AI penalized semantic depth, natural phrasing, or implicit errors more strictly.';

      explanation = reason;
      disagreements.push({
        topic: intCrit.name,
        internalView: `Band ${intCrit.band.toFixed(1)} — ${intCrit.weaknesses[0] || intCrit.explanation}`,
        externalView: `Band ${extCrit.band.toFixed(1)} — ${extCrit.weaknesses[0] || extCrit.explanation}`,
        reason,
        needsHumanReview: absDiff >= 1.5,
      });

      if (absDiff >= 1.0) {
        humanReviewRecommendations.push(
          isRu
            ? `Расхождение ≥ 1.0 балла по «${intCrit.name}» (${intCrit.band.toFixed(1)} vs ${extCrit.band.toFixed(1)}): не усредняйте слепо — пересмотрите аргументы и примеры в этом критерии.`
            : `Divergence ≥ 1.0 band on ${intCrit.name} (${intCrit.band.toFixed(1)} vs ${extCrit.band.toFixed(1)}): review criterion evidence manually rather than averaging.`
        );
      }
    }

    criteriaRows.push({
      criterion: intCrit.name,
      internalBand: intCrit.band,
      externalBand: extCrit.band,
      diff,
      explanation,
    });
  }

  // Error comparison
  const intAnns = internalEval.annotations ?? [];
  const extAnns = externalEval.annotations ?? [];

  const sharedErrors: string[] = [];
  const internalOnlyErrors: string[] = [];
  const externalOnlyErrors: string[] = [];

  for (const ia of intAnns) {
    const matched = extAnns.find((ea) => spansOverlap(ia, ea));
    const label = `[${ia.category}] "${ia.originalPhrase}" → "${ia.correction}"`;
    if (matched) {
      sharedErrors.push(label);
    } else {
      internalOnlyErrors.push(label);
    }
  }

  for (const ea of extAnns) {
    const matched = intAnns.find((ia) => spansOverlap(ia, ea));
    if (!matched) {
      externalOnlyErrors.push(`[${ea.category}] "${ea.originalPhrase}" → "${ea.correction}"`);
    }
  }

  const bandGap = Math.abs(internalEval.taskBand - externalEval.taskBand);
  if (bandGap >= 1.0 && humanReviewRecommendations.length === 0) {
    humanReviewRecommendations.push(
      isRu
        ? `Итоговый балл отличается на ${bandGap.toFixed(1)} балла (${internalEval.taskBand.toFixed(1)} vs ${externalEval.taskBand.toFixed(1)}). Рекомендуется ручная проверка преподавателем или повторное уточнение позиции/данных.`
        : `Overall Task Band differs by ${bandGap.toFixed(1)} (${internalEval.taskBand.toFixed(1)} vs ${externalEval.taskBand.toFixed(1)}). Human tutor review is recommended.`
    );
  }

  const confidenceSummary =
    bandGap <= 0.5
      ? isRu
        ? `Высокая согласованность движков (разница ≤ 0.5 балла; общих найденных правок: ${sharedErrors.length}).`
        : `High inter-engine agreement (gap ≤ 0.5 band; ${sharedErrors.length} shared findings).`
      : isRu
      ? `Умеренное/заметное расхождение движков (${bandGap.toFixed(1)} балла). Смотрите разбор причин разногласий ниже — оценки не усредняются автоматически.`
      : `Notable inter-engine divergence (${bandGap.toFixed(1)} band). Review disagreement reasons below — conflicting scores are intentionally not blindly averaged.`;

  return {
    criteriaRows,
    overallInternal: internalEval.taskBand,
    overallExternal: externalEval.taskBand,
    agreements,
    disagreements,
    sharedErrors: sharedErrors.slice(0, 12),
    internalOnlyErrors: internalOnlyErrors.slice(0, 12),
    externalOnlyErrors: externalOnlyErrors.slice(0, 12),
    confidenceSummary,
    humanReviewRecommendations,
  };
}
