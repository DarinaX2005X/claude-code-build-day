# Состояние
Plan format: 3
Phase: build
Approval: approved («делай без паузы»)
Active stage: 4 Strengthen
Deadline: 2026-12-02 19:30 (резерв 30 минут: чистый клон + последний коммит с 19:00)

## Сейчас

- Главный путь работает: лендинг (живое хиро + фон), читалка /a/<slug>, сборка /build/<id> и ?replay=<slug>, песочница srcdoc.
- Eval 8 статей: 8/14 reproduced, 2 partial, 4 failed; one prompt 4/14. data/eval.json, data/baseline.json.
- Тесты: npm test 14, test:e2e 14 (desktop + phone).
- README почти готов; video агент делает ролик (первый рендер к 18:20).

## Следующие шаги

- Принять ролик, положить в README ссылку.
- Проверка запуска с чистого клона по README к 19:00.
- Таглайн и теги в docs/submission.md показать пользователю.

## Сервисы

- Local: http://127.0.0.1:5317 (`npm start`), дашборд http://127.0.0.1:4177/?project=Delight

## Агенты

- video: Delight/video/** — работает.
