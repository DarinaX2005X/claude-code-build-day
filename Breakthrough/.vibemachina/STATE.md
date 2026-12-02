# Состояние
Plan format: 3
Phase: build
Approval: approved
Active stage: 01
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут)

## Сейчас

- 17:31 новый MAIN (headless `claude-api`, сессия d2fe4ece, кредиты Console, потрачено около $10 из $25). Ход закончен, ждёт решения пользователя.
- Готово и запушено: продукт; Compare на оценке с 3 повторами (рой 5/7, один промпт 3/7, список 0/7, ложных тревог 0/24); 53 теста и браузерный тест; README проверен с чистого клона; ролик `video/coalmine-demo.mp4` (1:52, 38 МБ), рендер `videoender.cmd`.
- Ролик проверен по кадрам, аудитом движения и громкости и свежим ревьюером. Человек его в движении не смотрел и звук не слушал.

## Следующие шаги

- Пользователь смотрит ролик. Правки вносить через `claude-api --resume d2fe4ece-c632-4953-989c-6bd2c66b0aa3`.
- Новые mp4 коммитить только финальный (каждый добавляет около 38 МБ в историю).
- Финальный checkpoint до 19:10.

## Сервисы

Local: http://127.0.0.1:4317
Dashboard: http://127.0.0.1:4177/?project=Breakthrough

## Агенты

- engine (opus): server/engine, data/targets, test/engine
- ui-a (sonnet): shell, home, connect — stages/02-ui.md
- ui-b (sonnet): run board, breach detail
- ui-c (sonnet): regression, compare
