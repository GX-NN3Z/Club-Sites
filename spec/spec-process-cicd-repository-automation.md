---
title: CI/CD Workflow Specification - Repository Automation and Cloudflare Pages Deployment
version: 1.2
date_created: 2027-01-01
last_updated: 2027-01-01
owner: DevOps Team
tags:
  [process, cicd, github-actions, automation, security, dependencies, deployment, cloudflare-pages]
---

## Workflow Overview

**Purpose**: Keep the static-site repository continuously validated, security-scanned, within its single-file deployment budget, and current with weekly dependency checks; publish reviewed changes to Cloudflare Pages; give maintainers a protected preview for every eligible pull request.
**Trigger Events**: Pushes to `main`; pull requests targeting `main`; weekly schedules; manual dispatch for on-demand verification and production redeployment from `main`.
**Target Environments**: GitHub-hosted Ubuntu runners, GitHub code scanning, GitHub dependency management, Cloudflare Pages production and preview deployments, and Cloudflare Access protected preview URLs.

## Execution Flow Diagram

```mermaid
graph TD
    A[Push to main or manual dispatch on main] --> B[CI verification]
    A --> C[CodeQL analysis]
    A --> D[Deploy production: test + build + wrangler pages deploy]
    P[Pull request targeting main] --> B
    P --> C
    P --> E[Preview deployment: build + wrangler pages deploy preview branch]
    E --> F[Update single preview comment on the PR]
    F --> G[Cloudflare Access: maintainer account or allowlisted email OTP]
    D --> H[Cloudflare Pages production deployment]
    E --> I[Cloudflare Pages preview deployment]
    W[Weekly schedule] --> B
    W --> C
    K[Dependabot pull requests] --> B
    K --> C

    style A fill:#e1f5fe
    style P fill:#e1f5fe
    style W fill:#e1f5fe
    style K fill:#e1f5fe
    style G fill:#fff3e0
    style H fill:#e8f5e8
    style I fill:#e8f5e8
```

> The preview job runs only for same-repository, non-Dependabot pull requests. Fork and Dependabot pull requests still run CI and CodeQL, but stop before the preview job so they never receive deployment secrets.

## Jobs & Dependencies

| Unit                  | Workflow     | Purpose                                                                                                                                     | Dependencies                                                                                         | Execution Context                                         |
| --------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| CI verification       | `ci.yml`     | Install the locked dependency graph, validate content and types, enforce the file-size budget, run unit tests, and produce the static build | Repository checkout and frozen dependency installation                                               | GitHub-hosted Ubuntu runner; one sequential job           |
| CodeQL analysis       | `codeql.yml` | Analyze the JavaScript/TypeScript sources and publish code-scanning results                                                                 | Repository checkout; no application build required                                                   | GitHub-hosted Ubuntu runner; least-privilege job token    |
| Dependency updates    | Dependabot   | Open weekly version-update pull requests for Node packages and GitHub Actions                                                               | Package manifests, lockfile, and workflow definitions                                                | Dependabot service                                        |
| Production deployment | `deploy.yml` | Re-run `pnpm test` and `pnpm build`, then publish `dist/` to the Cloudflare Pages production branch                                         | Merged `main` revision; repository variables and Cloudflare credentials                              | GitHub-hosted Ubuntu runner; production concurrency group |
| Pull-request preview  | `deploy.yml` | Build the pull-request head revision, publish a Cloudflare Pages preview, and create or update one preview comment on the PR                | Same-repository, non-Dependabot PR targeting `main`; repository variables and Cloudflare credentials | GitHub-hosted Ubuntu runner; per-PR concurrency group     |
| Cloudflare Access     | Cloudflare   | Gate preview URLs; maintainers use their Cloudflare account, content reviewers and PR submitters use an allowlisted email One-time PIN      | Preview deployment and Cloudflare Access policy                                                      | Cloudflare edge                                           |

## Requirements Matrix

### Functional Requirements

