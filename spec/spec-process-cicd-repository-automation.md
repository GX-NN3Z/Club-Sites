---
title: CI/CD Workflow Specification - Repository Automation
version: 1.1
date_created: 2027-01-01
last_updated: 2027-01-01
owner: DevOps Team
tags: [process, cicd, github-actions, automation, security, dependencies]
---

## Workflow Overview

**Purpose**: Keep the static-site repository continuously validated, security-scanned, within its single-file deployment budget, and current with weekly dependency checks while blocking unverified changes.
**Trigger Events**: Pushes to `main`; pull requests targeting `main`; weekly schedules; manual dispatch for on-demand verification.
**Target Environments**: GitHub-hosted Ubuntu runners, GitHub code scanning, and GitHub dependency management; no deployment target.

## Execution Flow Diagram

```mermaid
graph TD
    A[Push or pull request] --> B[CI verification]
    A --> C[CodeQL analysis]
    D[Weekly schedule] --> B
    D --> C
    E[Weekly dependency check] --> F[Dependabot pull requests]
    F --> B
    F --> C
    B --> G[Validation result]
    C --> H[Code scanning alerts]

    style A fill:#e1f5fe
    style D fill:#e1f5fe
    style E fill:#e1f5fe
    style G fill:#e8f5e8
    style H fill:#e8f5e8
```

## Jobs & Dependencies

| Unit               | Purpose                                                                                                                                     | Dependencies                                           | Execution Context                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| CI verification    | Install the locked dependency graph, validate content and types, enforce the file-size budget, run unit tests, and produce the static build | Repository checkout and frozen dependency installation | GitHub-hosted Ubuntu runner; one sequential job        |
| CodeQL analysis    | Analyze the JavaScript/TypeScript sources and publish code-scanning results                                                                 | Repository checkout; no application build required     | GitHub-hosted Ubuntu runner; least-privilege job token |
| Dependency updates | Open weekly version-update pull requests for Node packages and GitHub Actions                                                               | Package manifests, lockfile, and workflow definitions  | Dependabot service                                     |

## Requirements Matrix

### Functional Requirements

| ID      | Requirement                                                 | Priority | Acceptance Criteria                                                                                                                                                                                  |
| ------- | ----------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-001 | Verify every change targeting `main`                        | High     | CI runs on each push and pull request; a failing validation, test, or build fails the job                                                                                                            |
| REQ-002 | Verify the repository on a weekly cadence                   | High     | CI and CodeQL each run on a weekly schedule without a repository change                                                                                                                              |
| REQ-003 | Install the exact locked dependency graph                   | High     | CI rejects a lockfile mismatch and never resolves a different dependency set silently                                                                                                                |
| REQ-004 | Publish code-scanning results for JavaScript/TypeScript     | High     | CodeQL analysis runs on pushes, pull requests, and the weekly schedule and uploads findings to code scanning                                                                                         |
| REQ-005 | Keep Node packages and GitHub Actions current               | High     | Dependabot checks both ecosystems weekly for version updates; minor and patch updates are grouped; at most five open version-update pull requests per ecosystem; security updates remain independent |
| REQ-006 | Reuse the same gates for update pull requests               | High     | Dependabot pull requests trigger CI and CodeQL like any other change                                                                                                                                 |
| REQ-007 | Keep deployment out of scope                                | High     | No job publishes artifacts, creates releases, or deploys the site                                                                                                                                    |
| REQ-008 | Allow on-demand re-verification                             | Medium   | CI and CodeQL can be started manually without creating a commit                                                                                                                                      |
| REQ-009 | Keep every committed file within the deployment size budget | High     | Any staged or tracked file at or above 25 MiB is rejected; `.gitallowed` does not exempt the size limit                                                                                              |

### Security Requirements

