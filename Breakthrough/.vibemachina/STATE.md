# Состояние
Plan format: 3
Phase: build
Approval: approved
Active stage: 01
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут)

## Сейчас

- Готово: движок, сервер, 4 экрана, редизайн по F001, 12 сохранённых прогонов, оценка (рой 5/7, один промпт 3/7, список 0/7, ложных тревог 0/24), README черновик, 53 теста + браузерный тест.
- Ролик: безголовый claude-api (opus, лимит $18), бриф stages/03-film.md, лог .tmp/film-agent.log, результат video/RESULT.md.

## Следующие шаги

- Проверить ролик (video/coalmine-demo.mp4), положить ссылку в README.
- Проверка запуска с чистого клона по README (через claude-api, sonnet, лимит ~$2).
- Показать сравнение с повторами (data/compare/latest.json → eval) на экране Compare.
- Финальный checkpoint до 19:15.

## Сервисы

Local: http://127.0.0.1:4317
Dashboard: http://127.0.0.1:4177/?project=Breakthrough

## Агенты

- engine (opus): server/engine, data/targets, test/engine
- ui-a (sonnet): shell, home, connect — stages/02-ui.md
- ui-b (sonnet): run board, breach detail
- ui-c (sonnet): regression, compare