| ID      | Requirement                                                    | Priority | Acceptance Criteria                                                                                                                                                                                                                                                                                                                                               |
| ------- | -------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-001 | Verify every change targeting `main`                           | High     | CI runs on each push and pull request; a failing validation, test, or build fails the job                                                                                                                                                                                                                                                                         |
| REQ-002 | Verify the repository on a weekly cadence                      | High     | CI and CodeQL each run on a weekly schedule without a repository change                                                                                                                                                                                                                                                                                           |
| REQ-003 | Install the exact locked dependency graph                      | High     | CI rejects a lockfile mismatch and never resolves a different dependency set silently                                                                                                                                                                                                                                                                             |
| REQ-004 | Publish code-scanning results for JavaScript/TypeScript        | High     | CodeQL analysis runs on pushes, pull requests, and the weekly schedule and uploads findings to code scanning                                                                                                                                                                                                                                                      |
| REQ-005 | Keep Node packages and GitHub Actions current                  | High     | Dependabot checks both ecosystems weekly for version updates; minor and patch updates are grouped; at most five open version-update pull requests per ecosystem; security updates remain independent                                                                                                                                                              |
| REQ-006 | Reuse the same gates for update pull requests                  | High     | Dependabot pull requests trigger CI and CodeQL like any other change; their preview deployment is skipped because they do not receive secrets                                                                                                                                                                                                                     |
| REQ-007 | Publish production only after a reviewed change reaches `main` | High     | A push to `main`, or a manual dispatch on `main`, runs `pnpm test` and `pnpm build` and then deploys `dist/` to the Cloudflare Pages production branch through `cloudflare/wrangler-action@v4`; a failed test or build prevents the deployment                                                                                                                    |
| REQ-008 | Allow on-demand re-verification and production redeployment    | Medium   | CI and CodeQL can be started manually without a commit; the deploy workflow can be dispatched manually from `main` for a production redeployment                                                                                                                                                                                                                  |
| REQ-009 | Keep every committed file within the deployment size budget    | High     | Any staged or tracked file at or above 25 MiB is rejected; `.gitallowed` does not exempt the size limit                                                                                                                                                                                                                                                           |
| REQ-010 | Preview every eligible pull request                            | High     | Every same-repository, non-Dependabot pull request targeting `main` builds and publishes a Cloudflare Pages preview on the PR's head branch and updates one preview comment on that PR; fork and Dependabot pull requests are skipped                                                                                                                             |
| REQ-011 | Protect preview URLs without exposing production               | High     | Cloudflare Pages preview access policy is enabled; maintainers can view previews with their Cloudflare account; allowlisted content reviewers and PR submitters can view previews with email One-time PIN; production remains public; the workflow does not modify Access policies                                                                                |
| REQ-012 | Fail early on missing deployment configuration                 | High     | The deploy workflow checks that `SITE_URL`, `CF_PAGES_PROJECT`, `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN` are non-empty before building or deploying; the job fails with an explicit error when one is missing                                                                                                                                          |
| REQ-013 | Keep one preview comment per pull request                      | Medium   | The preview workflow creates or updates a single hidden-marker comment containing the preview URL, branch, commit, and access instructions; new commits update the same comment rather than adding another                                                                                                                                                        |
| REQ-014 | Keep untrusted pull requests away from credentials             | High     | Fork pull requests never run the preview job; the workflow uses `pull_request`, never `pull_request_target`; Dependabot pull requests skip the preview job; no secret is exposed to an untrusted PR                                                                                                                                                               |
| REQ-015 | Enforce the review gate outside the workflows                  | High     | `main` branch protection requires a pull request, at least one approving review, the CI `Verify site` check, up-to-date branches, dismissal of stale approvals, no force pushes or deletions, and no administrator bypass; linear history is not required because PRs use merge commits; the review gate is configured in GitHub settings, not by these workflows |
| REQ-016 | Record content-review sign-off for content PRs                 | Medium   | Content PRs (published entries/pages, club `meta.yaml`, or adding/removing a club) carry the content reviewer and conclusion in the PR template; maintainers do not merge until content review is recorded; content reviewers may have or lack GitHub accounts and write permission; a maintainer records the conclusion when the reviewer has no GitHub account  |

### Security Requirements

