import {
  describe,
  it,
  expect,
  vi,
  beforeEach
} from 'vitest';

import { CodeReviewOrchestrator } from '../src/orchestrator.js';
import { ReviewReportSchema } from '../src/types/report-types.js';

// Mock Claude Agent SDK
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: vi.fn()
}));

// Import the mocked query function
import { query } from '@anthropic-ai/claude-agent-sdk';

const mockedQuery = vi.mocked(query);

// Valid sample report
const validReport = {
  pullRequest: {
    owner: 'udacity',
    repo: 'cd14715-simple-todo-app',
    number: 1
  },

  fileReviews: [
    {
      file: 'src/example.ts',

      codeQuality: {
        file: 'src/example.ts',
        issues: [],
        overallScore: 90,
        summary: 'Good code quality'
      },

      testCoverage: {
        file: 'src/example.ts',
        hasTests: true,
        testFiles: ['tests/example.test.ts'],
        untestedPaths: [],
        coverageEstimate: 85,
        summary: 'Good test coverage'
      },

      refactorings: {
        file: 'src/example.ts',
        suggestions: [],
        summary: 'No major refactoring required'
      }
    }
  ],

  summary: {
    totalFiles: 1,
    overallScore: 90,
    criticalIssues: 0,
    highPriorityTests: 0,
    refactoringOpportunities: 0
  },

  recommendations: [],

  metadata: {
    analyzedAt: '2026-12-04T00:00:00Z',
    duration: 1000,
    agentVersions: {
      'code-quality-analyzer': '1.0.0',
      'test-coverage-analyzer': '1.0.0',
      'refactoring-suggester': '1.0.0'
    }
  }
};

// Simulate SDK async messages
function mockSdkResult(
  structuredOutput: unknown,
  subtype: string = 'success'
) {
  mockedQuery.mockImplementation(
    (() => ({
      async *[Symbol.asyncIterator]() {
        yield {
          type: 'result',
          subtype,
          structured_output: structuredOutput
        };
      }
    })) as typeof query
  );
}

describe('CodeReviewOrchestrator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSdkResult(validReport);
  });

  describe('Configuration', () => {
    it('initializes with default options', () => {
      const orchestrator = new CodeReviewOrchestrator();

      expect(orchestrator).toBeInstanceOf(
        CodeReviewOrchestrator
      );
    });

    it('accepts custom model and maximum turns', async () => {
      const orchestrator = new CodeReviewOrchestrator({
        model: 'test-model',
        maxTurns: 10
      });

      await orchestrator.reviewPullRequest(
        'udacity',
        'cd14715-simple-todo-app',
        1
      );

      expect(mockedQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({
            model: 'test-model',
            maxTurns: 10
          })
        })
      );
    });
  });

  describe('reviewPullRequest', () => {
    it('configures GitHub MCP for pull request analysis', async () => {
      const orchestrator = new CodeReviewOrchestrator();

      await orchestrator.reviewPullRequest(
        'udacity',
        'cd14715-simple-todo-app',
        1
      );

      const configuration = mockedQuery.mock.calls[0]?.[0];

      expect(configuration?.options?.mcpServers).toHaveProperty(
        'github'
      );

      expect(configuration?.options?.allowedTools).toContain(
        'mcp__github__get_pull_request'
      );

      expect(configuration?.options?.allowedTools).toContain(
        'mcp__github__get_pull_request_files'
      );
    });

    it('registers all three specialized subagents', async () => {
      const orchestrator = new CodeReviewOrchestrator();

      await orchestrator.reviewPullRequest(
        'udacity',
        'cd14715-simple-todo-app',
        1
      );

      const configuration = mockedQuery.mock.calls[0]?.[0];

      expect(configuration?.options?.agents).toHaveProperty(
        'code-quality-analyzer'
      );

      expect(configuration?.options?.agents).toHaveProperty(
        'test-coverage-analyzer'
      );

      expect(configuration?.options?.agents).toHaveProperty(
        'refactoring-suggester'
      );

      expect(configuration?.options?.allowedTools).toContain(
        'Task'
      );
    });

    it('returns the aggregated ReviewReport', async () => {
      const orchestrator = new CodeReviewOrchestrator();

      const result = await orchestrator.reviewPullRequest(
        'udacity',
        'cd14715-simple-todo-app',
        1
      );

      expect(result.pullRequest.number).toBe(1);
      expect(result.fileReviews).toHaveLength(1);
      expect(result.summary.overallScore).toBe(90);
    });

    it('returns output matching the Zod schema', async () => {
      const orchestrator = new CodeReviewOrchestrator();

      const result = await orchestrator.reviewPullRequest(
        'udacity',
        'cd14715-simple-todo-app',
        1
      );

      expect(
        ReviewReportSchema.safeParse(result).success
      ).toBe(true);
    });

    it('rejects invalid structured output', async () => {
      mockSdkResult({
        pullRequest: {
          owner: 'udacity',
          repo: 'cd14715-simple-todo-app',
          number: 1
        }
      });

      const orchestrator = new CodeReviewOrchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'udacity',
          'cd14715-simple-todo-app',
          1
        )
      ).rejects.toThrow('Invalid review report');
    });

    it('handles unsuccessful SDK execution', async () => {
      mockSdkResult(null, 'error_max_turns');

      const orchestrator = new CodeReviewOrchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'udacity',
          'cd14715-simple-todo-app',
          1
        )
      ).rejects.toThrow('Code review failed');
    });

    it('rejects invalid pull request numbers', async () => {
      const orchestrator = new CodeReviewOrchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'udacity',
          'cd14715-simple-todo-app',
          -1
        )
      ).rejects.toThrow(
        'Pull request number must be a positive integer'
      );

      expect(mockedQuery).not.toHaveBeenCalled();
    });

    it('rejects missing repository information', async () => {
      const orchestrator = new CodeReviewOrchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          '',
          'cd14715-simple-todo-app',
          1
        )
      ).rejects.toThrow('Repository owner is required');

      expect(mockedQuery).not.toHaveBeenCalled();
    });

    it('restricts write operations', async () => {
      const orchestrator = new CodeReviewOrchestrator();

      await orchestrator.reviewPullRequest(
        'udacity',
        'cd14715-simple-todo-app',
        1
      );

      const configuration = mockedQuery.mock.calls[0]?.[0];

      expect(configuration?.options?.permissionMode).toBe(
        'dontAsk'
      );

      expect(configuration?.options?.disallowedTools).toContain(
        'Write'
      );

      expect(configuration?.options?.disallowedTools).toContain(
        'Edit'
      );

      expect(configuration?.options?.disallowedTools).toContain(
        'mcp__github__push_files'
      );
    });
  });

  describe('Integration', () => {
    it.skip('reviews a real pull request', async () => {
      // Requires live API credentials.
      // Run separately to avoid API costs in automated tests.
    });
  });
});