import type { ExportFile, FileTreeNode } from "./export-types";

/** Build a tree structure from flat file paths. */
export function buildFileTree(files: ExportFile[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];

  for (const file of files) {
    const parts = file.path.split("/");
    let current = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const partialPath = parts.slice(0, i + 1).join("/");

      let node = current.find((n) => n.name === part);
      if (!node) {
        node = {
          name: part,
          path: partialPath,
          isDir: !isLast,
          children: [],
          content: isLast ? file.content : undefined,
        };
        current.push(node);
      }
      current = node.children;
    }
  }

  return sortTree(root);
}

function sortTree(nodes: FileTreeNode[]): FileTreeNode[] {
  return nodes
    .sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .map((n) => ({ ...n, children: sortTree(n.children) }));
}

/** Count how many leaf files are in the selected set. */
export function countSelectedFiles(selected: Set<string>, files: ExportFile[]): number {
  return files.filter((f) => selected.has(f.path)).length;
}

/** Get all leaf file paths under a directory node. */
export function getDescendantFilePaths(node: FileTreeNode): string[] {
  if (!node.isDir) return [node.path];
  return node.children.flatMap(getDescendantFilePaths);
}
