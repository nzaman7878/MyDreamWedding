function initial(name: string) {
  const segments = new Intl.Segmenter("en-IN", { granularity: "grapheme" });
  return segments.segment(name.trim())[Symbol.iterator]().next().value?.segment.toUpperCase() ?? "";
}

export function Monogram({ groomName, brideName }: { groomName: string; brideName: string }) {
  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-md text-primary">
      {[false, true].map(reverse => (
        <svg key={String(reverse)} viewBox="0 0 66 40" width="60" height="38" stroke="currentColor"
          fill="none" strokeLinecap="round" strokeLinejoin="round"
          className={reverse ? "order-last -scale-x-100 text-accent" : "text-accent"}>
          <path d="M3 29Q20 38 46 13M13 31Q32 28 38 36Q21 38 13 31M26 27Q29 14 19 13Q18 21 26 27M37 21Q43 29 54 24Q49 17 37 21" />
          <path d="M46 13Q37 10 43 3Q48 4 48 8Q50 1 57 2Q58 8 53 10Q61 10 60 16Q52 21 46 13Z" />
          <circle cx="10" cy="23" r="2" fill="currentColor" />
        </svg>
      ))}
      <span className="font-editorial text-3xl font-semibold">
        {initial(groomName)} <i className="text-xl font-medium">&amp;</i> {initial(brideName)}
      </span>
    </div>
  );
}
