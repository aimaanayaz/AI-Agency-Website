import { ContentEngine } from "./ContentEngine";

// zaid.agency/terminal/content   ?reel=<id> opens a reel · ?run=1 scrolls to the run panel
export default function ContentPage({ searchParams }: { searchParams: { reel?: string; run?: string } }) {
  return <ContentEngine initialReel={searchParams.reel} focusRun={searchParams.run === "1"} />;
}