| ID      | Requirement                                   | Implementation Constraint                                                                                                                                                                                                                                                                                                |
| ------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-001 | Use least-privilege workflow permissions      | Default workflow token is read-only for repository contents; write permissions are limited to code-scanning upload in the CodeQL job and `pull-requests: write` in the preview job; deployment runs with `contents: read` and no deployment write permission                                                             |
| SEC-002 | Keep deployment credentials in secrets        | `CLOUDFLARE_API_TOKEN` is a repository secret with Cloudflare Pages edit permission; `CF_PAGES_PROJECT`, `CLOUDFLARE_ACCOUNT_ID`, and `SITE_URL` are non-sensitive repository variables; the built-in GitHub token handles the preview comment                                                                           |
| SEC-003 | Keep untrusted pull requests isolated         | Pull requests from forks receive read-only repository access; they skip the preview job and never run a secret-bearing step; `pull_request_target` is not used; Dependabot pull requests also skip the preview job                                                                                                       |
| SEC-004 | Restrict executable dependencies              | Workflow actions are referenced by reviewed major versions (`actions/checkout@v7`, `pnpm/action-setup@v6`, `actions/setup-node@v7`, `cloudflare/wrangler-action@v4`); Dependabot monitors GitHub Actions; wrangler uses the action default version and is not pinned separately                                          |
| SEC-005 | Prevent unnecessary credential exposure       | Guard steps test presence without printing values; CI remains read-only; the preview job only posts or updates a PR comment; the workflows do not create commits, releases, packages, or pull requests                                                                                                                   |
| SEC-006 | Keep production integrity and preview privacy | Production deploys only from `main`; branch protection prevents direct pushes and bypass; preview URLs require Cloudflare Access; the production site and custom domain remain public; the Access allowlist is maintained manually by maintainers                                                                        |
| SEC-007 | Do not weaken the content-review gate         | Content reviewers without write access cannot satisfy GitHub's required approving review; maintainers must verify the recorded content-review sign-off before approving and merging; content reviewers who have write access may have their approval counted, but maintainers still merge                                |
| SEC-008 | Treat write collaborators as trusted          | Same-repository write collaborators can change workflow and build files in a PR; the preview workflow runs the PR's workflow revision with deployment secrets, so only trusted contributors may receive write access; maintainers must review workflow and executable-file changes; fork and Dependabot PRs are excluded |
| SEC-009 | Respect public pull-request visibility        | The repository is public; PRs and comments, including the workflow preview comment, are publicly visible; emails, Access allowlists, tokens, and sensitive content stay out of PR descriptions/comments and repository files                                                                                             |

### Performance Requirements

| ID       | Metric                       | Target                                                                                                                                                                 | Measurement Method                  |
| -------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| PERF-001 | CI wall-clock duration       | At most 20 minutes on a standard hosted runner                                                                                                                         | GitHub Actions job duration         |
| PERF-002 | CodeQL wall-clock duration   | At most 30 minutes on a standard hosted runner                                                                                                                         | GitHub Actions job duration         |
| PERF-003 | Stale-run cancellation       | Newer CI or CodeQL runs for the same workflow and ref cancel older in-progress runs; preview runs cancel per PR; a newer production deployment supersedes an older one | GitHub Actions concurrency behavior |
| PERF-004 | Dependency-update noise      | At most five open Dependabot version-update pull requests per ecosystem; minor and patch updates grouped                                                               | Dependabot pull-request list        |
| PERF-005 | Weekly schedule timing       | Off the top of the hour, on Monday                                                                                                                                     | Workflow schedule definition        |
| PERF-006 | Deployment workflow duration | At most 30 minutes per production or preview job on a standard hosted runner                                                                                           | GitHub Actions job duration         |
| PERF-007 | Preview comment noise        | One preview comment per PR; subsequent commits update it instead of adding comments                                                                                    | PR comment list                     |

## Input/Output Contracts

### Inputs

```yaml
change_triggers:
  push_branch: main
  pull_request_base: main
  weekly_schedule: enabled
  manual_dispatch: enabled
deployment_triggers:
  production:
    - push:main
    - workflow_dispatch:main
  preview:
    - pull_request:main
dependency_update_scopes:
  - node_packages
  - github_actions
```

### Outputs

```yaml
ci_result: success | failure
code_scanning_results: published_alerts | analysis_failure
dependency_pull_requests: grouped_update_prs
deployment_artifact: cloudflare_pages_dist
production_deployment: cloudflare_pages_production | failed | skipped
preview_deployment: cloudflare_pages_preview | failed | skipped
preview_comment: created_or_updated | failed | skipped
```

### Secrets & Variables

| Type                | Name                    | Purpose                                                                                                   | Scope            |
| ------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------- | ---------------- |
| Built-in token      | GitHub token            | Read repository contents; upload CodeQL results; post or update the PR preview comment in the preview job | Per workflow run |
| Service identity    | Dependabot              | Open and update dependency pull requests                                                                  | Repository       |
| Repository secret   | `CLOUDFLARE_API_TOKEN`  | Authenticate Wrangler to Cloudflare Pages; grant Account → Cloudflare Pages → Edit                        | Repository       |
| Repository variable | `CLOUDFLARE_ACCOUNT_ID` | Select the Cloudflare account that owns the Pages project                                                 | Repository       |
| Repository variable | `CF_PAGES_PROJECT`      | Cloudflare Pages project name                                                                             | Repository       |
| Repository variable | `SITE_URL`              | Public production site URL injected into every build; production and preview builds use the same value    | Repository       |

## Execution Constraints

### Runtime Constraints

