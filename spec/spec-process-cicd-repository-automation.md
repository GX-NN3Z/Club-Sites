---
title: CI/CD Workflow Specification - Repository Automation and Cloudflare Workers Builds Deployment
version: 1.3
date_created: 2027-01-01
last_updated: 2027-01-02
owner: DevOps Team
tags:
  [
    process,
    cicd,
    github-actions,
    automation,
    security,
    dependencies,
    deployment,
    cloudflare-workers,
    workers-builds,
  ]
---

## Workflow Overview

**Purpose**: Keep the static-site repository continuously validated, security-scanned, within its single-file deployment budget, and current with weekly dependency checks; publish reviewed changes to Cloudflare Workers through Cloudflare Workers Builds; give maintainers a protected preview for repository branches.
**Trigger Events**: Pushes to `main`; pull requests targeting `main`; pushes to non-`main` repository branches for Cloudflare previews; weekly schedules; manual dispatch for CI and CodeQL.
**Target Environments**: GitHub-hosted Ubuntu runners, GitHub code scanning, GitHub dependency management, Cloudflare Workers Builds, Cloudflare Workers Static Assets, and Cloudflare Access protected Preview URLs.

## Execution Flow Diagram

```mermaid
graph TD
    A[Push to main] --> B[CI verification]
    A --> C[CodeQL analysis]
    A --> D[Cloudflare production build: pnpm run build + wrangler deploy]
    P[Pull request targeting main] --> B
    P --> C
    N[Push to non-main repository branch] --> E[Cloudflare Preview build: pnpm run build + wrangler preview]
    E --> F[Cloudflare GitHub App comments Preview URL on the PR]
    F --> G[Cloudflare Access: Cloudflare account members]
    D --> H[Cloudflare Workers production deployment]
    E --> I[Cloudflare Workers Preview]
    W[Weekly schedule] --> B
    W --> C
    K[Dependabot pull requests] --> B
    K --> C

    style A fill:#e1f5fe
    style P fill:#e1f5fe
    style N fill:#e1f5fe
    style W fill:#e1f5fe
    style K fill:#e1f5fe
    style G fill:#fff3e0
    style H fill:#e8f5e8
    style I fill:#e8f5e8
```

> Cloudflare Workers Builds builds repository branches. Fork pull requests do not trigger this repository's Workers Builds. Repository branches, including Dependabot branches, can trigger Preview builds; previews are protected by Cloudflare Access. GitHub Actions no longer deploys.

## Jobs & Dependencies

| Unit                  | Workflow / system         | Purpose                                                                                                                         | Dependencies                                                                                               | Execution Context                                                       |
| --------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| CI verification       | `ci.yml`                  | Install the locked dependency graph, validate content and types, enforce the file-size budget, run unit tests, and build        | Repository checkout and frozen dependency installation                                                     | GitHub-hosted Ubuntu runner; one sequential job                         |
| CodeQL analysis       | `codeql.yml`              | Analyze JavaScript/TypeScript sources and publish code-scanning results                                                         | Repository checkout; no application build required                                                         | GitHub-hosted Ubuntu runner; least-privilege job token                  |
| Dependency updates    | Dependabot                | Open weekly version-update pull requests for Node packages and GitHub Actions                                                   | Package manifests, lockfile, and workflow definitions                                                      | Dependabot service                                                      |
| Production deployment | Cloudflare Workers Builds | Install frozen dependencies, run `pnpm run build`, and deploy `dist/` with `npx wrangler deploy`                                | Push to `main`; Cloudflare Workers Builds connection; production build environment `SITE_URL`; build token | Cloudflare build environment; production branch `main`                  |
| Pull-request preview  | Cloudflare Workers Builds | Build a non-production repository branch, run `npx wrangler preview`, and let the Cloudflare GitHub App comment the Preview URL | Push to a non-`main` branch; Workers Builds connection; Preview Base environment `SITE_URL`; build token   | Cloudflare build environment; Preview with its own Access-protected URL |
| Cloudflare Access     | Cloudflare                | Gate Preview URLs; current policy allows current Cloudflare account members; email One-time PIN allowlist is pending            | Preview deployment and Access application targeting the Worker's `preview_worker` destination              | Cloudflare edge                                                         |

## Requirements Matrix

### Functional Requirements

