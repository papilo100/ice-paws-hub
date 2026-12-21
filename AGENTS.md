# Project instructions — Ice Paw's Hub

## Always sync changes to VS Code

After every change made in this project, open each file you touched in the open
VS Code window, in the same response as the work, without waiting to be asked:

```sh
code -r src/data/products.ts src/app/pages/Shop.tsx   # every file changed
```

- Use `code -r` so files reuse the existing window instead of spawning new ones.
- Include new files, not just edits.
- If you changed a file and then changed it again, one `code -r` at the end is enough.

## Working notes

- Bun is not on PATH here: run it as `"$FREEBUFF_BUN"`
  (`"$FREEBUFF_BUN" run dev`, `run typecheck`, `run build`, `test tests`).
- Dev server binds loopback: `--host 127.0.0.1`.
- Prices are in Naira (NGN) and format through `money()` in `src/app/lib/cart.tsx`.
- There is no git repository; changes stay uncommitted on disk.
- Checks for any change: `typecheck`, then `test tests`, then `build`.
