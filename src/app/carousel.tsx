"use client";

import { useRef, useState, type ReactNode } from "react";

type CarouselItem = {
  name: string;
  content: ReactNode;
};

export function Carousel({
  label,
  itemKind,
  items,
  status,
}: {
  label: string;
  itemKind: "místnosti" | "teploty";
  items: CarouselItem[];
  status?: ReactNode;
}) {
  const [activeItem, setActiveItem] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  function showItem(index: number) {
    const carousel = carouselRef.current;
    if (carousel) {
      carousel.scrollTo({ left: index * carousel.clientWidth });
    }
  }

  return (
    <div aria-label={label} aria-roledescription="karusel" role="region">
      <div
        className="mt-4 flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
        onScroll={(event) => {
          const carousel = event.currentTarget;
          if (carousel.clientWidth > 0) {
            setActiveItem(
              Math.max(0, Math.min(items.length - 1, Math.round(carousel.scrollLeft / carousel.clientWidth))),
            );
          }
        }}
        ref={carouselRef}
      >
        {items.map((item, index) => (
          <div
            aria-hidden={index !== activeItem}
            inert={index !== activeItem}
            className="relative w-full shrink-0 snap-start px-1"
            key={item.name}
          >
            <h3 className="text-base font-medium text-muted">{item.name}</h3>
            {item.content}
          </div>
        ))}
      </div>
      {status}
      <div aria-label={`Výběr ${itemKind}`} className="mt-3 flex justify-center" role="group">
        {items.map((item, index) => (
          <button
            aria-current={index === activeItem ? "true" : undefined}
            aria-label={`Zobrazit ${itemKind === "místnosti" ? "místnost" : "teplotu"} ${item.name} (${index + 1} z ${items.length})`}
            className="grid h-10 w-8 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            key={item.name}
            onClick={() => showItem(index)}
            type="button"
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${index === activeItem ? "bg-brand" : "bg-line"}`}
            />
          </button>
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {items[activeItem]?.name}, {activeItem + 1} z {items.length}
      </p>
    </div>
  );
}