| ID      | Requirement                                                    | Priority | Acceptance Criteria                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | -------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-001 | Verify every change targeting `main`                           | High     | CI runs on each push and pull request; a failing validation, test, or build fails the job                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| REQ-002 | Verify the repository on a weekly cadence                      | High     | CI and CodeQL each run on a weekly schedule without a repository change                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| REQ-003 | Install the exact locked dependency graph                      | High     | CI rejects a lockfile mismatch and never resolves a different dependency set silently                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| REQ-004 | Publish code-scanning results for JavaScript/TypeScript        | High     | CodeQL analysis runs on pushes, pull requests, and the weekly schedule and uploads findings to code scanning                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| REQ-005 | Keep Node packages and GitHub Actions current                  | High     | Dependabot checks both ecosystems weekly for version updates; minor and patch updates are grouped; at most five open version-update pull requests per ecosystem; security updates remain independent                                                                                                                                                                                                                                                                                                                                                |
| REQ-006 | Reuse the same gates for update pull requests                  | High     | Dependabot pull requests trigger CI and CodeQL like any other change; repository-branch previews use the same Access-protected Preview flow                                                                                                                                                                                                                                                                                                                                                                                                         |
| REQ-007 | Publish production only after a reviewed change reaches `main` | High     | A push to `main` triggers Cloudflare Workers Builds, which runs `pnpm run build` and then `npx wrangler deploy`; a failed build prevents publication. Tests are enforced before merge through the required CI `Verify site` check; the Cloudflare production build does not separately run `pnpm test`                                                                                                                                                                                                                                              |
| REQ-008 | Allow on-demand verification and production redeployment       | Medium   | CI and CodeQL can be started manually without a commit; production can be redeployed from the Cloudflare dashboard or by a new `main` push. There is no GitHub Actions Deploy workflow or manual deploy dispatch                                                                                                                                                                                                                                                                                                                                    |
| REQ-009 | Keep every committed file within the deployment size budget    | High     | Any staged or tracked file at or above 25 MiB is rejected; `.gitallowed` does not exempt the size limit                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| REQ-010 | Preview repository branches                                    | Medium   | Every push to a non-`main` repository branch triggers a Cloudflare Preview build; for GitHub pull requests, the Cloudflare GitHub App comments the Preview URL. Fork pull requests do not trigger this repository's Workers Builds                                                                                                                                                                                                                                                                                                                  |
| REQ-011 | Protect Preview URLs without exposing production               | High     | Cloudflare Access protects the Worker's `preview_worker` destination; the current policy allows current Cloudflare account members only; production workers.dev remains public; the workflow and repository do not modify Access policies. Email One-time PIN allowlisting for reviewers without a Cloudflare account remains a maintainer task                                                                                                                                                                                                     |
| REQ-012 | Configure production URL in Cloudflare build environments      | High     | Production and Preview Base build environments define `SITE_URL` as the production URL. Local and CI builds fall back to `https://example.com`; this fallback is not a production address. The repository no longer stores deployment variables or secrets for GitHub Actions                                                                                                                                                                                                                                                                       |
| REQ-013 | Keep the Cloudflare preview comment authoritative              | Medium   | The Cloudflare GitHub App creates and updates the PR comment with build status and Preview URL; the repository does not run a separate PR-comment workflow, and no workflow-maintained hidden marker is required                                                                                                                                                                                                                                                                                                                                    |
| REQ-014 | Keep untrusted pull requests away from deployment credentials  | High     | Fork pull requests never trigger this repository's Cloudflare Workers Builds; GitHub Actions use `pull_request`, never `pull_request_target`; no Cloudflare API token is stored in GitHub Secrets; the Cloudflare build token is managed by Cloudflare                                                                                                                                                                                                                                                                                              |
| REQ-015 | Enforce the review gate outside the workflows                  | High     | `main` branch protection requires a pull request, the CI `Verify site` check, branches up to date, dismissal of stale approvals, no force pushes or deletions, and no administrator bypass; linear history is not required because PRs use merge commits. The target is one required approval, but because the repository currently has only one collaborator, the required-approval count is temporarily 0; restore it to 1 when a second maintainer/reviewer account is added. The gate is configured in GitHub settings, not by repository files |
| REQ-016 | Record content-review sign-off for content PRs                 | Medium   | Content PRs (published entries/pages, club `meta.yaml`, or adding/removing a club) carry the content reviewer and conclusion in the PR template; maintainers do not merge until content review is recorded; content reviewers may have or lack GitHub accounts and write permission; a maintainer records the conclusion when the reviewer has no GitHub account                                                                                                                                                                                    |

### Security Requirements

