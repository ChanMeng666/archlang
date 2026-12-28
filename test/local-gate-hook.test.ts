/** .claude/hooks/local-gate.mjs; .claude/hooks/local-gate.mjs RULES. */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs hook with no type declarations.
import { decide, generatedArtifacts, RULES, verdict } from "../.claude/hooks/local-gate.mjs";
import { renderGeneratedArtifacts } from "../scripts/gen-generated-artifacts.js";
import { GENERATED_ARTIFACTS_JSON, GENERATORS } from "../scripts/generators.js";
import { runs } from "./setup/fast-check.js";

const here = resolve(__dirname, "..");
const check = (command: string, cwd = here): string | null => verdict(command, cwd, here);

let scratch = "";
let other = "";
let otherWorktree = "";

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "local-gate-"));
  other = join(scratch, "other");
  otherWorktree = join(scratch, "other-wt");
  const git = (...args: string[]) => execFileSync("git", args, { stdio: "ignore" });
  git("init", "-q", other);
  // The hook asks for the common Git directory. An orphan worktree (git 2.42 or later) shares it without a seed commit.
  git("-C", other, "worktree", "add", "-q", "--orphan", otherWorktree);
});

afterAll(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe(".claude/hooks/local-gate.mjs", () => {
  it("blocks heavy suites run in this repository", () => {
    expect(check("npx vitest run test/keep.test.ts")).toBe("vitest");
    expect(check("timeout 200 npx vitest run a.test.ts $(git grep -l foo -- 'test/*.ts')")).toBe("vitest");
    expect(check("npm run check")).toBe("npm run check");
    expect(check("cd test && npx vitest run keep")).toBe("vitest");
    // A workspace's e2e, as ci.yml runs check:3d's passes.
    expect(check("npm -w packages/archlang-3d run e2e -- --pass=suite")).toBe("e2e / bench");
    expect(check("npm --workspace=packages/archlang-3d run e2e")).toBe("e2e / bench");
    expect(check("npm run e2e:docs")).toBe("e2e / bench");
  });

  it("blocks a suite however npm's options are placed, and the 3D suite started through tsx (TR4)", () => {
    const e2e = [
      "npm --prefix packages/archlang-3d run e2e",
      "npm --prefix=packages/archlang-3d run e2e",
      "npm -C packages/archlang-3d run e2e",
      "npm run --prefix packages/archlang-3d e2e",
      "npm run -w packages/archlang-3d e2e",
      "npm run --workspace packages/archlang-3d e2e -- --pass=suite",
      "npm run --workspace=packages/archlang-3d --silent e2e",
      "npm -ws run e2e",
      "npm --workspaces --if-present run e2e",
      "npm run -ws --if-present e2e",
      "npm -s -w a -w b run e2e",
      "npm --loglevel error run bench",
      "npm run-script -w packages/archlang-3d e2e",
      "npm.cmd -w packages/archlang-3d run e2e",
      "npx tsx packages/archlang-3d/scripts/e2e.ts",
      "cd packages/archlang-3d && npx tsx scripts/e2e.ts --pass=suite",
      "npx --yes tsx scripts/e2e.ts",
      "cd packages/archlang-3d/scripts && npx tsx e2e.ts",
      "npx tsx --tsconfig tsconfig.json scripts/e2e.ts",
      "tsx scripts\\e2e.ts",
      "node_modules/.bin/tsx scripts/e2e.ts",
      "node --import tsx packages/archlang-3d/scripts/e2e.ts",
      'npx tsx "packages/archlang-3d/scripts/e2e.ts"',
      'timeout 900 tsx "$PWD/packages/archlang-3d/scripts/e2e.ts"',
      "bash -c 'npx tsx scripts/e2e.ts'",
      'node --import tsx "packages/archlang-3d/scripts/e2e.ts"',
      "node --import=tsx scripts/e2e.ts",
      "npx tsx@4 scripts/e2e.ts",
      "npm run -- e2e",
      "npm run --loglevel error e2e",
      "echo a\ntsx scripts/e2e.ts",
    ];
    for (const command of e2e) expect(check(command), command).toBe("e2e / bench");
    // The same option places before the other suites.
    expect(check("npm -w packages/mcp test")).toBe("npm test");
    expect(check("npm run -ws test")).toBe("npm test");
    expect(check("npm --silent test")).toBe("npm test");
    expect(check("npm run -w packages/mcp check")).toBe("npm run check");
    expect(check("npm --loglevel error test")).toBe("npm test");
    expect(check("npm run \\\n  test")).toBe("npm test");
  }, 30_000);

  it("lets other calls with those options, and mentions of the 3D suite, through (TR4)", () => {
    for (const command of [
      "npm run -s lookup -- TR4",
      "npm run -s check:quick",
      "npm --prefix docs-site run build",
      "npm -w packages/archlang-3d run build",
      "npm run -w packages/archlang-3d prove:pack",
      "npm run cli -- compile e2e.arch",
      "npm -g install test",
      "npm install -D test",
      "npx tsx scripts/gen-3d-assets.ts",
      "npx tsx packages/archlang-3d/scripts/prove-pack.ts",
      "cat packages/archlang-3d/scripts/e2e.ts",
      "npx biome check a.tsx packages/archlang-3d/scripts/e2e.ts",
      "npx tsx scripts/x.ts; cat scripts/e2e.ts",
      'git commit -m "npx tsx scripts/e2e.ts"',
      // Two commands, one a line, are not one npm call.
      "npm -v\ntest -f x",
      "npm -s run lint\ntest -f x",
      "npm --version\r\ntest -f x",
      "npm --prefix docs-site run build; test -f x",
      // tsx as a word, not a command.
      "grep -n tsx packages/archlang-3d/scripts/e2e.ts",
      "node scripts/x.mjs tsx.txt scripts/e2e.ts",
    ])
      expect(check(command), command).toBeNull();
  }, 30_000);

  it("reads npm's -C as --prefix, and git's -C as nothing of npm's (TR4)", () => {
    expect(check(`npm -C ${other} run check`)).toBeNull();
    expect(check(`npm -C "${other}" test`)).toBeNull();
    expect(check(`npm -C ${here} run check`, other)).toBe("npm run check");
    // Which folder is meant cannot be told, or the option moves another call than the heavy one.
    for (const command of [
      `cd ${other} && npm -C ${here} run check`,
      `npm -C ${other} run x && npm run check`,
      `npm -C ${other} run x && npm -C ${here} run check`,
      `npm --prefix ${other} -C ${here} run check`,
    ])
      expect(check(command), command).toBe("npm run check");
    expect(check(`npm -C ${other} run x && bash -c 'npx vitest run'`)).toBe("vitest");
    expect(check(`npm -C ${other} run x && tsx scripts/e2e.ts`)).toBe("e2e / bench");
    // git's -C, and the script's own argument after `--`.
    expect(check(`git -C ${other} status && npm run check`)).toBe("npm run check");
    expect(check(`npm run check -- -C ${other}`)).toBe("npm run check");
  }, 30_000);

  it("reads a long command in a time that grows with its length, whatever is repeated in it", () => {
    // Quadratic on any of these, 200 kB would not end within the test's time limit.
    for (const unit of ["--prefix -w ", "-a b ", "-a ", "npm -a ", "npm -w ", "npm -C x ", "npm run -a ", "-w run "])
      expect(check(`npm ${unit.repeat(200_000 / unit.length)}x`), unit).toBeNull();
    for (const unit of ["tsx ", "npx tsx ", "; tsx a", "node --import tsx ", " "])
      expect(check(`tsx ${unit.repeat(200_000 / unit.length)}x`), unit).toBeNull();
  }, 60_000);

  it("keeps the live demo check in the release instructions and blocks an unmarked run", () => {
    const checklist = readFileSync(join(here, ".claude/commands/release-check.md"), "utf8");
    const live = /`(E2E_PROD=1 [^`\r\n]+ --grep @prod)` #allow-local-heavy/.exec(checklist)?.[1];
    if (!live) throw new Error("Missing marked @prod check in the release checklist");
    expect(readFileSync(join(here, "docs/agents/cloud.md"), "utf8")).toContain(live);
    expect(check(live)).toBe("e2e / bench");
  });

  it("lets the local gate and mentions through", () => {
    expect(check("npm run check:quick")).toBeNull();
    expect(check('git commit -m "ran npm run check and vitest"')).toBeNull();
    expect(check("npx vitest run x  #allow-local-heavy release gate")).toBeNull();
  });

  it("blocks every run of check:drift, typecheck:all or check:3d, and any unquoted read that names one", () => {
    // The accepted cost: a read that names the script unquoted is blocked too, since no reader
    // exemption survived review (sed `e`, awk system(), write-then-run, xargs/read from a file,
    // PowerShell `npm run (cat f)`). Quote the name to search for it (`grep -n "check:3d" x`).
    const reads = [
      "grep -rn check:3d .github/workflows",
      "git log --oneline -S typecheck:all",
      "for s in check:drift typecheck:all check:3d; do grep -n $s package.json; done",
    ];
    for (const command of reads) expect(check(command), command).not.toBeNull();
    expect(check('grep -rn "check:3d" .github/workflows'), "a quoted name is data").toBeNull();
    // Each of these runs one (review of CG39: a narrowed pattern let them through).
    const runs = [
      "npm run check:drift",
      "for s in check:drift typecheck:all; do npm run $s; done",
      "for s in check:3d; do grep -n $s package.json; npm run $s; done",
      "s=check:drift; npm run $s",
      "echo typecheck:all | xargs npm run",
      "echo check:3d | bash",
      "npm --silent run check:drift",
      "npm -s run check:drift",
      "npm --loglevel=error run typecheck:all",
      "npm run --silent --if-present check:3d",
      "npm run -w . check:3d",
      "npm run --workspace=. check:3d",
      "npm.cmd run check:drift",
      "npm rum check:drift",
      "npm run \\\ncheck:drift",
      "npm run $(echo check:drift)",
      "git -c alias.x=!npm x run check:3d",
      "node --run typecheck:all",
      "pnpm check:3d",
      "grep -c x f && npm run typecheck:all",
    ];
    for (const command of runs) expect(check(command), command).not.toBeNull();
  }, 30_000);

  it("leaves a command that runs in another repository to that repository", () => {
    expect(check(`cd ${other} && npm run check`)).toBeNull();
    expect(check(`cd "${other}" && npx vitest run`)).toBeNull();
    expect(check(`Set-Location "${other}"; npm test`)).toBeNull();
    expect(check(`npm --prefix ${other} run check`)).toBeNull();
    expect(check("npm run check", other)).toBeNull();
  }, 30_000);

  it("treats every worktree of a repository as that repository", () => {
    expect(verdict("npm test", otherWorktree, other)).toBe("npm test");
    // The hook gives the same answer for a folder whose repository it cannot read. It read this one: asked for
    // our repository, it tells the worktree is another's.
    expect(verdict("npm test", otherWorktree, here)).toBeNull();
  });

  it("fails closed when the target directory cannot be read or told", () => {
    expect(check(`cd ${join(scratch, "missing")} && npm run check`)).toBe("npm run check");
    expect(check(`cd ${other} && cd ${here} && npm test`)).toBe("npm test");
    expect(check(`cd ${other} && cd - && npm test`)).toBe("npm test");
    expect(check(`pushd ${other}; popd; npm test`)).toBe("npm test");
    expect(check(`cd ${other} || npm test`)).toBe("npm test");
    expect(check(`cd ${other} && npm --prefix ${here} test`)).toBe("npm test");
    expect(check(`npm --prefix ${other} run x && npm --prefix ${here} test`)).toBe("npm test");
    expect(check(`npm --prefix ${other} run x && npm test`)).toBe("npm test");
  }, 30_000);

  it("does not count directory changes or || inside quotes, or || after the heavy call", () => {
    expect(check(`cd ${other} && npm test || echo failed`)).toBeNull();
    expect(check(`cd ${other} && git commit -m "fix; cd later" && npm test`)).toBeNull();
    expect(check(`cd ${other} && git log --format="a||b" && npm test`)).toBeNull();
  });

  it("reads PowerShell's location aliases", () => {
    expect(check(`Push-Location "${other}"; npm test`)).toBeNull();
    expect(check(`sl "${other}"; npm test`)).toBeNull();
  });

  // Card SR7.78: two executors ran vitest through `Invoke-Expression '…'` and `cmd /c "…"`, and the
  // hook, which empties quoted text before it matches, let both through.
  it("reads the command an inline launcher is handed in quotes", () => {
    const blocked: Array<[string, string]> = [
      ["Invoke-Expression 'npx vitest run test/keep.test.ts'", "vitest"],
      ['iex "npx vitest run x"', "vitest"],
      ["iex('npx vitest run x')", "vitest"],
      ["iex ('npx vitest run x')", "vitest"],
      ["Invoke-Expression -Command 'npm test'", "npm test"],
      ['cmd /c "npx vitest run x"', "vitest"],
      ['cmd.exe /d /c "npm test"', "npm test"],
      ['cmd /c"npx vitest run x"', "vitest"],
      ['cmd /d/c "npm test"', "npm test"],
      ['C:\\Windows\\System32\\cmd.exe /k "npm run check"', "npm run check"],
      ['pwsh -c "npx vitest run x"', "vitest"],
      ["pwsh -NoProfile -ExecutionPolicy Bypass -Command 'npm run check'", "npm run check"],
      ['powershell -NoProfile -Command "npx vitest run x"', "vitest"],
      ['powershell.exe "npm run typecheck:all"', "typecheck:all"],
      ["& pwsh -c 'npm run e2e'", "e2e / bench"],
      ["bash -c 'npx vitest run x'", "vitest"],
      ['sh -c "npm test"', "npm test"],
      ["bash -lc 'npm run check'", "npm run check"],
      ["/usr/bin/bash --norc -c 'vitest run'", "vitest"],
      ["zsh -c 'npm run check:drift'", "check:drift (check:quick runs it)"],
      ["X=1 bash -c 'npx vitest'", "vitest"],
      ['echo hi && bash -c "npx vitest run"', "vitest"],
      // Adjacent quoted pieces are one word; an escaped quote inside double quotes is read.
      ["bash -c 'npx '\"vitest run\"", "vitest"],
      ['bash -c "npx vitest run -t \\"a b\\""', "vitest"],
      // A launcher inside a launcher.
      ["bash -c \"pwsh -c 'npx vitest run'\"", "vitest"],
    ];
    for (const [command, label] of blocked) expect(check(command), command).toBe(label);
    // `#allow-local-heavy` lifts a launched call as it lifts a bare one.
    expect(check("bash -c 'npx vitest run'  #allow-local-heavy release gate")).toBeNull();
  }, 30_000);

  // Review of SR7.78: the shapes the incidents and their near variants take around a launcher.
  it.each(["\\\n", "`\r\n"])(
    "joins %j within a word and across launcher arguments",
    (line) => {
      const shell = line.startsWith("\\") ? "Bash" : "PowerShell";
      const child = shell === "Bash" ? "bash" : "pwsh";
      const read = (text: string) => verdict(text, here, here, 0, shell);
      expect(read(`np${line}m run che${line}ck`)).toBe("npm run check");
      expect(read(`npx --yes ${line}  tsx scripts/e2e.ts`)).toBe("e2e / bench");
      expect(read(`bash ${line}  -c 'npm test'`)).toBe("npm test");
      expect(read(`${child} -c 'npm run ch${line}eck'`)).toBe("npm run check");
      expect(read(`npm run che${line}ck:quick`)).toBeNull();
      expect(read(`git commit -m "npm run ch${line}eck"`)).toBeNull();
      expect(read(`cd "${other}" && np${line}m test`)).toBeNull();
      expect(read("npm run\ncheck")).toBeNull();
    },
    5_000,
  );

  it("reads a PowerShell child with its own line endings under Bash", () => {
    const script = "pwsh -Command 'cd D:\\repo\\archlang\\\nnpm test'";
    expect(verdict(script, here, here, 0, "Bash")).toBe("npm test");
  });

  it("keeps a PowerShell child's newline after a Windows directory separator", () => {
    const script = 'powershell -Command "Set-Location D:\\x\\\nnpm run check"';
    expect(verdict(script, here, here, 0, "PowerShell")).toBe("npm run check");
    expect(verdict("pwsh -c 'npm run che\\\nck'", here, here, 0, "Bash")).toBeNull();
  });

  it("checks both literal and joined lines when a launcher does not specify a shell", () => {
    expect(verdict("npx -c 'echo D:\\x\\\nnpm test'", here, here, 0, "Bash")).toBe("npm test");
    expect(verdict("npx -c 'np\\\nm test'", here, here, 0, "Bash")).toBe("npm test");
    expect(verdict("echo C:\\x\\\nnpm test", here, here, 0, "cmd")).toBe("npm test");
  });

  it("ignores quotes and command text in PowerShell block comments before joining continued commands", () => {
    const read = (text: string) => verdict(text, here, here, 0, "PowerShell");
    for (const comment of ["<# it's done #>", '<# " #>', "<# '\n@\"\n' #>", "<# npm test #>"]) {
      expect(read(`${comment}\r\nnpm run \`\r\n check`), comment).toBe("npm run check");
      expect(read(`${comment} npm run che\`\nck:quick`), comment).toBeNull();
    }
    expect(read("npm <# it's fine #> test")).toBe("npm test");
    expect(read("<# #allow-local-heavy #> npm test")).toBe("npm test");
    for (const unclear of [
      "<# it's open\nnp`\nm test",
      "<# npm test",
      "Write-Output a<#; npm test; #>",
      "<# outer <# inner #> ' #> npm run `\n check",
    ])
      expect(read(unclear), unclear).toBe("ambiguous or unterminated PowerShell block comment");
    expect(read("Write-Output '<#'")).toBeNull();
    expect(read("Write-Output `<#; np`\nm test; Write-Output '#>'")).toBe("npm test");
    expect(read("pwsh -c '<# #allow-local-heavy #> npm test'")).toBe("npm test");
    expect(read("<# it's done #> npm test #allow-local-heavy release gate")).toBeNull();
    expect(read("Write-Output '<#'; np`\nm test; Write-Output '#>'")).toBe("npm test");
    expect(read('Write-Output "<# npm test #>"')).toBeNull();
    expect(verdict('pwsh -c "<# it\'s done #> np`\nm test"', here, here, 0, "Bash")).toBe("npm test");
  });

  it("keeps real commands after apparent openers in PowerShell comments, continued words and literal arguments", () => {
    const read = (s: string) => verdict(s, here, here, 0, "PowerShell");
    for (const prefix of [
      "$a=@{x=1}# it <#",
      "Get-Item 'a'# see <#",
      'Get-Item "a"# see <#',
      "<# a #># see <#",
      "git log --% <#",
    ])
      expect(read(`${prefix}\nnpm test\n#>`), prefix).toBe("npm test");
    const update = "if (1) {# a <#\nnpx vitest -u -t x\n# b #>\n}";
    expect(read(update)).toBe("vitest");
    expect(ruleOf("PowerShell", update)).toBe("filtered-update");
    expect(read("echo a`\n<#; npm test; #>")).not.toBeNull();
    expect(read("$a = @(1,<# it's #>2)")).toBeNull();
    expect(read("git log 1,<#; npm test; #>")).not.toBeNull();
    expect(read("echo a'abc'<#; npm test; #>")).not.toBeNull();
    for (const script of ["./post.sh", "bash post.sh"]) {
      expect(verdict(`${script} 'Fixes <#12>'`, here, here, 0, "Bash")).toBeNull();
      expect(verdict(`${script} 'npm test'`, here, here, 0, "Bash")).toBe("npm test");
    }
    expect(read("pwsh -File x.ps1 -Cmd '<# unfinished'")).not.toBeNull();
    expect(read("<# it's #>\n# '\nget 'a'# <#\nnpm test\n#>\necho 'x'")).toBe("npm test");
    expect(read('echo \'"a""\n# a \' <#\nnpm test\n#>')).toBe("npm test");
  }, 5_000);

  it("only drops a previously visible invocation inside a known PowerShell block", () => {
    // Balanced fragments leave the call on its own unquoted line in the pre-block
    // reading. The generator knows which opener owns it without parsing the output.
    const fragment = fc.constantFrom("echo 'x'", 'echo "y"', "echo a`\nb", "<# ok #>", "# note", "echo '<#'");
    const side = fc.array(fragment, { maxLength: 6 });
    const fake = fc.constantFrom(
      "}# note <#",
      "{# <#",
      "'a'# <#",
      '"b"# <#',
      "<# x #># <#",
      "git --% <#",
      "a`\n<#",
      "a` <#",
      "$a=1# x <#",
      "git log 1,<#",
      "echo a'abc'<#",
    );
    const call = fc.constantFrom("npm test", "npm run check", "npx vitest run", "np`\nm test");
    fc.assert(
      fc.property(side, fake, call, side, fc.constantFrom("\n", "\r\n"), (head, prefix, cmd, tail, eol) => {
        const script = (start: string) => [...head, start, cmd, "#>", ...tail].join(eol);
        const read = (text: string) => verdict(text, here, here, 0, "PowerShell");
        // A neutral word character in place of '<' keeps the old quote,
        // hash and continuation positions but disables block handling.
        const withoutBlocks = (start: string) => read(script(start).replaceAll("<#", "x#"));
        const expected = cmd.startsWith("npx") ? "vitest" : cmd === "npm run check" ? cmd : "npm test";
        expect(withoutBlocks(prefix)).toBe(expected);
        expect(read(script(prefix))).not.toBeNull();
        expect(withoutBlocks("<#")).toBe(expected);
        expect(read(script("<#"))).toBeNull();
      }),
      { seed: 9678, numRuns: runs(200) },
    );
  }, 5_000);

  it("keeps block delimiters inside a here-string as data and reads a nested script in its own shell", () => {
    const data = "$msg = @'\n<# it's open\n@\"\nnpm test\n\"@\n'@\n";
    expect(verdict(`${data}npm run check:quick`, here, here, 0, "PowerShell")).toBeNull();
    expect(verdict(`${data}npm run che\`\nck`, here, here, 0, "PowerShell")).toBe("npm run check");
    const script = "iex @'\n$x = @\"\n<#\n\"@\n<# it's done #> np`\nm test\n'@";
    expect(verdict(script, here, here, 0, "PowerShell")).toBe("npm test");
  });

  it("resumes joining after a PowerShell here-string containing an unmatched quote", () => {
    for (const q of ["'", '"']) {
      const command = `$text = @${q}\r\nit's done\r\n${q}@\r\nnpm run \`\r\n check`;
      expect(verdict(command, here, here, 0, "PowerShell")).toBe("npm run check");
    }
  });

  it("resumes joining after an escaped apostrophe in a Bash ANSI-C string", () => {
    expect(verdict("echo $'it\\'s'; npm \\\n test", here, here, 0, "Bash")).toBe("npm test");
    expect(verdict("echo $'it\\'s npm test'", here, here, 0, "Bash")).toBeNull();
  });

  it("keeps a new command after an escaped escape or a comment, and leaves quoted data alone", () => {
    expect(check("echo text # comment\\\nnpm test")).toBe("npm test");
    expect(check("echo text\\\\\nnpm test")).toBe("npm test");
    expect(check("echo 'npm run che\\\nck'")).toBeNull();
    expect(check("cat <<EOF\nnp\\\nm test\nEOF")).toBeNull();
  }, 5_000);

  it("reads a launcher behind an assignment, a prefix command or a valued option", () => {
    const blocked: Array<[string, string]> = [
      // A PowerShell assignment, a block, a pipeline or a parenthesis around the launcher.
      ['$out = cmd.exe /d /c "npx vitest run 2>&1"', "vitest"],
      ['$out = & cmd.exe /d /c "npx vitest run 2>&1"', "vitest"],
      ["$out = iex 'npx vitest run'", "vitest"],
      ['$x = bash -c "npx vitest run"', "vitest"],
      ["$x=bash -c 'npm test'", "npm test"],
      ['(cmd.exe /d /c "npx vitest run 2>&1") | Out-File x.log', "vitest"],
      ['cmd /c "npx vitest run" 2>&1 | Select-Object -Last 5', "vitest"],
      ["if (Test-Path x) { iex 'npx vitest run' }", "vitest"],
      ['foreach ($f in $fs) { cmd /c "npx vitest run $f" }', "vitest"],
      ["x=$(bash -c 'npx vitest run')", "vitest"],
      // Prefix commands.
      ["timeout 900 bash -c 'npx vitest run'", "vitest"],
      ["timeout -s KILL 900 bash -c 'npm test'", "npm test"],
      ["time bash -c 'npx vitest run'", "vitest"],
      ["env bash -c 'npx vitest run'", "vitest"],
      ["env -u HOME X=1 bash -c 'npx vitest run'", "vitest"],
      ["nohup sh -c 'npm run check' &", "npm run check"],
      ["echo x | xargs -I {} bash -c 'npx vitest run {}'", "vitest"],
      // Options that take a value, before the command option.
      ["bash -o pipefail -c 'npx vitest run | tail'", "vitest"],
      ["bash -O extglob -c 'npm test'", "npm test"],
      ["pwsh -WorkingDirectory D:/x -Command 'npx vitest run'", "vitest"],
      ["pwsh -wd D:/x -c 'npx vitest run'", "vitest"],
      ["pwsh -WindowStyle:Hidden -c 'npx vitest run'", "vitest"],
      ["pwsh -CommandWithArgs 'npx vitest run $args' x", "vitest"],
      ["pwsh -cwa 'npm test'", "npm test"],
      // pwsh takes any unique prefix of an option's name, valued options too.
      ['pwsh -Exec Bypass -c "Write-Host hi\nnpx vitest run"', "vitest"],
      ['pwsh -WindowS Hidden -c "Write-Host hi\nnpm test"', "npm test"],
      // After the command word, a later quoted word that starts with a heavy call.
      ['cmd /c "echo hi" "npm test"', "npm test"],
      // npx / npm exec running a command or naming vitest past their options.
      ["npx -c 'vitest run'", "vitest"],
      ["npm exec -c 'vitest run'", "vitest"],
      ["npx --yes vitest run", "vitest"],
      ["npx -p vitest vitest run", "vitest"],
      ["pnpm dlx vitest run", "vitest"],
    ];
    for (const [command, label] of blocked) expect(check(command), command).toBe(label);
  }, 30_000);

  it("reads a quoted argument of a script run by path that is itself a heavy command", () => {
    const blocked: Array<[string, string]> = [
      ["& D:/x/locked.ps1 -Cmd 'npx vitest run test/a.test.ts'", "vitest"],
      ['pwsh -File D:/x/locked.ps1 -Cmd "npx vitest run"', "vitest"],
      ['powershell -File D:/x/locked.ps1 -Cmd "npx vitest run"', "vitest"],
      ['powershell -NoProfile -File x.ps1 "npm test"', "npm test"],
      ['pwsh -NoProfile -File x.ps1 "npm test"', "npm test"],
      ['pwsh x.ps1 "npm run check"', "npm run check"],
      ['bash D:/x/locked.sh "npx vitest run"', "vitest"],
      ['bash scripts/x.sh "npx vitest"', "vitest"],
      ["./run.sh 'npm run check; echo done'", "npm run check"],
      ['.\\locked.cmd "npx vitest run"', "vitest"],
      [". ./x.ps1 'npm test'", "npm test"],
    ];
    for (const [command, label] of blocked) expect(check(command), command).toBe(label);
  }, 30_000);

  it("reads a launched command from the directory the launcher runs in", () => {
    expect(check(`cd ${other} && bash -c 'npx vitest run'`)).toBeNull();
    expect(check(`bash -c 'cd ${other} && npx vitest run'`)).toBeNull();
    expect(check(`cd ${other} && cmd /c "npm run check"`)).toBeNull();
    // `||` after the launcher does not move it.
    expect(check(`cd ${other} && bash -c 'npx vitest run' || echo failed`)).toBeNull();
    // Fails closed: `||` before the launcher, or a `--prefix` (it moves only its own npm call).
    expect(check(`cd ${other} || bash -c 'npx vitest run'`)).toBe("vitest");
    expect(check(`npm --prefix ${other} run x && bash -c 'npx vitest run'`)).toBe("vitest");
    // A bare heavy call elsewhere does not hide a launched one here.
    expect(check(`npm --prefix ${other} test && bash -c "cd ${here} && npx vitest"`)).toBe("vitest");
  }, 30_000);

  it("does not read a mention as a launched command", () => {
    const allowed = [
      'git commit -m "ran npx vitest and npm run check"',
      "git commit -m \"bash -c 'npx vitest run'\"",
      "git commit -m \"don't\" -m \"bash -c 'npm test' isn't run\"",
      "rg vitest",
      'rg "npx vitest" test',
      "echo 'npx vitest run'",
      "bash -c 'git commit -m \"npx vitest run\"'",
      "bash -c 'echo done'",
      'cmd /c "npm run check:quick"',
      "ssh host 'npx vitest'",
      "cat <<EOF\nbash -c 'npx vitest run'\nEOF",
      // A here-string is data, as a heredoc is.
      '$body = @"\nThe hook reads "cmd /c" and\nbash -c \'npx vitest run\' forms.\n"@\ngh pr comment 1 --body $body',
      "$body = @'\nwe ran: iex \"npx vitest run\"\n'@\ngh pr comment 1 --body $body",
      // A script's argument that only mentions a heavy call, and a script with no quoted argument.
      "pwsh -File x.ps1 -Message 'ran npm test'",
      'bash x.sh "after npx vitest run"',
      "./run-tests.sh",
      "pwsh -File x.ps1",
      // npx naming another command, an option value that is not the command.
      "npx -p vitest tsc",
      "timeout 900 npm run check:quick",
      "env NODE_OPTIONS=--max-old-space-size=4096 npm run check:quick",
      // A command line written out after the launcher: its quoted words are that command's arguments.
      'cmd /c findstr /s "npx vitest" *.md',
      'pwsh -NoProfile -c Select-String -Pattern "npm test" -Path README.md',
    ];
    for (const command of allowed) expect(check(command), command).toBeNull();
  });

  it("opens a here-string only at the start of a token", () => {
    // `'@'` is a quoted `@`, not a here-string, so the bare line after it is read.
    expect(check("echo '@'\nnpm run typecheck:all\n'@'")).toBe("typecheck:all");
    expect(check('Write-Host "@"\nnpm test\n"@ done"')).toBe("npm test");
    expect(check("$b = @'\nx\n'@\nnpm test")).toBe("npm test");
  });
});

