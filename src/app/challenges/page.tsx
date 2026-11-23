import { firstQueryValue } from "@/app/query-param";
import { ChallengesHub } from "@/components/challenges/ChallengesHub";

export default async function ChallengesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly recap?: string | string[];
    readonly challenge?: string | string[];
  }>;
}) {
  const query = await searchParams;
  const initialRecapId = firstQueryValue(query.recap);
  const initialChallengeId = firstQueryValue(query.challenge);
  return <ChallengesHub initialRecapId={initialRecapId} initialChallengeId={initialChallengeId} />;
}