| ID      | Requirement                                   | Implementation Constraint                                                                                                                                                                                                                                                                                                                                       |
| ------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-001 | Use least-privilege workflow permissions      | GitHub Actions default token is read-only for repository contents; write permissions are limited to code-scanning upload in the CodeQL job. There is no deploy job and no preview-comment job                                                                                                                                                                   |
| SEC-002 | Keep deployment credentials out of GitHub     | No `CLOUDFLARE_API_TOKEN` repository secret, no deployment variables, and no `cloudflare/wrangler-action` are used. Cloudflare Workers Builds uses a Cloudflare-managed build token; `SITE_URL` is a non-secret Cloudflare build environment value                                                                                                              |
| SEC-003 | Keep untrusted pull requests isolated         | Fork pull requests do not trigger this repository's Workers Builds; they never run a Cloudflare build. GitHub Actions use `pull_request` events and expose no deployment secrets; Dependabot PRs run CI/CodeQL and may receive Access-protected repository-branch Previews                                                                                      |
| SEC-004 | Restrict executable dependencies              | Workflow actions are referenced by reviewed major versions (`actions/checkout@v7`, `pnpm/action-setup@v6`, `actions/setup-node@v7`); Dependabot monitors GitHub Actions; Cloudflare build commands use `npx wrangler`, and no Wrangler dependency is added to the repository                                                                                    |
| SEC-005 | Prevent unnecessary credential exposure       | CI remains read-only; no workflow posts PR comments or deploys; workflows do not create commits, releases, packages, or pull requests; no deployment secrets are printed or stored in the repository                                                                                                                                                            |
| SEC-006 | Keep production integrity and preview privacy | Production deploys only from `main`; branch protection prevents direct pushes and bypass; Preview URLs require Cloudflare Access; the production site remains public; Access policies and identities are maintained manually by maintainers and are not modified by repository workflows                                                                        |
| SEC-007 | Do not weaken the content-review gate         | The current temporary required-approval count of 0 is a single-collaborator exception and does not remove the content-review process. Maintainers must verify the recorded content-review sign-off before merging; restore required approval to 1 when a second eligible account joins                                                                          |
| SEC-008 | Treat write collaborators as trusted          | Same-repository write collaborators can change build and workflow files; Cloudflare Preview builds run branch build code, although Cloudflare manages the deployment token and no repository deployment secrets are used. Only grant write access to trusted contributors; maintainers must review workflow and executable-file changes; fork PRs are not built |
| SEC-009 | Respect public pull-request visibility        | The repository is public; PRs and comments, including the Cloudflare GitHub App Preview comment, are publicly visible; emails, Access allowlists, tokens, and sensitive content stay out of PR descriptions/comments and repository files                                                                                                                       |

### Performance Requirements

| ID       | Metric                     | Target                                                                                                                            | Measurement Method                  |
| -------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| PERF-001 | CI wall-clock duration     | At most 20 minutes on a standard hosted runner                                                                                    | GitHub Actions job duration         |
| PERF-002 | CodeQL wall-clock duration | At most 30 minutes on a standard hosted runner                                                                                    | GitHub Actions job duration         |
| PERF-003 | Stale-run cancellation     | Newer CI or CodeQL runs for the same workflow and ref cancel older in-progress runs; Cloudflare Workers Builds manages its builds | GitHub Actions concurrency behavior |
| PERF-004 | Dependency-update noise    | At most five open Dependabot version-update pull requests per ecosystem; minor and patch updates grouped                          | Dependabot pull-request list        |
| PERF-005 | Weekly schedule timing     | Off the top of the hour, on Monday                                                                                                | Workflow schedule definition        |
| PERF-006 | Cloudflare build duration  | Within the Cloudflare Workers Builds timeout for the account plan                                                                 | Cloudflare build logs               |
| PERF-007 | Preview comment noise      | The Cloudflare GitHub App owns one PR comment and updates the Preview URL on new pushes                                           | PR comment list                     |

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
    - push:main (Cloudflare Workers Builds)
  preview:
    - push:non-main repository branch (Cloudflare Workers Builds)
dependency_update_scopes:
  - node_packages
  - github_actions
