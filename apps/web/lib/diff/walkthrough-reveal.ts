export type OpenFileFn = (path: string, repo?: string) => void | Promise<void>;

/** Opens the walkthrough step's file; the step card shows the explained line itself. */
export function revealFileAtLine(openFile: OpenFileFn, file: string, repo?: string): void {
  void openFile(file, repo);
}
