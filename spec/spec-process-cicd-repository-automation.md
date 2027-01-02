---
title: CI/CD Workflow Specification - Repository Automation and Cloudflare Pages Git Deployment
version: 1.4
date_created: 2027-01-01
last_updated: 2027-01-02
owner: DevOps Team
tags:
  [process, cicd, github-actions, automation, security, dependencies, deployment, cloudflare-pages]
---

## Workflow Overview

**Purpose**: Keep the static-site repository continuously validated, security-scanned, within its single-file deployment budget, and current with weekly dependency checks; publish reviewed changes to Cloudflare Pages through the Cloudflare GitHub App integration; make the repository ready for protected previews where Cloudflare Pages provides them.
**Trigger Events**: Pushes to `main`; pull requests targeting `main`; weekly schedules; manual dispatch for CI and CodeQL.
**Target Environments**: GitHub-hosted Ubuntu runners, GitHub code scanning, GitHub dependency management, Cloudflare Pages production and preview deployments, and a maintainer-configured preview access policy.

## Execution Flow Diagram

```mermaid
graph TD
    A[Push to main] --> B[CI verification]
    A --> C[CodeQL analysis]
    A --> D[Cloudflare Pages production build: pnpm run build -> dist]
    P[Pull request targeting main] --> B
    P --> C
    P --> E[Cloudflare Pages preview build after project connection]
    E --> F[Cloudflare GitHub App comments preview URL]
    F --> G[Preview access protection configured by maintainer]
    D --> H[Cloudflare Pages production deployment]
    E --> I[Cloudflare Pages preview]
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

> The Cloudflare Pages project is not yet connected. After the maintainer connects it through the Cloudflare GitHub App, Cloudflare builds `main` and repository branches. The repository does not run a GitHub Actions deploy workflow and does not store Cloudflare deployment credentials.

## Jobs & Dependencies

| Unit                  | Workflow / system              | Purpose                                                                                                                  | Dependencies                                                                                                            | Execution Context                                                                  |
| --------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| CI verification       | `ci.yml`                       | Install the locked dependency graph, validate content and types, enforce the file-size budget, run unit tests, and build | Repository checkout and frozen dependency installation                                                                  | GitHub-hosted Ubuntu runner; one sequential job                                    |
| CodeQL analysis       | `codeql.yml`                   | Analyze JavaScript/TypeScript sources and publish code-scanning results                                                  | Repository checkout; no application build required                                                                      | GitHub-hosted Ubuntu runner; least-privilege job token                             |
| Dependency updates    | Dependabot                     | Open weekly version-update pull requests for Node packages and GitHub Actions                                            | Package manifests, lockfile, and workflow definitions                                                                   | Dependabot service                                                                 |
| Production deployment | Cloudflare Pages GitHub App    | Build `main` with `pnpm run build` and publish `dist/`                                                                   | Pages project connection; production branch `main`; `SITE_URL` in the Pages build environment; project settings pending | Cloudflare Pages build environment                                                 |
| Pull-request preview  | Cloudflare Pages GitHub App    | Build repository branches/PRs with `pnpm run build`, publish previews, and let the Cloudflare GitHub App comment links   | Pages project connection; project preview settings pending                                                              | Cloudflare Pages build environment; preview access policy configured by maintainer |
| Preview access        | Cloudflare Access (maintainer) | Restrict access to Pages preview URLs after the Pages project exists                                                     | Pages preview and a maintainer-configured Access application                                                            | Cloudflare edge; currently not configured                                          |

## Requirements Matrix

### Functional Requirements

| ID      | Requirement                                                    | Priority | Acceptance Criteria                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------- | -------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-001 | Verify every change targeting `main`                           | High     | CI runs on each push and pull request; a failing validation, test, or build fails the job                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| REQ-002 | Verify the repository on a weekly cadence                      | High     | CI and CodeQL each run on a weekly schedule without a repository change                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| REQ-003 | Install the exact locked dependency graph                      | High     | CI rejects a lockfile mismatch and never resolves a different dependency set silently                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| REQ-004 | Publish code-scanning results for JavaScript/TypeScript        | High     | CodeQL analysis runs on pushes, pull requests, and the weekly schedule and uploads findings to code scanning                                                                                                                                                                                                                                                                                                                                                                                                               |
| REQ-005 | Keep Node packages and GitHub Actions current                  | High     | Dependabot checks both ecosystems weekly for version updates; minor and patch updates are grouped; at most five open version-update pull requests per ecosystem; security updates remain independent                                                                                                                                                                                                                                                                                                                       |
| REQ-006 | Reuse the same gates for update pull requests                  | High     | Dependabot pull requests trigger CI and CodeQL like any other change; any Pages previews follow the project's branch/preview settings                                                                                                                                                                                                                                                                                                                                                                                      |
| REQ-007 | Publish production only after a reviewed change reaches `main` | High     | After the Pages project is connected, a push to `main` triggers a Cloudflare Pages build with build command `pnpm run build` and output directory `dist`; a failed build prevents publication. Tests are enforced before merge through the required CI `Verify site` check; the Pages build does not separately run `pnpm test`                                                                                                                                                                                            |
| REQ-008 | Allow on-demand verification and production redeployment       | Medium   | CI and CodeQL can be started manually without a commit; production can be redeployed from the Cloudflare Pages dashboard or by a new `main` push. There is no GitHub Actions Deploy workflow or manual deploy dispatch                                                                                                                                                                                                                                                                                                     |
| REQ-009 | Keep every committed file within the deployment size budget    | High     | Any staged or tracked file at or above 25 MiB is rejected; `.gitallowed` does not exempt the size limit                                                                                                                                                                                                                                                                                                                                                                                                                    |
| REQ-010 | Preview repository branches after Pages setup                  | Medium   | After the Pages project is connected, Cloudflare Pages builds configured branches/PRs and the Cloudflare GitHub App comments preview links for GitHub pull requests. Fork/external PR behavior follows the Cloudflare Pages project settings                                                                                                                                                                                                                                                                               |
| REQ-011 | Protect Preview URLs without exposing production               | High     | A maintainer configures Cloudflare Access or equivalent preview protection before sharing previews; production remains public. No Access application is assumed to exist by this repository, and workflows do not create or modify Access policies                                                                                                                                                                                                                                                                         |
| REQ-012 | Configure production URL in the Pages project                  | High     | The Pages project build environment defines `SITE_URL` as the production URL; the current value is pending maintainer configuration. Local and CI builds fall back to `https://example.com`; this fallback is not a production address. The repository stores no deployment variables or secrets for GitHub Actions                                                                                                                                                                                                        |
| REQ-013 | Keep the Cloudflare preview comment authoritative              | Medium   | After Pages connection, the Cloudflare GitHub App creates and updates the PR comment with build status and preview URL; the repository does not run a separate PR-comment workflow, and no workflow-maintained hidden marker is required                                                                                                                                                                                                                                                                                   |
| REQ-014 | Keep untrusted pull requests away from deployment credentials  | High     | GitHub Actions use `pull_request`, never `pull_request_target`; no Cloudflare API token is stored in GitHub Secrets; deployment uses the Cloudflare Pages project connection. Fork/external PR behavior is controlled by Cloudflare Pages settings                                                                                                                                                                                                                                                                         |
| REQ-015 | Enforce the review gate outside the workflows                  | High     | `main` branch protection requires a pull request, the CI `Verify site` check, branches up to date, dismissal of stale approvals, no force pushes or deletions, and no administrator bypass; linear history is not required because PRs use merge commits. The target is one required approval, but because the repository currently has only one collaborator, the required-approval count is temporarily 0; restore it to 1 when a second maintainer/reviewer account is added. The gate is configured in GitHub settings |
| REQ-016 | Record content-review sign-off for content PRs                 | Medium   | Content PRs (published entries/pages, club `meta.yaml`, or adding/removing a club) carry the content reviewer and conclusion in the PR template; maintainers do not merge until content review is recorded; content reviewers may have or lack GitHub accounts and write permission; a maintainer records the conclusion when the reviewer has no GitHub account                                                                                                                                                           |

