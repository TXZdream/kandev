export const retiredWorkbenchPreferences = new Set([
  "agent_tab_close_behavior",
  "changes_panel_layout",
  "saved_layouts",
  "review_auto_mark_on_scroll",
  "lsp_auto_start_languages",
  "lsp_status_location",
  "markdown_preview_by_default",
  "terminal_link_behavior",
]);

export type SettingsContractDomain = {
  resource_type: string;
  fields: Array<{
    field_path: string;
    support: string;
    writable?: boolean;
    exception_reason?: string;
    recovery?: string;
  }>;
};

function matchesMutableFieldContract(
  resourceType: string,
  field: SettingsContractDomain["fields"][number],
): boolean {
  if (resourceType === "user_settings" && retiredWorkbenchPreferences.has(field.field_path)) {
    return (
      field.support === "exception" &&
      !field.writable &&
      Boolean(field.exception_reason?.trim() && field.recovery?.trim())
    );
  }
  return field.support === "supported" && field.writable === true;
}

export function validateMutableFieldParity(
  actualFields: Record<string, string[]>,
  domains: SettingsContractDomain[],
): string[] {
  const errors: string[] = [];
  for (const [resourceType, fields] of Object.entries(actualFields)) {
    const domain = domains.find((candidate) => candidate.resource_type === resourceType);
    if (!domain) {
      errors.push(`${resourceType}: mutable DTO has no catalog domain`);
      continue;
    }
    const catalogFields = new Set(
      domain.fields
        .filter((field) => matchesMutableFieldContract(resourceType, field))
        .map((field) => field.field_path),
    );
    for (const fieldPath of fields) {
      if (!catalogFields.has(fieldPath)) {
        errors.push(`${resourceType}.${fieldPath}: mutable DTO field is missing from catalog`);
      }
    }
    for (const fieldPath of catalogFields) {
      if (!fields.includes(fieldPath)) {
        errors.push(`${resourceType}.${fieldPath}: catalog field is missing from mutable DTO`);
      }
    }
  }
  return errors;
}
