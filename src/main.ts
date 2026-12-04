import * as dotenv from 'dotenv';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CodeReviewOrchestrator } from './orchestrator.js';
import { ReportGenerator } from './utils/report-generator.js';

dotenv.config();

async function main(): Promise<void> {
  // 1. Validate command-line arguments
  const [owner, repo, prStr] = process.argv.slice(2);

  if (!owner || !repo || !prStr) {
    throw new Error(
      'Usage: npm run dev -- <owner> <repo> <pr-number>'
    );
  }

  const prNumber = Number(prStr);

  if (!Number.isSafeInteger(prNumber) || prNumber <= 0) {
    throw new Error('PR number must be a positive integer');
  }

  // 2. Validate authentication
  const hasAnthropicAPI = Boolean(process.env.ANTHROPIC_API_KEY);

  const hasAWSCredentials = Boolean(
    process.env.AWS_ACCESS_KEY_ID &&
    process.env.AWS_SECRET_ACCESS_KEY &&
    process.env.AWS_REGION
  );

  if (!hasAnthropicAPI && !hasAWSCredentials) {
    throw new Error(
      'Authentication required: configure ANTHROPIC_API_KEY ' +
      'or AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION.'
    );
  }

  console.log(
    hasAnthropicAPI
      ? 'Using Anthropic API authentication'
      : 'Using AWS Bedrock authentication'
  );

  // 3. Validate model
  const model = process.env.ANTHROPIC_MODEL;

  if (!model || !model.trim()) {
    throw new Error(
      'ANTHROPIC_MODEL is required. Example: claude-sonnet-4-5-20250929'
    );
  }

  console.log(`Using Claude model: ${model}`);

  // 4. Run multi-agent review
  console.log(`Reviewing ${owner}/${repo} PR #${prNumber}...`);

  const orchestrator = new CodeReviewOrchestrator({ model });

  const report = await orchestrator.reviewPullRequest(
    owner,
    repo,
    prNumber
  );

  // 5. Generate reports
  const generator = new ReportGenerator();

  const markdown = generator.generateMarkdownReport(report);
  const html = generator.generateHTMLReport(report);
  const json = generator.generateJSONReport(report);

  // 6. Create reports directory
  const reportsDir = join(process.cwd(), 'reports');

  await mkdir(reportsDir, { recursive: true });

  // 7. Save all three formats
  const baseName = `${owner}_${repo}_${prNumber}`;

  const jsonPath = join(reportsDir, `${baseName}.json`);
  const markdownPath = join(reportsDir, `${baseName}.md`);
  const htmlPath = join(reportsDir, `${baseName}.html`);

  await Promise.all([
    writeFile(jsonPath, json, 'utf8'),
    writeFile(markdownPath, markdown, 'utf8'),
    writeFile(htmlPath, html, 'utf8')
  ]);

  console.log('Review completed successfully.');
  console.log(`JSON report: ${jsonPath}`);
  console.log(`Markdown report: ${markdownPath}`);
  console.log(`HTML report: ${htmlPath}`);
}

main().catch((error: unknown) => {
  console.error(
    'Code review failed:',
    error instanceof Error ? error.message : String(error)
  );

  process.exitCode = 1;
});