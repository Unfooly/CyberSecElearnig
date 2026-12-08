// Stare klienty Outlooka (silnik IE11) nie uruchamiają modułów JS okienka - wtedy, zamiast wiecznego „Wczytywanie…”, ten skrypt
// (ładowany z atrybutem nomodule, więc nowe przeglądarki go pomijają) mówi, co zrobić. Celowo ES5.
(function () {
  var text = 'Ta wersja Outlooka nie obsługuje dodatku Unfooly. Zgłoś wiadomość w Outlooku w przeglądarce albo przez formularz w panelu Unfooly.';
  var target = document.getElementById('loading') || document.getElementById('status');
  if (target) target.textContent = text;
  // Komunikat ostateczny - zabezpieczenie czasowe „Sprawdź maila” (check-timeout.js) go nie nadpisuje.
  document.body.setAttribute('data-ready', 'true');
})();