```

### Outputs

```yaml
ci_result: success | failure
code_scanning_results: published_alerts | analysis_failure
dependency_pull_requests: grouped_update_prs
deployment_artifact: cloudflare_workers_dist
production_deployment: cloudflare_workers_production | failed
preview_deployment: cloudflare_workers_preview | failed | skipped
preview_comment: cloudflare_github_app_comment | failed | skipped
```

### Secrets & Variables

| Type                       | Name                          | Purpose                                                                             | Scope                      |
| -------------------------- | ----------------------------- | ----------------------------------------------------------------------------------- | -------------------------- |
| Built-in token             | GitHub token                  | Read repository contents and upload CodeQL results                                  | Per workflow run           |
| Service identity           | Dependabot                    | Open and update dependency pull requests                                            | Repository                 |
| Cloudflare-managed token   | Workers Builds build token    | Authenticate the Cloudflare build to deploy the Worker                              | Cloudflare Worker / Builds |
| Cloudflare build variable  | `SITE_URL`                    | Production URL injected into production and Preview Base builds; non-secret         | Cloudflare Workers Builds  |
| GitHub repository settings | Branch protection             | Enforce PR, required CI, branch freshness, no bypass, and no force pushes/deletions | Repository                 |
| GitHub repository settings | CodeQL / Dependabot / Actions | Enable code scanning, dependency security updates, and workflow execution           | Repository                 |

No `CLOUDFLARE_API_TOKEN` secret and no deployment-related GitHub Actions variables are required.

## Execution Constraints

### Runtime Constraints

- **Timeout**: CI is limited to 20 minutes; CodeQL is limited to 30 minutes; Cloudflare Workers Builds uses Cloudflare's build timeout.
- **Concurrency**: CI and CodeQL use one active run per workflow and ref; Cloudflare Workers Builds manages production and Preview builds.
- **Resource Limits**: Standard GitHub-hosted Ubuntu runner; Cloudflare-hosted build environment; no self-hosted or larger-runner requirement.
- **Independent deploy verification**: The Cloudflare production build runs `pnpm run build`; it does not run `pnpm test`. The required CI `Verify site` check runs `pnpm check`, `pnpm test`, and `pnpm build` before merge.

### Environmental Constraints

- **Runner Requirements**: GitHub Actions uses Ubuntu Linux with Node.js 24 and pnpm 10.15.1, matching `.github/workflows/ci.yml`; `package.json` pins `packageManager` to `pnpm@10.15.1`. Cloudflare Workers Builds uses the Node.js 24 build image and the repository's package-manager pin.
- **Network Access**: GitHub, the Node package registry, the package-manager cache endpoint, Cloudflare Workers Builds, `workers.dev`, and `api.cloudflare.com` are required during installation, build, deployment, and preview viewing.
- **Permissions**: CI has repository read access only; CodeQL additionally needs to read actions and packages and to write code-scanning results. No workflow has deployment or PR-comment write permissions.
- **Repository Visibility**: The repository is public. Content reviewers and PR submitters can view and comment on PRs with a GitHub account; reviewers without a GitHub account need a maintainer-provided file/screenshot review or the future email One-time PIN allowlist.
- **Repository Assumptions**:
  - The repository is connected to Cloudflare Workers Builds through the Cloudflare Workers & Pages GitHub App; Worker `club-sites` exists, production branch is `main`, and Previews are enabled.
  - The repository root contains `wrangler.jsonc` with `name: "club-sites"`, `assets.directory: "./dist"`, `not_found_handling: "404-page"`, `workers_dev: true`, `preview_urls: true`, and a `previews` block.
  - Cloudflare production settings use build command `pnpm run build` and deploy command `npx wrangler deploy`; Preview Base uses build command `pnpm run build` and Preview command `npx wrangler preview`.
  - Production and Preview Base build environments define `SITE_URL` as the production URL. The current production URL is `https://club-sites.n2567347413.workers.dev`.
  - Cloudflare Access has an application with a `preview_worker` destination for Worker `club-sites`; the current policy allows current Cloudflare account members only. Production workers.dev is not protected by that application.
  - `main` branch protection requires a PR, the CI `Verify site` status check, branches up to date, stale-approval dismissal, no force pushes or deletions, no administrator bypass, and no linear-history requirement; CODEOWNERS is not used. Required approval is temporarily 0 while the repository has one collaborator.
  - Content PRs follow the documented content-review process: the PR template records the content reviewer and conclusion; content reviewers may be GitHub users with or without write access, or may have no GitHub account; maintainers review technical compliance, approve formally when required, and merge.
  - Same-repository write collaborators are trusted. Cloudflare Preview builds execute branch build code but do not receive repository deployment secrets; maintainers review workflow and executable-file changes. Fork PRs do not trigger this repository's Workers Builds.
  - Deployment targets only Cloudflare Workers (Static Assets) through Cloudflare Workers Builds; GitHub Pages, Cloudflare Pages, and other hosting targets are out of scope.

## Error Handling Strategy

