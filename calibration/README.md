# Калибровочный набор IELTS Writing (`calibration/`)

Этот каталог содержит эталонную коллекцию проверенных эссе с официальными баллами (`overall`, `tr_ta`, `cc`, `lr`, `gra`) и CLI-раннер `calibration/run-calibration.ts` для измерения **MAE (средней абсолютной ошибки)** и **Mean Bias (среднего смещения оценки)** модели.

## Как расширить набор до 50+ реальных эссе

1. Откройте `calibration/essays.json` (или создайте отдельный JSON-файл с такой же структурой).
2. Добавляйте реальные работы студентов и публичные калиброванные образцы IELTS Band Descriptors разных уровней (Band `4.0` – `8.5`, Academic Task 1 / GT Task 1 / Task 2):

```json
{
  "id": "essay-051",
  "title": "Краткое описание кейса",
  "task": {
    "id": "t2-custom",
    "format": "academic",
    "taskNumber": 2,
    "taskType": "Agree or Disagree",
    "title": "Topic Title",
    "promptText": "Полный текст задания IELTS..."
  },
  "text": "Полный текст ответа кандидата...",
  "official_scores": {
    "overall": 6.5,
    "tr_ta": 6.5,
    "cc": 6.5,
    "lr": 6.0,
    "gra": 6.5
  },
  "notes": "Комментарий методиста (опционально)"
}
```

## Запуск калибровки и регрессионного гейта (Этап 10)

Набор `calibration/essays.json` содержит 10 эталонных работ (Academic Task 1 bar/table, GT Task 1 letter, Academic Task 2 от Band 3.5 до Band 8.5, включая укороченные ответы и кейс prompt injection).

- Проверка на внешнем движке Gemini (использует `GEMINI_API_KEY` из `.env`):
  ```bash
  npm run calibrate
  ```
- Регрессионный гейт перед релизом (быстрый детерминированный прогон без траты токенов):
  ```bash
  npm run calibrate:check
  ```
- Выборочный прогон с порогами качества и JSON-отчётом:
  ```bash
  npm run calibrate -- --limit=10 --model=fast --max-mae=0.60 --min-within-half=0.80 --json-out=/tmp/cal.json
  npm run calibrate -- --file=calibration/my-50-essays.json
  ```

## Интерпретация метрик

- **MAE (`|predicted - official|`)**: средняя абсолютная ошибка по каждому критерию и итоговому баллу. Целевой ориентир калиброванного внешнего экзаменатора — **MAE ≤ 0.50** (для rule-based baseline в CI — `<= 1.00`).
- **Mean Bias (`predicted - official`)**: показывает систематический сдвиг — завышает (`+`) или занижает (`-`) модель баллы относительно официальной шкалы IELTS.
- **Within ±0.5 Band**: доля эссе, уложившихся в официальный допуск разброса экзаменаторов IELTS (`±0.5`).
