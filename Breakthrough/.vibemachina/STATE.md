# Состояние
Plan format: 3
Phase: build
Approval: approved
Active stage: 01
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут)

## Сейчас

- 18:00 MAIN (headless, сессия d2fe4ece). README перестроен по delivery/readme.md: баннер, чипы, плеер ролика (вложение GitHub), петля, скриншоты, раздел 4 про VibeMachina и управление работой, новая схема docs/pipeline.svg. Старая версия ролика удалена из истории (force-with-lease).
- Ролик `video/coalmine-demo.mp4` (1:52, 38 МБ), README проверен с чистого клона, тесты 53/53.

## Следующие шаги

- Ждать замечаний пользователя по README и ролику.
- Финальный checkpoint до 19:10.

## Сервисы

Local: http://127.0.0.1:4317
Dashboard: http://127.0.0.1:4177/?project=Breakthrough

## Агенты

- engine (opus): server/engine, data/targets, test/engine
- ui-a (sonnet): shell, home, connect — stages/02-ui.md
- ui-b (sonnet): run board, breach detail
- ui-c (sonnet): regression, compare
