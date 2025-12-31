/**
 * Visual Diff Module - The Trust Layer
 *
 * Generates beautiful, colored diffs that help users understand
 * exactly what changes the agent is proposing.
 */
export interface DiffLine {
    type: 'add' | 'remove' | 'context' | 'header';
    content: string;
    oldLineNum?: number;
    newLineNum?: number;
}
export interface DiffResult {
    lines: DiffLine[];
    additions: number;
    deletions: number;
    hasChanges: boolean;
}
/**
 * Compute the diff between two strings using a simple LCS-based algorithm
 */
export declare function computeDiff(oldContent: string, newContent: string): DiffResult;
/**
 * Format diff for terminal display with beautiful colors
 */
export declare function formatDiff(diff: DiffResult, options?: {
    fileName?: string;
    contextLines?: number;
    showLineNumbers?: boolean;
}): string;
/**
 * Generate a diff for search and replace operations
 */
export declare function formatSearchReplaceDiff(filePath: string, oldContent: string, search: string, replace: string): string;
/**
 * Generate a diff for new file creation
 */
export declare function formatNewFileDiff(filePath: string, content: string): string;
/**
 * Generate a diff for file overwrite
 */
export declare function formatOverwriteDiff(filePath: string, oldContent: string, newContent: string): string;
