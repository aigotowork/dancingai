/** @aiPurpose Define the current-file command family and validate its grammar before workspace or input I/O. */
import { parseArgs } from "node:util";

/** @aiPurpose Extend the root standard parser with current-file options. @aiUsage The selected family still validates applicability and repeated options before effects. */
export const currentFileOptions = {
  connection: {type: "string"}, "connection-config": {type: "string"}, origin: {type: "string"}, project: {type: "string"}, space: {type: "string"},
  "token-env": {type: "string"}, "native-token-env": {type: "string"}, "client-origin": {type: "string"},
  storage: { type: "string" }, database: { type: "string" },
  "source-root": { type: "string" }, workspace: { type: "string" }, format: { type: "string" }, scan: { type: "string", multiple: true }, limit: { type: "string" },
  "placement-base": { type: "string" }, "placement-directory": { type: "string" }, "filename-prefix": { type: "string" },
  "record-format": { type: "string" }, kind: { type: "string" }, input: { type: "string" }, patch: { type: "string" },
  "body-file": { type: "string" }, body: { type: "string" }, path: { type: "string" }, directory: { type: "string" }, status: { type: "string" },
  recursive: { type: "boolean" }, "max-chars": { type: "string" },
  attach: { type: "string", multiple: true }, name: { type: "string" }, "media-type": { type: "string" },
  destination: { type: "string", multiple: true }, member: { type: "string", multiple: true }, review: { type: "string" }, title: { type: "string" }, author: { type: "string" },
  "expected-version": { type: "string" }, digest: { type: "string" }, asset: { type: "string" }, basis: { type: "string" },
  processing: { type: "string" }, material: { type: "string", multiple: true }, choice: { type: "string" }, "clear-members": { type: "boolean" },
} as const;