// ---- RULES: refused outright, whatever #allow-local-heavy says ---------------------------------

type Hit = { rule: string; reason: string; why: string } | null;
const call = (tool: string, toolInput: Record<string, unknown>, cwd = here, env: Record<string, string> = {}): Hit =>
  decide({ tool_name: tool, tool_input: toolInput, cwd }, here, env);
const ruleOf = (tool: string, command: string, cwd = here): string | null => call(tool, { command }, cwd)?.rule ?? null;
const fwd = (p: string): string => p.replace(/\\/g, "/");

describe(".claude/hooks/local-gate.mjs RULES", () => {
  let base = "";
  let husk = ""; // a worktree husk whose node_modules is a junction (a dir symlink off Windows)
  let deep = ""; // a link at depth 2: deep/packages/node_modules
  let scratchDay = ""; // a scratch day folder: a worktree's node_modules junction 4 levels down
  let tooDeep = ""; // a link 7 levels down only, past the scan depth (6)
  let plain = "";
  const links: string[] = [];

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), "local-gate-rules-"));
    const primary = join(base, "primary-node_modules");
    husk = join(base, "husk");
    deep = join(base, "deep");
    scratchDay = join(base, "2026-11-10");
    tooDeep = join(base, "too-deep");
    plain = join(base, "plain");
    const scratchWorktree = join(scratchDay, "eh35-slug", "worktrees", "agent-x");
    const sevenDown = join(tooDeep, "a", "b", "c", "d", "e", "f");
    for (const d of [primary, husk, join(deep, "packages"), scratchWorktree, sevenDown, join(plain, "a", "b")]) {
      mkdirSync(d, { recursive: true });
    }
    for (const at of [
      join(husk, "node_modules"),
      join(deep, "packages", "node_modules"),
      join(scratchWorktree, "node_modules"),
      join(sevenDown, "node_modules"),
    ]) {
      symlinkSync(primary, at, "junction");
      links.push(at);
    }
  });

  afterAll(() => {
    // Unlink first; the links point inside `base` anyway.
    for (const at of links) unlinkSync(at);
    if (base) rmSync(base, { recursive: true, force: true });
  });

  it("every row says why, names its tools, and has cases below", () => {
    expect(RULES.map((r: { id: string }) => r.id)).toEqual([
      "generated-edit",
      "filtered-update",
      "delete-through-link",
    ]);
    for (const r of RULES as { why: string; tools: string[]; check: unknown }[]) {
      expect(r.why.length).toBeGreaterThan(40);
      expect(r.tools.length).toBeGreaterThan(0);
      expect(typeof r.check).toBe("function");
    }
  });

  it("settings.json runs the hook for every tool a rule reads", () => {
    const settings = JSON.parse(readFileSync(join(here, ".claude", "settings.json"), "utf8"));
    const entry = settings.hooks.PreToolUse.find((e: { hooks: { args: string[] }[] }) =>
      e.hooks.some((h) => h.args.some((a) => a.includes(".claude/hooks/local-gate.mjs"))),
    );
    const matched = new Set(String(entry.matcher).split("|"));
    for (const r of RULES as { tools: string[] }[]) for (const t of r.tools) expect(matched, t).toContain(t);
  });

  it("settings.json's command finds the hook from a subfolder, and says so when there is none", () => {
    const settings = JSON.parse(readFileSync(join(here, ".claude", "settings.json"), "utf8"));
    expect(settings.hooks.PreToolUse).toHaveLength(1);
    const [hook] = settings.hooks.PreToolUse[0].hooks as { command: string; args: string[] }[];
    // Node with arguments, never a shell line: no shell's quoting or variables are in it.
    expect(hook!.command).toBe("node");
    expect(hook!.args[0]).toBe("-e");
    expect(hook!.args).toHaveLength(2);
    const run = (cwd: string, projectDir: string | undefined, command: string) => {
      const env = { ...process.env };
      delete env.CLAUDE_PROJECT_DIR;
      if (projectDir !== undefined) env.CLAUDE_PROJECT_DIR = projectDir;
      const input = JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd });
      return spawnSync(process.execPath, hook!.args, { cwd, env, input, encoding: "utf8" });
    };
    const sub = join(here, "packages", "archlang-3d", "scripts");
    // The session's folder may be the root, a subfolder, or unset; the shell may stand anywhere, another
    // repository included.
    for (const [cwd, dir] of [
      [here, here],
      [sub, here],
      [sub, sub],
      [sub, undefined],
    ] as const) {
      const refused = run(cwd, dir, "npm test");
      expect(refused.status, `${cwd} ${dir}: ${refused.stderr}`).toBe(2);
      expect(refused.stderr).toContain("npm test is CI's job");
      expect(run(cwd, dir, "git status").status, `${cwd} ${dir}`).toBe(0);
    }
    expect(run(other, here, `cd ${fwd(sub)} && npm test`).status).toBe(2);
    const none = run(other, other, "npm test");
    expect(none.status).toBe(1);
    expect(none.stderr).toContain("NOT checked");
  }, 30_000);

  describe("generated-edit", () => {
    it("the hook's list is GENERATORS, rendered by gen:generated-artifacts and committed fresh", () => {
      expect(readFileSync(join(here, GENERATED_ARTIFACTS_JSON), "utf8")).toBe(renderGeneratedArtifacts());
      expect(Object.keys(generatedArtifacts(here))).toEqual(GENERATORS.flatMap((g) => g.artifacts));
    });

    it("refuses an Edit of every artifact GENERATORS lists, naming its generator", () => {
      for (const { script, artifacts } of GENERATORS) {
        for (const a of artifacts) {
          const hit = call("Edit", { file_path: join(here, a), old_string: "x", new_string: "y" });
          expect(hit?.rule, a).toBe("generated-edit");
          expect(hit?.reason, a).toContain(`npm run ${script}`);
        }
      }
    }, 30_000);

    it("refuses Write, MultiEdit and NotebookEdit too, a relative path, and anything under dist/", () => {
      expect(call("Write", { file_path: join(here, "spec.llm.md"), content: "" })?.rule).toBe("generated-edit");
      expect(call("MultiEdit", { file_path: join(here, "docs", "error-codes.md"), edits: [] })?.rule).toBe(
        "generated-edit",
      );
      expect(call("NotebookEdit", { notebook_path: join(here, "llms-full.txt") })?.rule).toBe("generated-edit");
      expect(call("Edit", { file_path: "docs/cli-reference.md" })?.rule).toBe("generated-edit");
      expect(call("Write", { file_path: join(here, "dist", "index.js") })?.reason).toContain("dist/");
      expect(call("Write", { file_path: join(here, "packages", "mcp", "dist", "server.js") })?.rule).toBe(
        "generated-edit",
      );
    });

    it("allows a source, another repository's same-named file, node_modules, and the env escape", () => {
      expect(call("Edit", { file_path: join(here, "src", "expr.ts") })).toBeNull();
      expect(call("Edit", { file_path: join(here, "scripts", "generators.ts") })).toBeNull();
      expect(call("Write", { file_path: join(other, "docs", "error-codes.md") })).toBeNull();
      expect(call("Write", { file_path: join(here, "node_modules", "x", "dist", "y.js") })).toBeNull();
      const allowEnv = { ARCHLANG_ALLOW_GENERATED_EDIT: "1" };
      expect(call("Edit", { file_path: join(here, "docs", "error-codes.md") }, here, allowEnv)).toBeNull();
      expect(call("Bash", { command: "echo", file_path: join(here, "spec.llm.md") })).toBeNull();
    });
  });

  describe("filtered-update", () => {
    it("reads continued update flags even with the heavy-suite exception", () => {
      expect(ruleOf("Bash", "npx vitest --up\\\ndate -t x #allow-local-heavy test")).toBe("filtered-update");
      expect(ruleOf("PowerShell", "npx vite`\r\nst -u -t x")).toBe("filtered-update");
      expect(ruleOf("PowerShell", "<# it's done #> npx vite`\nst -u -t x")).toBe("filtered-update");
    }, 5_000);

    it("refuses a filtered -u, and -u on fixture-byte-identity, even under #allow-local-heavy", () => {
      for (const command of [
        'npx vitest run -u -t "multi-level" test/snapshot.test.ts #allow-local-heavy owner',
        "npx vitest -u --testNamePattern=storeys",
        "npm test -- -u -t storeys",
        "npx vitest run --update -t 're-blessed when redrawn'",
        'npx vitest run -u -t "re-blessed when redrawn" test/fixture-byte-identity.test.ts test/snapshot.test.ts',
        "npx vitest run -u test/fixture-byte-identity.test.ts #allow-local-heavy owner",
        "node_modules/.bin/vitest run -t=x -u",
        "npm --prefix . test -- -u -t storeys",
        "npm -C . test -- -u -t storeys",
        "npx vitest run -u fixture-byte",
        "npx vitest run -u test/fixture-byte-identity",
        'npx vitest run -u -t "re-blessed when redrawn" byte-identity',
      ]) {
        expect(ruleOf("Bash", command), command).toBe("filtered-update");
      }
      expect(ruleOf("PowerShell", 'echo start; npx vitest run -u -t "x" test/a.test.ts')).toBe("filtered-update");
    });

    it("allows the one scoped re-bless, an unfiltered -u, a filter without -u, and mentions", () => {
      const scoped =
        'npx vitest run -u -t "re-blessed when redrawn" test/fixture-byte-identity.test.ts #allow-local-heavy owner';
      expect(ruleOf("Bash", scoped)).toBeNull();
      expect(verdict(scoped, here, here)).toBeNull();
      expect(ruleOf("Bash", "npx vitest run -u test/snapshot.test.ts")).toBeNull();
      expect(ruleOf("Bash", "npx vitest run -u test"), "no part of the pins file's stem: the whole suite").toBeNull();
      expect(
        ruleOf("Bash", "npm --prefix test run lint -- -u -t x"),
        "`--prefix`'s value is not the script",
      ).toBeNull();
      expect(ruleOf("Bash", "npx vitest run -t storeys test/a.test.ts")).toBeNull();
      expect(ruleOf("Bash", 'git commit -m "never run vitest -u -t x"')).toBeNull();
      expect(ruleOf("Bash", `cd ${other} && npx vitest run -u -t x`)).toBeNull();
    });
  });

  describe("delete-through-link", () => {
    it("refuses a recursive delete with a link at the target or up to six levels below it", () => {
      for (const command of [
        `rm -rf "${fwd(husk)}"`,
        `rm -r -f ${fwd(husk)}`,
        `rm --recursive -- ${fwd(husk)}`,
        `rm -rf ${fwd(join(husk, "node_modules"))}`,
        `rm -rf ${fwd(deep)}`,
        `rm -rf ${fwd(scratchDay)}/`,
        `cd ${fwd(base)} && rm -rf hu*`,
        `git worktree remove --force ${fwd(husk)}`,
        `git -C ${fwd(base)} worktree remove husk`,
        // npm's folder is npm's alone.
        `cd ${fwd(base)} && rm -rf husk && npm -C deep run x`,
        `cd ${fwd(base)} && rm -rf husk && npm --prefix deep run x`,
      ]) {
        expect(ruleOf("Bash", command), command).toBe("delete-through-link");
      }
      for (const command of [
        `Remove-Item -Recurse -Force '${husk}'`,
        `Remove-Item -LiteralPath "${husk}" -Recurse`,
        `rm -r '${husk}'`,
        `ri -Path:${husk},${plain} -Recurse:$true`,
        `git worktree remove --force '${husk}'`,
        `[System.IO.Directory]::Delete('${husk}', $true)`,
      ]) {
        expect(ruleOf("PowerShell", command), command).toBe("delete-through-link");
      }
      const hit = call("Bash", { command: `rm -rf ${fwd(husk)}` });
      expect(hit?.reason).toContain(`[System.IO.Directory]::Delete('${join(husk, "node_modules")}')`);
    });

    it("allows a tree with no link within six levels, a non-recursive delete, the unlink itself, and what it cannot read", () => {
      expect(ruleOf("Bash", `rm -rf ${fwd(plain)}`)).toBeNull();
      expect(ruleOf("Bash", `rm -rf ${fwd(tooDeep)}`)).toBeNull();
      expect(ruleOf("Bash", `rm -f ${fwd(join(husk, "x.txt"))}`)).toBeNull();
      expect(ruleOf("Bash", "rm -rf $TARGET")).toBeNull();
      expect(ruleOf("Bash", `echo "rm -rf ${fwd(husk)}"`)).toBeNull();
      expect(ruleOf("PowerShell", `Remove-Item '${husk}'`)).toBeNull();
      expect(ruleOf("PowerShell", `[System.IO.Directory]::Delete('${join(husk, "node_modules")}')`)).toBeNull();
      expect(ruleOf("PowerShell", `rm -rf '${husk}'`), "-rf is not a PowerShell parameter").toBeNull();
    });
  });

  it("the hook process exits 2 with the rule's reason on stderr", () => {
    const hook = join(here, ".claude", "hooks", "local-gate.mjs");
    const run = (payload: object): { status: number; stderr: string } => {
      try {
        execFileSync(process.execPath, [hook], { input: JSON.stringify(payload), stdio: ["pipe", "pipe", "pipe"] });
        return { status: 0, stderr: "" };
      } catch (e) {
        const err = e as { status: number; stderr: Buffer };
        return { status: err.status, stderr: String(err.stderr) };
      }
    };
    const refused = run({ tool_name: "Bash", tool_input: { command: `rm -rf ${fwd(husk)}` }, cwd: here });
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain("[delete-through-link]");
    expect(run({ tool_name: "Edit", tool_input: { file_path: join(here, "src", "expr.ts") }, cwd: here }).status).toBe(
      0,
    );
  });
});