### Security Requirements

| ID      | Requirement                                   | Implementation Constraint                                                                                                                                                                                                                                                                                                       |
| ------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-001 | Use least-privilege workflow permissions      | GitHub Actions default token is read-only for repository contents; write permissions are limited to code-scanning upload in the CodeQL job. There is no deploy job and no preview-comment job                                                                                                                                   |
| SEC-002 | Keep deployment credentials out of GitHub     | No `CLOUDFLARE_API_TOKEN` repository secret and no deployment variables are stored. Cloudflare Pages is configured by the maintainer through the Cloudflare GitHub App; `SITE_URL` is a non-secret Pages build environment value when configured                                                                                |
| SEC-003 | Keep untrusted pull requests isolated         | GitHub Actions use `pull_request` events and expose no deployment secrets. Pages preview behavior for fork/external PRs follows the Cloudflare Pages project settings; preview access protection must be configured before previews are shared                                                                                  |
| SEC-004 | Restrict executable dependencies              | Workflow actions are referenced by reviewed major versions (`actions/checkout@v7`, `pnpm/action-setup@v6`, `actions/setup-node@v7`); Dependabot monitors GitHub Actions; no deployment tool is added to the repository's npm dependencies                                                                                       |
| SEC-005 | Prevent unnecessary credential exposure       | CI remains read-only; no workflow posts PR comments or deploys; workflows do not create commits, releases, packages, or pull requests; no deployment secrets are printed or stored in the repository                                                                                                                            |
| SEC-006 | Keep production integrity and preview privacy | Production deploys only from `main`; branch protection prevents direct pushes and bypass; preview URLs require maintainer-configured protection; the production site remains public; Access policies and identities are maintained manually by maintainers and are not modified by repository workflows                         |
| SEC-007 | Do not weaken the content-review gate         | The current temporary required-approval count of 0 is a single-collaborator exception and does not remove the content-review process. Maintainers must verify the recorded content-review sign-off before merging; restore required approval to 1 when a second eligible account joins                                          |
| SEC-008 | Treat write collaborators as trusted          | Same-repository write collaborators can change build and workflow files; Cloudflare Pages preview builds can run branch build code, so maintainers must review workflow and executable-file changes. The repository does not store deployment secrets; fork/external preview behavior is governed by the Pages project settings |
| SEC-009 | Respect public pull-request visibility        | The repository is public; PRs and comments, including any Cloudflare GitHub App preview comment, are publicly visible; emails, Access allowlists, tokens, and sensitive content stay out of PR descriptions/comments and repository files                                                                                       |

