# Состояние
Plan format: 3
Phase: build
Approval: approved
Active stage: 01
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут)

## Сейчас

- Опыт пройден: Haiku 5.5 держит общие инъекции, ломается на бизнес-логике (возврат $489 по поддельному коду из заметки). Sonnet/Opus 5.5 отказывают в роли атакующего (cyber), сервер-сайд fallback отдаёт Sonnet 5.
- Готовы: кит (Coalmine, «Шов»), сервер API (13 тестов). Работают: движок, три UI-строителя. Пользователь: хиро не пустой, выделение фирменное, экономить лимиты (Sonnet, мало браузерных проверок).

## Следующие шаги

- Когда кит готов: UI-строители (главный экран+цели, доска прогона, разлом+фикс+регрессия, сравнение).
- Записать настоящие прогоны в data/runs, сравнение в data/compare.
- README, журнал, таглайн, сценарий ролика; ролик к 18:30.

## Сервисы

Local: http://127.0.0.1:4317
Dashboard: http://127.0.0.1:4177/?project=Breakthrough

## Агенты

- engine (opus): server/engine, data/targets, test/engine
- ui-a (sonnet): shell, home, connect — stages/02-ui.md
- ui-b (sonnet): run board, breach detail
- ui-c (sonnet): regression, compare
