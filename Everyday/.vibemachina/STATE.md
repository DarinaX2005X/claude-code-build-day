# Состояние
Plan format: 3
Phase: build
Approval: approved
Active stage: 01
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут)

## Сейчас (17:00, main на claude-api, сессия d45af3f6)

- Ролик: отдельный `claude -p` (Opus, потолок $12, ключ API), бриф `.vibemachina/handoff/film-v2.md`, прогресс в `video/STATUS.txt`, лог `.vibemachina/runtime/film-run.jsonl`. Первый полный рендер к 18:10, финал к 18:50.
- Редизайн проверен скриншотами и запушен (59e942f). README с цифрами по 52 таблицам, чистый клон проверен (7fdd5ef).

## Следующие шаги

- 18:15: посмотреть первый рендер (контакт-лист), список правок.
- 18:50 до 19:10: финальный коммит `Everyday/video` и пуш.

## Сервисы

Local: http://localhost:5178
Запуск: npm install && npm start (в Everyday/)

## Агенты

- research: docs/research.md
- data: data/enron/
- CORE: core/, test/core.*
- PIPE: agent/, server/, fixtures/claude/, test/pipe.*
- design lead: .vibemachina/DESIGN.md, web/kit/, web/assets/, web/fonts/
