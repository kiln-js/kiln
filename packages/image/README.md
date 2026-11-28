# @kiln-js/image

[![npm](https://img.shields.io/npm/v/%40kiln-js%2Fimage)](https://www.npmjs.com/package/@kiln-js/image)
[![license](https://img.shields.io/npm/l/%40kiln-js%2Fimage)](LICENSE)

Part of the Kiln framework.

Part of [Kiln](https://github.com/kiln-js/kiln), a file-based server-side rendering framework for React and Vite.

## Install

```bash
bun add @kiln-js/image
```

## Usage

```tsx
import { Image } from "@kiln-js/image";

export default function Hero() {
  return (
    <Image src="/hero.jpg" alt="Hero" width={1200} height={600} priority />
  );
}
```

## Optimization

`Image` builds a responsive `srcSet`, reserves layout space to prevent layout shift, and supports blur placeholders.
Serve transformations with `createImageHandler`. Requires React 18 or later.

## Documentation

See the [Kiln repository](https://github.com/kiln-js/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

MIT
