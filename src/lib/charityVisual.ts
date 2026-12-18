const LOGO_BY_NAME: Record<string, string> = {
  Barnardos: "/collage/logos/barnardos.svg",
  "Focus Ireland": "/collage/logos/focus.svg",
  Trócaire: "/collage/logos/trocaire.svg",
  Concern: "/collage/logos/concern.svg",
  GOAL: "/collage/logos/goal.svg",
  "Irish Red Cross": "/collage/logos/redcross.svg",
  Pieta: "/collage/logos/pieta.svg",
  "Saint Vincent de Paul": "/collage/logos/svp.svg",
};

const PHOTO_BY_CATEGORY: Record<string, string> = {
  "Children and families": "/collage/kids.jpg",
  "Health and medical research": "/collage/hands.jpg",
  "Poverty and homelessness": "/collage/community.jpg",
  "International humanitarian aid": "/collage/together.jpg",
  Animals: "/collage/nature.jpg",
  "Environment and climate": "/collage/nature.jpg",
  "Community support": "/collage/elder.jpg",
};

const FALLBACK_PHOTOS = [
  "/collage/volunteer.jpg",
  "/collage/meal.jpg",
  "/collage/hands.jpg",
  "/collage/community.jpg",
];

export function charityTileVisual(
  charity: { name: string; category: string; logo_url?: string | null; logoUrl?: string | null },
  index = 0,
): { src: string; kind: "logo" | "photo" } {
  const logo =
    charity.logo_url ||
    charity.logoUrl ||
    LOGO_BY_NAME[charity.name] ||
    null;
  if (logo) return { src: logo, kind: "logo" };
  const photo =
    PHOTO_BY_CATEGORY[charity.category] ||
    FALLBACK_PHOTOS[index % FALLBACK_PHOTOS.length];
  return { src: photo, kind: "photo" };
}
