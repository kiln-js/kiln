# @kiln-js/client

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fclient)](https://www.npmjs.com/package/@kiln-js/client)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fclient)](LICENSE)

Part of the Kiln framework.

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add @kiln-js/client
```

## Usage

```tsx
import { createClient } from "@kiln-js/client";

createClient().then((client) => client.start());
```

```tsx
import { Link } from "@kiln-js/client";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav><Link href="/">Home</Link> <Link href="/about">About</Link></nav>
      {children}
    </>
  );
}
```

## Navigation

`Link` navigates without a full reload. Modifier clicks (Ctrl, Cmd, Shift, middle button) keep the default browser behavior.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT
