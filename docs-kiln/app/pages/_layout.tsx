import type { ReactNode } from "react";
import { Link } from "@kiln-js/client";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <main>{children}</main>
    </>
  );
}