| ID      | Requirement                              | Implementation Constraint                                                                                                            |
| ------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-001 | Use least-privilege workflow permissions | Default workflow token is read-only for repository contents; write permissions are limited to code-scanning upload in the CodeQL job |
| SEC-002 | Do not require stored secrets            | Use the built-in GitHub token and the Dependabot service identity; no repository, environment, or organization secret is required    |
| SEC-003 | Keep untrusted pull requests isolated    | Pull requests from forks receive read-only repository access; no secret-bearing step runs for them                                   |
| SEC-004 | Restrict executable dependencies         | Workflow actions are referenced by reviewed major versions; Dependabot monitors GitHub Actions for updates                           |
| SEC-005 | Prevent unnecessary credential exposure  | CI performs read-only verification and does not create commits, releases, packages, or pull requests                                 |

### Performance Requirements

| ID       | Metric                     | Target                                                                                                   | Measurement Method                  |
| -------- | -------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| PERF-001 | CI wall-clock duration     | At most 20 minutes on a standard hosted runner                                                           | GitHub Actions job duration         |
| PERF-002 | CodeQL wall-clock duration | At most 30 minutes on a standard hosted runner                                                           | GitHub Actions job duration         |
| PERF-003 | Stale-run cancellation     | A newer run for the same workflow and ref cancels the older in-progress run                              | GitHub Actions concurrency behavior |
| PERF-004 | Dependency-update noise    | At most five open Dependabot version-update pull requests per ecosystem; minor and patch updates grouped | Dependabot pull-request list        |
| PERF-005 | Weekly schedule timing     | Off the top of the hour, on Monday                                                                       | Workflow schedule definition        |

## Input/Output Contracts

### Inputs

```yaml
change_triggers:
  push_branch: main
  pull_request_target: main
weekly_schedule: enabled
manual_dispatch: enabled
dependency_update_scopes:
  - node_packages
  - github_actions
```

### Outputs

```yaml
ci_result: success | failure
code_scanning_results: published_alerts | analysis_failure
dependency_pull_requests: grouped_update_prs
deployment_artifact: none
```

### Secrets & Variables

| Type                | Name         | Purpose                                                                    | Scope            |
| ------------------- | ------------ | -------------------------------------------------------------------------- | ---------------- |
| Built-in token      | GitHub token | Read repository contents; upload code-scanning results from the CodeQL job | Per workflow run |
| Service identity    | Dependabot   | Open and update dependency pull requests                                   | Repository       |
| Repository variable | None         | No custom variables are required                                           | Not applicable   |

## Execution Constraints

### Runtime Constraints

- **Timeout**: CI is limited to 20 minutes; CodeQL is limited to 30 minutes.
- **Concurrency**: One active run per workflow and ref; newer CI or CodeQL runs cancel older in-progress runs.
- **Resource Limits**: Standard GitHub-hosted Ubuntu runner; no self-hosted or larger-runner requirement.

### Environmental Constraints

- **Runner Requirements**: Ubuntu Linux with Node.js LTS and the repository's pinned package-manager version.
- **Network Access**: GitHub, the Node package registry, and the package-manager cache endpoint are required during installation and analysis.
- **Permissions**: CI has repository read access only; CodeQL additionally needs to read actions and packages and to write code-scanning results.
- **Repository Assumptions**: Code scanning must be available to the repository (public repository or enabled GitHub Advanced Security); branch protection and rulesets are managed outside these workflows.

## Error Handling Strategy

| Error Type                                               | Response                                                  | Recovery Action                                                                                     |
| -------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Dependency installation fails                            | CI fails before validation or tests                       | Correct the manifest or lockfile and push a new commit; rerun manually if the failure was transient |
| Content, type, test, or build failure                    | CI job fails and reports the failing step                 | Fix the underlying issue, push, and let the pull request checks rerun                               |
| CodeQL analysis fails                                    | CodeQL job fails and does not publish a complete analysis | Inspect job logs, correct the workflow or repository configuration, then rerun                      |
| CodeQL finds new alerts                                  | Analysis succeeds and code-scanning alerts are published  | Triage in the Security view; merge blocking depends on repository rulesets                          |
| Dependabot pull request fails CI                         | Update pull request remains unmerged                      | Fix compatibility in the branch or rebase/rerun after the upstream issue is addressed               |
| Scheduled workflow is displaced by repository inactivity | The weekly run is paused by GitHub                        | Reactivate the workflow or run it manually after the next repository change                         |
| Pull request comes from a fork                           | CI and CodeQL still run with read-only token permissions  | A maintainer reviews the results; no secret-bearing operation is expected                           |

