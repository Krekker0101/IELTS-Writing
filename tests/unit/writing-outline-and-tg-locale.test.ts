import { describe, expect, it } from 'vitest';
import { PROMPT_VERSIONS } from '../../server/config/ai.ts';
import { putProfileBodySchema, writingOutlineCoachBodySchema } from '../../server/schemas.ts';
import { buildDeterministicOutlineCoach } from '../../server/writingOutlineCoach.ts';
import { getIntlLocale, normalizeUiLanguage, SUPPORTED_UI_LANGUAGES } from '../../src/i18n/index.ts';
import { tgTranslation } from '../../src/i18n/locales/tg/index.ts';
import type { IeltsFormat, TaskNumber, UiLanguageCode } from '../../src/types/ielts.ts';

describe('Pre-Writing Outline Coach & Band 8 Calque Drills', () => {
  const cases: Array<{
    label: string;
    taskNumber: TaskNumber;
    format: IeltsFormat;
    taskType: string;
    promptText: string;
    uiLanguage: UiLanguageCode;
    expectedSnippet: string;
  }> = [
    {
      label: 'Task 1 Academic Bar Chart in Russian',
      taskNumber: 1,
      format: 'academic',
      taskType: 'Bar Chart',
      promptText:
        'The bar chart illustrates the percentage of household expenditure on five categories in three Central Asian cities in 2020.',
      uiLanguage: 'ru',
      expectedSnippet: 'Task 1 Academic',
    },
    {
      label: 'Task 1 General Formal Letter in Tajik',
      taskNumber: 1,
      format: 'general',
      taskType: 'Formal Letters',
      promptText:
        'Write a letter to your local municipal council complaining about frequent night-time roadworks near your apartment building.',
      uiLanguage: 'tg',
      expectedSnippet: 'Мактуби Task 1 General',
    },
    {
      label: 'Task 2 Discuss Both Views in English',
      taskNumber: 2,
      format: 'academic',
      taskType: 'Discuss Both Views',
      promptText:
        'Some people argue that universities should focus purely on vocational skills, while others believe broad academic subjects remain essential. Discuss both views and give your own opinion.',
      uiLanguage: 'en',
      expectedSnippet: 'Task 2',
    },
  ];

  it.each(cases)(
    'generates complete outline slots, Band 8 lexis, and 3 valid drills for $label',
    ({ taskNumber, format, taskType, promptText, uiLanguage, expectedSnippet }) => {
      const result = buildDeterministicOutlineCoach({
        taskNumber,
        format,
        taskType,
        promptText,
        uiLanguage,
      });

      expect(result.sourceEngine).toBe('local_coach');
      expect(result.prompt_version).toBe(PROMPT_VERSIONS.writing_outline);
      expect(result.strategySummary).toContain(expectedSnippet);
      expect(result.thesisStarterEn.length).toBeGreaterThan(15);
      expect(result.paragraphPlan.length).toBeGreaterThanOrEqual(3);
      expect(result.band8Lexis.length).toBeGreaterThanOrEqual(3);
      expect(result.drills).toHaveLength(3);

      for (const slot of result.paragraphPlan) {
        expect(slot.role.trim().length).toBeGreaterThan(2);
        expect(slot.starterFrameEn.trim().length).toBeGreaterThan(8);
        expect(slot.keyConnectors.length).toBeGreaterThanOrEqual(2);
      }

      for (const drill of result.drills) {
        expect(drill.options).toHaveLength(3);
        expect(drill.correctIndex).toBeGreaterThanOrEqual(0);
        expect(drill.correctIndex).toBeLessThanOrEqual(2);
        expect(drill.explanation.trim().length).toBeGreaterThan(10);
        expect(drill.insertPhraseEn.trim().length).toBeGreaterThan(3);
      }
    }
  );

  it('validates Tajik (tg) and outline coach request payloads in Zod schemas', () => {
    const parsedOutline = writingOutlineCoachBodySchema.parse({
      taskId: 't2-demo',
      taskNumber: 2,
      format: 'academic',
      taskType: 'Opinion',
      promptText: 'Technology makes young people less sociable. To what extent do you agree?',
      uiLanguage: 'tg',
      useAi: true,
    });
    expect(parsedOutline.uiLanguage).toBe('tg');
    expect(parsedOutline.taskNumber).toBe(2);

    const parsedProfile = putProfileBodySchema.parse({
      uiLanguage: 'tg',
    });
    expect(parsedProfile.uiLanguage).toBe('tg');
  });
});

describe('Tajik (tg) Central Asia Localization Readiness', () => {
  it('activates Tajik as a supported UI language with tg-TJ locale formatting', () => {
    expect(SUPPORTED_UI_LANGUAGES).toContain('tg');
    expect(normalizeUiLanguage('tg')).toBe('tg');
    expect(normalizeUiLanguage('tg-TJ')).toBe('tg');
    expect(normalizeUiLanguage('TG_tj')).toBe('tg');
    expect(getIntlLocale('tg')).toBe('tg-TJ');
  });

  it('provides active Tajik translations for navigation, writing outline coach, and speaking blueprint', () => {
    expect(tgTranslation.app.switchLangShort).toBe('Забони интерфейс');
    expect(tgTranslation.nav.writingDashboard).toBeTruthy();
    expect(tgTranslation.nav.speaking).toBeTruthy();
    expect(tgTranslation.workspace.outlineCoachBtn).toBe('Нақшаи Band 8');
    expect(tgTranslation.outlineCoach.title).toContain('Band 8');
    expect(tgTranslation.speakingBlueprint.toggleShow).toContain('Band 8');
    expect(tgTranslation.speakingBlueprint.addedNotice).toBeTruthy();
    expect(tgTranslation.settings.uiLanguageTgOption).toContain('Тоҷикӣ');
    expect(tgTranslation.landing.heroHeadlineAccent).toContain('Band 8.0');
    expect(tgTranslation.landing.specimenHeader).toBeTruthy();
    expect(tgTranslation.landing.primaryTrialCta).toBeTruthy();
  });
});
