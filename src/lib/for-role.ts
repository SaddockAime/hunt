/**
 * Whether an application's documents are written for a kind of role rather
 * than a posting: a set made on the Documents screen from a role line, with no
 * description pasted. Its prompts have nothing to match and no employer to
 * write for (TARGET_ROLE_RULE in src/lib/ai/tasks/prompt-parts.ts).
 */
export function forRole(application: { documentsOnly: boolean; postingText: string }): boolean {
  return application.documentsOnly && application.postingText.trim() === "";
}
