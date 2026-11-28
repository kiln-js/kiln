import { useState } from "react";
import Particles from "../components/Particles";
import { Image } from "@kiln-js/image";

import logoDark from "../assets/logo-dark.png";

export default function Home() {
  const [count, setCount] = useState(0);
  return (
    <main className="overflow-hidden">
      <section className="bg-stone-950 w-screen h-screen relative">
        <div className="absolute w-screen h-screen opacity-50 z-10">
          <Particles />
        </div>

        <img src={logoDark} alt="Image" width={72} height={16} className="animate-kiln-logo kiln-logo absolute z-100" />


        <div id="items" className="max-w-7xl text-neutral-100 mx-auto">
          a
        </div>
      </section>
    </main>
  );
}
