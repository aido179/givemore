const TILES = [
  {
    type: "logo" as const,
    src: "/collage/logos/concern.svg",
    className: "tile-a",
  },
  {
    type: "photo" as const,
    src: "/collage/volunteer.jpg",
    className: "tile-b",
  },
  {
    type: "logo" as const,
    src: "/collage/logos/trocaire.svg",
    className: "tile-c",
  },
  {
    type: "photo" as const,
    src: "/collage/together.jpg",
    className: "tile-d",
  },
  {
    type: "logo" as const,
    src: "/collage/logos/goal.svg",
    className: "tile-e",
  },
  {
    type: "photo" as const,
    src: "/collage/meal.jpg",
    className: "tile-f",
  },
  {
    type: "logo" as const,
    src: "/collage/logos/focus.svg",
    className: "tile-g",
  },
  {
    type: "logo" as const,
    src: "/collage/logos/barnardos.svg",
    className: "tile-h",
  },
  {
    type: "logo" as const,
    src: "/collage/logos/redcross.svg",
    className: "tile-j",
  },
];

export function HeroCollage() {
  return (
    <div className="hero-collage" aria-hidden="true">
      <div className="hero-collage-grid">
        {TILES.map((tile) => (
          <div
            key={tile.src + tile.className}
            className={"collage-tile " + tile.type + " " + tile.className}
          >
            <img src={tile.src} alt="" loading="lazy" />
          </div>
        ))}
      </div>
    </div>
  );
}
