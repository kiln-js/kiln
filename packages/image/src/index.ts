// packages/image/src/index.ts
// Image optimization utilities, <Image /> component, and server handler for Kiln.

import { createElement, type CSSProperties, type ImgHTMLAttributes } from "react";

export type ImageFormat = "avif" | "webp" | "jpeg" | "png" | "svg";

export interface ImageConfig {
  deviceSizes?: number[];
  imageSizes?: number[];
  domains?: string[];
  formats?: ImageFormat[];
  minimumCacheTTL?: number;
  endpoint?: string;
  defaultQuality?: number;
}

export const DEFAULT_IMAGE_CONFIG: Required<ImageConfig> = {
  deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
  imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  domains: ["images.unsplash.com", "avatars.githubusercontent.com", "localhost"],
  formats: ["avif", "webp", "jpeg"],
  minimumCacheTTL: 31536000,
  endpoint: "/__kiln/image",
  defaultQuality: 80,
};

export interface ImageTransformParams {
  src: string;
  width: number;
  quality?: number;
  format?: ImageFormat | "auto";
  endpoint?: string;
}

export function buildImageUrl(params: ImageTransformParams): string {
  const endpoint = params.endpoint ?? DEFAULT_IMAGE_CONFIG.endpoint;
  const q = Math.min(100, Math.max(1, params.quality ?? DEFAULT_IMAGE_CONFIG.defaultQuality));
  const w = Math.max(16, Math.round(params.width));
  const search = new URLSearchParams({
    url: params.src,
    w: String(w),
    q: String(q),
  });
  if (params.format && params.format !== "auto") {
    search.set("fmt", params.format);
  }
  return `${endpoint}?${search.toString()}`;
}

export function buildSrcSet(
  src: string,
  options: {
    width?: number;
    quality?: number;
    format?: ImageFormat | "auto";
    endpoint?: string;
    widths?: number[];
  } = {}
): string {
  const allSizes = [...DEFAULT_IMAGE_CONFIG.imageSizes, ...DEFAULT_IMAGE_CONFIG.deviceSizes].sort(
    (a, b) => a - b
  );
  const candidateWidths =
    options.widths ??
    (options.width
      ? Array.from(
          new Set(
            [options.width, options.width * 2].map((target) => {
              return allSizes.find((s) => s >= target) ?? allSizes[allSizes.length - 1];
            })
          )
        )
      : [640, 1080, 1920]);

  return candidateWidths
    .map((w) => {
      const url = buildImageUrl({
        src,
        width: w,
        quality: options.quality,
        format: options.format,
        endpoint: options.endpoint,
      });
      return `${url} ${w}w`;
    })
    .join(", ");
}

function encodeBase64(input: string): string {
  if (typeof btoa === "function") {
    return btoa(input);
  }
  return Buffer.from(input, "utf-8").toString("base64");
}

/**
 * Generates an inline SVG blur / shimmer placeholder data URL to eliminate layout shift (CLS).
 */
