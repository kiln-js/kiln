// packages/cli/src/templates.ts
export type RenderMode = "universal" | "server" | "client";

export interface ProjectOptions {
  name: string;
  template: "minimal" | "starter" | "blog";
  defaultMode: RenderMode;
  api: boolean;
  env: boolean;
  customEntries: boolean;
  linked: boolean;
}

// Change these in one place when the npm scope or versions change.
const SCOPE = "@kiln-js";
const CLI_PACKAGE = "kiln";
const KILN_VERSION = "0.4.7-b";
const VITE_VERSION = "5.4.21";

const pkg = (name: string) => `${SCOPE}/${name}`;

// Inside the monorepo, "*" links the local workspace packages.
// Outside it, generated projects pin the published version.
const kilnDep = (linked: boolean) => (linked ? "*" : `^${KILN_VERSION}`);

const SUFFIX: Record<RenderMode, string> = { universal: "", server: ".server", client: ".client" };

function homePage(name: string, mode: RenderMode): string {
  const stateful = mode !== "server";
  return `${stateful ? 'import { useState } from "react";\n\n' : ""}export default function Home() {
${stateful ? "  const [count, setCount] = useState(0);\n" : ""}  return (
    <section>
      <kiln:title>Home · ${name}</kiln:title>
      <h1>Welcome to ${name}</h1>
      ${stateful
      ? "<button onClick={() => setCount((c) => c + 1)}>Clicked {count} times</button>"
      : "<p>Rendered on the server.</p>"}
    </section>
  );
}
`;
}

const ABOUT = (name: string) => `export default function About() {
  return (
    <section>
      <kiln:title>About · ${name}</kiln:title>
      <h1>About</h1>
      <p>Rendered on the server. No JavaScript is sent for this page.</p>
    </section>
  );
}
`;

const LAYOUT = (withBlog: boolean) => `import type { ReactNode } from "react";
import { Link } from "${pkg("client")}";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <nav>
        <Link href="/">Home</Link>{" "}
        <Link href="/about">About</Link>{" "}
        ${withBlog ? '<Link href="/blog">Blog</Link>{" "}\n        <Link href="/pricing">Pricing</Link>' : ""}
      </nav>
      <main>{children}</main>
    </>
  );
}
`;

const BLOG_INDEX = `import { Link } from "${pkg("client")}";

export default function BlogIndex() {
  return (
    <section>
      <kiln:title>Blog</kiln:title>
      <h1>Blog</h1>
      <ul>
        <li><Link href="/blog/hello">Hello world</Link></li>
        <li><Link href="/blog/kiln">Why Kiln</Link></li>
      </ul>
    </section>
  );
}
`;

const BLOG_POST = `type Post = { title: string; body: string };

export async function loader({ params }: { params: Record<string, string> }): Promise<Post> {
  return { title: "Post: " + params.slug, body: "Loaded on the server." };
}

export default function BlogPost({ data }: { data: Post }) {
  return (
    <article>
      <kiln:title>{data.title}</kiln:title>
      <h1>{data.title}</h1>
      <p>{data.body}</p>
    </article>
  );
}
`;

const PRICING = `export default function Pricing() {
  return (
    <section>
      <kiln:title>Pricing</kiln:title>
      <h1>Pricing</h1>
      <p>This page lives in the (marketing) group, so its URL is /pricing.</p>
    </section>
  );
}
`;

const HEALTH = `import type { ApiContext } from "${pkg("server")}";

export function GET(_ctx: ApiContext) {
  return Response.json({ ok: true, time: new Date().toISOString() });
}
`;

const KILN_CONFIG = (withMd: boolean) => `import { defineConfig } from "${pkg("core")}";
${withMd ? `import { md } from "${pkg("md")}";\n` : ""}
export default defineConfig({
  pagesDir: "app/pages",
  apiDir: "app/api",
  appDir: "app",
  server: { port: 3000 },
  adapter: "node",
  addons: [
${withMd ? "    md({ dir: \"app/pages\" }),\n" : ""}  ],
});
`;

const CSS = `body { font-family: system-ui, sans-serif; max-width: 640px; margin: 2rem auto; padding: 0 1rem; }
nav a { margin-right: 1rem; }
`;

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["vite/client", "bun"]
  },
  "include": ["app", ".kiln"]
}
`;

export function projectFiles(o: ProjectOptions): Record<string, string> {
  const files: Record<string, string> = {};
  const withBlog = o.template === "blog";

  const pkgJson = {
    name: o.name,
    private: true,
    type: "module",
    scripts: {
      dev: `${CLI_PACKAGE} dev`,
      build: `${CLI_PACKAGE} build`,
      start: `${CLI_PACKAGE} start`,
      routes: `${CLI_PACKAGE} routes`,
      generate: `${CLI_PACKAGE} generate`,
    },
    dependencies: {
      [pkg("client")]: kilnDep(o.linked),
      [pkg("core")]: kilnDep(o.linked),
      [pkg("server")]: kilnDep(o.linked),
      react: "^18.3.1",
      "react-dom": "^18.3.1",
      ...(withBlog ? { [pkg("md")]: kilnDep(o.linked) } : {}),
    },
    devDependencies: {
      "@types/bun": "latest",
      "@types/react": "^18.3.0",
      "@types/react-dom": "^18.3.0",
      [pkg("cli")]: kilnDep(o.linked),
      typescript: "^5.6.0",
      vite: VITE_VERSION,
    },
  };

  files["package.json"] = JSON.stringify(pkgJson, null, 2) + "\n";
  files["tsconfig.json"] = TSCONFIG;
  files["kiln.config.ts"] = KILN_CONFIG(withBlog);
  files[".gitignore"] = "node_modules\ndist\n.kiln\n.env.local\n.vercel\n";
  files["app/index.css"] = CSS;
  files["app/pages/_layout.tsx"] = LAYOUT(withBlog);
  files[`app/pages/index${SUFFIX[o.defaultMode]}.tsx`] = homePage(o.name, o.defaultMode);

  if (o.template !== "minimal") {
    files["app/pages/about.server.tsx"] = ABOUT(o.name);
  }

  if (withBlog) {
    files["app/pages/blog/index.tsx"] = BLOG_INDEX;
    files["app/pages/blog/[slug].tsx"] = BLOG_POST;
    files["app/pages/(marketing)/pricing.tsx"] = PRICING;
  }

  if (o.api) files["app/api/health.ts"] = HEALTH;

  if (o.env) {
    files[".env"] = `# Exposed to the browser through import.meta.env
KILN_PUBLIC_SITE_NAME=${o.name}
`;
  }

  if (o.customEntries) {
    files["app/client.tsx"] = `import { createClient } from "${pkg("client")}";
import "./index.css";

createClient().then((client) => client.start());
`;
    files["app/server.ts"] = `import { createAppHandler, type KilnAssets } from "${pkg("server")}";

export function createHandler(assets: KilnAssets) {
  return createAppHandler({ assets });
}
`;
  }

  return files;
}