const connection = ["connection", "connection-config", "origin", "project", "space", "token-env", "native-token-env", "client-origin"];
const shared = ["workspace", "config", "format", "help", "storage", "database", ...connection];
const placement = ["placement-base", "placement-directory", "filename-prefix", "record-format", "path", "directory"];
const routes = {
  "import preview": { operands: 0, options: ["input", "source-root", "directory"], usage: "import preview --input FILE --source-root DIR --directory DIR", purpose: "Read a complete native batch and preview original keys, source versions, bytes and destination conflicts without writing." },
  "import submit": { operands: 0, options: ["input", "source-root", "directory", "expected-version"], usage: "import submit --input FILE --source-root DIR --directory DIR --expected-version VERSION", purpose: "Re-read and explicitly confirm the original preview; save finite current files with per-step effects." },
  "review create": { operands: 1, options: ["member", "title", "body"], usage: "review create RECORD [--member RECORD] [--title TEXT] [--body TEXT]", purpose: "Create a mutable round with an ordered member list." },
  "review members": { operands: 1, options: ["member", "clear-members"], usage: "review members REVIEW (--member RECORD... | --clear-members)", purpose: "Replace ordered members explicitly; duplicates and missing slots remain visible." },
  "review get": { operands: 1, options: ["limit"], usage: "review get REVIEW [--limit N]", purpose: "Read the current round and its ordered members." },
  "share responses-preview": { operands: 1, options: ["input", "author", "destination"], usage: "share responses-preview FILE --input RESPONSE_FILE --author NAME --destination RECORD...", purpose: "Preview external reply text against original fixed members and current targets without writing." },
  "share responses-import": { operands: 1, options: ["input", "author", "destination", "expected-version"], usage: "share responses-import FILE --input RESPONSE_FILE --author NAME --destination RECORD... --expected-version VERSION", purpose: "Explicitly import the exact previewed replies with original fixed basis; never change status." },
  "share preview": { operands: 0, options: ["review", "member"], usage: "share preview (--review REVIEW | --member RECORD...)", purpose: "Observe selected content, replies, attachment coverage and version without saving." },
  "share submit": { operands: 0, options: ["review", "member", "output", "title", "author", "expected-version"], usage: "share submit (--review REVIEW | --member RECORD...) --output FILE --title TEXT [--expected-version VERSION]", purpose: "Create fixed content and independent attachment copies; source remains editable." },
  "share inspect": { operands: 1, options: ["digest", "max-bytes"], usage: "share inspect FILE [--digest DIGEST] [--max-bytes N]", purpose: "Verify the fixed manifest and each declared local attachment offline." },
  "share html": { operands: 1, options: ["output", "digest", "max-bytes"], usage: "share html FILE --output FILE [--digest DIGEST] [--max-bytes N]", purpose: "Create self-contained offline HTML including verified attachment copies and visible gaps." },
  "share asset": { operands: 1, options: ["asset", "output", "digest", "max-bytes"], usage: "share asset FILE --asset ID --output FILE [--digest DIGEST] [--max-bytes N]", purpose: "Verify and export exactly one fixed attachment to a new file." },
  "handling observe": { operands: 1, options: ["processing", "material", "output"], usage: "handling observe FEEDBACK --output FILE [--processing RECORD] [--material RESOURCE]", purpose: "Save the finite public basis to review before reporting or deciding." },
  "handling report": { operands: 0, options: ["basis", "path", "author", "body"], usage: "handling report --basis FILE --path RECORD --author NAME --body TEXT", purpose: "Save a processing statement and separately update current status." },
  "handling decide": { operands: 0, options: ["basis", "path", "author", "body", "choice"], usage: "handling decide --basis FILE --path RECORD --author NAME --body TEXT --choice confirm|reopen", purpose: "Record an explicit human decision against the reviewed original basis." },
  "handling read": { operands: 1, options: [], usage: "handling read RECORD", purpose: "Read the original handling basis and statement, independently of current status." },
  "handling compare": { operands: 0, options: ["basis"], usage: "handling compare --basis FILE", purpose: "Compare the saved basis with current sources and materials without writing." },
  workspace: { operands: 0, options: [], usage: "workspace", purpose: "Show the selected workspace and storage configuration." },
  get: { operands: 1, options: [], usage: "get RECORD", purpose: "Read current metadata, full content and diagnostics." },
  discussion: { operands: 1, options: ["scan", "limit"], usage: "discussion RECORD [--limit N]", purpose: "Read the original record and its saved replies." },
  materials: { operands: 1, options: ["scan", "limit", "max-chars"], usage: "materials RECORD [--limit N] [--max-chars N]", purpose: "Read associated saved material and visible relationship gaps." },
  handoff: { operands: 1, options: [], usage: "handoff RECORD", purpose: "Produce an exact read command for an existing record without changing it." },
  list: { operands: 0, options: ["kind", "scan", "limit", "directory", "recursive"], usage: "list [--directory DIR] [--recursive] [--kind KIND] [--scan DIRECTORY] [--limit N]", purpose: "List records stored in this directory; --recursive includes its subtree." },
  "query for-file": { operands: 1, options: ["scan", "limit"], usage: "query for-file TARGET", purpose: "Read opinions directly targeting a file." },
  "query for-project": { operands: 0, options: ["scan", "limit"], usage: "query for-project", purpose: "Read opinions directly targeting the workspace root." },
  "query file-context": { operands: 1, options: ["scan", "limit"], usage: "query file-context TARGET", purpose: "Read file opinions and applicable ancestor-directory opinions." },
  "query review-members": { operands: 1, options: ["scan", "limit"], usage: "query review-members REVIEW", purpose: "Read ordered current members, preserving missing slots." },
  "query review-responses": { operands: 1, options: ["scan", "limit"], usage: "query review-responses REVIEW", purpose: "Read responses to a Review and its current members." },
  "query responses-to": { operands: 1, options: ["scan", "limit"], usage: "query responses-to RECORD", purpose: "Read only direct replies to an Annotation or Review." },
  "resource import": { operands: 1, options: ["directory", "name", "media-type", "max-bytes"], usage: "resource import FILE [--directory DIR] [--name NAME] [--media-type TYPE] [--max-bytes N]", purpose: "Copy a supplied local file into Feedback and publish its Resource." },
  "resource get": { operands: 1, options: ["max-bytes"], usage: "resource get RESOURCE [--max-bytes N]", purpose: "Read attachment metadata, its storage location and availability." },
  "resource export": { operands: 1, options: ["output", "max-bytes"], usage: "resource export RESOURCE --output FILE [--max-bytes N]", purpose: "Verify and copy original attachment bytes to a new explicit file." },
  "resource attach": { operands: 2, options: [], usage: "resource attach RECORD RESOURCE", purpose: "Associate an existing Resource with an Annotation or Response." },
  "resource detach": { operands: 2, options: [], usage: "resource detach RECORD RESOURCE", purpose: "Remove only this association; preserve shared files and nonempty messages." },
  create: { operands: 0, options: ["input", "body-file", "attach", ...placement], usage: "create --input FILE|- [--body-file FILE|-] [--attach RESOURCE] [--path RECORD | --directory DIR]", purpose: "Create one feedback record without overwriting an existing address." },
  edit: { operands: 1, options: ["patch", "body-file"], usage: "edit RECORD [--patch FILE|-] [--body-file FILE|-]", purpose: "Change named metadata fields or content, preserving untouched data." },
  reply: { operands: 1, options: ["body", "body-file", "attach", "status", ...placement], usage: "reply RECORD [--body TEXT | --body-file FILE|-] [--attach RESOURCE] [--status VALUE] [--path RECORD | --directory DIR]", purpose: "Reply with text or Resources; optional status is a separate second write." },
  status: { operands: 2, options: [], usage: "status RECORD VALUE", purpose: "Set an Annotation's current nonblank status." },
  delete: { operands: 1, options: [], usage: "delete RECORD", purpose: "Remove one current feedback record without cascading references." },
} as const;

