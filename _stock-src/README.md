# Cloudy Wool stock system: source

Built into `/stock` with `npm install && node build.mjs` (OUT=../stock).

- Firebase project: cloudywool-stock (Auth email/password + Firestore, Dammam).
- Security rules (who can read and write what) are kept in the Firebase console,
  Firestore > Rules, not in this public repo.
- `tools/wb2json.py` turns the Excel workbook into the app's starting data.
