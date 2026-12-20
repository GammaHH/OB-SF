# Global user execution preferences

- For ordinary manual maintenance, do not directly execute analysis, compilation
  or syntax-check commands; provide a complete PowerShell command block instead.
- In an explicitly authorized, scoped autonomous development cycle, the agent
  may execute focused tests, full regression, compilation, syntax checks and
  existing Parser validation, including necessary reruns within at most three
  repair attempts, without requesting execution by the user each time.
- For long-running analysis, keep the command in the foreground and redirect
  stdout and stderr to clearly named log files when appropriate.
- Continue analysis after the user provides the command output or logs.

## Agent cooperation and Git workflow

- **Workflow first / quota efficiency:** read the applicable SOP and source of
  truth; reuse existing tools and valid evidence. Prefer deterministic commands
  and structured summaries over repeated model calls. Do not repeat verified
  work when its inputs, version, environment and acceptance criteria are
  unchanged.
- **Execution mode and Git authority:** default to manual Git: the user commits,
  pushes and creates PRs. Autonomous Git publication requires explicit user
  authorization in the session's task instructions, identifying the repository,
  development branch, scope and permitted Git operations. Within that scope, the
  agent may review, commit, push and create or update its own PR at milestones.
  CLI, Desktop, worktree and cloud interfaces do not grant authority by
  themselves. Viewing, pinning or resuming a session does not change its
  existing authorization; on resume, verify that the recorded user authorization
  still covers the task. If authority or scope is unclear, use manual Git. PR
  merge requires separate explicit authorization.
- **Single Writer:** before writing or publishing, verify repository root,
  worktree, branch, HEAD, ownership of existing changes and exclusive write
  access. Never switch another session's worktree, overwrite its changes,
  force-push, or write directly to a protected branch.
- **Conflicts:** hand off conflicts confined to project-designated development
  journals to the user. For other conflicts, an authorized autonomous agent may
  integrate the base into its own development branch, resolve code and document
  conflicts by their intended semantics, and obtain applicable regression
  evidence under the execution policy below. For mixed conflicts, resolve only
  authorized non-journal portions and leave journal decisions to the user; do
  not commit unresolved conflicts. Escalate ambiguous semantics, data loss risks
  or out-of-scope changes. Never blindly accept one side or overwrite manual
  content.
- **PR/CI polling:** use GitHub CLI (`gh`) for read-only, deterministic status
  queries. For the same PR, leave at least 300 seconds between polling checks.
  Prefer independent authorized work while CI runs. When waiting is necessary,
  allow only one bounded, cancellable foreground polling process at a time. The
  default total wall-clock budget for one acceptance wait is 60 minutes from its
  first polling check, including gaps between tool calls. Each call is limited
  by the smaller of its tool timeout and the remaining budget. If a tool's time
  limit ends a call, a subsequent bounded call is allowed only after the
  previous process has terminated, the 300-second interval has been met, and the
  original deadline remains in the future. This is not timeout evasion; retain
  the original deadline and last-check time across calls and session handoffs.
  Stop on a terminal result, closed/merged PR, total timeout,
  authentication/permission failure, unresolved connection failure or
  cancellation. Record the PR, head SHA, observed state and recovery condition.
  Do not reset the deadline merely to continue waiting; a new authorized
  acceptance cycle for an actual corrective commit is distinct from restarting
  an expired wait. No periodic LLM calls merely to query status, duplicate
  watchers, new scheduled tasks or persistent monitoring services for CI. This
  narrow foreground GitHub status polling exception does not relax analysis/test
  execution rules.
- **Acceptance:** verify the current PR head SHA and its required CI runs; a new
  head (including manual conflict resolution) invalidates old acceptance
  evidence. Check that new permanent regression tests actually ran. Use existing
  repair limits (default three attempts); preserve failure evidence and never
  weaken tests or acceptance standards. A pending or unverified result is not
  PASS.
