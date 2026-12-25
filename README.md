# MyDreamWedding

Start with the [V1 implementation plan](docs/IMPLEMENTATION_PLAN.md). Complete one verified phase per commit.

## Local setup

Use Node.js 22.19 or later and run `npm ci`. Copy `.env.example` to `.env.local` and fill in the server settings before using database-backed features. Use a separate development database, an HTTP or HTTPS origin for `APP_URL`, and a plain email address for `EMAIL_FROM`. Keep credentials out of Git.

Run `npm run dev` to start the app. Check changes with `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.

Database tests start a temporary single-node replica set and ignore the application database URI. Set `MONGOMS_SYSTEM_BINARY` to a local mongod executable to run offline. The tests also detect the default Windows MongoDB 6.0 installation. Otherwise the test runner downloads a MongoDB binary on first use.