type Command = keyof typeof routes;
/** @aiPurpose Carry validated CLI syntax independently of provider construction. @aiUsage Values contain explicit options and selected presentation/workspace ENV values only. */
export type FileInvocation = { command: Command; operands: string[]; values: Record<string, string | string[] | boolean | undefined>; format: "json" | "text"; limit?: number; maxChars?: number; maxBytes?: number };

/** @aiPurpose Resolve a current-file invocation using the standard parser. @aiUsage Help returns before reading ENV values, config, input files or stdin. */
export function parseFileInvocation(argv: readonly string[], env: NodeJS.ProcessEnv): FileInvocation | { help: string } {
  const parsed = parseArgs({ args: [...argv], allowPositionals: true, tokens: true, options: { ...currentFileOptions, config: { type: "string" }, output: { type: "string" }, "max-bytes": { type: "string" }, help: { type: "boolean" } } });
  const [family, first, second] = parsed.positionals;
  if (family !== "file") throw new TypeError("Expected the file command family");
  const grouped = ["query", "resource", "review", "share", "handling", "import"].includes(first ?? "");
  const key = grouped && second ? `${first} ${second}` : first;
  if (!key || ["query", "resource", "review", "share", "handling", "import"].includes(key)) {
    if (parsed.positionals.length > 2) throw new TypeError(`Unsupported file ${key}; use dancingai file ${key} --help`);
    return { help: fileHelp(key) };
  }
  if (!Object.hasOwn(routes, key)) throw new TypeError(`Unsupported file command ${key}; use dancingai file --help`);
  const command = key as Command;
  if (parsed.values.help) return { help: fileHelp(command) };
  const operands = parsed.positionals.slice(grouped ? 3 : 2);
  const route = routes[command], seen = new Set<string>();
  for (const token of parsed.tokens) {
    if (token.kind !== "option") continue;
    if (![...shared, ...route.options].includes(token.name)) throw new TypeError(`--${token.name} is not applicable to file ${command}`);
    if (seen.has(token.name) && !["scan", "attach", "member", "material", "destination"].includes(token.name)) throw new TypeError(`Duplicate --${token.name}`);
    seen.add(token.name);
  }
  if (operands.length !== route.operands) throw new TypeError(`Usage: dancingai file ${route.usage}`);
  const values: FileInvocation["values"] = { ...parsed.values };
  const offline = ["share inspect", "share html", "share asset"].includes(command);
  if (offline && connection.some(name => seen.has(name))) throw new TypeError("Offline share reads do not use a service connection");
  const selectedStorage = values.storage ?? (offline ? undefined : env.ICOMMENT_FILE_STORAGE) ?? "files";
  for (const [key, variable] of [["workspace", "ICOMMENT_FILE_WORKSPACE"], ["config", "ICOMMENT_FILE_CONFIG"], ["format", "ICOMMENT_FILE_FORMAT"], ["storage", "ICOMMENT_FILE_STORAGE"], ["database", "ICOMMENT_FILE_DATABASE"]]) {
    if ((key === "database" && selectedStorage !== "sqlite") || (key === "config" && selectedStorage !== "files")) continue;
    if (!(offline && key !== "format") && values[key!] === undefined && env[variable!] !== undefined) values[key!] = env[variable!];
  }
  for (const name of ["review ", "share ", "handling ", "import "].some(prefix => command.startsWith(prefix)) ? route.options : []) {
    const variable = `ICOMMENT_FILE_${name.toUpperCase().replaceAll("-", "_")}`;
    if (values[name] !== undefined || env[variable] === undefined || name === "clear-members" || name === "member" && values["clear-members"] === true) continue;
    if (["member", "material", "destination"].includes(name)) {
      let parsed: unknown;
      try {parsed = JSON.parse(env[variable]!);} catch {throw new TypeError(`${variable} must be a JSON array of nonblank addresses`);}
      if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some(item => typeof item !== "string" || !item.trim())) throw new TypeError(`${variable} must be a nonempty JSON array of addresses`);
      values[name] = parsed;
    } else values[name] = env[variable];
  }
  for (const [name, value] of Object.entries(values)) {
    if (name !== "filename-prefix" && name !== "body" && typeof value === "string" && !value.trim()) throw new TypeError(`--${name} must not be blank`);
    if (Array.isArray(value) && value.some(item => !item.trim())) throw new TypeError(`--${name} must not contain a blank value`);
  }
  const storage = choice(values.storage ?? "files", ["files", "sqlite"], "--storage");
  if (offline && ["storage", "database"].some(name => seen.has(name))) throw new TypeError("Offline share reads do not select a Feedback storage instance");
  if (!offline && storage === "sqlite") {
    if (values.database === undefined) throw new TypeError("--storage sqlite requires --database PATH (or ICOMMENT_FILE_DATABASE)");
    const fileOnly = ["config", "scan", "placement-base", "placement-directory", "filename-prefix", "record-format"].find(name => values[name] !== undefined);
    if (fileOnly) throw new TypeError(`--${fileOnly} applies only to --storage files`);
    if (command.startsWith("import ")) throw new TypeError("Native file import currently requires --storage files");
  } else if (!offline && values.database !== undefined) throw new TypeError("--database requires --storage sqlite");
  const format = choice(values.format ?? "json", ["json", "text"], "--format");
  if (values.kind !== undefined) choice(values.kind, ["annotation", "response", "resource", "review"], "--kind");
  if (values["record-format"] !== undefined) choice(values["record-format"], ["auto", "markdown", "yaml"], "--record-format");
  if (values["placement-base"] !== undefined) choice(values["placement-base"], ["target-directory", "scope-directory"], "--placement-base");
  if (values.path !== undefined && values.directory !== undefined) throw new TypeError("--path and --directory are mutually exclusive");
  const placementOverride = ["placement-base", "placement-directory", "filename-prefix"].some(name => values[name] !== undefined);
  if (placementOverride && values.path !== undefined) throw new TypeError("Placement options do not apply to an explicit --path");
  if (placementOverride && command === "reply" && values.directory === undefined) throw new TypeError("Reply placement overrides require --directory; the default writes beside the original record");
  if (command === "create" && values.input === undefined) throw new TypeError("create requires --input FILE|-");
  if (command === "edit" && values.patch === undefined && values["body-file"] === undefined) throw new TypeError("edit requires --patch or --body-file");
  if (command === "reply" && values.body !== undefined && values["body-file"] !== undefined) throw new TypeError("reply accepts at most one of --body or --body-file");
  if (command === "reply" && values.body === undefined && values["body-file"] === undefined && values.attach === undefined) throw new TypeError("reply requires text (--body/--body-file) or at least one --attach RESOURCE");
  if (command === "reply" && typeof values.body === "string" && !values.body.trim() && values.attach === undefined) throw new TypeError("A blank reply body requires at least one --attach RESOURCE");
  if (command === "resource import" && operands[0] === "-") throw new TypeError("resource import requires an explicit local file; stdin is not supported");
  if (command === "resource export" && (values.output === undefined || values.output === "-")) throw new TypeError("resource export requires --output FILE; binary stdout is not supported");
  if ([values.input, values.patch, values["body-file"]].filter(value => value === "-").length > 1) throw new TypeError("Only one input may read stdin (-)");
  if (command === "status" && !operands[1]!.trim()) throw new TypeError("Status must not be blank");
  const required: Record<string, string[]> = {
    "import preview": ["input", "source-root", "directory"], "import submit": ["input", "source-root", "directory", "expected-version"],
    "share responses-preview": ["input", "author"], "share responses-import": ["input", "author", "expected-version"],
    "share submit": ["output", "title"], "share html": ["output"], "share asset": ["output", "asset"], "handling observe": ["output"],
    "handling report": ["basis", "path", "author", "body"], "handling decide": ["basis", "path", "author", "body", "choice"], "handling compare": ["basis"],
  };
  for (const name of required[command] ?? []) if (typeof values[name] !== "string" || !values[name].trim()) throw new TypeError(`file ${command} requires --${name}`);
  if (command.startsWith("share ") && ["preview", "submit"].includes(command.split(" ")[1]!)) {
    if ((values.review !== undefined) === (values.member !== undefined)) throw new TypeError("Select exactly one of --review or repeatable --member");
  }
  if (command.startsWith("import ") && values.input === "-") throw new TypeError("Native batch import requires --input FILE, not stdin");
  if (command.startsWith("share responses-") && (values.destination === undefined || values.input === "-")) throw new TypeError("External responses require --input FILE and one --destination per reply");
  if (command === "review members" && (values.member !== undefined) === (values["clear-members"] === true)) throw new TypeError("Use --member or --clear-members");
  if (values.choice !== undefined) choice(values.choice, ["confirm", "reopen"], "--choice");
  if ((command.startsWith("share ") || command.startsWith("handling ")) && (values.output === "-" || values.basis === "-")) throw new TypeError("--output and --basis require explicit files, not stdin/stdout");
  if (["share inspect", "share html", "share asset"].includes(command) && ["workspace", "config"].some(name => seen.has(name))) throw new TypeError("Offline share reads use the supplied file only; --workspace/--config do not apply");
  const limit = positiveInteger(values.limit, "--limit"), maxChars = positiveInteger(values["max-chars"], "--max-chars"), maxBytes = positiveInteger(values["max-bytes"], "--max-bytes");
  return { command, operands, values, format, ...(limit === undefined ? {} : { limit }), ...(maxChars === undefined ? {} : { maxChars }), ...(maxBytes === undefined ? {} : { maxBytes }) };
}