## Quality Gates

### Gate Definitions

| Gate                    | Criteria                                                                                   | Bypass Conditions                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Repository verification | Content/type validation, single-file size budget, unit tests, and static build all succeed | A repository administrator may override branch rules; the workflow itself does not bypass failures      |
| Code scanning           | JavaScript/TypeScript analysis completes and publishes alerts                              | Merging with alerts depends on repository rulesets; the workflow does not auto-fix or suppress findings |
| Dependency update       | Updated pull request passes the same verification and code-scanning checks                 | Maintainers may close or defer an update pull request; no auto-merge is configured                      |

## Monitoring & Observability

### Key Metrics

- **Success Rate**: CI and CodeQL should complete successfully for unchanged passing revisions.
- **Execution Time**: CI at most 20 minutes; CodeQL at most 30 minutes.
- **Dependency Freshness**: Weekly Dependabot version-update runs; security updates are independent; at most five open version-update pull requests per ecosystem.
- **Alert Backlog**: Open code-scanning alerts reviewed through GitHub Security.

### Alerting

| Condition                                               | Severity | Notification Target                                                   |
| ------------------------------------------------------- | -------- | --------------------------------------------------------------------- |
| CI or CodeQL run fails                                  | High     | Repository watchers and pull-request authors via GitHub notifications |
| New code-scanning alert                                 | High     | Repository security maintainers via GitHub Security                   |
| Weekly Dependabot check opens or updates a pull request | Medium   | Repository maintainers via GitHub notifications                       |
| Weekly run does not occur                               | Medium   | Repository maintainers inspecting Actions schedules                   |

## Integration Points

### External Systems

| System                | Integration Type      | Data Exchange                                                | SLA Requirements                                                                                                        |
| --------------------- | --------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| GitHub Actions        | Workflow execution    | Workflow definitions, check results, and logs                | Weekly schedule and on-change execution                                                                                 |
| GitHub code scanning  | Security analysis     | Analysis results and alerts                                  | Available for push, pull request, and manual runs                                                                       |
| GitHub Dependabot     | Dependency management | Manifests, lockfile, workflow definitions, and pull requests | Weekly version-update check; at most five open version-update pull requests per ecosystem; security updates independent |
| Node package registry | Dependency source     | Package metadata and locked tarballs                         | Available during dependency installation                                                                                |

### Dependent Workflows

| Workflow        | Relationship                                            | Trigger Mechanism                                       |
| --------------- | ------------------------------------------------------- | ------------------------------------------------------- |
| CI verification | Analyzes dependency-update pull requests                | Pull request event from Dependabot                      |
| CodeQL analysis | Analyzes the same revisions as CI, independently        | Push, pull request, weekly schedule, or manual dispatch |
| Dependabot      | Supplies dependency pull requests to both CI and CodeQL | Weekly schedule                                         |

## Compliance & Governance

### Audit Requirements

- **Execution Logs**: Retained according to GitHub Actions retention settings.
- **Approval Gates**: No workflow-level approval; branch rulesets or environment protection may add approval requirements.
- **Change Control**: Update this specification before changing triggers, permissions, schedules, or quality gates.

### Security Controls

- **Access Control**: Repository permissions govern who can edit workflows and dispatch runs; workflow tokens are minimized per job.
- **Secret Management**: No stored secrets are required; built-in and service tokens are used.
- **Vulnerability Scanning**: CodeQL runs on changes and weekly; Dependabot checks Node packages and GitHub Actions weekly; security advisories remain enabled through repository settings.