### Performance Requirements

| ID       | Metric                     | Target                                                                                                                   | Measurement Method                  |
| -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| PERF-001 | CI wall-clock duration     | At most 20 minutes on a standard hosted runner                                                                           | GitHub Actions job duration         |
| PERF-002 | CodeQL wall-clock duration | At most 30 minutes on a standard hosted runner                                                                           | GitHub Actions job duration         |
| PERF-003 | Stale-run cancellation     | Newer CI or CodeQL runs for the same workflow and ref cancel older in-progress runs; Cloudflare Pages manages its builds | GitHub Actions concurrency behavior |
| PERF-004 | Dependency-update noise    | At most five open Dependabot version-update pull requests per ecosystem; minor and patch updates grouped                 | Dependabot pull-request list        |
| PERF-005 | Weekly schedule timing     | Off the top of the hour, on Monday                                                                                       | Workflow schedule definition        |
| PERF-006 | Pages build duration       | Within the Cloudflare Pages build timeout for the account plan                                                           | Cloudflare Pages build logs         |
| PERF-007 | Preview comment noise      | The Cloudflare GitHub App owns the preview comment and updates the preview link on new pushes                            | PR comment list                     |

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
    - push:main (Cloudflare Pages after project connection)
  preview:
    - non-main branch / pull request (Cloudflare Pages after project connection)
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
production_deployment: cloudflare_pages_production | failed | not_configured
preview_deployment: cloudflare_pages_preview | failed | not_configured
preview_comment: cloudflare_github_app_comment | failed | not_configured
```

### Secrets & Variables

| Type                       | Name                          | Purpose                                                                                   | Scope            |
| -------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------- | ---------------- |
| Built-in token             | GitHub token                  | Read repository contents and upload CodeQL results                                        | Per workflow run |
| Service identity           | Dependabot                    | Open and update dependency pull requests                                                  | Repository       |
| Cloudflare Pages project   | Pages GitHub App connection   | Connect the repository to Cloudflare Pages for automatic builds; configured by maintainer | Cloudflare Pages |
| Cloudflare build variable  | `SITE_URL`                    | Production URL injected into the Pages build; non-secret; current value pending           | Cloudflare Pages |
| GitHub repository settings | Branch protection             | Enforce PR, required CI, branch freshness, no bypass, and no force pushes/deletions       | Repository       |
| GitHub repository settings | CodeQL / Dependabot / Actions | Enable code scanning, dependency security updates, and workflow execution                 | Repository       |

No `CLOUDFLARE_API_TOKEN` secret and no deployment-related GitHub Actions variables are required.

## Execution Constraints

### Runtime Constraints

- **Timeout**: CI is limited to 20 minutes; CodeQL is limited to 30 minutes; Cloudflare Pages uses its own build timeout.
- **Concurrency**: CI and CodeQL use one active run per workflow and ref; Cloudflare Pages manages production and preview builds.
- **Resource Limits**: Standard GitHub-hosted Ubuntu runner; Cloudflare-hosted Pages build environment; no self-hosted or larger-runner requirement.
- **Independent deploy verification**: The Cloudflare Pages production build runs `pnpm run build`; it does not run `pnpm test`. The required CI `Verify site` check runs `pnpm check`, `pnpm test`, and `pnpm build` before merge.

### Environmental Constraints

- **Runner Requirements**: GitHub Actions uses Ubuntu Linux with Node.js 24 and pnpm 10.15.1, matching `.github/workflows/ci.yml`; `package.json` pins `packageManager` to `pnpm@10.15.1`. Cloudflare Pages uses the Node.js 24 build image and the repository's package-manager pin.
- **Network Access**: GitHub, the Node package registry, the package-manager cache endpoint, Cloudflare Pages, and `pages.dev` are required during installation, build, deployment, and preview viewing.
- **Permissions**: CI has repository read access only; CodeQL additionally needs to read actions and packages and to write code-scanning results. No workflow has deployment or PR-comment write permissions.
- **Repository Visibility**: The repository is public. Content reviewers and PR submitters can view and comment on PRs with a GitHub account; reviewers without a GitHub account need a maintainer-provided file/screenshot review.
- **Repository Assumptions**:
  - A maintainer connects the repository to a Cloudflare Pages project through the Cloudflare GitHub App. The Pages project is not yet configured; once connected, production branch is `main`, build command is `pnpm run build`, and output directory is `dist`.
  - The Pages project build environment defines `SITE_URL` as the production URL; the current value is pending maintainer configuration.
  - Cloudflare Access or equivalent preview protection is configured separately by the maintainer; no Access application is assumed to exist for this site right now.
  - `main` branch protection requires a PR, the CI `Verify site` status check, branches up to date, stale-approval dismissal, no force pushes or deletions, no administrator bypass, and no linear-history requirement; CODEOWNERS is not used. Required approval is temporarily 0 while the repository has one collaborator.
  - Content PRs follow the documented content-review process: the PR template records the content reviewer and conclusion; content reviewers may be GitHub users with or without write access, or may have no GitHub account; maintainers review technical compliance, approve formally when required, and merge.
  - Same-repository write collaborators are trusted. Cloudflare Pages preview builds can execute branch build code, so maintainers review workflow and executable-file changes. Fork/external PR preview behavior follows the Pages project settings.
  - Deployment targets only Cloudflare Pages; GitHub Pages and other hosting targets are out of scope.

## Error Handling Strategy

| Error Type                                                 | Response                                                                                                         | Recovery Action                                                                                                               |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Dependency installation fails                              | CI fails before validation, tests, or build; a Pages build fails before deployment                               | Correct the manifest or lockfile and push a new commit; rerun manually if the failure was transient                           |
| Content, type, test, or build failure                      | CI fails and merge is blocked; a Pages build fails before publishing                                             | Fix the underlying issue, push, and let checks rerun; rerun the preview after the fix                                         |
| CodeQL analysis fails                                      | CodeQL job fails and does not publish a complete analysis                                                        | Inspect job logs, correct the workflow or repository configuration, then rerun                                                |
| CodeQL finds new alerts                                    | Analysis succeeds and code-scanning alerts are published                                                         | Triage in the Security view; merge blocking depends on repository rulesets                                                    |
| Dependabot pull request fails CI                           | Update pull request remains unmerged; any Pages preview remains subject to the project's settings                | Fix compatibility in the branch or rerun after the upstream issue is addressed                                                |
| Pull request comes from a fork                             | CI and CodeQL run read-only; no deployment secret is exposed; Pages preview behavior follows project settings    | A maintainer reviews the change; use local or file review when no preview is available                                        |
| Dependabot pull request is opened                          | CI and CodeQL run; Pages preview behavior follows project settings                                               | Review the update and its checks; use the Pages preview only after protection is configured                                   |
| Cloudflare Pages project is not connected                  | No production deployment or preview occurs                                                                       | A maintainer connects the repository to the Pages project through the Cloudflare GitHub App and configures the build settings |
| Cloudflare Pages build environment `SITE_URL` is missing   | The build falls back to `https://example.com`; production canonical/absolute URLs are wrong                      | Set `SITE_URL` in the Pages project build environment and redeploy                                                            |
| Cloudflare Pages build or deployment fails                 | The build fails; Cloudflare Pages keeps the previous successful deployment                                       | Inspect Cloudflare Pages build logs and project settings; fix and redeploy                                                    |
| Preview comment cannot be created or updated               | The preview may still exist, but the PR does not receive the link                                                | Check the Cloudflare GitHub App installation, Pages project preview settings, and PR permissions; rerun the build             |
| A viewer cannot open a Preview                             | The preview access protection denies the viewer, or no protection has been configured yet                        | Confirm the maintainer's Access/preview protection configuration; use file review when appropriate                            |
| A newer production deployment supersedes an older one      | Cloudflare Pages manages the newer build; the previous successful deployment remains until the new one completes | Wait for the newer build or redeploy from `main`                                                                              |
| Production rollback is needed                              | Use Cloudflare Pages deployment history to roll back to a previous successful deployment                         | Roll back first to restore service, then fix and redeploy through the repository                                              |
| A direct push reaches `main` despite the review gate       | Cloudflare Pages may still build and deploy; branch protection and rulesets are the control that prevents this   | Restore the branch-protection settings and treat the deployment as an incident; review the deployed revision                  |
| A scheduled workflow is displaced by repository inactivity | The weekly run is paused by GitHub                                                                               | Reactivate the workflow or run it manually after the next repository change                                                   |

