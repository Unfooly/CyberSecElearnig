// Zabezpieczenie okienka „Sprawdź maila” (D-288): zwykły skrypt (nie moduł), który działa nawet wtedy, gdy moduł check.js się nie
// wczyta (stary silnik przeglądarki w Outlooku, brak Office.js, błąd sieci). Jeśli po 20 s okienko nadal nie skończyło pracy
// (check.js ustawia body[data-ready]), pokazuje komunikat zamiast wiecznego „Wczytywanie…”. ES5, tylko textContent.
(function () {
  setTimeout(function () {
    if (document.body.getAttribute('data-ready') === 'true') return;
    var loading = document.getElementById('loading');
    if (loading) loading.textContent = 'Nie udało się sprawdzić tej wiadomości w tej wersji Outlooka. Jeśli wydaje Ci się podejrzana, zgłoś ją.';
    var report = document.getElementById('report-fallback');
    if (report) report.hidden = false;
  }, 20000);
})();