| Error Type                                                   | Response                                                                                                                      | Recovery Action                                                                                                                |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Dependency installation fails                                | CI fails before validation, tests, or build; a Cloudflare build fails before deployment                                       | Correct the manifest or lockfile and push a new commit; rerun manually if the failure was transient                            |
| Content, type, test, or build failure                        | CI fails and merge is blocked; a Cloudflare build fails before publishing                                                     | Fix the underlying issue, push, and let checks rerun; rerun the preview after the fix                                          |
| CodeQL analysis fails                                        | CodeQL job fails and does not publish a complete analysis                                                                     | Inspect job logs, correct the workflow or repository configuration, then rerun                                                 |
| CodeQL finds new alerts                                      | Analysis succeeds and code-scanning alerts are published                                                                      | Triage in the Security view; merge blocking depends on repository rulesets                                                     |
| Dependabot pull request fails CI                             | Update pull request remains unmerged; any repository-branch preview remains Access-protected                                  | Fix compatibility in the branch or rerun after the upstream issue is addressed                                                 |
| Pull request comes from a fork                               | CI and CodeQL run read-only; the fork is not built by this repository's Workers Builds; no deployment credentials are exposed | A maintainer reviews the change; use local or file review for preview                                                          |
| Dependabot pull request is opened                            | CI and CodeQL run; if the branch is in this repository, Cloudflare may create an Access-protected Preview                     | Review the update and its checks; use Access or local review                                                                   |
| Cloudflare build environment `SITE_URL` is missing           | The build falls back to `https://example.com`; production canonical/absolute URLs are wrong                                   | Set `SITE_URL` in Cloudflare production and Preview Base build environments and redeploy                                       |
| Cloudflare build or deployment fails                         | The Cloudflare build fails; Cloudflare keeps the previous successful deployment                                               | Inspect Cloudflare build logs, `wrangler.jsonc`, build commands, Worker settings, and Access; fix and redeploy                 |
| Cloudflare authentication or deployment fails                | The Cloudflare build fails; no GitHub secret is involved                                                                      | Check the Cloudflare GitHub App connection, Worker, build token, and Cloudflare status; fix and redeploy                       |
| Preview comment cannot be created or updated                 | The Preview deployment may still exist, but the PR does not receive the link                                                  | Check the Cloudflare GitHub App installation and PR permissions; inspect the Cloudflare build; rerun the build                 |
| A viewer cannot open a Preview                               | Cloudflare Access rejects the viewer                                                                                          | Confirm the viewer is a current Cloudflare account member; email One-time PIN allowlisting is pending; use file review instead |
| A newer production deployment supersedes an older one        | Cloudflare Workers Builds manages the newer build; the previous successful deployment remains until the new one completes     | Wait for the newer build or redeploy from `main`                                                                               |
| A preview build or preview comment is needed after a failure | No new Preview comment appears                                                                                                | Push a new commit or rerun the Cloudflare build after fixing the cause                                                         |
| Production rollback is needed                                | Use Cloudflare Worker Deployments to roll back to a previous successful deployment                                            | Roll back first to restore service, then fix and redeploy through the repository                                               |
| A direct push reaches `main` despite the review gate         | Cloudflare Workers Builds may still build and deploy; branch protection and rulesets are the control that prevents this       | Restore the branch-protection settings and treat the deployment as an incident; review the deployed revision                   |
| A scheduled workflow is displaced by repository inactivity   | The weekly run is paused by GitHub                                                                                            | Reactivate the workflow or run it manually after the next repository change                                                    |

## Quality Gates

### Gate Definitions

| Gate                    | Criteria                                                                                                            | Bypass Conditions                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository verification | Content/type validation, single-file size budget, unit tests, and static build all succeed on CI                    | Branch protection prohibits administrator bypass; the workflow itself does not bypass failures                                                                    |
| Code scanning           | JavaScript/TypeScript analysis completes and publishes alerts                                                       | Merging with alerts depends on repository rulesets; the workflow does not auto-fix or suppress findings                                                           |
| Dependency update       | Updated pull request passes the same verification and code-scanning checks                                          | Maintainers may close or defer an update pull request; no auto-merge is configured                                                                                |
| Content review          | Content PR records a content reviewer's sign-off on facts and style; maintainers perform technical review and merge | The current required-approval count is 0 while the repository has one collaborator; maintainers still enforce the content-review record. No workflow-level bypass |
| Production deployment   | Only `main` triggers production; the Cloudflare production build succeeds; Cloudflare accepts the deployment        | Branch protection prohibits administrator bypass; Cloudflare keeps the previous successful deployment until the new one completes                                 |
| Preview deployment      | A non-`main` repository branch triggers a Preview build; the Preview succeeds; the URL is protected by Access       | The Preview is not a merge gate; fork PRs are not built; Cloudflare Access gates viewers; email One-time PIN allowlisting is pending                              |

## Monitoring & Observability

### Key Metrics

- **Success Rate**: CI, CodeQL, Cloudflare production builds, and Cloudflare Preview builds should complete successfully for unchanged passing revisions.
- **Execution Time**: CI is at most 20 minutes; CodeQL is at most 30 minutes; Cloudflare builds stay within the Cloudflare build timeout.
- **Deployment Success**: Production deployments complete from `main`; Preview builds complete for repository branches; the Cloudflare GitHub App comments Preview URLs.
- **Dependency Freshness**: Weekly Dependabot version-update runs; security updates are independent; at most five open version-update pull requests per ecosystem.
- **Alert Backlog**: Open code-scanning alerts reviewed through GitHub Security.
- **Preview Access Failures**: Cloudflare Access denials reported by viewers are resolved by adding the viewer to the allowed Cloudflare account or by providing file review; email OTP allowlisting remains pending.

### Alerting

| Condition                                               | Severity | Notification Target                                                                             |
| ------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| CI, CodeQL, or Cloudflare build fails                   | High     | Repository watchers, PR authors, workflow/build viewers via GitHub and Cloudflare notifications |
| Production deployment fails or is rolled back           | High     | Repository maintainers via GitHub notifications and Cloudflare deployment history               |
| New code-scanning alert                                 | High     | Repository security maintainers via GitHub Security                                             |
| Weekly Dependabot check opens or updates a pull request | Medium   | Repository maintainers via GitHub notifications                                                 |
| Weekly run does not occur                               | Medium   | Repository maintainers inspecting Actions schedules                                             |
| Preview viewer reports an Access denial                 | Low      | Repository maintainers; use Cloudflare account access or file review                            |