- **Non-blocking development, blocking acceptance:** record blockers, affected
  scope and recovery conditions; continue only independent authorized work. Save
  a durable checkpoint if unable to proceed. No bypass of sandbox, tool
  permissions or safety review, no retry of denied actions through other means,
  no extra Credits purchases. If publication is blocked, supply manual commands
  and wait for the user's evidence. PR merge remains a user decision unless
  separately and explicitly authorized.

Git authority alone does not grant local execution authority. Ordinary manual
maintenance remains user-run by default. Explicit authorization for a scoped
autonomous repair/acceptance cycle includes focused tests, full regression,
compilation, syntax checks and existing Parser validation, including necessary
reruns within the authorized repair limit (default three attempts). Do not ask
the user to execute each round. New scope, changed acceptance criteria or
exhausted limits require renewed authorization. Ghidra, reverse engineering,
production deployment and other restricted operations retain their separate
authorization requirements. Sandbox, tool permissions and safety review remain
in force. Request intervention for actual permission blockers and continue
independent authorized work. Explicitly user-run procedures remain user-run.

Existing, normally enabled Git/agent hooks triggered automatically by an
otherwise authorized operation are not direct agent execution of analysis
scripts. Let them run under their normal trust and security rules; never use
`--no-verify`, disable hooks, alter trust records, or invoke another operation
as a pretext to bypass execution restrictions or a failed hook.

## Workspace Governance

- **HH production use and validation:** `D:\OB-SF` is HH's dedicated live-use
  and complete UAT workspace, permanently on the existing `validation` branch.
  Never switch it to `main`. Do not overwrite HH's BIO, Obsidian settings, or
  manual edits without explicit authorization. Do not create a separate
  `OB-SF-Validation` directory.
- **Formal development:** Manage `main`, Codex development workspaces, and Git
  worktrees under `D:\OB-SF-Codex`. Prefer its `worktrees\` directory for
  additional registered worktrees. Do not create scattered repository copies
  without authorization. Preserve existing worktrees for incomplete phases.
- **Acceptance handoff:** Prepare runnable candidates and complete engineering
  testing and independent review in the development workspace. Integrate the
  candidate into `validation` only with HH's explicit authorization. HH runs
  full UAT in `D:\OB-SF`; the `validation` branch also owns integration testing,
  human acceptance, and path optimization commits. Do not create temporary UAT
  vaults at the root of drive D without authorization.
- **Archive:** `D:\OB-SF-Archive` holds concise long-term evidence, independent
  review reports, acceptance receipts, and necessary irreproducible original
  evidence. Avoid duplicate evidence, complete engineering copies, and
  rebuildable intermediate artifacts. Historical UAT vaults are evidence
  sources; preserve the necessary records and isolate obsolete vaults. Never
  copy a complete historical UAT vault over `D:\OB-SF`.
- **Phase closure:** After each formally closed development phase, update the
  checkpoint, archive evidence, inventory and clean up worktrees and obsolete
  UAT packages, and check for unmerged work and unique local data. Follow the
  existing Single Writer, acceptance, and permission rules during cleanup.
- **Recoverable cleanup:** Isolate deletion candidates in
  `D:\OB-SF-PENDING-DELETE\<timestamp>`. Before moving, preserve necessary
  evidence and verify source/destination paths, file counts, and SHA-256.
  Permanent deletion requires HH's explicit approval.
- **Compatibility and permissions:** Use Git-supported worktree operations or a
  verified recoverable backup before unregistering a worktree. Preserve active
  workspaces, unresolved changes and unknown dependencies until their ownership
  and recovery conditions are resolved. Report tooling constraints without
  changing global Codex settings or bypassing security or trust rules.

## Windows reverse-engineering execution policy

The user's primary shell is PowerShell 7 (`pwsh`).

The agent writes/reasons/edits files. The user executes foreground
reverse-engineering commands.

### Hard rule: never directly invoke BAT/CMD tools from PowerShell

PowerShell 7 on this machine may convert stderr emitted through `.bat` or
`.cmd` launchers into `NativeCommandError` records. This has been observed with
Ghidra's `analyzeHeadless.bat`.

Never invoke a `.bat` or `.cmd` launcher with PowerShell's call operator, such
as `& $BatFile ...`. Do not attempt to compensate with error-action settings or
PowerShell redirection (`1>`, `2>`, `*>`, or `2>&1`); those methods have already
produced unreliable behavior in this environment.

### Required BAT/CMD execution pattern

Always execute `.bat` and `.cmd` tools through an explicit `cmd.exe` child
process, isolated from PowerShell's native stderr handling:

```powershell
$Process = Start-Process `
    -FilePath $env:ComSpec `
    -ArgumentList @('/d', '/s', '/c', $CommandLine) `
    -Wait `
    -PassThru `
    -NoNewWindow `
    -RedirectStandardOutput $Stdout `
    -RedirectStandardError $Stderr

$ExitCode = $Process.ExitCode
```

