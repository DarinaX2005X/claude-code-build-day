# Состояние
Plan format: 3
Phase: build
Approval: approved («делай без паузы»)
Active stage: 1 Probe + scaffold
Deadline: 2026-12-02 19:30 (резерв на сдачу 30 минут: последний коммит + запуск с чистого клона)

## Сейчас

- Продукт: Thaw — arXiv статья → живая статья с проверенными симуляциями. Контракты в PLAN.
- Пайплайн написан (server/pipeline), идёт пробный прогон на 2003.06031 (Fanelli & Piazza, SIRD).
- Сервер server/index.js написан, не проверен.

## Следующие шаги

- Разобрать пробный прогон, поправить промпты.
- Сохранённые прогоны по каталогу скаута → data/runs; eval.
- Читалка /a/<slug> и экран сборки /build/<id> — строители после кита.

## Сервисы

- Local: http://127.0.0.1:5317 (`npm start`), дашборд http://127.0.0.1:4177/?project=Delight

## Агенты

- research: docs/research.md — вернул.
- scout: data/papers/** — работает.
- design lead: DESIGN.md, web/styles, web/fonts, web/js/brand, web/kit.html, web/index.html, web/js/landing.js — работает.