## Integration Points

### External Systems

| System                    | Integration Type       | Data Exchange                                                                             | SLA Requirements                                                                                                        |
| ------------------------- | ---------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| GitHub Actions            | Workflow execution     | CI and CodeQL definitions, check results, logs                                            | Weekly schedule and on-change execution                                                                                 |
| GitHub code scanning      | Security analysis      | Analysis results and alerts                                                               | Available for push, pull request, and manual runs                                                                       |
| GitHub Dependabot         | Dependency management  | Manifests, lockfile, workflow definitions, and pull requests                              | Weekly version-update check; at most five open version-update pull requests per ecosystem; security updates independent |
| Node package registry     | Dependency source      | Package metadata and locked tarballs                                                      | Available during dependency installation                                                                                |
| Cloudflare Workers Builds | Build and deployment   | Repository checkout, build environment, build/deploy logs, Preview builds                 | Available for `main` pushes and non-`main` repository branch pushes                                                     |
| Cloudflare Workers        | Static hosting         | `dist/` build output, production and Preview deployments, deployment history and rollback | Available for production pushes and Preview builds                                                                      |
| Cloudflare Access         | Preview authentication | Access policies, Cloudflare account membership, Access denial logs                        | Protects Preview URLs only; does not gate the production workers.dev hostname                                           |
| GitHub App                | Preview PR comments    | Build status and Preview URL comments on pull requests                                    | Available for repository-branch pull requests                                                                           |

### Dependent Workflows

| Workflow              | Relationship                                                                                | Trigger Mechanism                                       |
| --------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| CI verification       | Analyzes dependency-update pull requests and every push/PR to `main`                        | Push, pull request, weekly schedule, or manual dispatch |
| CodeQL analysis       | Analyzes the same revisions as CI, independently                                            | Push, pull request, weekly schedule, or manual dispatch |
| Dependabot            | Supplies dependency pull requests to CI and CodeQL                                          | Weekly schedule, or security advisory                   |
| Production deployment | Publishes `main` through Cloudflare Workers Builds                                          | Push to `main`                                          |
| Preview deployment    | Publishes a non-production repository branch through Cloudflare Workers Builds              | Push to a non-`main` repository branch                  |
| Cloudflare Access     | Gates viewers of Preview deployments                                                        | Preview URL access                                      |
| Branch protection     | Enforces PR, CI check, up-to-date branch, and no-bypass rules before a merge reaches `main` | GitHub repository settings, managed outside workflows   |

## Compliance & Governance

### Audit Requirements

- **Execution Logs**: Retained according to GitHub Actions retention settings; Cloudflare Workers Builds and deployment history are retained by Cloudflare.
- **Approval Gates**: No workflow-level approval; branch protection requires a PR, the CI `Verify site` check, an up-to-date branch, dismissal of stale approvals, no force pushes or deletions, and no administrator bypass. Required approval is temporarily 0 while the repository has one collaborator; restore it to 1 when a second eligible account joins. Content-review sign-off for content PRs is recorded in the PR template or by a maintainer.
- **Content Review Records**: Content PRs identify the content reviewer and conclusion; content reviewers may lack GitHub accounts or write access; maintainers record the conclusion when needed and merge only after technical review.
- **Preview Access Records**: Cloudflare Access policies and allowed Cloudflare account membership are maintained manually by maintainers; Access denial logs are available in Cloudflare. Email One-time PIN allowlisting is pending.
- **Change Control**: Update this specification before changing triggers, permissions, build settings, schedules, deployment gates, or the preview-access model.

### Security Controls

- **Access Control**: Repository permissions govern who can edit workflows and build files; `main` branch protection limits merges; Cloudflare Access limits Preview viewing.
- **Secret Management**: No `CLOUDFLARE_API_TOKEN` is stored in GitHub. Cloudflare Workers Builds uses a Cloudflare-managed build token; `SITE_URL` is a non-secret Cloudflare build environment value. The GitHub token is only used for CI/CodeQL.
- **Deployment Permissions**: Cloudflare builds run on pushes to `main` or non-`main` repository branches; GitHub Actions has no deployment or PR-comment write permission.
- **Vulnerability Scanning**: CodeQL runs on changes and weekly; Dependabot checks Node packages and GitHub Actions weekly; security advisories remain enabled through repository settings.
- **Action Supply Chain**: Actions are referenced by reviewed major versions; Dependabot monitors GitHub Actions; Wrangler is provided by Cloudflare Workers Builds via `npx wrangler`.
- **Rollback**: Maintainers can roll back to a previous Cloudflare Worker deployment from the Cloudflare dashboard and redeploy through the repository after a fix.

