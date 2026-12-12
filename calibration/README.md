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

## Запуск калибровки

- Проверка на внешнем движке Gemini (использует `GEMINI_API_KEY` из `.env`):
  ```bash
  npm run calibrate
  ```
- Быстрый прогон на локальном rule-based движке (без траты токенов Gemini):
  ```bash
  npm run calibrate -- --engine=internal
  ```
- Ограничить число эссе или выбрать модель/файл:
  ```bash
  npm run calibrate -- --limit=10 --model=fast
  npm run calibrate -- --file=calibration/my-50-essays.json
  ```

## Интерпретация метрик

- **MAE (`|predicted - official|`)**: средняя абсолютная ошибка по каждому критерию и итоговому баллу. Целевой ориентир калиброванного экзаменатора — **MAE ≤ 0.50**.
- **Mean Bias (`predicted - official`)**: показывает систематический сдвиг — завышает (`+`) или занижает (`-`) модель баллы относительно официальной шкалы IELTS.
- **Within ±0.5 Band**: доля эссе, уложившихся в официальный допуск разброса экзаменаторов IELTS (`±0.5`).