## Quality Gates

### Gate Definitions

| Gate                    | Criteria                                                                                                                                | Bypass Conditions                                                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository verification | Content/type validation, single-file size budget, unit tests, and static build all succeed on CI                                        | Branch protection prohibits administrator bypass; the workflow itself does not bypass failures                                                                    |
| Code scanning           | JavaScript/TypeScript analysis completes and publishes alerts                                                                           | Merging with alerts depends on repository rulesets; the workflow does not auto-fix or suppress findings                                                           |
| Dependency update       | Updated pull request passes the same verification and code-scanning checks                                                              | Maintainers may close or defer an update pull request; no auto-merge is configured                                                                                |
| Content review          | Content PR records a content reviewer's sign-off on facts and style; maintainers perform technical review and merge                     | The current required-approval count is 0 while the repository has one collaborator; maintainers still enforce the content-review record. No workflow-level bypass |
| Production deployment   | The Pages project is connected; only `main` triggers production; the Pages build succeeds; Cloudflare accepts the deployment            | Branch protection prohibits administrator bypass; Pages keeps the previous successful deployment until the new one completes                                      |
| Preview deployment      | The Pages project is connected and configured for previews; the preview build succeeds; preview protection is configured before sharing | Preview is not a merge gate; fork/external PR behavior follows project settings; preview access protection is maintained outside the repository                   |

