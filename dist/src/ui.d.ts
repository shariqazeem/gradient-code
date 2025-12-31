/**
 * UI Module - Beautiful terminal components
 *
 * Handles:
 * - Chain of Thought display (hidden reasoning)
 * - Task Planner UI
 * - Progress indicators
 * - Rich formatting
 */
export interface ParsedResponse {
    thinking: string | null;
    content: string;
    tasks: TaskItem[] | null;
}
export interface TaskItem {
    id: number;
    description: string;
    status: 'pending' | 'in_progress' | 'completed' | 'failed';
}
/**
 * Parse the model's response to extract thinking blocks and task lists
 */
export declare function parseModelResponse(response: string): ParsedResponse;
/**
 * Show a spinner while the agent is "thinking"
 */
export declare function showThinkingIndicator(): void;
/**
 * Update the thinking indicator with a summary
 */
export declare function updateThinkingIndicator(summary: string): void;
/**
 * Stop the thinking indicator
 */
export declare function stopThinkingIndicator(showSummary?: string): void;
/**
 * Display thinking content in a collapsible format (for debug mode)
 */
export declare function displayThinkingBlock(thinking: string, collapsed?: boolean): void;
/**
 * Display a task list with visual status indicators
 */
export declare function displayTaskList(tasks: TaskItem[]): void;
/**
 * Update a specific task's status
 */
export declare function updateTaskStatus(taskId: number, status: TaskItem['status']): void;
/**
 * Redraw the task list (for live updates)
 */
export declare function redrawTaskList(): void;
/**
 * Display a rich action preview box
 */
export declare function displayActionPreview(actionType: string, title: string, content: string, metadata?: Record<string, string>): void;
/**
 * Display a summary badge
 */
export declare function displayBadge(label: string, value: string, color?: 'green' | 'yellow' | 'red' | 'blue' | 'cyan'): void;
/**
 * Display a horizontal divider
 */
export declare function displayDivider(char?: string, width?: number): void;
/**
 * Display a section header
 */
export declare function displaySectionHeader(title: string): void;
/**
 * Display an error with context for self-healing
 */
export declare function displayErrorForRetry(error: string, attempt: number, maxAttempts: number): void;
/**
 * Display final error after all retries exhausted
 */
export declare function displayFinalError(error: string): void;
