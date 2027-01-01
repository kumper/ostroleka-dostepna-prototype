# Ostrołęka Dostępna — Prototyp (projekt „Więcej niż możliwe”)

Prototyp webowy mapy dostępności dla osób z niepełnosprawnościami i seniorów w Ostrołęce — bez backendu (dane przechowywane w `localStorage` przeglądarki, zaprojektowane pod łatwą migrację do własnego REST API + PostgreSQL/PostGIS).

## Co zawiera prototyp?

1. **Publiczna mapa („Mapa”)** — działa na komputerach (widok dzielony: filtry/lista + mapa) i telefonach (przełącznik *Mapa* ↔ *Lista WCAG*):
   - Silnik **OpenStreetMap + Leaflet** (100% darmowy, bez kluczy API).
   - **5 prawdziwych, zweryfikowanych punktów w Ostrołęce** na start: Urząd Miasta Ostrołęki, Muzeum Kultury Kurpiowskiej, Park Wodny Aquarium, Miejska Biblioteka Publiczna, Park Miejski im. dr. W. Stańskiego.
   - Zamknięta, rozszerzalna lista **8 typów punktów** i **9 parametrów dostępności** (8 cech `Tak/Nie/Nie dotyczy` + opcjonalna szerokość przejścia w cm).
   - Przełącznik **wysokiego kontrastu** oraz wielkości czcionki (**A / A+ / A++**).
   - Formularz **„Zgłoszenie społeczności”** (nowe miejsce lub propozycja aktualizacji).

2. **Aplikacja Rejestratora („Rejestrator” — mobile-first)** dla młodzieży i seniorów w terenie:
   - Aktywacja telefonu za pomocą **unikalnego kodu QR z wydrukowanej ulotki** (`?qr=KOD`) + podpis (imię / nazwa zespołu).
   - Prosty **kreator 5-krokowy** z dużymi przyciskami dotykowymi: GPS + korekta pinezki, podstawowe dane, 9 parametrów dostępności, 0–3 zdjęcia (kompresowane lokalnie, z komunikatem RODO), podsumowanie.
   - **Tryb Offline** — zapis punktów lokalnie na telefonie i synchronizacja po powrocie zasięgu.

3. **Panel Koordynatora („Koordynator”)**:
   - **Kolejka „Do zatwierdzenia”** z porównaniem zmian (*przed → po*) przy aktualizacjach oraz indywidualną akceptacją zdjęć pod kątem RODO przed publikacją.
   - **Generator unikalnych kodów QR** z możliwością **wydruku ulotki**, podglądem liczby aktywnych urządzeń, statystyk wkładu każdego Rejestratora oraz unieważniania kodów.
   - **Historia aktualizacji** oraz przycisk przywracania 5 punktów startowych.

## Architektura docelowa (Etap 2)

Warstwa dostępu do danych jest wyodrębniona w [`js/repository.js`](./js/repository.js). W wersji produkcyjnej wystarczy podmienić implementację `localStorage` na wywołania własnego, niezależnego REST API (Node.js / Python + PostgreSQL/PostGIS + magazyn zdjęć), np. na serwerze miasta lub uczelni.

---

Realizacja prototypu: [ekreator.com.pl](https://ekreator.com.pl)
