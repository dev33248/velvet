import type { Metadata } from "next";
import { Backdrop, Footer, Header } from "@/components/Site";
import { Machines } from "@/components/Machines";

export const metadata: Metadata = {
  title: "My machines | Velvet",
  description: "The GPUs you're renting on Velvet.",
};

export default function MachinesPage() {
  return (
    <>
      <Backdrop />
      <main className="wrap">
        <Header />
        <Machines />
        <Footer />
      </main>
    </>
  );
}
