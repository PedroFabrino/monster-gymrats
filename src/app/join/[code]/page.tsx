import { JoinScreen } from "@/components/onboarding/JoinScreen";
import { firstQueryValue } from "@/app/query-param";

export default async function JoinPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly code: string }>;
  readonly searchParams: Promise<{ readonly step?: string | string[] }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const step = firstQueryValue(query.step);
  return <JoinScreen code={code} initialStep={step === "flair" ? "flair" : "invite"} />;
}