- **Timeout**: CI is limited to 20 minutes; CodeQL is limited to 30 minutes; each deploy job is limited to 30 minutes.
- **Concurrency**: CI and CodeQL use one active run per workflow and ref; preview deployments cancel older runs for the same PR; production deployments use a single group and a newer run supersedes an older one.
- **Resource Limits**: Standard GitHub-hosted Ubuntu runner; no self-hosted or larger-runner requirement.
- **Independent deploy verification**: The production deploy job runs its own `pnpm test` and `pnpm build`; it does not wait for the push CI run, so a failing test or build prevents publication even if no branch rule blocks the merge.

### Environmental Constraints

- **Runner Requirements**: Ubuntu Linux with Node.js 24 and pnpm 10.15.1, matching the CI workflow.
- **Network Access**: GitHub, the Node package registry, the package-manager cache endpoint, `api.cloudflare.com`, and the Cloudflare Pages/Cloudflare Access endpoints are required during installation, build, deployment, and preview viewing.
- **Permissions**: CI has repository read access only; CodeQL additionally needs to read actions and packages and to write code-scanning results; the preview job has `contents: read` and `pull-requests: write`; the production job has `contents: read`; neither deploy job has `deployments: write` and neither passes `gitHubToken` to Wrangler.
- **Repository Visibility**: The repository is public. Content reviewers and PR submitters can view and comment on PRs with a GitHub account; reviewers without a GitHub account can still view previews with an allowlisted email, and maintainers record their conclusion.
- **Repository Assumptions**:
  - Cloudflare Pages project exists with Direct Upload and production branch `main`; the project has a production domain and a preview access policy enabled.
  - `CF_PAGES_PROJECT`, `CLOUDFLARE_ACCOUNT_ID`, and `SITE_URL` repository variables and the `CLOUDFLARE_API_TOKEN` repository secret are configured; a missing value fails the deploy job before build or deployment.
  - `SITE_URL` is the production URL, has no base path, and is non-empty; an invalid protocol fails build-time URL resolution.
  - Cloudflare Access allows maintainers through their Cloudflare account and allows content reviewers and PR submitters through an email One-time PIN allowlist; the allowlist is maintained manually by maintainers and is not modified by the workflow.
  - `main` branch protection requires a PR, one approving review, the CI `Verify site` status check, branches up to date, stale-approval dismissal, no force pushes or deletions, no administrator bypass, and no linear-history requirement; CODEOWNERS is not used. Branch protection and rulesets are managed outside these workflows.
  - Content PRs follow the documented content-review process: the PR template records the content reviewer and conclusion; content reviewers may be GitHub users with or without write access, or may have no GitHub account; maintainers review technical compliance, approve formally when required, and merge.
  - Same-repository write collaborators are trusted: the preview workflow executes the PR's workflow revision with access to deployment secrets. Only grant write access to trusted contributors and review changes to workflows, `package.json`, and build scripts; forks and Dependabot PRs are excluded from the preview job.
  - `cloudflare/wrangler-action@v4` is used; Wrangler uses the action default version and is not pinned separately; Dependabot monitors the action version.
  - Deployment targets only Cloudflare Pages; GitHub Pages and other hosting targets are out of scope.

## Error Handling Strategy

