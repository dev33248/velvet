# Contributing

Thanks for wanting to help.

## Before you start

For anything bigger than a small fix, open an issue first and say what you'd like to change. It saves you building something we can't take.

## Working on it

```bash
npm install
cp .env.example .env.local
npm run dev
```

Keep `LAUNCH_MODE=off` or `dry` while you work. `dry` runs the billing clock with no real GPU, which is enough to test almost everything.

Before you open a pull request:

```bash
npx tsc --noEmit
npm test
```

## What we look for

- One change per pull request, with a short note on what it does and why.
- Anything that touches money (the ledger, top-ups, the sweep, limits) comes with a test.
- Plain words in the interface. Say what a button does, and keep error messages clear about what happened and what to do next.
- No secrets, keys or real wallet addresses in code, tests or screenshots.

## Translations

Translations live in `public/i18n/<language>.json`, keyed by the English text. If you're a native speaker and something reads stiffly, a pull request fixing it is very welcome.

## License

By contributing, you agree that your work is released under the same license as the project, the [GNU AGPL v3.0](LICENSE).