## Monitoring & Observability

### Key Metrics

- **Success Rate**: CI, CodeQL, and Cloudflare Pages builds should complete successfully for unchanged passing revisions.
- **Execution Time**: CI is at most 20 minutes; CodeQL is at most 30 minutes; Pages builds stay within the Pages build timeout.
- **Deployment Success**: Production deployments complete from `main`; preview builds complete for configured branches; the Cloudflare GitHub App comments preview URLs.
- **Dependency Freshness**: Weekly Dependabot version-update runs; security updates are independent; at most five open version-update pull requests per ecosystem.
- **Alert Backlog**: Open code-scanning alerts reviewed through GitHub Security.
- **Preview Access Failures**: Preview access denials reported by viewers are resolved by the maintainer's preview access configuration.

### Alerting

| Condition                                               | Severity | Notification Target                                                                             |
| ------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| CI, CodeQL, or Cloudflare Pages build fails             | High     | Repository watchers, PR authors, workflow/build viewers via GitHub and Cloudflare notifications |
| Production deployment fails or is rolled back           | High     | Repository maintainers via GitHub notifications and Cloudflare Pages deployment history         |
| New code-scanning alert                                 | High     | Repository security maintainers via GitHub Security                                             |
| Weekly Dependabot check opens or updates a pull request | Medium   | Repository maintainers via GitHub notifications                                                 |
| Weekly run does not occur                               | Medium   | Repository maintainers inspecting Actions schedules                                             |
| Preview viewer reports an access denial                 | Low      | Repository maintainers; review preview access configuration                                     |