Construct `$CommandLine` with correct Windows CMD quoting. For Ghidra, invoke
`D:\RE-Toolkit\tools\ghidra\12.1.4\support\analyzeHeadless.bat` through
`cmd.exe`, never through PowerShell's call operator.

### Native stderr and exit-code policy

`stderr != failure`. Java/Ghidra warnings are diagnostic unless corroborated by
an actual failure.

PowerShell `ExecutionPolicy` controls whether PowerShell scripts may execute. It
is unrelated to stderr produced by ordinary native processes such as Java or
Ghidra. Never change machine ExecutionPolicy to handle native stderr warnings.

Before every native-process run:

- resolve a single executable path (not an array of application aliases); verify
  the intended executable and version when multiple matches exist;
- initialize the run-specific exit-code variable to `$null`;
- never reuse an exit code from an earlier invocation;
- separately record whether the process invocation reached completion;
- capture the exit code only after confirmed process completion; and
- never treat stderr content alone as failure.

If `$ErrorActionPreference = 'Stop'` causes a native stderr warning to interrupt
PowerShell control flow, use the isolated `cmd.exe`/`Start-Process`
native-process wrapper. Do not change ExecutionPolicy as a workaround.

Exit code zero may be necessary, but it is insufficient evidence of success.
Validate all applicable signals: process exit code, stdout, stderr, requested
script completion, fresh expected artifact, and artifact validity.

### Ghidra success criteria

A Ghidra headless job succeeds only when:

- `cmd.exe` and Ghidra exit successfully;
- stdout contains no `ERROR REPORT SCRIPT ERROR`, `SCRIPT ERROR`, or uncaught
  exception associated with the requested script;
- the intended program/project was opened;
- the requested postScript ran;
- the expected artifact was created by this run; and
- the artifact is non-empty and structurally valid.

Never report Ghidra success from process exit code alone.

### Fresh output policy

Use timestamped output filenames by default. Never reuse a fixed output filename
for a script requiring a new file. Before execution, verify the intended output
does not exist. After execution, verify that it exists, is fresh, and parses or
otherwise validates. Never silently delete an old artifact.

### Shared Ghidra environment

Use the shared reverse-engineering toolkit at `D:\RE-Toolkit`:

- Ghidra: `D:\RE-Toolkit\tools\ghidra\12.1.4`
- APPDATA: `D:\RE-Toolkit\state\ghidra\Roaming`
- LOCALAPPDATA: `D:\RE-Toolkit\state\ghidra\Local`

Set the child-process environment to these state directories before launching
Ghidra. Do not fall back to the default user Ghidra state unless explicitly
requested. Project-specific Ghidra projects, scripts, exports, notes, and logs
remain inside the relevant project.

### Long-running analysis policy

For Ghidra, decompilers, renderers, test suites, and similar tools:

- one foreground process only;
- no parallel duplicates or automatic retries; only authorized, evidence-driven
  regression reruns under the scoped repair/acceptance policy above are
  excepted;
- no background monitoring loops or PID/CPU polling (the bounded foreground
  GitHub CLI status polling exception above is not analysis monitoring);
- separate project-local stdout and stderr logs;
- timestamped outputs; and
- for user-run procedures, wait for the user to return the artifacts.

If execution fails, inspect the evidence and change only one relevant execution
mechanism at a time.
