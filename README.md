# Invoice Reader

Supplier invoices still get typed in by hand, and one typo can mean paying the same bill twice. This app reads invoices with AI, double-checks every number with plain code, and only sends clean ones to the accounting system. Anything odd, such as handwriting, a total that doesn't add up, an unknown supplier or a possible duplicate, waits for a person on a simple review screen.

## Demo

![A quick look at the app: a batch of invoices is read, clean ones are registered and the rest wait for review](docs/demo-preview.gif)

This preview runs at 8× speed. [Download the full demo video](https://github.com/rashed008/invoice-reader/raw/main/docs/demo.mp4) (MP4, 4 MB) to watch it at normal speed.

## Run it

You'll need Node.js 20+ and Python 3.9+.

```bash
cp .env.example .env   # add your keys, see below
npm install
npm start              # opens http://localhost:3000
```

In `.env`, add the accounting API key from the assignment and pick how invoices are read:

- **Free:** `AI_PROVIDER=openrouter` with a free OpenRouter key, and `AI_CONCURRENCY=1`
- **No key at all:** `AI_PROVIDER=demo` (hand-typed readings of the 12 samples)

## More

- [docs/SETUP.md](docs/SETUP.md): every setting, the checks, the review screen and the MCP server
- [SUBMISSION.md](SUBMISSION.md): why it was built this way, what was left out, and what it would cost in production