## Edge Cases & Exceptions

### Scenario Matrix

| Scenario                                                     | Expected Behavior                                                                                                                            | Validation Method                                                                                                          |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A push and its pull request update occur together            | Separate workflow runs may occur; CI/CodeQL concurrency cancels stale runs on the same ref                                                   | Trigger a push and pull request and inspect run history                                                                    |
| Weekly schedule fires during a manual run                    | The newer run supersedes the older in-progress run for the same ref                                                                          | Start a manual run near the schedule and inspect concurrency                                                               |
| A lockfile is inconsistent with the manifest                 | CI fails during installation before validation begins                                                                                        | Change a manifest without updating the lockfile and confirm failure                                                        |
| A Dependabot update breaks tests                             | The update pull request fails CI and is not merged                                                                                           | Simulate a failing dependency update in a pull request                                                                     |
| A pull request changes only documentation                    | CI and CodeQL still run; a repository-branch Preview may be built and Access-protected                                                       | Open a documentation-only pull request and inspect checks and the Cloudflare Preview comment                               |
| A major dependency update arrives                            | Dependabot opens it separately from grouped minor/patch updates                                                                              | Inspect Dependabot pull requests after a major release                                                                     |
| A security advisory is published                             | Dependabot may open a security-update pull request outside the weekly version-update schedule                                                | Enable security updates in repository settings and inspect pull requests                                                   |
| A file at or above 25 MiB is staged                          | The local pre-commit gate rejects the commit before it is created; CI also rejects a tracked file that bypasses the gate                     | Stage a sparse file at or above the limit and confirm rejection, then confirm the repository test fails for a tracked file |
| Code scanning is unavailable to the repository               | CodeQL may fail to upload results; the repository must enable code scanning or adjust the workflow                                           | Check repository security settings and workflow logs                                                                       |
| A scheduled workflow is paused after inactivity              | No weekly run occurs until the workflow is reactivated                                                                                       | Inspect the Actions schedule and run history                                                                               |
| A production merge lands while another deployment is running | Cloudflare Workers Builds manages the newer build; the previous successful deployment remains until the new one completes                    | Inspect Cloudflare Worker deployment history                                                                               |
| A pull request comes from a fork                             | CI and CodeQL run read-only; the fork is not built by this repository's Workers Builds                                                       | Open a fork PR and confirm no Cloudflare Preview is created for this repository                                            |
| A pull request is opened by Dependabot                       | CI and CodeQL run; if the branch is in this repository, Cloudflare Preview is Access-protected                                               | Inspect the workflow run and Cloudflare Preview for a Dependabot PR                                                        |
| `SITE_URL` is missing from Cloudflare build environment      | The build falls back to `https://example.com`; deployment uses wrong canonical/absolute URLs                                                 | Remove `SITE_URL` from a test build environment and inspect the result; restore it immediately                             |
| `SITE_URL` has an unsupported protocol                       | Build-time URL resolution fails before deployment                                                                                            | Set `SITE_URL` to an invalid protocol and confirm the build fails                                                          |
| Preview Access policy is disabled                            | Preview URLs are public (Cloudflare default)                                                                                                 | Verify the Access application and attempt access from a non-member viewer                                                  |
| A Cloudflare account member opens the Preview                | Cloudflare Access prompts for Cloudflare account authentication; the member is allowed after sign-in                                         | Add or use a current account member and confirm Preview access                                                             |
| A non-member viewer opens the Preview                        | Cloudflare Access denies access; production is unaffected                                                                                    | Attempt Preview access without an allowed account membership                                                               |
| An email-only reviewer needs a Preview                       | Email One-time PIN allowlisting is pending; use a maintainer-provided file/screenshot review                                                 | Confirm Access allowed identity providers and the pending allowlist setup                                                  |
| A Preview comment is missing                                 | The Preview may exist, but the PR has no link                                                                                                | Check Cloudflare build logs, Preview URL output, GitHub App installation, and PR permissions; rerun the build              |
| Production rollback is needed                                | Use the Cloudflare Worker Deployments rollback; fix the repository and redeploy through the repository                                       | Roll back a test deployment or verify the dashboard path                                                                   |
| A content PR touches code and content                        | The PR is treated as a content PR: content review is recorded and the maintainer performs technical review                                   | Open a mixed PR and confirm the template marks it as a content PR                                                          |
| A content reviewer has no GitHub account                     | The reviewer uses maintainer-provided files/screenshots or the future Access allowlist; the maintainer records the content-review conclusion | Record a reviewer without a GitHub account in the PR template and confirm the maintainer records the conclusion            |
| A content reviewer has no write permission                   | The reviewer's approval is not counted while required approval is 0; when approval is restored, the maintainer approves formally             | Review the branch-protection required-review behavior with a read-only reviewer                                            |
| A content reviewer has write permission                      | The reviewer may approve; the maintainer still performs technical review and merges                                                          | Review with a write-access content reviewer and confirm the maintainer merges after technical review                       |