## Edge Cases & Exceptions

### Scenario Matrix

| Scenario                                          | Expected Behavior                                                                                                        | Validation Method                                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| A push and its pull request update occur together | Separate workflow runs may occur; concurrency cancels stale runs on the same ref                                         | Trigger a push and pull request and inspect run history                                                                    |
| Weekly schedule fires during a manual run         | The newer run supersedes the older in-progress run for the same ref                                                      | Start a manual run near the schedule and inspect concurrency                                                               |
| A lockfile is inconsistent with the manifest      | CI fails during installation before validation begins                                                                    | Change a manifest without updating the lockfile and confirm failure                                                        |
| A Dependabot update breaks tests                  | The update pull request fails CI and is not merged                                                                       | Simulate a failing dependency update in a pull request                                                                     |
| A pull request changes only documentation         | CI and CodeQL still run because no path filter excludes documentation                                                    | Open a documentation-only pull request and inspect checks                                                                  |
| A major dependency update arrives                 | Dependabot opens it separately from grouped minor/patch updates                                                          | Inspect Dependabot pull requests after a major release                                                                     |
| A security advisory is published                  | Dependabot may open a security-update pull request outside the weekly version-update schedule                            | Enable security updates in repository settings and inspect pull requests                                                   |
| A file at or above 25 MiB is staged               | The local pre-commit gate rejects the commit before it is created; CI also rejects a tracked file that bypasses the gate | Stage a sparse file at or above the limit and confirm rejection, then confirm the repository test fails for a tracked file |
| Code scanning is unavailable to the repository    | CodeQL may fail to upload results; the repository must enable code scanning or adjust the workflow                       | Check repository security settings and workflow logs                                                                       |
| A scheduled workflow is paused after inactivity   | No weekly run occurs until the workflow is reactivated                                                                   | Inspect the Actions schedule and run history                                                                               |

## Validation Criteria

### Workflow Validation

- **VLD-001**: Workflow definitions pass the repository workflow linter with no workflow-expression or schema errors.
- **VLD-002**: Push, pull-request, weekly-schedule, and manual-dispatch triggers are accepted by GitHub Actions.
- **VLD-003**: Dependabot configuration parses and declares weekly checks for both Node packages and GitHub Actions.
- **VLD-004**: Workflow default permissions are read-only, with code-scanning write permission confined to the CodeQL job.
- **VLD-005**: A clean dependency installation followed by repository validation, tests, and static build succeeds locally.
- **VLD-006**: No workflow job deploys, publishes, or creates a release.
- **VLD-007**: No tracked or staged file reaches 25 MiB; `.gitallowed` entries cannot exempt the size limit.

### Performance Benchmarks

- **PERF-001**: CI finishes within 20 minutes on a standard hosted runner.
- **PERF-002**: CodeQL finishes within 30 minutes on a standard hosted runner.
- **PERF-003**: Weekly schedules run on Monday and avoid the start of the hour.

## Change Management

### Update Process

1. **Specification Update**: Modify this document first.
2. **Review & Approval**: Review the change with repository maintainers.
3. **Implementation**: Apply the change to the workflow and Dependabot definitions.
4. **Testing**: Validate workflow syntax, permissions, triggers, and a clean local verification run.
5. **Deployment**: Merge to the default branch and observe the next push, pull-request, or scheduled run.

### Version History

| Version | Date       | Changes                                                         | Author      |
| ------- | ---------- | --------------------------------------------------------------- | ----------- |
| 1.0     | 2027-01-01 | Initial specification for CI, CodeQL, and Dependabot automation | DevOps Team |
| 1.1     | 2027-01-01 | Add the 25 MiB single-file constraint to verification gates     | DevOps Team |

## Related Specifications

- [Repository README](../README.md)
- [Design baseline](../docs/DESIGN.md)
- [Asset guide](../docs/ASSET_GUIDE.md)
