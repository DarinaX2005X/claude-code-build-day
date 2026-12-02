# Состояние
Plan format: 3
Phase: build
Approval: approved
Active stage: 01
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут)

## Сейчас

- Агенты строят ядро доказательства (core/), конвейер Claude и сервер (agent/, server/), бренд и кит (web/kit), ищут факты и таблицы Enron.

## Следующие шаги

- Свести core и pipeline, главный путь на одной таблице Enron к ~16:15.
- UI-строитель на ките: главная, отчёт доказательства, форма для команды, версии.
- Eval на наборе Enron, сохранённые прогоны, README, ролик (первый рендер до 18:30).

## Сервисы

Local: http://localhost:5178
Запуск: npm install && npm start (в Everyday/)

## Агенты

- research: docs/research.md
- data: data/enron/
- CORE: core/, test/core.*
- PIPE: agent/, server/, fixtures/claude/, test/pipe.*
- design lead: .vibemachina/DESIGN.md, web/kit/, web/assets/, web/fonts/
