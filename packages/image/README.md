# `@kiln-js/image`

Image optimization component and server handler for Kiln applications.

## Features

- **`<Image />` (`KilnImage`)**: Responsive `srcSet`, automatic CLS prevention, priority preloading, and instant SVG blur placeholders.
- **Format negotiation**: Negotiates `image/avif` and `image/webp` from standard `Accept` headers.
- **`createImageHandler`**: Edge/Node/Bun compatible `/__kiln/image` optimization handler with domain allowlists and immutable caching headers.