/** @aiPurpose Render concise help from the same finite route catalogue. @aiUsage Call without opening configuration or providers. */
export function fileHelp(command?: string): string {
  const route = command && Object.hasOwn(routes, command) ? routes[command as Command] : undefined;
  const entries = Object.entries(routes).filter(([name]) => !["query", "resource", "review", "share", "handling", "import"].includes(command ?? "") || name.startsWith(`${command} `));
  const newExamples: Record<string, string> = {
    import: "  dancingai file import preview --input /source/native.json --source-root /source --directory imports --workspace /work\n  dancingai file import submit --input /source/native.json --source-root /source --directory imports --workspace /work --expected-version VERSION\n",
    review: "  dancingai file review create round.yaml --member note.md --title 'First review'\n  dancingai file review members round.yaml --member note.md --member second.md\n",
    share: "  dancingai file share preview --review round.yaml\n  dancingai file share submit --review round.yaml --output ./share.json --title 'Fixed review'\n  dancingai file share html ./share.json --output ./review.html\n",
    handling: "  dancingai file handling observe note.md --output ./basis.json\n  dancingai file handling report --basis ./basis.json --path processing.md --author Sam --body 'Changed and tested'\n",
  };
  const exactExamples: Record<string, string> = {
    'share responses-preview': '  dancingai file share responses-preview ./share.json --input ./responses.json --author Lee --destination reply.md\n',
    'share responses-import': '  dancingai file share responses-import ./share.json --input ./responses.json --author Lee --destination reply.md --expected-version sha256:PREVIEW_DIGEST\n',
    'share inspect': '  dancingai file share inspect ./share.json\n',
    'share asset': '  dancingai file share asset ./share.json --asset sha256:ASSET_DIGEST --output ./copy.bin\n',
    'handling decide': '  dancingai file handling decide --basis ./human-basis.json --path confirmed.md --author Lee --body "Checked original requirement" --choice confirm\n',
    'handling compare': '  dancingai file handling compare --basis ./basis.json\n',
    'handling read': '  dancingai file handling read processing.md\n',
  };
  const offline = ['share inspect', 'share html', 'share asset'].includes(command ?? '');
  const workspaceHelp = offline ? '  Fixed FILE is relative to cwd; original workspace/config is not read.\n' : '  --workspace PATH  Explicit directory or existing file; files: nearest .icomment.yaml, then cwd; sqlite: cwd.\n  --config FILE     Explicit config; default .icomment.yaml in selected root if present.\n';
  const examples = exactExamples[command ?? ''] ?? newExamples[command?.split(" ")[0] ?? ""] ?? (command?.startsWith("resource")
    ? "  dancingai file resource import /tmp/screen.png --media-type image/png\n  dancingai file resource export .icomments/resources/screen.yaml --output /tmp/copy.png\n"
    : "  dancingai file --workspace /tmp/review query file-context report.md\n  dancingai file reply .icomments/note.md --body-file /tmp/reply.md\n");
  return `dancingai file${route ? ` ${command}` : ""} — ${route?.purpose ?? "Read and edit feedback in files or SQLite."}\nUsage: dancingai file ${route?.usage ?? "COMMAND [options]"}\n${route ? "" : entries.map(([, item]) => `  ${item.usage}  ${item.purpose}`).join("\n") + "\n"}Shared options (before or after the command):\n  --connection local|remote  Select an in-process caller or remote Client.\n  --connection-config @FILE  Public API connection options.\n  --origin ORIGIN --project ID [--space ID]  Explicit remote selection.\n  --token-env NAME --native-token-env NAME --client-origin ORIGIN  Credential variables and approved native Origin.\n${workspaceHelp}  --storage files|sqlite  Feedback backend; default files.\n  --database PATH  SQLite database relative to cwd; required with sqlite.\n  --format json|text  Output format; default json.\n  --help            Show help without config, stdin or provider access.\nENV: ICOMMENT_FILE_WORKSPACE, ICOMMENT_FILE_FORMAT, ICOMMENT_FILE_STORAGE; files use ICOMMENT_FILE_CONFIG; SQLite uses ICOMMENT_FILE_DATABASE. CLI overrides ENV.\nRECORD: workspace-relative file[#comments/KEY], c100/#c100 in the current directory, or DIR/#c100.\nFiles: bare keys select only the configured default collection; no subtree search.\nSQLite: RECORD and --path are logical keys; --directory selects a namespace (default .). File config/scan/placement/record-format do not apply.\n${route ? optionHelp(route.options, command) : "New files use shared placement; no initialization or registered Actor is required.\n"}Examples:\n${examples}Usage: hosts/cli/docs/current-files.md\nAttachments: hosts/cli/docs/resources.md\nRounds/sharing/handling: hosts/cli/docs/review-sharing.md\nNative batch import: hosts/cli/docs/current-import.md\nNew scalar settings: ICOMMENT_FILE_<UPPERCASE_OPTION>, hyphens become underscores; CLI overrides ENV; no config-file keys.\n`;
}

