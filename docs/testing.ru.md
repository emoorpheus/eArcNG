# Тесты

Запускаются без ТВ. Перенесено из README; см. также [CONTRIBUTING.md](../CONTRIBUTING.md).

```bash
BUSYBOX=/path/to/busybox BASH32=/path/to/bash-3.2 tests/run-all.sh
NODE_PATH=/path/to/node_modules node tests/render-preview.cjs   # необязательно: PNG-превью (playwright + chromium)
```

`BUSYBOX` не должен предпочитать свои апплеты `PATH` (тесты подменяют `mount`/`umount` заглушками): подходит
статический бинарник с [busybox.net](https://busybox.net/downloads/binaries/1.35.0-x86_64-linux-musl/busybox);
`busybox-static` из Debian/Ubuntu собран с `FEATURE_PREFER_APPLETS`, и `tests/test_shell.sh` его отклонит.

* `tests/test_bridge.py`: ABI ioctl, разбор кадров, Hub, scale/offset, строгие флаги, `--probe` на фейковом ioctl,
  tap guard на фейковом `/dev/cec`, evdev, PTY-подписка `luna-send`, latest-wins, inotify; native: правила
  `setVolume`, mute ТВ/саундбара, состояние ТВ, защита от обратной связи и отказов; **прогон реальной телеметрии
  с OLED65M59LA** (в native — каждое изменение доходит до ТВ и только реальные значения; оверлей открывается в
  момент нажатия и гаснет через 1500 мс после него).
* `tests/test_shell.sh` (BusyBox ash): защита по trk501, install с приложением через фейковый `appInstallService`
  (`tests/fixtures/luna-send`: установлено, без вывода, отказ, зависание), рядом установлен eARC Volume Overlay
  (его хук и `watcher.js` выключаются, после `uninstall` включаются снова), хук, живой лог → PUBLISH, `args`,
  disable/enable/restart, SIGTERM, uninstall; `native-osd.sh` на синтетических QML: результат замен побайтно
  совпадает с выводом команд trk501, откат при сбое `surface-manager`, `no-native`, изменённая прошивка, нет QML
  (Flutter), чужой bind-mount, фоновая установка патча хуком, `ui native` end-to-end (dry-run, фейковый
  `getVolume`: счётчик ТВ 17 → 20 → 21 по нажатию, оверлей не запускается); `switch` с экрана настроек:
  `switching`, пока идёт в фоне, без параллельного запуска, причины в `switch error:`, строка `qml:`,
  `ui native` при отключённом мосте только запоминает выбор, экран настроек снова открывается после переключения
  (и после неудачного); `uninstall` удаляет приложение.
* `tests/test_installer.sh`: `check` (с пробой QML-патча), `install` с `FORCE`, `args`, `ui`, `try`, `report`
  (файл = вывод, модель, версии, status, лог, без адреса ТВ, буфер обмена), `uninstall` через заглушку ssh, в том
  числе под bash 3.2.57.
* `tests/test_ipk.py`: пакет из `backend/ipk.py`: члены `ar`, `control`, пути и права в `data.tar.gz`,
  `packageinfo.json`, одинаковые байты при каждой сборке, скрытые файлы пропускаются, `same`, `backend/` внутри.
* `tests/test_release.py`: `tools/make-release.py` во временном git-репозитории: IPK и zip — из тега, манифест
  (хеш, размер, адреса), `SHA256SUMS`, отказы (версии, тег, CHANGELOG, release notes), тестовый репозиторий
  (`--base-url`); `repo.json` совпадает; страница пакета (`docs/hb-description.html`) начинается с `<p>`, её
  картинки — файлы репозитория.
* EIM и Homebrew Channel (1.1.0): `tests/test_bridge.py` (ответ `getArcVolume`, частота опроса, `auto` / `cec` /
  `eim`, mute, то же значение после нажатия, `Unavailable`, `--probe`, лог без повторов `launch rejected`),
  `tests/test_shell.sh` (только пакет приложения: `status` предлагает «Установить» / «Обновить», `activate`,
  отключённый мост остаётся отключённым, ТВ без `cmp`, отказы), `tests/test-overlay.cjs` (кнопки и команды
  «Установить» / «Обновить», подсказки к ошибкам Homebrew Channel на EN/RU).
* `tests/test-overlay.cjs`: жизненный цикл оверлея (приём/отбрасывание, позиции, тайминги 1500/150, `kt`,
  keepalive, закрытие окна); экран настроек: статус и кнопка для каждого ответа `status`, занятость, поздние
  ответы, навигация пультом, версия внизу = версия моста; выбор индикатора: когда виден, подтверждение, команда
  `switch`, опрос во время переключения, ошибки, строка «Готово» после повторного открытия; язык: 29 локалей,
  порядок источников, ответ и отказ `settingsservice`; приложение: `appinfo.json`, значки 130/256 px, один и тот же
  id приложения везде.

CI (`.github/workflows/tests.yml`) запускает `tests/run-all.sh` с `REQUIRE_ALL=1` (пропущенный набор = провал).