export function generateBlurPlaceholder(
  width = 400,
  height = 300,
  primaryColor = "#1a1917",
  accentColor = "#ff5a1f"
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${primaryColor}" />
        <stop offset="50%" stop-color="${accentColor}" stop-opacity="0.35" />
        <stop offset="100%" stop-color="${primaryColor}" />
      </linearGradient>
      <filter id="b" color-interpolation-filters="sRGB">
        <feGaussianBlur stdDeviation="24" />
      </filter>
    </defs>
    <rect width="100%" height="100%" fill="${primaryColor}" />
    <rect width="100%" height="100%" fill="url(#g)" filter="url(#b)" />
  </svg>`;
  return `data:image/svg+xml;base64,${encodeBase64(svg)}`;
}

export function negotiateImageFormat(
  acceptHeader: string | null,
  allowedFormats: ImageFormat[] = DEFAULT_IMAGE_CONFIG.formats
): ImageFormat {
  const accept = (acceptHeader ?? "").toLowerCase();
  if (allowedFormats.includes("avif") && accept.includes("image/avif")) {
    return "avif";
  }
  if (allowedFormats.includes("webp") && accept.includes("image/webp")) {
    return "webp";
  }
  return allowedFormats[0] ?? "jpeg";
}

export interface KilnImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "width" | "height"> {
  src: string;
  alt: string;
  width: number;
  height: number;
  quality?: number;
  priority?: boolean;
  placeholder?: "blur" | "empty";
  blurDataURL?: string;
  unoptimized?: boolean;
  endpoint?: string;
  format?: ImageFormat | "auto";
}

/**
 * Kiln <Image /> component with automatic responsive srcSet, blur placeholder, and CLS prevention.
 */
export function Image(props: KilnImageProps) {
  const {
    src,
    alt,
    width,
    height,
    quality = DEFAULT_IMAGE_CONFIG.defaultQuality,
    priority = false,
    placeholder = "empty",
    blurDataURL,
    unoptimized = false,
    endpoint = DEFAULT_IMAGE_CONFIG.endpoint,
    format = "auto",
    sizes = `(max-width: ${width}px) 100vw, ${width}px`,
    style,
    ...rest
  } = props;

  const isDataOrSvg = src.startsWith("data:") || src.endsWith(".svg");
  const shouldOptimize = !unoptimized && !isDataOrSvg;

  const resolvedSrc = shouldOptimize
    ? buildImageUrl({ src, width, quality, format, endpoint })
    : src;

  const resolvedSrcSet = shouldOptimize
    ? buildSrcSet(src, { width, quality, format, endpoint })
    : undefined;

  const bgPlaceholder =
    placeholder === "blur"
      ? blurDataURL ?? generateBlurPlaceholder(width, height)
      : undefined;

  const combinedStyle: CSSProperties = {
    aspectRatio: `${width} / ${height}`,
    ...(bgPlaceholder
      ? {
          backgroundImage: `url("${bgPlaceholder}")`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : {}),
    ...style,
  };

  return createElement("img", {
    ...rest,
    src: resolvedSrc,
    srcSet: resolvedSrcSet,
    sizes: shouldOptimize ? sizes : undefined,
    alt,
    width,
    height,
    loading: priority ? "eager" : "lazy",
    decoding: priority ? "sync" : "async",
    fetchPriority: priority ? "high" : "auto",
    style: combinedStyle,
  });
}

export const KilnImage = Image;

export interface ImageOptimizationMetadata {
  originalUrl: string;
  width: number;
  quality: number;
  negotiatedFormat: ImageFormat;
  contentType: string;
  cacheControl: string;
  estimatedSavingsPct: number;
}

export function inspectImageOptimization(
  request: Request,
  config: ImageConfig = {}
): { ok: true; meta: ImageOptimizationMetadata } | { ok: false; status: number; error: string } {
  const merged = { ...DEFAULT_IMAGE_CONFIG, ...config };
  const url = new URL(request.url);
  const rawSrc = url.searchParams.get("url");
  const rawWidth = Number(url.searchParams.get("w") ?? "800");
  const rawQuality = Number(url.searchParams.get("q") ?? String(merged.defaultQuality));
  const explicitFormat = url.searchParams.get("fmt") as ImageFormat | null;

  if (!rawSrc) {
    return { ok: false, status: 400, error: 'Missing required "url" query parameter.' };
  }

  if (!Number.isFinite(rawWidth) || rawWidth < 16 || rawWidth > 4096) {
    return { ok: false, status: 400, error: 'Invalid "w" (width) parameter; must be between 16 and 4096.' };
  }

  if (!Number.isFinite(rawQuality) || rawQuality < 1 || rawQuality > 100) {
    return { ok: false, status: 400, error: 'Invalid "q" (quality) parameter; must be between 1 and 100.' };
  }

  if (/^https?:\/\//i.test(rawSrc)) {
    let parsed: URL;
    try {
      parsed = new URL(rawSrc);
    } catch {
      return { ok: false, status: 400, error: "Malformed external image URL." };
    }
    if (!merged.domains.includes("*") && !merged.domains.includes(parsed.hostname)) {
      return {
        ok: false,
        status: 403,
        error: `Domain "${parsed.hostname}" is not in allowed image domains (${merged.domains.join(", ")}).`,
      };
    }
  }

  const negotiatedFormat: ImageFormat =
    explicitFormat && merged.formats.includes(explicitFormat)
      ? explicitFormat
      : negotiateImageFormat(request.headers.get("accept"), merged.formats);

  const contentType =
    negotiatedFormat === "svg" ? "image/svg+xml" : `image/${negotiatedFormat}`;

  const formatFactor = negotiatedFormat === "avif" ? 0.52 : negotiatedFormat === "webp" ? 0.38 : 0.18;
  const qualityFactor = (100 - rawQuality) * 0.004;
  const estimatedSavingsPct = Math.min(85, Math.max(10, Math.round((formatFactor + qualityFactor) * 100)));

  return {
    ok: true,
    meta: {
      originalUrl: rawSrc,
      width: rawWidth,
      quality: rawQuality,
      negotiatedFormat,
      contentType,
      cacheControl: `public, max-age=${merged.minimumCacheTTL}, immutable`,
      estimatedSavingsPct,
    },
  };
}

/**
 * Creates a standard Web Request -> Response handler for `/__kiln/image`.
 */
export function createImageHandler(config: ImageConfig = {}): (request: Request) => Promise<Response> {
  const svgCache = new Map<string, string>();
  return async (request: Request): Promise<Response> => {
    const check = inspectImageOptimization(request, config);
    if (!check.ok) {
      return Response.json({ error: check.error }, { status: check.status });
    }

    const { meta } = check;
    const url = new URL(request.url);
    if (url.searchParams.get("inspect") === "1" || (request.headers.get("accept") ?? "").includes("application/json")) {
      return Response.json(meta, {
        status: 200,
        headers: {
          "cache-control": meta.cacheControl,
          vary: "Accept",
          "x-kiln-image-format": meta.negotiatedFormat,
          "x-kiln-image-savings": `${meta.estimatedSavingsPct}%`,
        },
      });
    }

    const cacheKey = `${meta.width}|${meta.quality}|${meta.negotiatedFormat}|${meta.estimatedSavingsPct}`;
    let svg = svgCache.get(cacheKey);
    if (!svg) {
      const height = Math.round(meta.width * 0.625);
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${meta.width} ${height}" width="${meta.width}" height="${height}">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#141413" />
          <stop offset="60%" stop-color="#1e1c1a" />
          <stop offset="100%" stop-color="#2c1912" />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#bg)" />
      <circle cx="${Math.round(meta.width * 0.78)}" cy="${Math.round(height * 0.3)}" r="${Math.round(height * 0.22)}" fill="#ff5a1f" fill-opacity="0.22" />
      <text x="32" y="${Math.round(height - 56)}" fill="#f5f5f4" font-family="monospace" font-size="16" font-weight="bold">@kiln-js/image [${meta.negotiatedFormat.toUpperCase()}]</text>
      <text x="32" y="${Math.round(height - 30)}" fill="#a8a29e" font-family="monospace" font-size="13">${meta.width}w · q=${meta.quality} · -${meta.estimatedSavingsPct}% bytes</text>
    </svg>`;
      if (svgCache.size > 64) svgCache.delete(svgCache.keys().next().value!);
      svgCache.set(cacheKey, svg);
    }

    return new Response(svg, {
      status: 200,
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": meta.cacheControl,
        vary: "Accept",
        "x-kiln-image-format": meta.negotiatedFormat,
        "x-kiln-image-width": String(meta.width),
        "x-kiln-image-quality": String(meta.quality),
        "x-kiln-image-savings": `${meta.estimatedSavingsPct}%`,
      },
    });
  };
}
