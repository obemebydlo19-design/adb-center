'use strict';

/**
 * Пресеты «деблоата» для ADB Center: отключение лишних предустановленных приложений.
 *
 * Модуль без зависимостей и без побочных эффектов — только данные (src/debloat-data.js)
 * и чистые функции сопоставления. Сами команды ADB выполняет сервер через существующий
 * /api/device/app-action (disable/uninstall/enable).
 *
 * Безопасность: в базе нет критичных системных компонентов (SystemUI, настройки, телефония,
 * лаунчер, GMS/HMS core, framework, inputmethod, security-провайдеры, HDMI-CEC и core Android TV).
 * Пункты с risky: true спорные и требуют явного согласия пользователя. Все действия обратимы:
 * отключённый пакет включается кнопкой «Включить», удалённое пользовательское приложение —
 * повторной установкой из магазина.
 *
 * Формат пакета в базе: { pkg, title, action: 'disable'|'uninstall', risky: boolean }.
 */

const { PRESETS } = require('./debloat-data');

function normalizeBrand(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function brandList(opts) {
  const raw = [];
  if (opts && opts.brand) raw.push(opts.brand);
  if (opts && opts.manufacturer) raw.push(opts.manufacturer);
  if (opts && opts.brands) raw.push(...(Array.isArray(opts.brands) ? opts.brands : [opts.brands]));
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const b = normalizeBrand(item);
    if (!b || seen.has(b)) continue;
    seen.add(b);
    out.push(b);
  }
  return out;
}

/**
 * Приводит установленные пакеты к Set строк.
 * Принимает Set, массив строк или массив объектов вида { pkg } (как от adb.packagesDetailed).
 */
function toPackageSet(installedPackages) {
  const set = new Set();
  if (!installedPackages) return set;
  const iterable =
    installedPackages instanceof Set
      ? installedPackages
      : Array.isArray(installedPackages)
        ? installedPackages
        : [];
  for (const item of iterable) {
    if (!item) continue;
    if (typeof item === 'string') {
      const pkg = item.trim().replace(/^package:/, '');
      if (pkg) set.add(pkg);
    } else if (typeof item === 'object') {
      const pkg = item.pkg || item.package || item.packageName || item.id;
      if (pkg) set.add(String(pkg).trim());
    }
  }
  return set;
}

function clonePackages(packages) {
  return packages.map((p) => ({ pkg: p.pkg, title: p.title, action: p.action, risky: !!p.risky }));
}

function clonePreset(preset) {
  return {
    id: preset.id,
    title: preset.title,
    description: preset.description,
    level: preset.level,
    brands: preset.brands.slice(),
    packages: clonePackages(preset.packages),
  };
}

/** Краткий каталог пресетов для UI: без полного списка пакетов. */
function listPresets() {
  return PRESETS.map((preset) => ({
    id: preset.id,
    title: preset.title,
    description: preset.description,
    level: preset.level,
    totalCount: preset.packages.length,
  }));
}

/** Полный пресет по id (копия, чтобы вызывающий код не мог испортить базу) или null. */
function presetDetails(id) {
  const wanted = String(id == null ? '' : id).trim();
  if (!wanted) return null;
  const preset = PRESETS.find((p) => p.id === wanted);
  return preset ? clonePreset(preset) : null;
}

/**
 * Сопоставляет пресеты с установленными пакетами.
 *
 * @param {Set<string>|string[]|Array<{pkg:string}>} installedPackages — вывод `pm list packages`
 *        или adb.packagesDetailed().apps.
 * @param {{ brand?: string, manufacturer?: string, brands?: string|string[], includeEmpty?: boolean }} [opts]
 *        brand/manufacturer/brands — отфильтровать по бренду устройства; пресеты с brands: ['all']
 *        подходят любому бренду. includeEmpty: true — вернуть и пресеты без единого установленного пакета.
 * @returns {Array<{ id, title, description, level, brands, packages, installed: Array, installedCount, totalCount }>}
 *        Пресеты в порядке объявления; installed содержит только реально установленные пакеты.
 */
function matchPresets(installedPackages, opts) {
  const options = opts || {};
  const installedSet = toPackageSet(installedPackages);
  const wantedBrands = brandList(options);
  const includeEmpty = options.includeEmpty === true;
  const matched = [];

  for (const preset of PRESETS) {
    if (wantedBrands.length) {
      const suitable = preset.brands.some((b) => {
        const brand = normalizeBrand(b);
        return brand === 'all' || wantedBrands.includes(brand);
      });
      if (!suitable) continue;
    }

    const installed = [];
    for (const p of preset.packages) {
      if (!installedSet.has(p.pkg)) continue;
      installed.push({ pkg: p.pkg, title: p.title, action: p.action, risky: !!p.risky });
    }
    if (!installed.length && !includeEmpty) continue;

    matched.push(Object.assign(clonePreset(preset), {
      installed,
      installedCount: installed.length,
      totalCount: preset.packages.length,
    }));
  }

  return matched;
}

module.exports = { PRESETS, listPresets, presetDetails, matchPresets };
