import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';

import { refactoringSuggesterPrompt } from '../prompts/refactoring-suggester.prompt.js';

export const refactoringSuggester: AgentDefinition = {
  description:
    'Analyzes pull request code to identify refactoring opportunities, including code simplification, function extraction, modernization, design patterns, and maintainability improvements.',

  prompt: refactoringSuggesterPrompt,

  model: 'inherit',

  tools: [
    'Read',
    'Grep',
    'Glob',
    'Skill'
  ]
};