function optionHelp(options: readonly string[], command?: string): string {
  const help: Record<string, string> = {
    "source-root": "--source-root DIR  Required allowed external acquisition root, relative to cwd; ICOMMENT_FILE_SOURCE_ROOT.",
    destination: "--destination RECORD  Repeatable explicit new Response address in input order; required for external replies; ENV JSON array.",
    member: "--member RECORD  Repeatable ordered member; duplicates preserved; default none; ENV is a JSON array.",
    review: "--review RECORD  Select one mutable Review; conflicts with --member; no default.",
    title: "--title TEXT  Fixed submission title (required); optional on Review creation.", author: "--author NAME  Descriptive author; required for handling; no inferred identity.",
    "expected-version": "--expected-version VERSION  Reject a changed preview; default resample without version precondition.",
    digest: "--digest DIGEST  Require exact fixed manifest identity; default establish identity from this file.",
    asset: "--asset ID  Exact copied attachment ID from fixed content; no default.",
    basis: "--basis FILE  Explicit previously observed public basis JSON; no default; relative to cwd.",
    processing: "--processing RECORD  Original processing statement to verify; default absent.",
    material: "--material RESOURCE  Repeatable additional basis resource; default none; ENV is a JSON array.",
    choice: "--choice confirm|reopen  Explicit human choice; no default.", "clear-members": "--clear-members  Explicitly replace the Review list with an empty list; invocation only.",
    scan: "--scan DIRECTORY  Repeatable scan include; replaces config scan with these includes, no excludes, standard ignore.", limit: "--limit N  Positive result bound; default 50; coverage reports truncation.",
    recursive: "--recursive  Include records stored below the selected directory; default direct directory only.",
    "max-chars": "--max-chars N  Positive per-material text bound; default 12000; coverage reports truncation.",
    attach: "--attach RESOURCE  Repeatable existing Resource address; stores resources on Annotation or outputs on Response; no default.",
    name: "--name NAME  Saved attachment name; default input filename, never a destination path.",
    "media-type": "--media-type TYPE  Declared MIME type; default application/octet-stream; no MIME sniffing or remote download.",
    output: "--output FILE  Required create-only destination relative to cwd; no overwrite and no binary stdout.",
    "max-bytes": "--max-bytes N  Positive safe attachment byte budget; default 8388608 (8 MiB); explicit invocation only.",
    kind: "--kind annotation|response|resource|review  Default all schemas.", input: "--input FILE|-  JSON {metadata,content?}; paths in metadata use authored reference semantics.",
    patch: "--patch FILE|-  JSON {metadata?:{set?,remove?},content?}; omitted values are preserved.", "body-file": "--body-file FILE|-  Exact UTF-8 body; '-' explicitly reads stdin; no default.", body: "--body TEXT  Reply text, mutually exclusive with --body-file; empty requires an attachment.",
    path: "--path RECORD  Exact new address; conflicts fail; otherwise shared placement allocates an address.", directory: "--directory DIR  Storage/placement directory; default cwd within root (root if outside); reply defaults beside its owner.",
    status: "--status VALUE  Reply then separately update Annotation status; default no status change.",
    "placement-base": "--placement-base target-directory|scope-directory  Override config; default target-directory.",
    "placement-directory": "--placement-directory NAME  Override config; default .icomments; '.' requires a hidden filename prefix.",
    "filename-prefix": "--filename-prefix TEXT  Override config, including explicit empty; default empty.",
    "record-format": "--record-format auto|markdown|yaml  Override shared placement; auto selects a collection for short annotations and Markdown for long bodies.",
  };
  if (command?.startsWith('share responses-')) {
    help.input = '--input FILE  Explicit ordinary external-reply UTF-8 JSON file; max 1 MiB; no default or stdin.';
    help.author = '--author NAME  Explicit descriptive author for the imported responses; required, no default.';
    help['expected-version'] = '--expected-version VERSION  Required exact version from responses-preview; no default.';
  }
  if (command === 'share submit') help.output = '--output FILE  Required new fixed manifest: files use a path relative to cwd inside the workspace; SQLite uses a logical key; associated assets are create-only.';
  return options.map(name => `  ${help[name]}`).join("\n") + (options.length ? "\n" : "");
}

function choice<const T extends string>(value: unknown, choices: readonly T[], label: string): T {
  if (typeof value !== "string" || !choices.includes(value as T)) throw new TypeError(`${label} must be ${choices.join(" or ")}`);
  return value as T;
}

function positiveInteger(value: FileInvocation["values"][string], label: string): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(number) || number < 1) throw new TypeError(`${label} must be a positive safe integer`);
  return number;
}