| Error Type                                                    | Response                                                                                                                       | Recovery Action                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Dependency installation fails                                 | CI and the deploy job fail before validation, tests, or deployment                                                             | Correct the manifest or lockfile and push a new commit; rerun manually if the failure was transient                           |
| Content, type, test, or build failure                         | CI fails; a production deploy job fails before publishing; a preview deploy job fails before publishing                        | Fix the underlying issue, push, and let checks rerun; rerun the preview after the fix                                         |
| CodeQL analysis fails                                         | CodeQL job fails and does not publish a complete analysis                                                                      | Inspect job logs, correct the workflow or repository configuration, then rerun                                                |
| CodeQL finds new alerts                                       | Analysis succeeds and code-scanning alerts are published                                                                       | Triage in the Security view; merge blocking depends on repository rulesets                                                    |
| Dependabot pull request fails CI                              | Update pull request remains unmerged and gets no preview                                                                       | Fix compatibility in the branch or rebase/rerun after the upstream issue is addressed                                         |
| Pull request comes from a fork                                | CI and CodeQL run read-only; the preview job is skipped and no secret is exposed                                               | A maintainer reviews the change; a same-repository branch is required for a preview                                           |
| Dependabot pull request is opened                             | CI and CodeQL run; the preview job is skipped because secrets are unavailable to Dependabot-triggered workflows                | Review the update and its checks; preview it locally if needed                                                                |
| Deployment configuration is missing                           | Deploy job fails in the guard step with an explicit missing-variable or missing-secret error before build or deployment        | Set the repository variable or secret and rerun the workflow                                                                  |
| `SITE_URL` is empty or invalid                                | Guard rejects an empty value; an invalid protocol fails `resolveSiteUrl()` during build                                        | Set `SITE_URL` to the public production URL and rerun                                                                         |
| Cloudflare authentication or deployment fails                 | The deploy job fails; Cloudflare Pages keeps the previous production deployment (or the previous preview)                      | Check the API token permission, account ID, project name, and Cloudflare status; fix and rerun or redeploy from the dashboard |
| Preview comment cannot be created or updated                  | The preview deployment may still exist; the PR does not receive the link                                                       | Inspect the job log, verify the token has `pull-requests: write`, and rerun the workflow                                      |
| A viewer cannot open a preview                                | Cloudflare Access rejects the viewer                                                                                           | A maintainer adds the viewer's email to the preview Access allowlist or asks them to use a Cloudflare account                 |
| A newer production deployment supersedes an older one         | The older in-progress deploy is cancelled; Cloudflare Pages keeps the last completed deployment until the newer one finishes   | Wait for the newer run or rerun the deployment from `main`                                                                    |
| A manual production dispatch is started from a non-`main` ref | The production job is skipped                                                                                                  | Dispatch from `main` or merge the change first                                                                                |
| A preview build or preview comment is needed after a failure  | Push a new commit or rerun the failed workflow run                                                                             | Inspect the failed job and rerun after fixing the cause                                                                       |
| Production rollback is needed                                 | Use the Cloudflare Pages dashboard to roll back to a previous deployment; fix the repository and rerun the production workflow | Roll back first to restore service, then fix and redeploy                                                                     |
| A direct push reaches `main` despite the review gate          | The production job may run; branch protection and rulesets are the control that prevents this                                  | Restore the branch-protection settings and treat the deployment as an incident; review the deployed revision                  |
| A scheduled workflow is displaced by repository inactivity    | The weekly run is paused by GitHub                                                                                             | Reactivate the workflow or run it manually after the next repository change                                                   |

## Quality Gates

### Gate Definitions

| Gate                    | Criteria                                                                                                                        | Bypass Conditions                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository verification | Content/type validation, single-file size budget, unit tests, and static build all succeed on CI                                | Branch protection prohibits administrator bypass; the workflow itself does not bypass failures                                                                  |
| Code scanning           | JavaScript/TypeScript analysis completes and publishes alerts                                                                   | Merging with alerts depends on repository rulesets; the workflow does not auto-fix or suppress findings                                                         |
| Dependency update       | Updated pull request passes the same verification and code-scanning checks                                                      | Maintainers may close or defer an update pull request; no auto-merge is configured                                                                              |
| Content review          | Content PR records a content reviewer's sign-off on facts and style; maintainers perform technical review and merge             | GitHub required approval counts only reviewers with write access; a content reviewer without write access is recorded by a maintainer; no workflow-level bypass |
| Production deployment   | Only `main` triggers production; the deploy job's `pnpm test` and `pnpm build` succeed; Cloudflare Pages accepts the deployment | Branch protection prohibits administrator bypass; no workflow-level approval; a missing configuration fails closed                                              |
| Preview deployment      | The PR is same-repository and not from Dependabot; the preview build succeeds; the preview comment is updated                   | The preview is not a merge gate; fork and Dependabot PRs are skipped; Cloudflare Access gates viewers                                                           |

## Monitoring & Observability

### Key Metrics

- **Success Rate**: CI, CodeQL, production deployment, and preview deployment should complete successfully for unchanged passing revisions.
- **Execution Time**: CI at most 20 minutes; CodeQL at most 30 minutes; each deploy job at most 30 minutes.
- **Deployment Success**: Production deployments complete from `main`; preview deployments complete for eligible PRs; preview comments are created or updated.
- **Dependency Freshness**: Weekly Dependabot version-update runs; security updates are independent; at most five open version-update pull requests per ecosystem.
- **Alert Backlog**: Open code-scanning alerts reviewed through GitHub Security.
- **Preview Access Failures**: Cloudflare Access denials reported by viewers are resolved by allowlist updates.

### Alerting

