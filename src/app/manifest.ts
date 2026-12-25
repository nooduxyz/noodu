import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { ICON_V } from "@/lib/seo";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.description,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: `/icon.png${ICON_V}`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `/icon-512.png${ICON_V}`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `/apple-icon.png${ICON_V}`, sizes: "180x180", type: "image/png" },
    ],
  };
}
