import { LeadsEngine } from "./LeadsEngine";

// zaid.agency/terminal/leads   ?status=<key>|due · ?batch=<job id> · ?lead=<place id> opens that lead · ?run=1 scrolls to the form
export default function LeadsPage({ searchParams }: { searchParams: { status?: string; batch?: string; lead?: string; run?: string } }) {
  return (
    <LeadsEngine
      initialStatus={searchParams.status}
      initialBatch={searchParams.batch}
      initialLead={searchParams.lead}
      focusRun={searchParams.run === "1"}
    />
  );
}
