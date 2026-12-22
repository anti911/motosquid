/* ============================================================
 * turbo-boot.js  —  надстройка для лаунчера Inkjet (motosquid)
 * PS5 14.00–14.10, цепочка Kraken.
 *
 * ЧТО ЧИНИТ:
 *   Оригинальный Inkjet перебирает варианты heap-groom (payload.probeNNN)
 *   ВНУТРИ ОДНОЙ СТРАНИЦЫ, ~20 штук по 600 мс, без перезагрузки и без
 *   паузы на сборку мусора. Каждая неудачная попытка засоряет кучу, поэтому
 *   следующие пробы заходят ХУЖЕ — отсюда «срабатывает с 20-го раза, а часто
 *   вообще нет». Плюс жать кнопку приходится вручную.
 *
 * ЧТО ДЕЛАЕТ ЭТА НАДСТРОЙКА:
 *   1. Запускает взлом сама, без нажатия кнопки (руки свободны).
 *   2. Даёт каждой попытке ЧИСТУЮ кучу: если за отведённое время HEN не
 *      поднялся — перезагружает страницу (fresh heap) и пробует снова.
 *   3. Ловит успех по ЕГО ЖЕ маяку HEN (запрос .../beacon/HEN_LOAD, порт
 *      9021). Поднялся HEN — останавливается, больше не перезагружает.
 *   4. Считает попытки в sessionStorage, поэтому перезагрузки идут подряд.
 *
 * ЧЕСТНО: это НЕ делает вероятностный ядерный эксплойт «100% с первого раза».
 *   Но вместо «жми 20 раз и молись» получается «не жми ничего — само ловит
 *   за несколько авто-перезагрузок на чистой куче».
 *
 * НАСТРОЙКИ (можно трогать): ↓↓↓
 * ============================================================ */
(function () {
  'use strict';

  var SETTLE_MS          = 1200;  // пауза перед выстрелом (куча успокаивается)
  var ATTEMPT_TIMEOUT_MS = 7000;  // сколько ждать HEN до свежей перезагрузки
  var MAX_ATTEMPTS       = 40;    // сколько свежих попыток максимум
  var BEACON_HINTS       = ['/beacon/HEN_LOAD', ':9021']; // по чему узнаём «HEN поднялся»

  // ---- внутреннее ----
  var KEY = 'inkjet_turbo_try', DONE = 'inkjet_turbo_done';
  function sget(k){ try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k,v){ try { sessionStorage.setItem(k,v); } catch (e) {} }
  var tryN = parseInt(sget(KEY) || '0', 10) || 0;
  var done = sget(DONE) === '1';
  var landed = false, watch = null;

  function overlay(){
    var b = document.createElement('div');
    b.id = '__turbo';
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;'
      + 'font:600 15px/1.45 monospace;background:#000;color:#0f0;padding:9px 12px;'
      + 'text-align:center;letter-spacing:.3px';
    (document.body || document.documentElement).appendChild(b);
    return b;
  }
  var box = overlay();
  function show(t, c){ box.textContent = t; if (c) box.style.color = c; }

  if (done) { show('HEN уже загружен в этой сессии. Жать ничего не нужно. (turbo)', '#0f0'); return; }

  // ---------- детект успеха: слушаем ЕГО ЖЕ маяк HEN ----------
  function looksBeacon(u){
    u = String(u || '');
    for (var i = 0; i < BEACON_HINTS.length; i++) if (u.indexOf(BEACON_HINTS[i]) >= 0) return true;
    return false;
  }
  function landedNow(why){
    if (landed) return; landed = true;
    sset(DONE, '1');
    if (watch) clearTimeout(watch);
    show('ГОТОВО — HEN поднялся с попытки ' + (tryN + 1) + '. (' + why + ')', '#0f0');
  }
  // перехват fetch
  var of = window.fetch;
  if (of) {
    window.fetch = function (u) {
      var url = (u && u.url) ? u.url : u;
      var p = of.apply(this, arguments);
      if (looksBeacon(url)) {
        p.then(function (r) {
          if (!r || r.ok || r.type === 'opaque' || r.status === 0) landedNow('beacon');
        }).catch(function () {});
      }
      return p;
    };
  }
  // перехват XHR
  var oOpen = XMLHttpRequest.prototype.open, oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__tu = u; return oOpen.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    var x = this;
    if (looksBeacon(x.__tu)) x.addEventListener('load', function () {
      if (x.status === 0 || (x.status >= 200 && x.status < 400)) landedNow('beacon');
    });
    return oSend.apply(this, arguments);
  };

  // ---------- выстрел с чистой кучи, авто ----------
  function clickStart(){
    // 1) прямой вызов стартовой функции лаунчера, если она есть
    var names = ['inkjetStartJailbreak', 'startJailbreak', 'start', 'main'];
    for (var i = 0; i < names.length; i++) {
      if (typeof window[names[i]] === 'function') { try { window[names[i]](); return true; } catch (e) {} }
    }
    // 2) иначе — жмём саму кнопку
    var els = document.querySelectorAll('button,a,[role=button]');
    for (var j = 0; j < els.length; j++) {
      if (/jailbreak|взлом|пуск|start|go/i.test(els[j].textContent || '')) { try { els[j].click(); return true; } catch (e) {} }
    }
    return false;
  }

  function fire(){
    show('turbo: попытка ' + (tryN + 1) + '/' + MAX_ATTEMPTS + ' — выстрел по чистой куче…', '#ff0');
    var ok = clickStart();
    if (!ok) show('turbo: не нашёл кнопку старта — проверь, что скрипт подключён ПОСЛЕ лаунчера.', '#f55');
    watch = setTimeout(function () {
      if (landed) return;
      if (tryN + 1 >= MAX_ATTEMPTS) {
        show('turbo: остановился после ' + MAX_ATTEMPTS + ' попыток. Холодная перезагрузка PS5 и открой заново.', '#f55');
        return;
      }
      sset(KEY, String(tryN + 1));
      location.reload();            // ← свежая страница = чистая куча = следующая попытка
    }, ATTEMPT_TIMEOUT_MS);
  }

  // дать куче успокоиться и не выделять память в это время
  show('turbo: даю куче успокоиться…', '#ff0');
  setTimeout(fire, SETTLE_MS);
})();