## Integration Points

### External Systems

| System                | Integration Type       | Data Exchange                                                                                 | SLA Requirements                                                                                                        |
| --------------------- | ---------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| GitHub Actions        | Workflow execution     | CI and CodeQL definitions, check results, logs                                                | Weekly schedule and on-change execution                                                                                 |
| GitHub code scanning  | Security analysis      | Analysis results and alerts                                                                   | Available for push, pull request, and manual runs                                                                       |
| GitHub Dependabot     | Dependency management  | Manifests, lockfile, workflow definitions, and pull requests                                  | Weekly version-update check; at most five open version-update pull requests per ecosystem; security updates independent |
| Node package registry | Dependency source      | Package metadata and locked tarballs                                                          | Available during dependency installation                                                                                |
| Cloudflare Pages      | Build and hosting      | Repository checkout, build environment, build/deploy logs, preview builds, deployment history | Available after the maintainer connects the Pages project                                                               |
| Cloudflare GitHub App | Preview PR comments    | Build status and preview URL comments on pull requests                                        | Available after the Pages project is connected                                                                          |
| Cloudflare Access     | Preview authentication | Preview access policies and denial logs                                                       | Configured separately by the maintainer; not currently configured for this site                                         |

### Dependent Workflows

| Workflow              | Relationship                                                                                | Trigger Mechanism                                       |
| --------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| CI verification       | Analyzes dependency-update pull requests and every push/PR to `main`                        | Push, pull request, weekly schedule, or manual dispatch |
| CodeQL analysis       | Analyzes the same revisions as CI, independently                                            | Push, pull request, weekly schedule, or manual dispatch |
| Dependabot            | Supplies dependency pull requests to CI and CodeQL                                          | Weekly schedule, or security advisory                   |
| Production deployment | Publishes `main` through Cloudflare Pages after project connection                          | Push to `main`                                          |
| Preview deployment    | Publishes configured branches and PRs through Cloudflare Pages after project connection     | Repository branch / PR events                           |
| Cloudflare Access     | Gates viewers of preview deployments after the maintainer configures it                     | Preview URL access                                      |
| Branch protection     | Enforces PR, CI check, up-to-date branch, and no-bypass rules before a merge reaches `main` | GitHub repository settings, managed outside workflows   |

## Compliance & Governance

### Audit Requirements

- **Execution Logs**: Retained according to GitHub Actions retention settings; Cloudflare Pages deployment history is retained by Cloudflare.
- **Approval Gates**: No workflow-level approval; branch protection requires a PR, the CI `Verify site` check, an up-to-date branch, dismissal of stale approvals, no force pushes or deletions, and no administrator bypass. Required approval is temporarily 0 while the repository has one collaborator; restore it to 1 when a second eligible account joins. Content-review sign-off for content PRs is recorded in the PR template or by a maintainer.
- **Content Review Records**: Content PRs identify the content reviewer and conclusion; content reviewers may lack GitHub accounts or write access; maintainers record the conclusion when needed and merge only after technical review.
- **Preview Access Records**: Preview access policies and allowed viewers are maintained manually by maintainers; preview access protection is currently not configured.
- **Change Control**: Update this specification before changing triggers, permissions, build settings, schedules, deployment gates, or the preview-access model.

### Security Controls

- **Access Control**: Repository permissions govern who can edit workflows and build files; `main` branch protection limits merges; preview access protection is maintained by the maintainer.
- **Secret Management**: No `CLOUDFLARE_API_TOKEN` is stored in GitHub. Cloudflare Pages is connected by the maintainer through the Cloudflare GitHub App; `SITE_URL` is a non-secret Pages build environment value when configured. The GitHub token is only used for CI/CodeQL.
- **Deployment Permissions**: Cloudflare Pages builds are triggered by pushes to `main` or configured branches after project connection; GitHub Actions has no deployment or PR-comment write permission.
- **Vulnerability Scanning**: CodeQL runs on changes and weekly; Dependabot checks Node packages and GitHub Actions weekly; security advisories remain enabled through repository settings.
- **Action Supply Chain**: Actions are referenced by reviewed major versions; Dependabot monitors GitHub Actions; no deployment tool is added to the repository's npm dependencies.
- **Rollback**: Maintainers can roll back to a previous Cloudflare Pages deployment from the Pages dashboard and redeploy through the repository after a fix.

## Edge Cases & Exceptions

