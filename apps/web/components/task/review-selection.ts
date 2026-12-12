"use client";
import type { ReviewItemSummary } from "@/lib/plugins/types";

export function reviewItemId(
  review: Pick<
    ReviewItemSummary,
    "providerId" | "connectionScope" | "repositoryId" | "changeRequestNumber"
  >,
): string {
  return [
    review.providerId,
    review.connectionScope,
    review.repositoryId,
    String(review.changeRequestNumber),
  ]
    .map(encodeURIComponent)
    .join(":");
}

/**
 * A provider owns the ordering of its reviews, so its first item remains the
 * default when it is the only provider present. Mixed-provider results require
 * an explicit choice so a newly registered provider cannot be hidden behind a
 * built-in result.
 */
export function selectReviewItem(
  reviews: readonly ReviewItemSummary[],
  selectedReviewId: string | null,
): ReviewItemSummary | null {
  if (selectedReviewId) {
    const selected = reviews.find((review) => reviewItemId(review) === selectedReviewId);
    if (selected) return selected;
  }
  const primary = reviews[0];
  if (primary && reviews.every((review) => review.providerId === primary.providerId)) {
    return primary;
  }
  return null;
}
