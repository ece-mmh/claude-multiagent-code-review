import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';

import { testCoverageAnalyzerPrompt } from '../prompts/test-coverage-analyzer.prompt.js';

export const testCoverageAnalyzer: AgentDefinition = {
  description:
    'Analyzes pull request changes to identify missing tests, untested functions, branches, edge cases, and opportunities to improve test coverage.',

  prompt: testCoverageAnalyzerPrompt,

  model: 'inherit',

  tools: [
    'Read',
    'Grep',
    'Glob',
    'Skill'
  ]
};