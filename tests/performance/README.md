# Performance & Lighthouse Testing (`tests/performance`)

Reserved for `autocannon` API latency benchmarks and Lighthouse desktop checks per [`docs/03-quality/TESTING.md`](../../docs/03-quality/TESTING.md):

- List endpoints (`GET /api/v1/movies`, `GET /api/v1/showtimes`): target `< 200ms`
- Seat state endpoint (`GET /api/v1/showtimes/{id}/seats`): target `< 100ms`
- Frontend initial JS bundle: `<= 250 KB` gzip
- Lighthouse Desktop Performance: `>= 80`

## Running Bundle Budget Check (SCRUM-42)

```bash
npm run build
npm run perf:bundle
```

## Running Lighthouse Desktop Audit (SCRUM-42)

```bash
# Terminal 1: Start production preview (or docker compose up web)
npm --workspace=@cinema/frontend run preview -- --port 4173

# Terminal 2: Run Lighthouse desktop audit
npx lighthouse http://localhost:4173 --preset=desktop --only-categories=performance --output=json --output-path=./tests/performance/lighthouse-report.json
```