## Validation Criteria

### Workflow Validation

- **VLD-001**: Workflow definitions pass the repository workflow linter (`actionlint`) with no workflow-expression or schema errors.
- **VLD-002**: CI, CodeQL push/pull-request/weekly-schedule/manual-dispatch triggers are accepted by GitHub Actions.
- **VLD-003**: Dependabot configuration parses and declares weekly checks for both Node packages and GitHub Actions.
- **VLD-004**: GitHub Actions default permissions are read-only; CodeQL has code-scanning write permission; no workflow requests deployment, PR-comment, or `deployments: write` permission; no workflow uses `pull_request_target`.
- **VLD-005**: A clean dependency installation followed by `pnpm check`, `pnpm test`, and `pnpm build` succeeds locally.
- **VLD-006**: Cloudflare production deployment occurs only from `main`; Cloudflare Preview builds occur for non-`main` repository branches; fork pull requests do not trigger this repository's Workers Builds.
- **VLD-007**: No tracked or staged file reaches 25 MiB; `.gitallowed` entries cannot exempt the size limit.
- **VLD-008**: Cloudflare production and Preview Base build environments define `SITE_URL`; local/CI fallback is `https://example.com`; an invalid protocol fails build-time URL resolution.
- **VLD-009**: The Cloudflare GitHub App comments Preview URLs on PRs; Preview URLs require Cloudflare Access; no GitHub Actions workflow posts preview comments.
- **VLD-010**: `pnpm test` validates `.agents/skills` frontmatter, skill names, the main skill index, and the `AGENTS.md` entry point.
- **VLD-011**: `main` branch protection in GitHub settings matches the required review gate; this is a manual repository-setting check. Required approval is currently 0 due a single collaborator.
- **VLD-012**: The Cloudflare Workers Builds connection, Worker, production branch, build/preview commands, `wrangler.jsonc`, and Access application are present; this is a manual Cloudflare-setting check.
- **VLD-013**: `wrangler.jsonc` declares Worker `club-sites`, `assets.directory` `./dist`, `not_found_handling` `404-page`, `workers_dev`, `preview_urls`, and a `previews` block.

### Performance Benchmarks

- **PERF-001**: CI finishes within 20 minutes on a standard hosted runner.
- **PERF-002**: CodeQL finishes within 30 minutes on a standard hosted runner.
- **PERF-003**: Weekly schedules run on Monday and avoid the start of the hour.
- **PERF-004**: Cloudflare builds stay within the Cloudflare Workers Builds timeout.
- **PERF-005**: The Cloudflare GitHub App updates the PR Preview link rather than requiring a workflow-maintained duplicate comment.

## Change Management

### Update Process

1. **Specification Update**: Modify this document first.
2. **Review & Approval**: Review the change with repository maintainers; content-review-related process changes also follow the content PR review process.
3. **Implementation**: Apply the change to the workflows, Dependabot configuration, `wrangler.jsonc`, and (when required) Cloudflare or GitHub settings.
4. **Testing**: Validate workflow syntax with `actionlint`, permissions, triggers, and a clean local `pnpm check`/`pnpm test`/`pnpm build` run; verify Cloudflare Preview URLs and Access in a non-production branch when possible.
5. **Deployment**: Merge to `main` and observe the next Cloudflare production build or Preview build.

### Version History

| Version | Date       | Changes                                                                                                                                                                                                                                                                                             | Author      |
| ------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1.0     | 2027-01-01 | Initial specification for CI, CodeQL, and Dependabot automation                                                                                                                                                                                                                                     | DevOps Team |
| 1.1     | 2027-01-01 | Add the 25 MiB single-file constraint to verification gates                                                                                                                                                                                                                                         | DevOps Team |
| 1.2     | 2027-01-01 | Add Cloudflare Pages production deployment and PR preview deployments, Cloudflare Access preview protection, deployment variables/secrets, preview comments, review-gate assumptions, and skills validation                                                                                         | DevOps Team |
| 1.3     | 2027-01-02 | Replace GitHub Actions Pages deployment with Cloudflare Workers Builds and Static Assets; remove deployment tokens from GitHub; add `wrangler.jsonc`; move previews and comments to Cloudflare; record the current single-collaborator branch-protection exception and Access account-member policy | DevOps Team |

## Related Specifications

- [Repository README](../README.md)
- [Design baseline](../docs/DESIGN.md)
- [Asset guide](../docs/ASSET_GUIDE.md)
- [Maintainer guide](../docs/users/maintainer.md)
- [Content creator guide](../docs/users/content-creator.md)
- [Content reviewer guide](../docs/users/reviewer.md)
- [Wrangler configuration](../wrangler.jsonc)
- [Agent entry point](../AGENTS.md)
