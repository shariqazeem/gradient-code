/**
 * Actions Module - Professional Claude Code-style UI
 *
 * Displays structured action blocks instead of raw streaming:
 * - File operations with diffs
 * - Command execution with status
 * - Clean, compact output
 */
export type ActionType = 'read' | 'write' | 'edit' | 'execute' | 'search' | 'think' | 'complete';
export interface ActionDisplay {
    type: ActionType;
    title: string;
    path?: string;
    content?: string;
    diff?: DiffLine[];
    output?: string;
    status: 'pending' | 'running' | 'success' | 'error';
    autoApprove?: boolean;
}
export interface DiffLine {
    type: 'add' | 'remove' | 'context';
    content: string;
    lineNum?: number;
}
export declare function startThinking(): void;
export declare function updateThinking(status: string): void;
export declare function stopThinking(): void;
/**
 * Display a professional action block
 */
export declare function displayAction(action: ActionDisplay): void;
/**
 * Generate diff lines for new file creation
 */
export declare function generateNewFileDiff(content: string): DiffLine[];
/**
 * Generate diff lines for file modification
 */
export declare function generateEditDiff(oldContent: string, newContent: string): DiffLine[];
export declare function setStatusBarEnabled(enabled: boolean): void;
export declare function displayStatusBar(stats: {
    turn: number;
    tokens: number;
    cost: number;
    model: string;
}): void;
/**
 * Smart confirmation - auto-approve safe operations
 */
export declare function confirmAction(action: ActionDisplay): Promise<boolean>;
/**
 * Display a professional completion summary
 */
export declare function displayCompletionSummary(filesCreated: string[], filesModified: string[], commandsRun: number): void;
/**
 * Display agent's text response (non-code parts)
 */
export declare function displayAgentResponse(text: string): void;