### Scenario Matrix

| Scenario                                                     | Expected Behavior                                                                                                                | Validation Method                                                                                                          |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A push and its pull request update occur together            | Separate workflow runs may occur; CI/CodeQL concurrency cancels stale runs on the same ref                                       | Trigger a push and pull request and inspect run history                                                                    |
| Weekly schedule fires during a manual run                    | The newer run supersedes the older in-progress run for the same ref                                                              | Start a manual run near the schedule and inspect concurrency                                                               |
| A lockfile is inconsistent with the manifest                 | CI fails during installation before validation begins                                                                            | Change a manifest without updating the lockfile and confirm failure                                                        |
| A Dependabot update breaks tests                             | The update pull request fails CI and is not merged                                                                               | Simulate a failing dependency update in a pull request                                                                     |
| A pull request changes only documentation                    | CI and CodeQL still run; Pages previews follow the Pages project's branch settings                                               | Open a documentation-only pull request and inspect checks and any Pages preview comment                                    |
| A major dependency update arrives                            | Dependabot opens it separately from grouped minor/patch updates                                                                  | Inspect Dependabot pull requests after a major release                                                                     |
| A security advisory is published                             | Dependabot may open a security-update pull request outside the weekly version-update schedule                                    | Enable security updates in repository settings and inspect pull requests                                                   |
| A file at or above 25 MiB is staged                          | The local pre-commit gate rejects the commit before it is created; CI also rejects a tracked file that bypasses the gate         | Stage a sparse file at or above the limit and confirm rejection, then confirm the repository test fails for a tracked file |
| Code scanning is unavailable to the repository               | CodeQL may fail to upload results; the repository must enable code scanning or adjust the workflow                               | Check repository security settings and workflow logs                                                                       |
| A scheduled workflow is paused after inactivity              | No weekly run occurs until the workflow is reactivated                                                                           | Inspect the Actions schedule and run history                                                                               |
| A production merge lands while another deployment is running | Cloudflare Pages manages the newer build; the previous successful deployment remains until the new one completes                 | Inspect Cloudflare Pages deployment history                                                                                |
| A pull request comes from a fork                             | CI and CodeQL run read-only; no deployment secret is exposed; Pages preview behavior follows project settings                    | Open a fork PR and inspect the workflow runs and any Pages preview                                                         |
| A pull request is opened by Dependabot                       | CI and CodeQL run; Pages preview behavior follows project settings                                                               | Inspect the workflow run and any Pages preview for a Dependabot PR                                                         |
| `SITE_URL` is missing from the Pages build environment       | The build falls back to `https://example.com`; deployment uses wrong canonical/absolute URLs                                     | Remove `SITE_URL` from a test Pages build environment and inspect the result; restore it immediately                       |
| `SITE_URL` has an unsupported protocol                       | Build-time URL resolution fails before deployment                                                                                | Set `SITE_URL` to an invalid protocol and confirm the build fails                                                          |
| The Pages project is not connected                           | No production deployment or preview occurs                                                                                       | Check that the maintainer connected the repository through the Cloudflare GitHub App                                       |
| Preview access protection is not configured                  | Preview URLs may be public depending on Pages project settings                                                                   | Check the maintainer's preview access configuration before sharing previews                                                |
| A viewer cannot open a protected Preview                     | The configured preview access policy denies the viewer                                                                           | Review the maintainer's preview access policy and use file review when appropriate                                         |
| A Preview comment is missing                                 | The Preview may exist, but the PR has no link                                                                                    | Check Cloudflare Pages build logs, GitHub App installation, and PR permissions; rerun the build                            |
| Production rollback is needed                                | Use Cloudflare Pages deployment history to roll back; fix the repository and redeploy through the repository                     | Roll back a test deployment or verify the dashboard path                                                                   |
| A content PR touches code and content                        | The PR is treated as a content PR: content review is recorded and the maintainer performs technical review                       | Open a mixed PR and confirm the template marks it as a content PR                                                          |
| A content reviewer has no GitHub account                     | The reviewer uses maintainer-provided files/screenshots; the maintainer records the content-review conclusion                    | Record a reviewer without a GitHub account in the PR template and confirm the maintainer records the conclusion            |
| A content reviewer has no write permission                   | The reviewer's approval is not counted while required approval is 0; when approval is restored, the maintainer approves formally | Review the branch-protection required-review behavior with a read-only reviewer                                            |
| A content reviewer has write permission                      | The reviewer may approve; the maintainer still performs technical review and merges                                              | Review with a write-access content reviewer and confirm the maintainer merges after technical review                       |

