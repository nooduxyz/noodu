import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";

export default function NotFound() {
  return (
    <div className="nd-page nd-container grid justify-items-center gap-8">
      <PageHead title="Nothing here." lede="This page does not exist." />
      <Link href="/" className="nd-btn">Go to the home page</Link>
    </div>
  );
}
