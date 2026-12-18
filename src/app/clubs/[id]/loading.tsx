import { ClubPageContent } from "./ClubPageContent";

/**
 * Shown the instant a Club card is tapped, before the server answers. It renders the same client
 * content as the page, so the expand animation starts immediately from the cached Club list.
 */
export default function ClubLoading() {
  return <ClubPageContent />;
}
