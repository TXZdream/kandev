type DraftSource = { draft?: boolean; detailed_merge_status?: string };

const DRAFT_MERGE_STATUS = "draft_status";

/** A draft is the `draft` flag or GitLab's `draft_status` merge status; it beats every other status. */
export function isMRDraft(mr: DraftSource): boolean {
  return mr.draft === true || mr.detailed_merge_status === DRAFT_MERGE_STATUS;
}