## Validation Criteria

### Workflow Validation

- **VLD-001**: Workflow definitions pass the repository workflow linter (`actionlint`) with no workflow-expression or schema errors.
- **VLD-002**: CI and CodeQL push/pull-request/weekly-schedule/manual-dispatch triggers are accepted by GitHub Actions.
- **VLD-003**: Dependabot configuration parses and declares weekly checks for both Node packages and GitHub Actions.
- **VLD-004**: GitHub Actions default permissions are read-only; CodeQL has code-scanning write permission; no workflow requests deployment, PR-comment, or `deployments: write` permission; no workflow uses `pull_request_target`.
- **VLD-005**: A clean dependency installation followed by `pnpm check`, `pnpm test`, and `pnpm build` succeeds locally.
- **VLD-006**: After the Pages project is connected, Cloudflare Pages production deployment occurs only from `main`; preview builds follow the project branch configuration.
- **VLD-007**: No tracked or staged file reaches 25 MiB; `.gitallowed` entries cannot exempt the size limit.
- **VLD-008**: The Pages project build environment defines `SITE_URL`; local/CI fallback is `https://example.com`; an invalid protocol fails build-time URL resolution.
- **VLD-009**: After the Pages project is connected, the Cloudflare GitHub App comments preview URLs on PRs; no GitHub Actions workflow posts preview comments.
- **VLD-010**: `pnpm test` validates `.agents/skills` frontmatter, skill names, the main skill index, and the `AGENTS.md` entry point.
- **VLD-011**: `main` branch protection in GitHub settings matches the required review gate; this is a manual repository-setting check. Required approval is currently 0 due a single collaborator.
- **VLD-012**: The Cloudflare Pages project, GitHub App connection, production branch, build command, output directory, `SITE_URL`, and preview access protection are checked manually; the project and preview access protection are currently pending.
- **VLD-013**: The repository contains no GitHub Actions deploy workflow and no Cloudflare deployment token or deployment variables.

### Performance Benchmarks

- **PERF-001**: CI finishes within 20 minutes on a standard hosted runner.
- **PERF-002**: CodeQL finishes within 30 minutes on a standard hosted runner.
- **PERF-003**: Weekly schedules run on Monday and avoid the start of the hour.
- **PERF-004**: Cloudflare Pages builds stay within the Pages build timeout.
- **PERF-005**: The Cloudflare GitHub App provides the preview link rather than requiring a workflow-maintained duplicate comment.

## Change Management

### Update Process

1. **Specification Update**: Modify this document first.
2. **Review & Approval**: Review the change with repository maintainers; content-review-related process changes also follow the content PR review process.
3. **Implementation**: Apply the change to the workflows, Dependabot configuration, documentation, and (when required) Cloudflare or GitHub settings.
4. **Testing**: Validate workflow syntax with `actionlint`, permissions, triggers, and a clean local `pnpm check`/`pnpm test`/`pnpm build` run; verify Cloudflare Pages previews after the project is connected.
5. **Deployment**: Merge to `main` and observe the next Cloudflare Pages production build or preview build.

### Version History

| Version | Date       | Changes                                                                                                                                                                                                                                              | Author      |
| ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1.0     | 2027-01-01 | Initial specification for CI, CodeQL, and Dependabot automation                                                                                                                                                                                      | DevOps Team |
| 1.1     | 2027-01-01 | Add the 25 MiB single-file constraint to verification gates                                                                                                                                                                                          | DevOps Team |
| 1.2     | 2027-01-01 | Add Cloudflare Pages production deployment and PR preview requirements, preview-access requirements, and review-gate assumptions                                                                                                                     | DevOps Team |
| 1.4     | 2027-01-02 | Use the Cloudflare Pages GitHub App integration for deployment; remove GitHub Actions deployment; document the pending Pages project, `SITE_URL`, and preview-access configuration; keep the current single-collaborator branch-protection exception | DevOps Team |

## Related Specifications

- [Repository README](../README.md)
- [Design baseline](../docs/DESIGN.md)
- [Asset guide](../docs/ASSET_GUIDE.md)
- [Maintainer guide](../docs/users/maintainer.md)
- [Content creator guide](../docs/users/content-creator.md)
- [Content reviewer guide](../docs/users/reviewer.md)
- [Agent entry point](../AGENTS.md)