| Condition                                               | Severity | Notification Target                                                                     |
| ------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------- |
| CI, CodeQL, production deployment, or preview fails     | High     | Repository watchers, PR authors, and workflow run viewers via GitHub notifications      |
| Production deployment fails or is rolled back           | High     | Repository maintainers via GitHub notifications and Cloudflare Pages deployment history |
| New code-scanning alert                                 | High     | Repository security maintainers via GitHub Security                                     |
| Weekly Dependabot check opens or updates a pull request | Medium   | Repository maintainers via GitHub notifications                                         |
| Weekly run does not occur                               | Medium   | Repository maintainers inspecting Actions schedules                                     |
| Preview viewer reports an Access denial                 | Low      | Repository maintainers; update the Cloudflare Access allowlist                          |

## Integration Points

### External Systems

| System                | Integration Type       | Data Exchange                                                                                      | SLA Requirements                                                                                                        |
| --------------------- | ---------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| GitHub Actions        | Workflow execution     | Workflow definitions, check results, logs, preview comments                                        | Weekly schedule and on-change execution                                                                                 |
| GitHub code scanning  | Security analysis      | Analysis results and alerts                                                                        | Available for push, pull request, and manual runs                                                                       |
| GitHub Dependabot     | Dependency management  | Manifests, lockfile, workflow definitions, and pull requests                                       | Weekly version-update check; at most five open version-update pull requests per ecosystem; security updates independent |
| Node package registry | Dependency source      | Package metadata and locked tarballs                                                               | Available during dependency installation                                                                                |
| Cloudflare Pages      | Static hosting         | `dist/` build output, production deployments, preview deployments, deployment history and rollback | Available for production pushes and eligible PR previews                                                                |
| Cloudflare Access     | Preview authentication | Access policies, Cloudflare account membership, email One-time PIN allowlist, Access denial logs   | Protects preview URLs only; does not gate the production domain or the `*.pages.dev` production alias                   |

### Dependent Workflows

| Workflow              | Relationship                                                                                          | Trigger Mechanism                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| CI verification       | Analyzes dependency-update pull requests and every push/PR to `main`                                  | Push, pull request, weekly schedule, or manual dispatch    |
| CodeQL analysis       | Analyzes the same revisions as CI, independently                                                      | Push, pull request, weekly schedule, or manual dispatch    |
| Dependabot            | Supplies dependency pull requests to CI and CodeQL; preview deployment is skipped                     | Weekly schedule, or security advisory                      |
| Production deployment | Publishes `main` after review; runs its own tests and build before deploying                          | Push to `main`; manual dispatch on `main`                  |
| Preview deployment    | Publishes the pull-request branch for maintainers and allowlisted reviewers                           | Pull request from a same-repository, non-Dependabot branch |
| Cloudflare Access     | Gates viewers of preview deployments                                                                  | Preview URL access                                         |
| Branch protection     | Enforces PR, approval, CI check, up-to-date branch, and no-bypass rules before a merge reaches `main` | GitHub repository settings, managed outside workflows      |

## Compliance & Governance

### Audit Requirements

- **Execution Logs**: Retained according to GitHub Actions retention settings; Cloudflare Pages deployment history is retained by Cloudflare.
- **Approval Gates**: No workflow-level approval; branch protection requires one approving review, the CI `Verify site` check, an up-to-date branch, dismissal of stale approvals, no force pushes or deletions, and no administrator bypass. Content-review sign-off for content PRs is recorded in the PR template or by a maintainer.
- **Content Review Records**: Content PRs identify the content reviewer and conclusion; content reviewers may lack GitHub accounts or write access; maintainers record the conclusion when needed and merge only after technical review.
- **Preview Access Records**: Cloudflare Access policies and allowlist changes are maintained manually by maintainers; Cloudflare Access denial logs are available in Cloudflare.
- **Change Control**: Update this specification before changing triggers, permissions, secrets, variables, schedules, deployment gates, or the preview-access model.

### Security Controls

- **Access Control**: Repository permissions govern who can edit workflows and dispatch runs; `main` branch protection limits merges; Cloudflare Access limits preview viewing.
- **Secret Management**: `CLOUDFLARE_API_TOKEN` is stored as a GitHub secret; non-sensitive configuration uses repository variables; the GitHub token is used for the preview comment; no secret is passed to forks or Dependabot PRs.
- **Deployment Permissions**: The production job runs only from `main`, with `contents: read`; preview jobs have only `pull-requests: write` beyond read access; no GitHub deployment or release permission is requested.
- **Vulnerability Scanning**: CodeQL runs on changes and weekly; Dependabot checks Node packages and GitHub Actions weekly; security advisories remain enabled through repository settings.
- **Action Supply Chain**: Actions are referenced by reviewed major versions; Dependabot monitors GitHub Actions; `cloudflare/wrangler-action@v4` installs Wrangler at the action default version.
- **Rollback**: Maintainers can roll back to a previous Cloudflare Pages deployment from the dashboard and rerun the production workflow after a fix.

