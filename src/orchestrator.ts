import { query } from '@anthropic-ai/claude-agent-sdk';

import {
  ReviewReportSchema,
  ReviewReportJSONSchema
} from './types/report-types.js';

import type { ReviewReport } from './types/report-types.js';

import {
  codeQualityAnalyzer,
  testCoverageAnalyzer,
  refactoringSuggester
} from './agents/index.js';

import { orchestratorPrompt } from './prompts/index.js';

import { mcpServersConfig } from './config/mcp.config.js';

import {
  RateLimiter,
  withRateLimit
} from './utils/rate-limiter.js';

/**
 * Orchestrator configuration options
 */
export interface OrchestratorOptions {
  model?: string;
  maxTurns?: number;
  rateLimiter?: RateLimiter;
}

/**
 * Main Code Review Orchestrator
 * Coordinates subagents to analyze pull requests
 * and generate comprehensive reports.
 */
export class CodeReviewOrchestrator {
  private readonly model: string;
  private readonly maxTurns: number;
  private readonly rateLimiter: RateLimiter;

  constructor(options: OrchestratorOptions = {}) {
    this.model =
      options.model ||
      process.env.ANTHROPIC_MODEL ||
      'claude-sonnet-4-5-20250929';

    this.maxTurns = options.maxTurns ?? 50;

    this.rateLimiter =
      options.rateLimiter ?? new RateLimiter();
  }

  /**
   * Review a pull request using specialized subagents.
   *
   * @param owner - Repository owner
   * @param repo - Repository name
   * @param prNumber - Pull request number
   * @returns Complete validated review report
   */
  async reviewPullRequest(
    owner: string,
    repo: string,
    prNumber: number
  ): Promise<ReviewReport> {

    // Validate repository owner
    if (!owner || owner.trim().length === 0) {
      throw new Error('Repository owner is required');
    }

    // Validate repository name
    if (!repo || repo.trim().length === 0) {
      throw new Error('Repository name is required');
    }

    // Validate pull request number
    if (!Number.isSafeInteger(prNumber) || prNumber <= 0) {
      throw new Error(
        'Pull request number must be a positive integer'
      );
    }

    // Start Claude Agent SDK query
    return withRateLimit(this.rateLimiter, async () => {
    const reviewQuery = query({
      prompt: `
        ${orchestratorPrompt}

        Review GitHub pull request:

        Owner: ${owner}
        Repository: ${repo}
        PR Number: ${prNumber}

        Use all three specialized agents:
        1. code-quality-analyzer
        2. test-coverage-analyzer
        3. refactoring-suggester

        Return a complete ReviewReport.
      `,

      options: {
        model: this.model,
        maxTurns: this.maxTurns,
        maxBudgetUsd: 2,

        cwd: process.env.PROJECT_ROOT || process.cwd(),

        // MCP server configuration
        mcpServers: mcpServersConfig,

        // Register specialized agents
        agents: {
          'code-quality-analyzer': codeQualityAnalyzer,
          'test-coverage-analyzer': testCoverageAnalyzer,
          'refactoring-suggester': refactoringSuggester
        },

        // Built-in tools available to the orchestrator
        tools: [
          'Task',
          'Read',
          'Grep',
          'Glob',
          'Skill'
        ],

        // Automatically permitted tools
        allowedTools: [
          'Task',
          'Read',
          'Grep',
          'Glob',
          'Skill',
          'mcp__github__get_pull_request',
          'mcp__github__get_pull_request_files',
          'mcp__github__get_file_contents'
        ],

        disallowedTools: [
  'Write',
  'Edit',
  'NotebookEdit',
  'Bash',
  'mcp__github__create_or_update_file',
  'mcp__github__push_files',
  'mcp__github__create_repository',
  'mcp__github__create_issue',
  'mcp__github__create_pull_request',
  'mcp__github__create_branch',
  'mcp__github__create_pull_request_review',
  'mcp__github__merge_pull_request',
  'mcp__github__update_issue',
  'mcp__github__add_issue_comment',
  'mcp__github__update_pull_request_branch'
],

        permissionMode: 'dontAsk',

        // Structured JSON output
        outputFormat: {
          type: 'json_schema',
          schema: ReviewReportJSONSchema
        }
      }
    });

    // Process SDK responses
    let finalReport: ReviewReport | null = null;

    for await (const message of reviewQuery) {

      if (message.type === 'result') {

        // Handle unsuccessful execution
        if (message.subtype !== 'success') {
          throw new Error(
            `Code review failed: ${message.subtype}`
          );
        }

        // Extract and validate structured output
        if (message.structured_output) {

          const validation = ReviewReportSchema.safeParse(
            message.structured_output
          );

          if (!validation.success) {
            throw new Error(
              `Invalid review report: ${validation.error.message}`
            );
          }

          finalReport = validation.data;
        }
      }
    }

    // Ensure a valid report was generated
    if (!finalReport) {
      throw new Error(
        'Code review completed without a valid structured report'
      );
    }

    return finalReport;
    }, 1000);
  }
}