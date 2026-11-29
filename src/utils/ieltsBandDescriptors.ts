import type {
  CriterionAssessment,
  IeltsFormat,
  TaskEvaluation,
  TaskNumber,
  TextAnnotation,
} from '../types/ielts';

export type CanonicalCriterionKey = 'TA' | 'TR' | 'CC' | 'LR' | 'GRA';

interface BandDescriptorLevel {
  summaryRu: string;
  summaryEn: string;
  keyPhrases: string[];
  bulletsRu: string[];
  bulletsEn: string[];
}

const DESCRIPTOR_TABLE: Record<CanonicalCriterionKey, Record<number, BandDescriptorLevel>> = {
  TA: {
    9: {
      summaryRu: 'Все требования задания выполнены полностью; ключевые черты и сравнения выбраны точно и исчерпывающе.',
      summaryEn: 'All requirements of the task are fully and appropriately satisfied with rare lapses in content.',
      keyPhrases: [
        'fully satisfies all the requirements of the task',
        'clearly presents a fully developed response',
        'relevant, fully extended and well-supported ideas',
      ],
      bulletsRu: [
        'Чёткий, содержательный обзор (Overview) охватывает главные тренды/различия.',
        'Ключевые данные выбраны без пропусков и фактических искажений.',
      ],
      bulletsEn: [
        'Clear, comprehensive overview of key trends, differences, or stages.',
        'Precisely selected and fully accurate data/content throughout.',
      ],
    },
    8: {
      summaryRu: 'Задание раскрыто полно и уместно; ключевые характеристики чётко выделены и проиллюстрированы.',
      summaryEn: 'Covers all requirements of the task sufficiently; key features are clearly and appropriately highlighted.',
      keyPhrases: [
        'covers all requirements of the task sufficiently',
        'presents, highlights and illustrates key features / bullet points clearly and appropriately',
        'occasional omissions or lapses in content',
      ],
      bulletsRu: [
        'Присутствует ясный обзор без лишней перегрузки второстепенными деталями.',
        'Редкие упущения или неточности не искажают общую картину данных.',
      ],
      bulletsEn: [
        'Clear overview effectively summarizes the main features.',
        'Occasional omissions or minor lapses do not distort the overall message.',
      ],
    },
    7: {
      summaryRu: 'Требования задания выполнены; представлен чёткий обзор, а основные особенности выделены, хотя отдельные детали можно развить глубже.',
      summaryEn: 'Covers the requirements of the task with a clear overview, though some key details could be more fully extended.',
      keyPhrases: [
        'covers the requirements of the task',
        'presents a clear overview of main trends, differences or stages',
        'clearly presents and highlights key features / bullet points, but could be more fully extended',
      ],
      bulletsRu: [
        'В Academic Task 1: выделен явный Overview основных трендов, различий или этапов.',
        'В GT Task 1: ясная цель письма и последовательный тон; все bullet points раскрыты, но неравномерно.',
      ],
      bulletsEn: [
        'Academic: clear overview of main trends/differences; GT: clear purpose and appropriate tone.',
        'Key features/bullet points are covered, though extension may be slightly uneven.',
      ],
    },
    6: {
      summaryRu: 'Требования задания в целом выполнены и формат соблюдён, но обзор или раскрытие отдельных пунктов/данных недостаточно сбалансированы.',
      summaryEn: 'Addresses the requirements of the task in an appropriate format, though overview or detail selection lacks precision.',
      keyPhrases: [
        'addresses the requirements of the task',
        'presents an overview with information appropriately selected',
        'details may be irrelevant, inappropriate or inaccurate',
      ],
      bulletsRu: [
        'Важная информация отобрана, но часть деталей может быть неточной, упущенной или нерелевантной.',
        'Overview присутствует, но сформулирован слишком общо либо смешан с разрозненными цифрами.',
      ],
      bulletsEn: [
        'Relevant information is selected, though some details are missing, inaccurate, or mechanical.',
        'Overview is present but may lack synthesis or tone consistency may occasionally slip.',
      ],
    },
    5: {
      summaryRu: 'Задание выполнено лишь частично: отсутствует чёткий обзор (Overview), либо перечислены детали без обобщения, либо заметны искажения данных/регистра.',
      summaryEn: 'Generally addresses the task, but format/overview is weak or details are recounted mechanically with inaccuracies.',
      keyPhrases: [
        'generally addresses the task; the format may be inappropriate in places',
        'recounts detail mechanically with no clear overview',
        'inadequately covers key features / bullet points; there may be a tendency to focus on details',
      ],
      bulletsRu: [
        'Без явного Overview в Academic Task 1 балл по TA ограничивается уровнем Band 5.0.',
        'Недостаточное внимание к ключевым сравнениям или пропуск одного из обязательных bullet points.',
      ],
      bulletsEn: [
        'Missing a clear overview (Academic) or failing to clearly convey letter purpose/bullets (GT) caps TA at Band 5.',
        'Tends to recount figures mechanically rather than selecting key comparisons.',
      ],
    },
    4: {
      summaryRu: 'Минимальная попытка выполнить задание: серьёзный недобор объёма, пропуск ключевых пунктов или существенное искажение информации.',
      summaryEn: 'Attempts to address the task but fails to cover all key features/requirements; may be under-length or misread data.',
      keyPhrases: [
        'attempts to address the task but does not cover all key features / bullet points',
        'may confuse key features with detail; parts may be unclear, irrelevant, repetitive or inaccurate',
      ],
      bulletsRu: [
        'Систематические ошибки в цифрах/трендах или смешение формата задания.',
        'Недостаточный объём текста (<150 слов) резко ограничивает глубину описания.',
      ],
      bulletsEn: [
        'Significant data/content inaccuracies, missing overview, or confusing format.',
        'Severely limited length reduces task coverage.',
      ],
    },
    3: {
      summaryRu: 'Задание практически не выполнено из-за недопонимания визуальных данных/вопроса или крайне малого объёма.',
      summaryEn: 'Fails to address the task adequately due to misunderstanding, extreme brevity, or largely irrelevant content.',
      keyPhrases: [
        'fails to address the task, which may have been completely misunderstood',
        'presents limited ideas which may be largely irrelevant or repetitive',
      ],
      bulletsRu: [
        'Основные данные не переданы или скопированы из формулировки задания.',
        'Отсутствует связное описание трендов или цели письма.',
      ],
      bulletsEn: [
        'Key features are absent or lifted verbatim from the prompt.',
        'Extremely short or off-task response.',
      ],
    },
    2: {
      summaryRu: 'Ответ почти не соотносится с заданием и содержит лишь разрозненные слова или бессвязные фрагменты.',
      summaryEn: 'Content is barely related to the task; isolated words or memorized fragments only.',
      keyPhrases: [
        'answer is barely related to the task',
        'no identifiable overview or key task content',
      ],
      bulletsRu: [
        'Коммуникативная цель Task 1 не достигнута.',
        'Текста недостаточно для оценки отбора и сравнения данных.',
      ],
      bulletsEn: [
        'No meaningful task fulfillment.',
        'Insufficient original content to assess data selection or purpose.',
      ],
    },
  },
  TR: {
    9: {
      summaryRu: 'Ответ полностью раскрывает все части вопроса с глубокой, убедительно аргументированной и последовательной позицией.',
      summaryEn: 'Prompt is appropriately and fully addressed with a clear, fully developed, and well-supported position.',
      keyPhrases: [
        'fully addresses all parts of the task',
        'presents a fully developed position in answer to the question with relevant, fully extended and well-supported ideas',
      ],
      bulletsRu: [
        'Идеи глубоко обоснованы и подкреплены точными, релевантными примерами.',
        'Отсутствуют декларативные утверждения без причинно-следственного развития.',
      ],
      bulletsEn: [
        'Ideas are relevant, fully extended, and convincingly supported.',
        'Nuanced, consistent position maintained throughout the essay.',
      ],
    },
    8: {
      summaryRu: 'Все аспекты задания достаточно раскрыты; представлена ясная и логично развитая позиция с релевантными примерами.',
      summaryEn: 'Sufficiently addresses all parts of the task and presents a well-developed response with relevant, extended ideas.',
      keyPhrases: [
        'sufficiently addresses all parts of the task',
        'presents a well-developed response to the question with relevant, extended and supported ideas',
      ],
      bulletsRu: [
        'Возможны редкие упущения в детализации второстепенных подпунктов.',
        'Каждый основной абзац строится вокруг чёткого аргумента и подтверждения.',
      ],
      bulletsEn: [
        'Minor lapses in depth are rare; core arguments are extended and supported.',
        'Clear, consistent stance from introduction through conclusion.',
      ],
    },
    7: {
      summaryRu: 'Все части вопроса затронуты, позиция автора ясна, а основные идеи развиты — однако отдельные аргументы могут быть слишком общими или не до конца развёрнутыми.',
      summaryEn: 'Addresses all parts of the task with a clear position; main ideas are extended and supported, though some may lack full focus.',
      keyPhrases: [
        'addresses all parts of the task',
        'presents a clear position throughout the response',
        'presents, extends and supports main ideas, but there may be a tendency to over-generalise and/or supporting ideas may lack focus',
      ],
      bulletsRu: [
        'Есть склонность к лёгкому обобщению в выводах или примерах без тонких оговорок.',
        'Для Band 8 не хватает большей конкретики в доказательствах и баланса контраргументов.',
      ],
      bulletsEn: [
        'Tends to slightly over-generalize or provide less specific supporting evidence in places.',
        'Position remains clear throughout, with all prompt parts covered.',
      ],
    },
    6: {
      summaryRu: 'Вопрос раскрыт по всем частям (иногда неравномерно); позиция обозначена, но выводы и аргументы местами поверхностны или повторяются.',
      summaryEn: 'Addresses all parts of the task, although some parts may be more fully covered than others; position is relevant but conclusions may become unclear.',
      keyPhrases: [
        'addresses all parts of the task although some parts may be more fully covered than others',
        'presents a relevant position although the conclusions may become unclear or repetitive',
        'presents relevant main ideas but some may be inadequately developed / unclear',
      ],
      bulletsRu: [
        'Идеи релевантны, но недостаточно развиты: не хватает чёткой цепочки «Причина → Пример → Следствие».',
        'Возможен перекос в пользу одной стороны вопроса в заданиях Discuss Both / Outweigh.',
      ],
      bulletsEn: [
        'Relevant main ideas are present, though insufficiently developed or inadequately supported.',
        'One side of a two-part prompt may receive noticeably less development.',
      ],
    },
    5: {
      summaryRu: 'Задание выполнено лишь частично или формально: позиция нечёткая, развитие аргументов ограничено, либо текст недобирает объём (<250 слов).',
      summaryEn: 'Addresses the task only partially; format or position may lack clarity, and main ideas are limited or insufficiently developed.',
      keyPhrases: [
        'addresses the task only partially; the format may be inappropriate in places',
        'expresses a position but the development is not always clear and there may be no conclusions drawn',
        'presents some main ideas but these are limited and not sufficiently developed',
      ],
      bulletsRu: [
        'Аргументы часто заявляются как тезисы без объяснения и конкретных примеров.',
        'Неполное покрытие частей вопроса или смешение темы ограничивает TR уровнем Band 5.',
      ],
      bulletsEn: [
        'Claims are asserted without adequate explanation or concrete illustration.',
        'Incomplete coverage of prompt parts or under-length writing caps TR at Band 5.',
      ],
    },
    4: {
      summaryRu: 'Минимальный ответ на задание или уход от точного фокуса вопроса; позиция неясна, идеи слабо связаны и крайне мало развиты.',
      summaryEn: 'Responds to the task only in a minimal way or tangentially; position is unclear and ideas are repetitive or unsubstantiated.',
      keyPhrases: [
        'responds to the task only in a minimal way or the answer is tangential',
        'presents a position but this is unclear',
        'presents some main ideas but these are difficult to identify and may be repetitive, irrelevant or not well supported',
      ],
      bulletsRu: [
        'Существенный недобор объёма или прямое копирование формулировки темы.',
        'Отсутствие связного развития тезисов в основных абзацах.',
      ],
      bulletsEn: [
        'Severe under-length, prompt-copying, or tangential focus.',
        'Ideas lack coherent development or supporting examples.',
      ],
    },
    3: {
      summaryRu: 'Вопрос понят неверно либо ответ практически не содержит оригинальных аргументов по теме.',
      summaryEn: 'Does not adequately address any part of the task; ideas are largely irrelevant, copied, or extremely underdeveloped.',
      keyPhrases: [
        'does not adequately address any part of the task',
        'does not express a clear position; presents few ideas, which are largely undeveloped or irrelevant',
      ],
      bulletsRu: [
        'Позиция отсутствует; текст не отвечает на поставленные вопросы задания.',
        'Крайне низкая информативность и объём.',
      ],
      bulletsEn: [
        'No identifiable position or relevant task development.',
        'Dominated by copied text, off-topic remarks, or fragments.',
      ],
    },
    2: {
      summaryRu: 'Ответ не связан с темой задания и не содержит осмысленной аргументации.',
      summaryEn: 'Barely responds to the task; no coherent position or relevant ideas.',
      keyPhrases: [
        'barely responds to the task',
        'does not express a position; may attempt to present one or two ideas but there is no development',
      ],
      bulletsRu: [
        'Отсутствуют релевантные идеи по заданию.',
        'Невозможно проследить аргументацию.',
      ],
      bulletsEn: [
        'No relevant task response.',
        'Only isolated words or unintelligible lines.',
      ],
    },
  },
  CC: {
    9: {
      summaryRu: 'Связность текста воспринимается естественно и незаметно; абзацы и логические переходы выстроены безупречно.',
      summaryEn: 'Cohesion is managed seamlessly with effortless paragraphing and natural progression throughout.',
      keyPhrases: [
        'uses cohesion in such a way that it attracts no attention',
        'skilfully manages paragraphing',
      ],
      bulletsRu: [
        'Связки и референтные отсылки работают без малейшей искусственности.',
        'Каждый абзац имеет ясную единую тему и логично ведёт к выводу.',
      ],
      bulletsEn: [
        'Cohesion attracts no attention; referencing and substitution are natural.',
        'Paragraphing is skilfully managed across the whole response.',
      ],
    },
    8: {
      summaryRu: 'Информация и аргументы выстроены логично с ясной прогрессией; абзацы используются умело и эффективно.',
      summaryEn: 'Sequences information and ideas logically; manages all aspects of cohesion well and uses paragraphing sufficiently and appropriately.',
      keyPhrases: [
        'sequences information and ideas logically',
        'manages all aspects of cohesion well',
        'uses paragraphing sufficiently and appropriately',
      ],
      bulletsRu: [
        'Переходы между предложениями естественны, без перегруза шаблонными вводными словами.',
        'Структура абзацев чётко разделяет аспекты темы.',
      ],
      bulletsEn: [
        'Logical sequencing with rare mechanical linking.',
        'Clear topic sentences and effective paragraph organization.',
      ],
    },
    7: {
      summaryRu: 'Мысли выстроены логично с ясной общей прогрессией, но встречается лёгкая избыточность или недостаточность вводных связок и местоименных отсылок.',
      summaryEn: 'Logically organizes information and ideas with clear progression throughout, though cohesive devices may be slightly over- or under-used.',
      keyPhrases: [
        'logically organises information and ideas; there is clear progression throughout',
        'uses a range of cohesive devices appropriately although there may be some under-/over-use',
        'presents a clear central topic within each paragraph',
      ],
      bulletsRu: [
        'В каждом абзаце представлена чёткая центральная тема.',
        'Для Band 8 стоит разнообразить естественные отсылки (this shift, such measures) вместо повторяемых маркеров.',
      ],
      bulletsEn: [
        'Clear central topic within each paragraph.',
        'Uses a range of cohesive devices appropriately, with occasional mechanical usage.',
      ],
    },
    6: {
      summaryRu: 'Идеи организованы связно с общей прогрессией, но связки между предложениями могут выглядеть механически или местами давать сбои в отсылках (this/they/such).',
      summaryEn: 'Arranges information coherently with clear overall progression, but uses cohesive devices mechanically or with occasional faulty referencing.',
      keyPhrases: [
        'arranges information and ideas coherently and there is a clear overall progression',
        'uses cohesive devices effectively, but cohesion within and/or between sentences may be faulty or mechanical',
        'may not always use referencing clearly or appropriately; uses paragraphing, but not always logically',
      ],
      bulletsRu: [
        'Деление на абзацы присутствует, но не всегда логично сбалансировано внутри абзаца.',
        'Заметна опора на шаблонные маркеры в начале предложений (Firstly, Moreover, However).',
      ],
      bulletsEn: [
        'Cohesion within/between sentences can feel mechanical or repetitive.',
        'Paragraphing is present but may not always be logically balanced.',
      ],
    },
    5: {
      summaryRu: 'Организация текста прослеживается не везде: прогрессия мыслей слабая, вводные связки используются недостаточно, избыточно или неточно, возможны проблемы с делением на абзацы.',
      summaryEn: 'Presents information with some organization but lacks overall progression; cohesive devices are inadequate, inaccurate, or over-used.',
      keyPhrases: [
        'presents information with some organisation but there may be a lack of overall progression',
        'makes inadequate, inaccurate or over-use of cohesive devices',
        'may be repetitive because of lack of referencing; may not write in paragraphs, or paragraphing may be inadequate',
      ],
      bulletsRu: [
        'Мало абзацев (<3–4) или внутри абзаца смешаны разные несвязанные идеи.',
        'Склейки предложений (comma splices) и обрывы границ мешают плавному чтению.',
      ],
      bulletsEn: [
        'Paragraphing may be inadequate or absent; ideas can feel repetitive.',
        'Sentence boundary errors and mechanical/inaccurate linkers disrupt flow.',
      ],
    },
    4: {
      summaryRu: 'Идеи изложены без ясной связной последовательности; переходы между мыслями обрывочны, базовые связки применяются однообразно или ошибочно.',
      summaryEn: 'Information and ideas are not arranged coherently and there is no clear progression in the response.',
      keyPhrases: [
        'presents information and ideas but these are not arranged coherently and there is no clear progression',
        'uses some basic cohesive devices but these may be inaccurate or repetitive',
      ],
      bulletsRu: [
        'Отсутствует логичная абзацная структура или topic sentences.',
        'Связи между предложениями и местоименные ссылки часто неясны.',
      ],
      bulletsEn: [
        'Lacks logical paragraphing or clear progression.',
        'Basic cohesive devices are used inaccurately or repetitively.',
      ],
    },
    3: {
      summaryRu: 'Мысли не организованы в логическое целое; связки практически отсутствуют или не создают смысловой связи.',
      summaryEn: 'Does not organize ideas logically; uses a very limited range of cohesive devices that fail to show logical relationships.',
      keyPhrases: [
        'does not organise ideas logically',
        'may use a very limited range of cohesive devices, and those used may not indicate a logical relationship between ideas',
      ],
      bulletsRu: [
        'Текст представляет собой разрозненный набор фраз без структуры.',
        'Читателю сложно восстановить ход рассуждений.',
      ],
      bulletsEn: [
        'Ideas lack logical connection or sequencing.',
        'Minimal cohesive linkage.',
      ],
    },
    2: {
      summaryRu: 'Контроль связности и организации текста практически отсутствует.',
      summaryEn: 'Has very little control of organizational features.',
      keyPhrases: [
        'has very little control of organisational features',
        'no clear logical progression across clauses',
      ],
      bulletsRu: [
        'Отсутствует деление на связные предложения и абзацы.',
        'Логическая связь между фрагментами не прослеживается.',
      ],
      bulletsEn: [
        'No organizational control or logical flow.',
        'Disconnected words or fragments.',
      ],
    },
  },
  LR: {
    9: {
      summaryRu: 'Широчайший словарный запас используется естественно, гибко и точно с тонким владением оттенками смысла; сбои исключительны.',
      summaryEn: 'Uses a wide range of vocabulary with very natural and sophisticated control of lexical features; rare minor slips occur only as slips.',
      keyPhrases: [
        'uses a wide range of vocabulary with very natural and sophisticated control of lexical features',
        'rare minor errors occur only as "slips"',
      ],
      bulletsRu: [
        'Точные академические коллокации и естественное перефразирование без вычурности.',
        'Безупречная орфография и словообразование.',
      ],
      bulletsEn: [
        'Sophisticated collocation and precision across the whole response.',
        'Virtually error-free spelling and word formation.',
      ],
    },
    8: {
      summaryRu: 'Богатый словарный запас передаёт тонкие оттенки смысла; менее частая лексика и коллокации используются умело с редкими неточностями.',
      summaryEn: 'Uses a wide range of vocabulary fluently and flexibly to convey precise meanings; skilful use of uncommon lexical items with occasional inaccuracies.',
      keyPhrases: [
        'uses a wide range of vocabulary fluently and flexibly to convey precise meanings',
        'skilfully uses uncommon lexical items but there may be occasional inaccuracies in word choice and collocation',
        'produces rare errors in spelling and/or word formation',
      ],
      bulletsRu: [
        'Единичные неточности в сочетаемости или орфографии не мешают ясности.',
        'Уверенное перефразирование темы без прямого заимствования из задания.',
      ],
      bulletsEn: [
        'Skilful use of uncommon vocabulary and natural collocations.',
        'Rare slips in word choice, collocation, or spelling.',
      ],
    },
    7: {
      summaryRu: 'Достаточный словарный запас обеспечивает гибкость и точность; использованы менее частые слова и коллокации с отдельными неточностями стиля или сочетаемости.',
      summaryEn: 'Uses a sufficient range of vocabulary to allow some flexibility and precision; uses less common items with some awareness of style and collocation.',
      keyPhrases: [
        'uses a sufficient range of vocabulary to allow some flexibility and precision',
        'uses less common lexical items with some awareness of style and collocation',
        'may produce occasional errors in word choice, spelling and/or word formation',
      ],
      bulletsRu: [
        'Иногда встречаются отдельные ошибки в коллокациях, словообразовании или орфографии.',
        'Для Band 8 не хватает более стабильного контроля точных академических сочетаний и меньшего числа повторов.',
      ],
      bulletsEn: [
        'Shows awareness of style and collocation, with occasional errors in word choice or spelling.',
        'Generally avoids repetitive basic words.',
      ],
    },
    6: {
      summaryRu: 'Словарного запаса хватает для раскрытия темы, но попытки использовать менее частую лексику нередко сопровождаются неточностями в сочетаемости, стиле или орфографии.',
      summaryEn: 'Uses an adequate range of vocabulary for the task; attempts to use less common vocabulary but with some inaccuracy.',
      keyPhrases: [
        'uses an adequate range of vocabulary for the task',
        'attempts to use less common vocabulary but with some inaccuracy',
        'makes some errors in spelling and/or word formation, but they do not impede communication',
      ],
      bulletsRu: [
        'Заметны ошибки в орфографии и/или словообразовании, но общий смысл понятен.',
        'Опора на базовые повторяющиеся слова (good, bad, big, people, things) снижает лексическую точность.',
      ],
      bulletsEn: [
        'Makes some errors in spelling and/or word formation, but they do not impede communication.',
        'Collocations and register may be inconsistent or slightly repetitive.',
      ],
    },
    5: {
      summaryRu: 'Ограниченный базовый словарь минимально достаточен для задания; частые повторы, ошибки словообразования и орфографии заметно затрудняют чтение.',
      summaryEn: 'Uses a limited range of vocabulary, minimally adequate for the task; may make noticeable errors in spelling and/or word formation that cause difficulty.',
      keyPhrases: [
        'uses a limited range of vocabulary, but this is minimally adequate for the task',
        'may make noticeable errors in spelling and/or word formation that may cause some difficulty for the reader',
      ],
      bulletsRu: [
        'Высокая доля элементарной A1–A2 лексики при почти полном отсутствии точных академических терминов.',
        'Ошибки в написании слов, предложном управлении лексики или словоформах повторяются регулярно.',
      ],
      bulletsEn: [
        'Relies heavily on high-frequency everyday words and repetition.',
        'Noticeable spelling or word-form errors begin to strain reader comprehension.',
      ],
    },
    4: {
      summaryRu: 'Используется только базовая лексика с частыми повторами и ошибками; словарь плохо подходит для точной передачи идей задания.',
      summaryEn: 'Uses only basic vocabulary which may be used repetitively or inappropriately for the task; limited control of word formation and spelling.',
      keyPhrases: [
        'uses only basic vocabulary which may be used repetitively or which may be inappropriate for the task',
        'has limited control of word formation and/or spelling; errors may cause strain for the reader',
      ],
      bulletsRu: [
        'Ошибки в орфографии и выборе слов часто искажают смысл.',
        'Нет перефразирования формулировки задания.',
      ],
      bulletsEn: [
        'Frequent spelling, word-choice, and word-formation errors create strain.',
        'Heavy reliance on basic words or lifted prompt vocabulary.',
      ],
    },
    3: {
      summaryRu: 'Крайне ограниченный словарный запас; серьёзные ошибки в словах и орфографии сильно искажают смысл.',
      summaryEn: 'Uses only a very limited range of words and expressions with very limited control of word formation and spelling; errors severely distort the message.',
      keyPhrases: [
        'uses only a very limited range of words and expressions with very limited control of word formation and/or spelling',
        'errors may severely distort the message',
      ],
      bulletsRu: [
        'Значительная доля незнакомых/искажённых слов.',
        'Невозможно передать оттенки значений.',
      ],
      bulletsEn: [
        'Pervasive spelling/lexical errors impede understanding.',
        'Insufficient vocabulary for the prompt.',
      ],
    },
    2: {
      summaryRu: 'Крайне ограниченный набор разрозненных слов, недостаточный для выражения мыслей по теме.',
      summaryEn: 'Uses an extremely limited range of vocabulary; essentially no control of word formation or spelling.',
      keyPhrases: [
        'uses an extremely limited range of vocabulary; essentially no control of word formation and/or spelling',
      ],
      bulletsRu: [
        'Встречаются лишь отдельные узнаваемые слова.',
        'Связной лексики по теме нет.',
      ],
      bulletsEn: [
        'Isolated words only; no lexical control.',
        'Cannot communicate the prompt message.',
      ],
    },
  },
  GRA: {
    9: {
      summaryRu: 'Широкий спектр сложных грамматических структур используется гибко и практически безошибочно (возможны лишь единичные опечатки).',
      summaryEn: 'Uses a wide range of structures with full flexibility and accuracy; rare minor errors occur only as slips.',
      keyPhrases: [
        'uses a wide range of structures with full flexibility and accuracy',
        'rare minor errors occur only as "slips"',
      ],
      bulletsRu: [
        'Уверенное владение придаточными, пассивом, условными конструкциями и пунктуацией.',
        'Подавляющее большинство предложений грамматически безупречны.',
      ],
      bulletsEn: [
        'Consistently accurate complex clauses and punctuation.',
        'Virtually all sentences are error-free.',
      ],
    },
    8: {
      summaryRu: 'Используется широкий спектр сложных конструкций; большинство предложений безошибочны, встречаются лишь редкие несистематические огрехи.',
      summaryEn: 'Uses a wide range of structures; the majority of sentences are error-free, with only very occasional errors or inappropriacies.',
      keyPhrases: [
        'uses a wide range of structures',
        'the majority of sentences are error-free',
        'makes only very occasional errors or inappropriacies',
      ],
      bulletsRu: [
        'Ошибки не носят системного характера и не мешают пониманию.',
        'Пунктуация и границы предложений контролируются уверенно.',
      ],
      bulletsEn: [
        'Majority of sentences are completely error-free.',
        'Rare, non-systematic errors only.',
      ],
    },
    7: {
      summaryRu: 'Используется разнообразие сложных структур с частыми безошибочными предложениями и хорошим контролем грамматики и пунктуации, но отдельные ошибки всё ещё присутствуют.',
      summaryEn: 'Uses a variety of complex structures and produces frequent error-free sentences; has good control of grammar and punctuation but may make a few errors.',
      keyPhrases: [
        'uses a variety of complex structures',
        'produces frequent error-free sentences',
        'has good control of grammar and punctuation but may make a few errors',
      ],
      bulletsRu: [
        'Присутствуют пассивные, относительные или условные конструкции, но не все сложные предложения безупречны.',
        'Для Band 8 необходимо увеличить долю безошибочных предложений и убрать мелкие сбои согласования/артиклей.',
      ],
      bulletsEn: [
        'Frequent error-free sentences with varied complex structures.',
        'A few grammar or punctuation slips remain without blocking meaning.',
      ],
    },
    6: {
      summaryRu: 'Сочетаются простые и сложные предложения, но в сложных конструкциях точность нестабильна; ошибки грамматики и пунктуации заметны, хотя редко мешают пониманию смысла.',
      summaryEn: 'Uses a mix of simple and complex sentence forms; makes some errors in grammar and punctuation, but they rarely reduce communication.',
      keyPhrases: [
        'uses a mix of simple and complex sentence forms',
        'makes some errors in grammar and punctuation but they rarely reduce communication',
      ],
      bulletsRu: [
        'Ошибки в согласовании (SVA), артиклях, временах или запятых снижают долю безошибочных предложений.',
        'Либо простые фразы чистые, но не хватает сложных синтаксических моделей (passive, relative, conditional).',
      ],
      bulletsEn: [
        'Mix of simple and complex forms, with lower accuracy inside complex clauses.',
        'Visible grammar/punctuation errors that rarely impede communication.',
      ],
    },
    5: {
      summaryRu: 'Преобладают однотипные или ограниченные конструкции; попытки сложных предложений менее точны, а частые грамматические и пунктуационные ошибки вызывают трудности у читателя.',
      summaryEn: 'Uses only a limited range of structures and attempts complex sentences that tend to be less accurate than simple ones; may make frequent grammatical and punctuation errors.',
      keyPhrases: [
        'uses only a limited range of structures',
        'attempts complex sentences but these tend to be less accurate than simple sentences',
        'may make frequent grammatical errors and punctuation may be faulty; errors can cause some difficulty for the reader',
      ],
      bulletsRu: [
        'Повторяющиеся ошибки базового согласования (he/they + verb), форм глагола (be/modal + verb), артиклей и времён.',
        'Низкий процент безошибочных предложений удерживает оценку не выше Band 5.0–5.5.',
      ],
      bulletsEn: [
        'Frequent errors in subject-verb agreement, verb forms, articles, and punctuation.',
        'Complex sentences are often faulty or avoided altogether.',
      ],
    },
    4: {
      summaryRu: 'Используется очень ограниченный набор простых конструкций; редкие придаточные, постоянные ошибки в базовой грамматике и пунктуации часто искажают смысл.',
      summaryEn: 'Uses only a very limited range of structures with only rare use of subordinate clauses; errors predominate and punctuation is often faulty.',
      keyPhrases: [
        'uses only a very limited range of structures with only rare use of subordinate clauses',
        'some structures are accurate but errors predominate, and punctuation is often faulty',
      ],
      bulletsRu: [
        'Подавляющее большинство предложений содержит грамматические нарушения или обрывы.',
        'Ошибки в базовых правилах (is/are, -s, модальные глаголы, фрагменты) систематические.',
      ],
      bulletsEn: [
        'Errors predominate across almost all clauses; subordinate clauses are rare.',
        'Faulty punctuation and fragments often obscure meaning.',
      ],
    },
    3: {
      summaryRu: 'Попытки строить предложения часто не удаются; ошибки в грамматике и пунктуации преобладают и резко затрудняют понимание.',
      summaryEn: 'Attempts sentence forms but errors in grammar and punctuation predominate and distort the meaning.',
      keyPhrases: [
        'attempts sentence forms but errors in grammar and punctuation predominate and distort the meaning',
      ],
      bulletsRu: [
        'Нарушена базовая структура подлежащее + сказуемое.',
        'Доля безошибочных предложений близка к нулю.',
      ],
      bulletsEn: [
        'Basic clause structure breaks down repeatedly.',
        'Meaning is frequently distorted by errors.',
      ],
    },
    2: {
      summaryRu: 'Невозможно строить корректные предложения, за исключением отдельных заученных фраз.',
      summaryEn: 'Cannot use sentence forms except in memorized phrases.',
      keyPhrases: [
        'cannot use sentence forms except in memorised phrases',
      ],
      bulletsRu: [
        'Связанные грамматические предложения практически отсутствуют.',
        'Требуется восстановление базовой структуры английского предложения.',
      ],
      bulletsEn: [
        'No reliable sentence structure control.',
        'Only isolated memorized phrases appear.',
      ],
    },
  },
};