## Edge Cases & Exceptions

### Scenario Matrix

| Scenario                                                     | Expected Behavior                                                                                                                  | Validation Method                                                                                                          |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A push and its pull request update occur together            | Separate workflow runs may occur; concurrency cancels stale runs on the same ref                                                   | Trigger a push and pull request and inspect run history                                                                    |
| Weekly schedule fires during a manual run                    | The newer run supersedes the older in-progress run for the same ref                                                                | Start a manual run near the schedule and inspect concurrency                                                               |
| A lockfile is inconsistent with the manifest                 | CI fails during installation before validation begins                                                                              | Change a manifest without updating the lockfile and confirm failure                                                        |
| A Dependabot update breaks tests                             | The update pull request fails CI and is not merged; preview is skipped                                                             | Simulate a failing dependency update in a pull request                                                                     |
| A pull request changes only documentation                    | CI and CodeQL still run; same-repository PRs still receive a preview; there is no path filter                                      | Open a documentation-only pull request and inspect checks and the preview comment                                          |
| A major dependency update arrives                            | Dependabot opens it separately from grouped minor/patch updates                                                                    | Inspect Dependabot pull requests after a major release                                                                     |
| A security advisory is published                             | Dependabot may open a security-update pull request outside the weekly version-update schedule                                      | Enable security updates in repository settings and inspect pull requests                                                   |
| A file at or above 25 MiB is staged                          | The local pre-commit gate rejects the commit before it is created; CI also rejects a tracked file that bypasses the gate           | Stage a sparse file at or above the limit and confirm rejection, then confirm the repository test fails for a tracked file |
| Code scanning is unavailable to the repository               | CodeQL may fail to upload results; the repository must enable code scanning or adjust the workflow                                 | Check repository security settings and workflow logs                                                                       |
| A scheduled workflow is paused after inactivity              | No weekly run occurs until the workflow is reactivated                                                                             | Inspect the Actions schedule and run history                                                                               |
| A production merge lands while another deployment is running | The newer production run cancels the older one; Cloudflare keeps the last completed deployment until the newer one finishes        | Inspect the concurrency group and Cloudflare Pages deployment history                                                      |
| A pull request comes from a fork                             | CI and CodeQL run read-only; the preview job is skipped and no preview comment is posted                                           | Open a fork PR and confirm the preview job is skipped                                                                      |
| A pull request is opened by Dependabot                       | CI and CodeQL run; the preview job is skipped; no secret is exposed                                                                | Inspect the workflow run for a Dependabot PR                                                                               |
| `SITE_URL` or Cloudflare configuration is missing            | The guard fails before build or deployment with an explicit error                                                                  | Unset one variable or secret and confirm the job fails before build                                                        |
| `SITE_URL` has an unsupported protocol                       | Build-time URL resolution fails before deployment                                                                                  | Set `SITE_URL` to an invalid protocol and confirm the build fails                                                          |
| Cloudflare API token lacks Pages edit permission             | The deploy job fails at the Cloudflare deployment step; production remains on the previous deployment                              | Use a token without Pages edit permission and confirm failure                                                              |
| Preview Access policy is disabled                            | Preview URLs are public (Cloudflare default)                                                                                       | Verify the project preview access policy setting and attempt access from a non-allowlisted viewer                          |
| An allowlisted reviewer opens the preview                    | Cloudflare Access prompts for an email or Cloudflare account login; the allowlisted email receives a One-time PIN                  | Add a test email to the allowlist and confirm preview access                                                               |
| A non-allowlisted viewer opens the preview                   | Cloudflare Access denies access; production is unaffected                                                                          | Attempt preview access without allowlisting the email                                                                      |
| A preview comment update fails                               | The preview deployment may still exist, but no updated PR link is available                                                        | Inspect the workflow log and token permissions; rerun the workflow                                                         |
| A manual production dispatch is run from a non-main ref      | The production job is skipped                                                                                                      | Dispatch from another branch and confirm the job does not run                                                              |
| A content reviewer has no GitHub account                     | The reviewer views the preview with an allowlisted email if needed; the maintainer records the content-review conclusion in the PR | Record a reviewer without a GitHub account in the PR template and confirm the maintainer records the conclusion            |
| A content reviewer has no write permission                   | The reviewer's approval does not count as a GitHub required approval; the maintainer approves formally and merges                  | Review the branch-protection required-review behavior with a read-only reviewer                                            |
| A content reviewer has write permission                      | The reviewer's approval may count as the required approval; the maintainer still performs technical review and merges              | Review with a write-access content reviewer and confirm the maintainer merges after technical review                       |
| A content PR touches code and content                        | The PR is treated as a content PR: content review is recorded and the maintainer performs technical review                         | Open a mixed PR and confirm the template marks it as a content PR                                                          |
| A production rollback is needed                              | Use the Cloudflare Pages dashboard rollback; fix the repository and rerun the production workflow                                  | Roll back a test deployment in a non-production environment or verify the dashboard path                                   |

