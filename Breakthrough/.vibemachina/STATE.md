# Состояние
Plan format: 3
Phase: build
Approval: approved
Active stage: 01
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут)

## Сейчас

- 16:32 новый MAIN: headless `claude-api` (сессия d2fe4ece, Opus, кредиты Console, потолок $25). Подписка до 19:20 исчерпана.
- Готово: движок, сервер, 4 экрана, редизайн по F001, Compare показывает оценку с 3 повторами (рой 5/7, один промпт 3/7, список 0/7, ложных тревог 0/24), 53 теста и браузерный тест.
- Ролик: первый полный рендер в video/coalmine-demo.mp4 (17:10, 34 МБ). Идёт финальный рендер с доработанным движением. Чистый клон по README проверен: 53/53 тестов, ноль ошибок в консоли; уточнён шаг с кнопкой Apply fix.

## Следующие шаги

- Аудит ролика (motion_audit), исправления, финальный рендер со звуком в `video/coalmine-demo.mp4`, `video/render.cmd`.
- Проверка запуска с чистого клона по README (сабагент Sonnet).
- Скриншот и ссылка на ролик в README, раздел журнала про claude-api.
- Финальный checkpoint до 19:10.

## Сервисы

Local: http://127.0.0.1:4317
Dashboard: http://127.0.0.1:4177/?project=Breakthrough

## Агенты

- engine (opus): server/engine, data/targets, test/engine
- ui-a (sonnet): shell, home, connect — stages/02-ui.md
- ui-b (sonnet): run board, breach detail
- ui-c (sonnet): regression, compare