export function resolveCriterionKey(
  criterionName: string,
  taskNumber: TaskNumber
): CanonicalCriterionKey {
  const lower = criterionName.toLowerCase();
  if (lower.includes('achievement')) return 'TA';
  if (lower.includes('response')) return 'TR';
  if (lower.includes('coherence') || lower.includes('cohesion')) return 'CC';
  if (lower.includes('lexical') || lower.includes('vocab')) return 'LR';
  if (lower.includes('grammatical') || lower.includes('grammar')) return 'GRA';
  return taskNumber === 1 ? 'TA' : 'TR';
}

function getCriterionRelevantAnnotations(
  key: CanonicalCriterionKey,
  annotations: TextAnnotation[]
): TextAnnotation[] {
  switch (key) {
    case 'TA':
    case 'TR':
      return annotations.filter((a) =>
        ['Task Achievement / Task Response', 'Data Inaccuracy', 'Logic and Argumentation'].includes(
          a.category
        )
      );
    case 'CC':
      return annotations.filter((a) =>
        ['Coherence', 'Punctuation', 'Sentence Structure'].includes(a.category)
      );
    case 'LR':
      return annotations.filter((a) =>
        ['Vocabulary', 'Collocations', 'Spelling', 'Register and Style'].includes(a.category)
      );
    case 'GRA':
      return annotations.filter((a) =>
        ['Grammar', 'Punctuation', 'Sentence Structure'].includes(a.category)
      );
  }
}