## Validation Criteria

### Workflow Validation

- **VLD-001**: Workflow definitions pass the repository workflow linter (`actionlint`) with no workflow-expression or schema errors.
- **VLD-002**: Push, pull-request, weekly-schedule, and manual-dispatch triggers are accepted by GitHub Actions.
- **VLD-003**: Dependabot configuration parses and declares weekly checks for both Node packages and GitHub Actions.
- **VLD-004**: Workflow default permissions are read-only; CodeQL has code-scanning write permission; the preview job has `pull-requests: write`; production has `contents: read`; no job requests `deployments: write`; no workflow uses `pull_request_target`.
- **VLD-005**: A clean dependency installation followed by `pnpm check`, `pnpm test`, and `pnpm build` succeeds locally.
- **VLD-006**: Production deployment runs only for `main` pushes and manual dispatches on `main`; preview deployment runs only for same-repository, non-Dependabot pull requests; fork and Dependabot PRs skip the preview job.
- **VLD-007**: No tracked or staged file reaches 25 MiB; `.gitallowed` entries cannot exempt the size limit.
- **VLD-008**: The deploy guard fails before build or deployment when `SITE_URL`, `CF_PAGES_PROJECT`, `CLOUDFLARE_ACCOUNT_ID`, or `CLOUDFLARE_API_TOKEN` is empty; an invalid `SITE_URL` protocol fails build-time URL resolution.
- **VLD-009**: One preview comment is created per eligible PR and updated on subsequent commits; it includes the preview URL, branch, commit, and access instructions.
- **VLD-010**: `pnpm test` validates `.agents/skills` frontmatter, skill names, the main skill index, and the `AGENTS.md` entry point.
- **VLD-011**: `main` branch protection in GitHub settings matches the required review gate; this is a manual repository-setting check.
- **VLD-012**: The Cloudflare Pages project has production branch `main`, and preview access policy is enabled with the documented allowlist maintenance; this is a manual Cloudflare-setting check.

### Performance Benchmarks

- **PERF-001**: CI finishes within 20 minutes on a standard hosted runner.
- **PERF-002**: CodeQL finishes within 30 minutes on a standard hosted runner.
- **PERF-003**: Weekly schedules run on Monday and avoid the start of the hour.
- **PERF-004**: Each deploy job finishes within 30 minutes on a standard hosted runner.
- **PERF-005**: A preview workflow updates the existing PR comment rather than adding comments.

## Change Management

### Update Process

1. **Specification Update**: Modify this document first.
2. **Review & Approval**: Review the change with repository maintainers; content-review-related process changes also follow the content PR review process.
3. **Implementation**: Apply the change to the workflows, Dependabot configuration, and (when required) the Cloudflare Pages or GitHub settings.
4. **Testing**: Validate workflow syntax with `actionlint`, permissions, triggers, secret handling, and a clean local `pnpm check`/`pnpm test`/`pnpm build` run; verify preview comments in a non-production test PR when possible.
5. **Deployment**: Merge to `main` and observe the next production deployment, preview deployment, or scheduled run.

### Version History

| Version | Date       | Changes                                                                                                                                                                                                     | Author      |
| ------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1.0     | 2027-01-01 | Initial specification for CI, CodeQL, and Dependabot automation                                                                                                                                             | DevOps Team |
| 1.1     | 2027-01-01 | Add the 25 MiB single-file constraint to verification gates                                                                                                                                                 | DevOps Team |
| 1.2     | 2027-01-01 | Add Cloudflare Pages production deployment and PR preview deployments, Cloudflare Access preview protection, deployment variables/secrets, preview comments, review-gate assumptions, and skills validation | DevOps Team |

## Related Specifications

- [Repository README](../README.md)
- [Design baseline](../docs/DESIGN.md)
- [Asset guide](../docs/ASSET_GUIDE.md)
- [Maintainer guide](../docs/users/maintainer.md)
- [Content creator guide](../docs/users/content-creator.md)
- [Content reviewer guide](../docs/users/reviewer.md)
- [Deployment workflow](../.github/workflows/deploy.yml)
- [Agent entry point](../AGENTS.md)
