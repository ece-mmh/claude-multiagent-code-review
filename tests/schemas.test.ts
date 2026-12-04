import { describe, it, expect } from 'vitest';

import {
  CodeQualityResultSchema,
  TestCoverageResultSchema,
  RefactoringSuggestionSchema,
  ReviewReportSchema,
  ReviewReportJSONSchema
} from '../src/types/index.js';

const codeQuality = {
  file: 'src/example.ts',
  issues: [
    {
      line: 10,
      severity: 'high',
      category: 'security',
      description: 'Unsafe input handling',
      suggestion: 'Validate input before processing'
    }
  ],
  overallScore: 85,
  summary: 'Code quality review completed'
};

const testCoverage = {
  file: 'src/example.ts',
  hasTests: true,
  testFiles: ['tests/example.test.ts'],
  untestedPaths: [
    {
      type: 'branch',
      location: 'src/example.ts:20',
      priority: 'high',
      reasoning: 'Error branch is not tested',
      suggestedTest: 'Test invalid input and verify the error'
    }
  ],
  coverageEstimate: 75,
  summary: 'Additional tests recommended'
};

const refactoring = {
  file: 'src/example.ts',
  suggestions: [
    {
      type: 'extract-function',
      location: 'src/example.ts:30',
      impact: 'medium',
      description: 'Extract validation logic',
      before: 'if (!input) throw new Error("Invalid");',
      after: 'validateInput(input);',
      benefits: 'Improves readability and testability'
    }
  ],
  summary: 'Refactoring opportunities identified'
};

const reviewReport = {
  pullRequest: {
    owner: 'udacity',
    repo: 'cd14715-simple-todo-app',
    number: 1
  },
  fileReviews: [
    {
      file: 'src/example.ts',
      codeQuality,
      testCoverage,
      refactorings: refactoring
    }
  ],
  summary: {
    totalFiles: 1,
    overallScore: 85,
    criticalIssues: 0,
    highPriorityTests: 1,
    refactoringOpportunities: 1
  },
  recommendations: [
    {
      priority: 'high',
      category: 'security',
      description: 'Improve input validation',
      files: ['src/example.ts']
    }
  ],
  metadata: {
    analyzedAt: new Date().toISOString(),
    duration: 1000,
    agentVersions: {
      'code-quality-analyzer': '1.0.0',
      'test-coverage-analyzer': '1.0.0',
      'refactoring-suggester': '1.0.0'
    }
  }
};

describe('Code Quality Schema', () => {
  it('accepts valid data', () => {
    expect(
      CodeQualityResultSchema.safeParse(codeQuality).success
    ).toBe(true);
  });

  it('rejects invalid severity', () => {
    const invalid = {
      ...codeQuality,
      issues: [
        {
          ...codeQuality.issues[0],
          severity: 'extreme'
        }
      ]
    };

    expect(
      CodeQualityResultSchema.safeParse(invalid).success
    ).toBe(false);
  });

  it('accepts score boundaries 0 and 100', () => {
    expect(
      CodeQualityResultSchema.safeParse({
        ...codeQuality,
        overallScore: 0
      }).success
    ).toBe(true);

    expect(
      CodeQualityResultSchema.safeParse({
        ...codeQuality,
        overallScore: 100
      }).success
    ).toBe(true);
  });

  it('rejects scores outside 0 to 100', () => {
    expect(
      CodeQualityResultSchema.safeParse({
        ...codeQuality,
        overallScore: 101
      }).success
    ).toBe(false);
  });

  it('accepts an empty issues array', () => {
    expect(
      CodeQualityResultSchema.safeParse({
        ...codeQuality,
        issues: []
      }).success
    ).toBe(true);
  });
});

describe('Test Coverage Schema', () => {
  it('accepts valid data', () => {
    expect(
      TestCoverageResultSchema.safeParse(testCoverage).success
    ).toBe(true);
  });

  it('rejects invalid priority', () => {
    const invalid = {
      ...testCoverage,
      untestedPaths: [
        {
          ...testCoverage.untestedPaths[0],
          priority: 'urgent'
        }
      ]
    };

    expect(
      TestCoverageResultSchema.safeParse(invalid).success
    ).toBe(false);
  });

  it('rejects coverage above 100', () => {
    expect(
      TestCoverageResultSchema.safeParse({
        ...testCoverage,
        coverageEstimate: 110
      }).success
    ).toBe(false);
  });

  it('accepts no tests and no untested paths', () => {
    expect(
      TestCoverageResultSchema.safeParse({
        ...testCoverage,
        hasTests: false,
        testFiles: [],
        untestedPaths: [],
        coverageEstimate: 0
      }).success
    ).toBe(true);
  });
});

describe('Refactoring Schema', () => {
  it('accepts valid data', () => {
    expect(
      RefactoringSuggestionSchema.safeParse(refactoring).success
    ).toBe(true);
  });

  it('rejects invalid refactoring type', () => {
    const invalid = {
      ...refactoring,
      suggestions: [
        {
          ...refactoring.suggestions[0],
          type: 'rewrite-everything'
        }
      ]
    };

    expect(
      RefactoringSuggestionSchema.safeParse(invalid).success
    ).toBe(false);
  });

  it('accepts an empty suggestions array', () => {
    expect(
      RefactoringSuggestionSchema.safeParse({
        ...refactoring,
        suggestions: []
      }).success
    ).toBe(true);
  });
});

describe('Review Report Schema', () => {
  it('accepts a complete valid report', () => {
    expect(
      ReviewReportSchema.safeParse(reviewReport).success
    ).toBe(true);
  });

  it('rejects missing required fields', () => {
    const invalid = {
      ...reviewReport,
      summary: undefined
    };

    expect(
      ReviewReportSchema.safeParse(invalid).success
    ).toBe(false);
  });

  it('rejects invalid recommendation priority', () => {
    const invalid = {
      ...reviewReport,
      recommendations: [
        {
          ...reviewReport.recommendations[0],
          priority: 'urgent'
        }
      ]
    };

    expect(
      ReviewReportSchema.safeParse(invalid).success
    ).toBe(false);
  });

  it('accepts empty recommendations', () => {
    expect(
      ReviewReportSchema.safeParse({
        ...reviewReport,
        recommendations: []
      }).success
    ).toBe(true);
  });

  it('exports a valid JSON Schema', () => {
    expect(ReviewReportJSONSchema.type).toBe('object');

    const properties = ReviewReportJSONSchema.properties as
      Record<string, unknown>;

    expect(properties).toHaveProperty('pullRequest');
    expect(properties).toHaveProperty('fileReviews');
    expect(properties).toHaveProperty('summary');
    expect(properties).toHaveProperty('recommendations');
    expect(properties).toHaveProperty('metadata');
  });
});