export interface CriterionDescriptorTooltipModel {
  criterionKey: CanonicalCriterionKey;
  awardedBand: number;
  bandTierHeadline: string;
  officialKeyPhrases: string[];
  nextBandKeyPhrases: string[];
  descriptorSummary: string;
  descriptorBullets: string[];
  whyAwardedWeaknesses: string[];
  diagnosticSignals: string[];
  nextBandTarget: number | null;
  nextBandGap: string;
  actionSteps: string[];
}

export function buildCriterionTooltipModel(params: {
  criterion: CriterionAssessment;
  evaluation: TaskEvaluation;
  taskNumber: TaskNumber;
  format: IeltsFormat;
  wordCount: number;
  isRu: boolean;
}): CriterionDescriptorTooltipModel {
  const { criterion, evaluation, taskNumber, format, wordCount, isRu } = params;
  const key = resolveCriterionKey(criterion.name, taskNumber);
  const clamped = Math.max(2, Math.min(9, criterion.band));
  const lowerInt = Math.floor(clamped);
  const isHalfBand = Math.abs(clamped - lowerInt - 0.5) < 0.01;
  const upperInt = Math.min(9, lowerInt + 1);

  const table = DESCRIPTOR_TABLE[key];
  const baseDesc = table[lowerInt] ?? table[5];
  const nextDesc = clamped < 9 ? table[upperInt] : undefined;

  const llmPhrases = (criterion.matchedDescriptorPhrases ?? []).filter((p) => p.trim().length > 0);
  const officialKeyPhrases = Array.from(
    new Set([...llmPhrases, ...baseDesc.keyPhrases])
  ).slice(0, 4);
  const nextBandKeyPhrases = nextDesc ? nextDesc.keyPhrases : [];

  const bandTierHeadline = isHalfBand
    ? isRu
      ? `Band ${clamped.toFixed(1)} — между Band ${lowerInt}.0 и Band ${upperInt}.0`
      : `Band ${clamped.toFixed(1)} — borderline between Band ${lowerInt} and Band ${upperInt}`
    : isRu
    ? `IELTS Public Band Descriptor · Band ${lowerInt}.0`
    : `IELTS Public Band Descriptor · Band ${lowerInt}.0`;

  const descriptorSummary = isHalfBand
    ? isRu
      ? `Работа устойчиво соответствует базовому уровню Band ${lowerInt}.0 («${baseDesc.summaryRu}»), но проявляет признаки Band ${upperInt}.0 не на всём протяжении текста — поэтому экзаменатор не может поставить полные ${upperInt}.0.`
      : `Meets the Band ${lowerInt} baseline (${baseDesc.summaryEn}) and shows partial Band ${upperInt} features, but cannot yet sustain Band ${upperInt} criteria consistently.`
    : isRu
    ? baseDesc.summaryRu
    : baseDesc.summaryEn;

  const descriptorBullets = isRu ? baseDesc.bulletsRu : baseDesc.bulletsEn;

  // Build concrete diagnostic signals from actual essay metrics & annotations
  const metrics = evaluation.engineMeta?.linguisticMetrics;
  const relatedAnns = getCriterionRelevantAnnotations(key, evaluation.annotations ?? []);
  const confirmedAnns = relatedAnns.filter((a) => a.severity === 'error');
  const diagnosticSignals: string[] = [];

  const minWords = taskNumber === 1 ? 150 : 250;
  if (key === 'TA' || key === 'TR') {
    if (wordCount < minWords) {
      diagnosticSignals.push(
        isRu
          ? `Недобор объёма: ${wordCount} слов при минимуме ${minWords} (ограничивает полноту раскрытия темы).`
          : `Under-length response: ${wordCount}/${minWords} words limits task development.`
      );
    }
    if (
      evaluation.fillerAnalysis &&
      (evaluation.fillerAnalysis.severity === 'moderate' || evaluation.fillerAnalysis.severity === 'high')
    ) {
      diagnosticSignals.push(evaluation.fillerAnalysis.penaltySummary);
    }
    const unmet = (evaluation.contentChecklist ?? []).filter((c) => !c.met);
    for (const item of unmet.slice(0, 2)) {
      diagnosticSignals.push(
        isRu ? `Не выполнено: ${item.label} — ${item.note}` : `Unmet: ${item.label} — ${item.note}`
      );
    }
    if (
      key === 'TA' &&
      format === 'academic' &&
      evaluation.taskRecognition?.overviewQuality &&
      evaluation.taskRecognition.overviewQuality !== 'effective'
    ) {
      diagnosticSignals.push(
        isRu
          ? evaluation.taskRecognition.overviewQuality === 'missing'
            ? 'Критично для Task 1: не обнаружен самостоятельный обзор трендов (Overview) — потолок Band 5.0.'
            : 'Overview в Task 1 намечен слишком общо или смешан с отдельными цифрами (потолок ~Band 6.5).'
          : evaluation.taskRecognition.overviewQuality === 'missing'
          ? 'Missing standalone Overview in Academic Task 1 caps Task Achievement at Band 5.0.'
          : 'Overview is weak or mixes specific figures into the summary.'
      );
    }
    if (
      evaluation.taskRecognition?.dataAccuracyReport?.checked &&
      evaluation.taskRecognition.dataAccuracyReport.dataErrors.length > 0
    ) {
      diagnosticSignals.push(
        isRu
          ? `Найдены расхождения с данными графика: ${evaluation.taskRecognition.dataAccuracyReport.dataErrors[0]}`
          : `Data discrepancy flagged: ${evaluation.taskRecognition.dataAccuracyReport.dataErrors[0]}`
      );
    }
  } else if (key === 'CC') {
    if (metrics) {
      diagnosticSignals.push(
        isRu
          ? `Абзацев: ${metrics.paragraphCount}, средняя длина предложения: ${metrics.avgSentenceLength} сл., шаблонных связок в начале: ${metrics.mechanicalLinkerCount}.`
          : `Paragraphs: ${metrics.paragraphCount}, avg sentence length: ${metrics.avgSentenceLength} words, front-loaded mechanical linkers: ${metrics.mechanicalLinkerCount}.`
      );
      if (metrics.paragraphCount < 4 && wordCount >= 140) {
        diagnosticSignals.push(
          isRu
            ? `Мало абзацев (${metrics.paragraphCount}): для стабильного Band 7+ обычно требуется чёткая структура из 4–5 абзацев.`
            : `Only ${metrics.paragraphCount} paragraph(s): clear 4–5 paragraph separation strengthens progression.`
        );
      }
      if (metrics.mechanicalLinkerCount >= 4) {
        diagnosticSignals.push(
          isRu
            ? `Механические вводные слова в начале ${metrics.mechanicalLinkerCount} предложений снижают естественность связности.`
            : `${metrics.mechanicalLinkerCount} sentence-initial formal linkers create a mechanical flow.`
        );
      }
    }
    const boundaryCount = confirmedAnns.filter((a) =>
      ['Punctuation', 'Sentence Structure'].includes(a.category)
    ).length;
    if (boundaryCount > 0) {
      diagnosticSignals.push(
        isRu
          ? `Зафиксировано ${boundaryCount} сбоев границ предложений (comma splices / fragments), нарушающих плавность чтения.`
          : `${boundaryCount} sentence-boundary issue(s) (comma splices or fragments) interrupt flow.`
      );
    }
  } else if (key === 'LR') {
    if (metrics) {
      diagnosticSignals.push(
        isRu
          ? `Разнообразие слов (TTR): ${Math.round(metrics.typeTokenRatio * 100)}%, доля академической лексики: ${Math.round(metrics.academicWordRatio * 100)}%.`
          : `Lexical diversity (TTR): ${Math.round(metrics.typeTokenRatio * 100)}%, academic lexis share: ${Math.round(metrics.academicWordRatio * 100)}%.`
      );
      if (metrics.academicWordRatio < 0.03 && !(format === 'general' && taskNumber === 1)) {
        diagnosticSignals.push(
          isRu
            ? 'Низкая доля точной академической лексики: преобладает повседневный базовый словарь.'
            : 'Low proportion of precise academic vocabulary; relies mostly on everyday lexis.'
        );
      }
    }
    if (confirmedAnns.length > 0) {
      const sampleList = confirmedAnns
        .slice(0, 2)
        .map((a) => `"${a.originalPhrase}" → "${a.correction}"`)
        .join(', ');
      diagnosticSignals.push(
        isRu
          ? `Подтверждённых лексических/орфографических ошибок: ${confirmedAnns.length} (например: ${sampleList}).`
          : `${confirmedAnns.length} confirmed lexical/spelling error(s) (e.g., ${sampleList}).`
      );
    }
  } else if (key === 'GRA') {
    if (metrics) {
      diagnosticSignals.push(
        isRu
          ? `Сложные предложения: ${Math.round(metrics.complexSentenceRatio * 100)}% (пассив: ${metrics.passiveCount}, относительные придаточные: ${metrics.relativeClauseCount}, условные: ${metrics.conditionalCount}).`
          : `Complex clauses: ${Math.round(metrics.complexSentenceRatio * 100)}% (passives: ${metrics.passiveCount}, relatives: ${metrics.relativeClauseCount}, conditionals: ${metrics.conditionalCount}).`
      );
      if (metrics.passiveCount + metrics.relativeClauseCount + metrics.conditionalCount === 0) {
        diagnosticSignals.push(
          isRu
            ? 'Не зафиксировано разнообразных сложных конструкций (пассив, relative clauses, conditionals) — диапазон ограничен простыми моделями.'
            : 'Lacks varied complex structures (passives, relative clauses, conditionals), capping Grammatical Range.'
        );
      }
    }
    if (confirmedAnns.length > 0) {
      const sampleList = confirmedAnns
        .slice(0, 2)
        .map((a) => `"${a.originalPhrase}" → "${a.correction}"`)
        .join(', ');
      diagnosticSignals.push(
        isRu
          ? `Подтверждённых нарушений грамматики и пунктуации: ${confirmedAnns.length} (например: ${sampleList}).`
          : `${confirmedAnns.length} confirmed grammar/punctuation error(s) (e.g., ${sampleList}).`
      );
    }
  }

  // Merge criterion.weaknesses cleanly without duplicate phrasing
  const whyAwardedWeaknesses = Array.from(
    new Set([
      ...criterion.weaknesses.filter(Boolean),
      ...diagnosticSignals.filter(
        (sig) => !criterion.weaknesses.some((w) => w.toLowerCase().includes(sig.slice(0, 24).toLowerCase()))
      ),
    ])
  ).slice(0, 4);

  const nextBandTarget = clamped < 9 ? Math.min(9, isHalfBand ? upperInt : clamped + 0.5) : null;
  const baseNextGap =
    nextDesc && nextBandTarget !== null
      ? isRu
        ? `Для выхода на Band ${upperInt}.0 дескриптор IELTS требует: ${nextDesc.summaryRu}`
        : `To reach Band ${upperInt}.0, IELTS descriptors require: ${nextDesc.summaryEn}`
      : isRu
      ? 'Достигнут максимальный уровень Band 9 — поддерживайте стабильность.'
      : 'Top Band 9 descriptor level achieved.';
  const nextBandGap = criterion.whyNotHigherBand?.trim()
    ? `${criterion.whyNotHigherBand.trim()} ${baseNextGap}`
    : baseNextGap;

  return {
    criterionKey: key,
    awardedBand: criterion.band,
    bandTierHeadline,
    officialKeyPhrases,
    nextBandKeyPhrases,
    descriptorSummary,
    descriptorBullets,
    whyAwardedWeaknesses,
    diagnosticSignals,
    nextBandTarget,
    nextBandGap,
    actionSteps: criterion.nextBandSteps.slice(0, 2),
  };
}
